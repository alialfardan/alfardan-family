import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { isModeratorMode } from './role';
import { stashAttachment } from './moderation';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from './config';

/**
 * أخبار العائلة: كل الأخبار محفوظة في وثيقة واحدة فقط (settings/familyNews)
 * حتى تكون كلفة القراءة قراءة واحدة لكل زائر، ولا تحتاج تعديل قواعد Firestore
 * (settings مقروءة للجميع والكتابة للمشرف فقط).
 */

export type FamilyNewsType = 'announcement' | 'birth' | 'death' | 'video' | 'site_update';
export type FamilyNewsVisibility = 'public' | 'family';

export interface FamilyNewsItem {
  id: string;
  type: FamilyNewsType;
  title: string;
  body?: string;
  visibility: FamilyNewsVisibility;
  pinned?: boolean;
  link?: string;
  createdAt: number;
  updatedAt?: number;
  expiresAt?: number;
}

export const NEWS_MAX_ITEMS = 30;
export const NEWS_TITLE_MAX = 120;
export const NEWS_BODY_MAX = 500;

const NEWS_DOC = doc(db, 'settings', 'familyNews');
const NEWS_TYPES: FamilyNewsType[] = ['announcement', 'birth', 'death', 'video', 'site_update'];

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return (
    err?.code === 'resource-exhausted' ||
    err?.code === 8 ||
    msg.includes('resource-exhausted') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('quota')
  );
}

export function isSafeNewsLink(link: string | undefined): boolean {
  if (!link) return false;
  return /^https:\/\/[^\s<>"']+$/i.test(link.trim());
}

function sanitizeItem(raw: any): FamilyNewsItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, NEWS_TITLE_MAX) : '';
  if (!title) return null;
  const item: FamilyNewsItem = {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : `n_${Date.now()}`,
    type: NEWS_TYPES.includes(raw.type) ? raw.type : 'announcement',
    title,
    visibility: raw.visibility === 'family' ? 'family' : 'public',
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
  };
  if (typeof raw.body === 'string' && raw.body.trim()) item.body = raw.body.trim().slice(0, NEWS_BODY_MAX);
  if (raw.pinned === true) item.pinned = true;
  if (typeof raw.link === 'string' && isSafeNewsLink(raw.link)) item.link = raw.link.trim();
  if (typeof raw.updatedAt === 'number') item.updatedAt = raw.updatedAt;
  if (typeof raw.expiresAt === 'number') item.expiresAt = raw.expiresAt;
  return item;
}

export function sortNews(items: FamilyNewsItem[]): FamilyNewsItem[] {
  return [...items].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return b.createdAt - a.createdAt;
  });
}

export function isNewsExpired(item: FamilyNewsItem, now = Date.now()): boolean {
  return typeof item.expiresAt === 'number' && item.expiresAt < now;
}

// ---- مستمع واحد مشترك يبقى حياً طوال الجلسة (حتى لا تتكرر القراءات عند التنقل بين الصفحات) ----
type Listener = (items: FamilyNewsItem[], loaded: boolean) => void;
let lastItems: FamilyNewsItem[] = [];
let loaded = false;
let started = false;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach(fn => {
    try { fn(lastItems, loaded); } catch { /* ignore */ }
  });
}

function startListening() {
  if (started) return;
  started = true;
  if (isFirestoreQuotaExhausted()) {
    loaded = true;
    emit();
    return;
  }
  try {
    onSnapshot(
      NEWS_DOC,
      snap => {
        const data = snap.exists() ? snap.data() : null;
        const rawItems: any[] = Array.isArray(data?.items) ? data!.items : [];
        lastItems = sortNews(rawItems.map(sanitizeItem).filter(Boolean) as FamilyNewsItem[]);
        loaded = true;
        emit();
      },
      err => {
        if (isQuotaError(err)) tripFirestoreCircuitBreaker();
        console.warn('[news] listener error:', err?.code || err?.message);
        loaded = true;
        emit();
      }
    );
  } catch (err: any) {
    console.warn('[news] could not start listener:', err?.message);
    loaded = true;
    emit();
  }
}

export function subscribeFamilyNews(fn: Listener): () => void {
  listeners.add(fn);
  startListening();
  if (loaded) fn(lastItems, loaded);
  return () => {
    listeners.delete(fn);
  };
}

/** يحفظ قائمة الأخبار كاملة (للمشرف فقط حسب قواعد Firestore). */
export async function saveFamilyNews(items: FamilyNewsItem[]): Promise<void> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('تم تجاوز حصة القراءة/الكتابة اليومية، حاول لاحقاً');
  }
  const clean = sortNews(items.map(sanitizeItem).filter(Boolean) as FamilyNewsItem[]).slice(0, NEWS_MAX_ITEMS);
  if (isModeratorMode()) {
    // المشرف: يُرسل للمراجعة ويظهر له وحده حتى الموافقة
    stashAttachment({ collection: 'settings', key: 'familyNews', op: 'set', data: { items: clean }, before: lastItems });
    lastItems = clean;
    loaded = true;
    emit();
    return;
  }
  try {
    await setDoc(NEWS_DOC, { items: clean, updatedAt: Date.now() });
    // تحديث فوري محلي (المستمع سيؤكده لاحقاً)
    lastItems = clean;
    loaded = true;
    emit();
  } catch (err: any) {
    if (isQuotaError(err)) tripFirestoreCircuitBreaker();
    throw err;
  }
}

/**
 * يدمج تعديل مشرف على الأخبار مع الأخبار الحالية خبراً خبراً:
 * ما أضافه أو عدّله يُكتب، وما حذفه يُحذف، وما لم يلمسه يبقى كما هو الآن.
 */
export function mergeNewsEdit(current: unknown[], before: unknown[], after: unknown[]): FamilyNewsItem[] {
  const norm = (l: unknown[]) => (Array.isArray(l) ? (l.map(sanitizeItem).filter(Boolean) as FamilyNewsItem[]) : []);
  const cur = norm(current);
  const b = new Map(norm(before).map((i) => [i.id, i]));
  const a = new Map(norm(after).map((i) => [i.id, i]));
  const out = new Map(cur.map((i) => [i.id, i]));
  for (const [id, item] of a) {
    if (JSON.stringify(b.get(id)) !== JSON.stringify(item)) out.set(id, item);
  }
  for (const id of b.keys()) if (!a.has(id)) out.delete(id);
  return sortNews([...out.values()]).slice(0, NEWS_MAX_ITEMS);
}

export function newNewsId(): string {
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
