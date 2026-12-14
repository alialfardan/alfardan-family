import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { X, Plus, Trash2, Pencil, ExternalLink, ChevronLeft, ChevronRight } from 'lucide-react';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from '../firebase/config';

/**
 * بطاقة حساب العائلة في إنستغرام:
 * - زر يفتح الحساب مباشرة.
 * - منشورات يختارها المشرف بلصق رابطها، وتُعرض داخل نافذة مستقلة (لا تُحمَّل إلا عند فتحها).
 * - المنشورات محفوظة في وثيقة واحدة settings/instagramPosts (قراءة واحدة لكل زائر، بدون تعديل قواعد Firestore).
 */

export const INSTAGRAM_USERNAME = 'alfardan.family';
export const INSTAGRAM_PROFILE_URL = `https://www.instagram.com/${INSTAGRAM_USERNAME}/`;
const MAX_POSTS = 30;
const NOTE_MAX = 200;

export interface InstagramPost {
  id: string;
  shortcode: string;
  kind: 'p' | 'reel' | 'tv';
  note?: string;
  createdAt: number;
}

const POSTS_DOC = doc(db, 'settings', 'instagramPosts');

/** يستخرج رمز المنشور من رابط إنستغرام (منشور أو ريل) */
export function parseInstagramUrl(input: string): { shortcode: string; kind: 'p' | 'reel' | 'tv' } | null {
  const m = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,40})/i.exec((input || '').trim());
  if (!m) return null;
  const k = m[1].toLowerCase();
  return { shortcode: m[2], kind: k === 'reels' ? 'reel' : (k as 'p' | 'reel' | 'tv') };
}

function postUrl(p: InstagramPost): string {
  return `https://www.instagram.com/${p.kind}/${p.shortcode}/`;
}

function embedUrl(p: InstagramPost): string {
  return `https://www.instagram.com/p/${p.shortcode}/embed/captioned/`;
}

/** نسخة مختصرة بلا وصف طويل، للعرض الصغير داخل البطاقة */
function compactEmbedUrl(p: InstagramPost): string {
  return `https://www.instagram.com/p/${p.shortcode}/embed/`;
}

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return err?.code === 'resource-exhausted' || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
}

function sanitizePost(raw: any): InstagramPost | null {
  if (!raw || typeof raw.shortcode !== 'string' || !/^[A-Za-z0-9_-]{5,40}$/.test(raw.shortcode)) return null;
  const kind = raw.kind === 'reel' || raw.kind === 'tv' ? raw.kind : 'p';
  const post: InstagramPost = {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : raw.shortcode,
    shortcode: raw.shortcode,
    kind,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now()
  };
  if (typeof raw.note === 'string' && raw.note.trim()) post.note = raw.note.trim().slice(0, NOTE_MAX);
  return post;
}

// ---- مستمع واحد مشترك طوال الجلسة ----
type Listener = (posts: InstagramPost[]) => void;
let lastPosts: InstagramPost[] = [];
let loaded = false;
let started = false;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach(fn => fn(lastPosts));

function subscribePosts(fn: Listener): () => void {
  listeners.add(fn);
  if (!started) {
    started = true;
    if (!isFirestoreQuotaExhausted()) {
      try {
        onSnapshot(
          POSTS_DOC,
          snap => {
            const items: any[] = snap.exists() && Array.isArray(snap.data()?.items) ? snap.data()!.items : [];
            lastPosts = (items.map(sanitizePost).filter(Boolean) as InstagramPost[]).sort((a, b) => b.createdAt - a.createdAt);
            loaded = true;
            emit();
          },
          err => {
            if (isQuotaError(err)) tripFirestoreCircuitBreaker();
            loaded = true;
            emit();
          }
        );
      } catch {
        loaded = true;
      }
    }
  }
  if (loaded) fn(lastPosts);
  return () => {
    listeners.delete(fn);
  };
}

