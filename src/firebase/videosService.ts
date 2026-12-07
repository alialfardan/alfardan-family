import { doc, setDoc, DocumentData } from 'firebase/firestore';
import { isModeratorMode } from './role';
import { stashAttachment } from './moderation';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from './config';
import { FamilyVideo } from '../types/family';
import { subscribeCollectionDelta } from './deltaSync';

export const VIDEO_PEOPLE_MAX = 40;
const PERSON_KEY_RE = /^[A-Za-z0-9_-]{1,60}$/;

function cleanPeople(raw: any): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const k of raw) {
    if (typeof k === 'string' && PERSON_KEY_RE.test(k) && !out.includes(k)) out.push(k);
    if (out.length >= VIDEO_PEOPLE_MAX) break;
  }
  return out;
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return (
    err?.code === 'resource-exhausted' ||
    err?.code === 8 ||
    msg.includes('resource-exhausted') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota') ||
    msg.includes('quota')
  );
}

function sanitizeVideoPayload(video: FamilyVideo): Record<string, any> {
  const payload: Record<string, any> = {
    id: video.id,
    youtubeId: video.youtubeId,
    title: video.title,
    visibility: video.visibility === 'family' ? 'family' : 'public',
    createdAt: typeof video.createdAt === 'number' ? video.createdAt : Date.now(),
    updatedAt: typeof video.updatedAt === 'number' ? video.updatedAt : Date.now(),
  };
  if (video.description !== undefined) payload.description = video.description;
  if (video.category !== undefined) payload.category = video.category;
  if (video.year !== undefined) payload.year = video.year;
  // دائماً نكتب القائمة (حتى لو فارغة) حتى يُحذف الربط عند إزالته
  payload.people = cleanPeople(video.people);
  payload.deleted = false;
  return payload;
}

export function extractYouTubeId(input: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. Direct 11-character ID
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  let candidate: string | null = null;

  // 2. Try parsing as URL
  try {
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const urlObj = new URL(normalizedUrl);
    const host = urlObj.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const pathSeg = urlObj.pathname.split('/').filter(Boolean)[0];
      if (pathSeg) candidate = pathSeg;
    } else if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = urlObj.searchParams.get('v');
      if (vParam) {
        candidate = vParam;
      } else {
        const parts = urlObj.pathname.split('/').filter(Boolean);
        // Handle /shorts/ID, /embed/ID, /live/ID, /v/ID
        if (
          parts.length >= 2 &&
          ['shorts', 'embed', 'live', 'v'].includes(parts[0].toLowerCase())
        ) {
          candidate = parts[1];
        }
      }
    }
  } catch {
    // Fallback regex matching below
  }

  // 3. Fallback regex extraction
  if (!candidate) {
    const regex =
      /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
    const match = trimmed.match(regex);
    if (match && match[1]) {
      candidate = match[1];
    }
  }

  if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
    return candidate;
  }

  return null;
}

function parseVideo(data: DocumentData | undefined): FamilyVideo | null {
  if (!data || data.deleted === true || !data.id || !data.youtubeId || !data.title) return null;
  const v: FamilyVideo = {
    id: String(data.id),
    youtubeId: String(data.youtubeId),
    title: String(data.title),
    description: typeof data.description === 'string' ? data.description : undefined,
    category: typeof data.category === 'string' ? data.category : undefined,
    year: typeof data.year === 'number' ? data.year : null,
    visibility: data.visibility === 'family' ? 'family' : 'public',
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
  };
  const people = cleanPeople(data.people);
  if (people.length) v.people = people;
  return v;
}

// ---- مستمع واحد مشترك طوال الجلسة (صفحة المرئيات + بطاقات الأشخاص في الشجرة) ----
// يستخدم التحميل بالفروقات: الزيارات التالية لا تقرأ إلا المقاطع التي تغيّرت.
let videosCache: FamilyVideo[] | null = null;
let videosStarted = false;
const videoListeners = new Set<(videos: FamilyVideo[]) => void>();
const videoErrorListeners = new Set<(err: any) => void>();

function startVideosListener() {
  if (videosStarted) return;
  videosStarted = true;
  try {
    subscribeCollectionDelta(
      'family_videos',
      (docs) => {
        const list: FamilyVideo[] = [];
        docs.forEach((d) => {
          const v = parseVideo(d.data);
          if (v) list.push(v);
        });
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        videosCache = list;
        videoListeners.forEach((fn) => {
          try { fn(list); } catch { /* ignore */ }
        });
      },
      (err) => {
        if (isQuotaError(err)) tripFirestoreCircuitBreaker();
        videoErrorListeners.forEach((fn) => {
          try { fn(err); } catch { /* ignore */ }
        });
      }
    );
  } catch (err) {
    videosStarted = false;
  }
}

export function subscribeToFamilyVideos(
  onUpdate: (videos: FamilyVideo[]) => void,
  onError?: (err: any) => void
): () => void {
  videoListeners.add(onUpdate);
  if (onError) videoErrorListeners.add(onError);
  startVideosListener();
  if (videosCache) onUpdate(videosCache);
  return () => {
    videoListeners.delete(onUpdate);
    if (onError) videoErrorListeners.delete(onError);
  };
}

const VIDEO_SAVE_WAIT_MS = 20_000;

/**
 * 'ok': وصل الحفظ للخادم. 'queued': الاتصال بطيء، والحفظ مسجَّل على الجهاز ويكتمل في الخلفية تلقائياً.
 */
export async function saveFamilyVideo(video: FamilyVideo): Promise<'ok' | 'queued'> {
  if (!video?.id) {
    throw new Error('Missing video id');
  }
  if (isFirestoreQuotaExhausted()) {
    const quotaErr: any = new Error('Firestore quota exhausted');
    quotaErr.code = 'resource-exhausted';
    throw quotaErr;
  }
  try {
    const payload = sanitizeVideoPayload(video);
    if (isModeratorMode()) {
      stashAttachment({ collection: 'family_videos', key: video.id, op: 'set', merge: true, data: payload as Record<string, unknown> });
      return 'ok';
    }
    const write = setDoc(doc(db, 'family_videos', video.id), payload, { merge: true });
    write.catch((bgErr: any) => {
      if (isQuotaError(bgErr)) tripFirestoreCircuitBreaker();
    });
    return await Promise.race([
      write.then(() => 'ok' as const),
      new Promise<'queued'>(r => setTimeout(() => r('queued'), VIDEO_SAVE_WAIT_MS))
    ]);
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}

export async function deleteFamilyVideo(id: string): Promise<void> {
  if (!id) {
    throw new Error('Missing video id');
  }
  if (isFirestoreQuotaExhausted()) {
    const quotaErr: any = new Error('Firestore quota exhausted');
    quotaErr.code = 'resource-exhausted';
    throw quotaErr;
  }
  try {
    // حذف ناعم: يبقى أثر صغير حتى تعرف أجهزة الزوار أن المقطع حُذف (التحميل بالفروقات)
    if (isModeratorMode()) {
      stashAttachment({ collection: 'family_videos', key: id, op: 'set', data: { id, deleted: true, updatedAt: Date.now() } });
      return;
    }
    await setDoc(doc(db, 'family_videos', id), { id, deleted: true, updatedAt: Date.now() });
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}