async function savePosts(posts: InstagramPost[]): Promise<void> {
  if (isFirestoreQuotaExhausted()) throw new Error('تم تجاوز الحصة اليومية، حاول لاحقاً');
  const clean = (posts.map(sanitizePost).filter(Boolean) as InstagramPost[]).slice(0, MAX_POSTS);
  try {
    await setDoc(POSTS_DOC, { items: clean, updatedAt: Date.now() });
    lastPosts = clean.sort((a, b) => b.createdAt - a.createdAt);
    emit();
  } catch (err: any) {
    if (isQuotaError(err)) tripFirestoreCircuitBreaker();
    throw err;
  }
}

// ---------- أيقونة إنستغرام ----------
const InstagramGlyph: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const IG_GRADIENT = 'bg-[radial-gradient(circle_at_30%_110%,#fdf497_0%,#fd5949_45%,#d6249f_60%,#285AEB_90%)]';

// ---------- نافذة مستقلة ----------
const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return createPortal(
    <div className="hds-overlay fixed inset-0 z-[95] flex items-end sm:items-center justify-center" dir="rtl" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-emerald-950/60 backdrop-blur-sm" onClick={onClose} />
      <div
        className="relative w-full sm:max-w-xl max-h-[94vh] flex flex-col bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-l from-emerald-900 to-emerald-800 text-white flex-shrink-0">
          <span className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 text-white ${IG_GRADIENT}`}>
            <InstagramGlyph className="w-5 h-5" />
          </span>
          <h2 className="flex-1 min-w-0 text-lg font-extrabold font-['Alexandria'] truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center flex-shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">{children}</div>
      </div>
    </div>,
    document.body
  );
};

// ---------- منشور واحد ----------
const PostEmbed: React.FC<{ post: InstagramPost }> = ({ post }) => (
  <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden">
    {post.note && <p className="px-4 pt-3 text-base font-bold text-slate-800 leading-relaxed break-words">{post.note}</p>}
    <div className="p-2 flex justify-center">
      <iframe
        src={embedUrl(post)}
        title={post.note || 'منشور إنستغرام'}
        loading="lazy"
        className="w-full max-w-[480px] h-[620px] sm:h-[680px] rounded-2xl border-0 bg-slate-50"
        allow="encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
    <div className="px-3 pb-3">
      <a
        href={postUrl(post)}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-2xl border-2 border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-bold"
      >
        <ExternalLink className="w-4 h-4" /> افتح في إنستغرام
      </a>
    </div>
  </div>
);

// ---------- المنشورات داخل البطاقة مباشرة (للزوار) ----------
const InlinePosts: React.FC<{ posts: InstagramPost[] }> = ({ posts }) => {
  const [i, setI] = useState(0);
  const idx = Math.min(i, posts.length - 1);
  const post = posts[idx];
  if (!post) return null;
  const go = (d: number) => setI((n) => (n + d + posts.length) % posts.length);
  return (
    <div className="mt-3 rounded-3xl border border-slate-200 bg-slate-50/60 overflow-hidden">
      {post.note && <p className="px-4 pt-3 text-sm font-bold text-slate-800 leading-relaxed break-words text-center">{post.note}</p>}
      <div className="p-2 flex justify-center">
        <iframe
          key={post.id}
          src={compactEmbedUrl(post)}
          title={post.note || 'منشور إنستغرام'}
          loading="lazy"
          className="w-full max-w-[240px] h-[330px] sm:max-w-[300px] sm:h-[420px] rounded-2xl border-0 bg-white"
          allow="encrypted-media; picture-in-picture; clipboard-write"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      {posts.length > 1 && (
        <div className="flex items-center justify-between gap-2 px-3 pb-3">
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="المنشور السابق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl border border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {posts.map((p, n) => (
              <span key={p.id} className={`h-2 rounded-full transition-all ${n === idx ? 'w-5 bg-emerald-700' : 'w-2 bg-slate-300'}`} />
            ))}
          </div>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="المنشور التالي"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl border border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
};

// ---------- إدارة المنشورات (للمشرف) ----------
const PostsAdmin: React.FC<{ posts: InstagramPost[] }> = ({ posts }) => {
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const add = async () => {
    const parsed = parseInstagramUrl(link);
    if (!parsed) {
      setMsg({ ok: false, text: 'الرابط غير صحيح. انسخ رابط المنشور من إنستغرام (مشاركة ← نسخ الرابط).' });
      return;
    }
    if (posts.some(p => p.shortcode === parsed.shortcode)) {
      setMsg({ ok: false, text: 'هذا المنشور مضاف مسبقاً.' });
      return;
    }
    if (posts.length >= MAX_POSTS) {
      setMsg({ ok: false, text: `الحد الأقصى ${MAX_POSTS} منشوراً. احذف منشوراً قديماً أولاً.` });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const post: InstagramPost = { id: parsed.shortcode, shortcode: parsed.shortcode, kind: parsed.kind, createdAt: Date.now() };
      if (note.trim()) post.note = note.trim().slice(0, NOTE_MAX);
      await savePosts([post, ...posts]);
      setLink('');
      setNote('');
      setMsg({ ok: true, text: '✓ تمت إضافة المنشور' });
    } catch (err: any) {
      setMsg({ ok: false, text: `تعذّر الحفظ: ${err?.code || err?.message || 'خطأ غير معروف'}` });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setConfirmId(null);
    setSaving(true);
    try {
      await savePosts(posts.filter(p => p.id !== id));
      setMsg({ ok: true, text: '✓ تم حذف المنشور' });
    } catch (err: any) {
      setMsg({ ok: false, text: `تعذّر الحذف: ${err?.code || err?.message || 'خطأ غير معروف'}` });
    } finally {
      setSaving(false);
    }
  };

  const fieldCls = 'w-full min-h-[48px] px-3 py-2 rounded-2xl border-2 border-slate-200 focus:border-emerald-600 focus:outline-none text-base bg-white';

  return (
    <div className="space-y-4">
      {msg && (
        <div className={`p-3 rounded-2xl text-base font-bold ${msg.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}
      <div className="p-3 rounded-3xl bg-amber-50 border border-amber-200 space-y-3">
        <label className="block">
          <span className="mb-1.5 block text-base font-bold text-slate-800">رابط المنشور من إنستغرام</span>
          <input
            className={fieldCls}
            dir="ltr"
            inputMode="url"
            value={link}
            onChange={e => setLink(e.target.value)}
            placeholder="https://www.instagram.com/p/..."
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-base font-bold text-slate-800">عنوان قصير (اختياري)</span>
          <input className={fieldCls} value={note} maxLength={NOTE_MAX} onChange={e => setNote(e.target.value)} />
        </label>
        <button
          type="button"
          disabled={saving || !link.trim()}
          onClick={add}
          className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white text-lg font-extrabold"
        >
          <Plus className="w-6 h-6" /> {saving ? 'جارٍ الحفظ…' : 'إضافة المنشور'}
        </button>
        <p className="text-sm text-slate-600">
          من إنستغرام: افتح المنشور ← زر المشاركة ← «نسخ الرابط»، ثم الصقه هنا.
        </p>
      </div>

      <p className="text-sm text-slate-500">{posts.length}/{MAX_POSTS} منشوراً</p>
      {posts.map(p => (
        <div key={p.id} className="p-3 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2">
          <div className="text-base font-bold text-slate-800 break-words">{p.note || 'بدون عنوان'}</div>
          <a href={postUrl(p)} target="_blank" rel="noopener noreferrer" dir="ltr" className="block text-sm text-emerald-800 underline break-all text-left">
            {postUrl(p)}
          </a>
          {confirmId === p.id ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-red-700">حذف هذا المنشور من الموقع؟</span>
              <button type="button" disabled={saving} onClick={() => remove(p.id)} className="min-h-[44px] px-4 rounded-2xl bg-red-600 text-white font-bold">نعم، احذف</button>
              <button type="button" onClick={() => setConfirmId(null)} className="min-h-[44px] px-4 rounded-2xl border-2 border-slate-200 font-bold text-slate-700">لا</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmId(p.id)} className="min-h-[44px] px-4 flex items-center gap-1.5 rounded-2xl border-2 border-red-200 bg-white text-red-700 font-bold">
              <Trash2 className="w-4 h-4" /> حذف من الموقع
            </button>
          )}
        </div>
      ))}
    </div>
  );
};

// ---------- البطاقة في الصفحة الرئيسية ----------
export const FamilyInstagramCard: React.FC<{ isAuthorized?: boolean }> = ({ isAuthorized = false }) => {
  const [posts, setPosts] = useState<InstagramPost[]>([]);
  const [view, setView] = useState<'posts' | 'admin' | null>(null);

  useEffect(() => subscribePosts(setPosts), []);

  return (
    <section dir="rtl" aria-label="حساب العائلة على إنستغرام" className="relative max-w-2xl mx-auto w-full bg-white/95 border-2 border-amber-200 rounded-3xl shadow-sm p-3 sm:p-4 text-right">
      {isAuthorized && (
        <button
          type="button"
          onClick={() => setView('admin')}
          className="absolute top-3 left-3 min-h-[44px] px-3 rounded-2xl text-sm font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 flex items-center gap-1"
        >
          <Pencil className="w-4 h-4" /> إدارة
        </button>
      )}

      {/* الشعار + «تابعونا» + اسم الحساب في المنتصف */}
      <div className="flex flex-col items-center text-center gap-1.5 pt-1">
        <span className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow ${IG_GRADIENT}`}>
          <InstagramGlyph className="w-8 h-8" />
        </span>
        <h2 className="text-lg font-extrabold text-slate-900 font-['Alexandria']">تابعونا على إنستغرام</h2>
        <p className="text-sm text-slate-600" dir="ltr">@{INSTAGRAM_USERNAME}</p>
      </div>

      {/* أحدث المنشورات تظهر هنا مباشرة للزوار */}
      {posts.length > 0 && <InlinePosts posts={posts} />}

      <div className={`mt-3 grid gap-2 ${posts.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        <a
          href={INSTAGRAM_PROFILE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={`min-h-[52px] flex items-center justify-center gap-2 rounded-2xl text-white text-base font-extrabold shadow-sm hover:opacity-95 ${IG_GRADIENT}`}
        >
          <InstagramGlyph className="w-5 h-5" /> افتح حساب العائلة
        </a>
        {posts.length > 1 && (
          <button
            type="button"
            onClick={() => setView('posts')}
            className="min-h-[52px] flex items-center justify-center gap-2 rounded-2xl border-2 border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-900 text-base font-extrabold"
          >
            كل المنشورات ({posts.length})
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
      </div>

      {view === 'posts' && (
        <Sheet title="منشورات إنستغرام" onClose={() => setView(null)}>
          <div className="space-y-4">
            {posts.map(p => (
              <PostEmbed key={p.id} post={p} />
            ))}
            <a
              href={INSTAGRAM_PROFILE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`w-full min-h-[52px] flex items-center justify-center gap-2 rounded-2xl text-white text-base font-extrabold ${IG_GRADIENT}`}
            >
              <InstagramGlyph className="w-5 h-5" /> كل المنشورات في حساب العائلة
            </a>
          </div>
        </Sheet>
      )}

      {view === 'admin' && isAuthorized && (
        <Sheet title="إدارة منشورات إنستغرام" onClose={() => setView(null)}>
          <PostsAdmin posts={posts} />
        </Sheet>
      )}
    </section>
  );
};

export default FamilyInstagramCard;
