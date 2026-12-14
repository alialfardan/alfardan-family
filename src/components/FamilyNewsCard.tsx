import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Megaphone, Baby, Flower2, PlayCircle, Sparkles, Newspaper, Pin, Lock, Globe,
  Pencil, Trash2, Plus, X, ChevronRight, ChevronLeft, ExternalLink
} from 'lucide-react';
import {
  FamilyNewsItem, FamilyNewsType, FamilyNewsVisibility,
  subscribeFamilyNews, saveFamilyNews, isNewsExpired, newNewsId, isSafeNewsLink,
  NEWS_MAX_ITEMS, NEWS_TITLE_MAX, NEWS_BODY_MAX
} from '../firebase/newsService';

interface FamilyNewsCardProps {
  isAuthorized?: boolean;
  isPrivacyRestricted?: boolean;
  onRequestUnlock?: () => void;
  /** داخل بطاقة «آخر التحديثات»: بلا إطار ولا عنوان، وتُبلغ عند انتهاء آخر خبر */
  embedded?: boolean;
  rotateMs?: number;
  onCycleDone?: () => void;
  /** يُبلغ بعدد الأخبار الظاهرة (لتخطي القسم إن كان فارغاً) */
  onCount?: (count: number, loaded: boolean) => void;
}

const ROTATE_MS = 25000; // كل خبر يبقى 25 ثانية ثم ينزلق الخبر التالي من اليمين إلى اليسار
const RESUME_AFTER_TOUCH_MS = 10000;

const TYPE_META: Record<FamilyNewsType, { label: string; icon: React.ReactNode; chip: string; bar: string }> = {
  announcement: {
    label: 'إعلان',
    icon: <Megaphone className="w-5 h-5" />,
    chip: 'bg-amber-100 text-amber-900 border-amber-300',
    bar: 'bg-amber-400'
  },
  birth: {
    label: 'مولود',
    icon: <Baby className="w-5 h-5" />,
    chip: 'bg-sky-50 text-sky-900 border-sky-200',
    bar: 'bg-sky-400'
  },
  death: {
    label: 'وفاة',
    icon: <Flower2 className="w-5 h-5" />,
    chip: 'bg-slate-100 text-slate-800 border-slate-300',
    bar: 'bg-slate-500'
  },
  video: {
    label: 'مقطع جديد',
    icon: <PlayCircle className="w-5 h-5" />,
    chip: 'bg-rose-50 text-rose-900 border-rose-200',
    bar: 'bg-rose-400'
  },
  site_update: {
    label: 'تحديث في الموقع',
    icon: <Sparkles className="w-5 h-5" />,
    chip: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    bar: 'bg-emerald-500'
  }
};
const TYPE_ORDER: FamilyNewsType[] = ['announcement', 'birth', 'death', 'video', 'site_update'];

function formatNewsDate(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(today) - startOf(d)) / 86400000);
  if (diffDays === 0) return 'اليوم';
  if (diffDays === 1) return 'أمس';
  if (diffDays === 2) return 'قبل يومين';
  if (diffDays > 2 && diffDays <= 10) return `قبل ${diffDays} أيام`;
  try {
    return d.toLocaleDateString('ar', { day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' } as any);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function toDateInput(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

// ---------- نافذة منبثقة عامة (بوابة فوق كل الصفحة) ----------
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
        className="relative w-full sm:max-w-xl max-h-[92vh] flex flex-col bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-l from-emerald-900 to-emerald-800 text-white flex-shrink-0">
          <Newspaper className="w-5 h-5 text-amber-300 flex-shrink-0" />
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
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>,
    document.body
  );
};

// ---------- عرض خبر واحد ----------
const NewsBody: React.FC<{ item: FamilyNewsItem; large?: boolean; clamp?: boolean; isAdminView?: boolean }> = ({ item, large, clamp, isAdminView }) => {
  const meta = TYPE_META[item.type];
  return (
    <div className="space-y-2 text-right">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-sm font-bold ${meta.chip}`}>
          {meta.icon}
          {meta.label}
        </span>
        {item.pinned && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
            <Pin className="w-3.5 h-3.5" /> مثبّت
          </span>
        )}
        {item.visibility === 'family' && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
            <Lock className="w-3.5 h-3.5" /> للعائلة
          </span>
        )}
        {isAdminView && isNewsExpired(item) && (
          <span className="px-2 py-1 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-bold">منتهي</span>
        )}
        <span className="text-sm text-slate-500 ms-auto">{formatNewsDate(item.createdAt)}</span>
      </div>
      <h3 className={`font-extrabold text-slate-900 font-['Alexandria'] leading-snug break-words ${large ? 'text-xl' : 'text-lg'}`}>
        {item.title}
      </h3>
      {item.body && (
        <p className={`text-slate-700 leading-relaxed whitespace-pre-line break-words ${large ? 'text-lg' : 'text-base'} ${clamp ? 'line-clamp-3' : ''}`}>
          {item.body}
        </p>
      )}
      {item.link && isSafeNewsLink(item.link) && (
        <a
          href={item.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-base"
        >
          <ExternalLink className="w-4 h-4" /> افتح الرابط
        </a>
      )}
    </div>
  );
};

// ---------- نموذج الإضافة/التعديل للمشرف ----------
type Draft = {
  id?: string;
  type: FamilyNewsType;
  title: string;
  body: string;
  visibility: FamilyNewsVisibility;
  pinned: boolean;
  link: string;
  expires: string; // yyyy-mm-dd أو فارغ
  createdAt?: number;
};

const emptyDraft = (): Draft => ({
  type: 'announcement', title: '', body: '', visibility: 'public', pinned: false, link: '', expires: ''
});

const NewsAdmin: React.FC<{ items: FamilyNewsItem[]; onClose: () => void }> = ({ items, onClose }) => {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const startEdit = (item: FamilyNewsItem) => {
    setMessage(null);
    setDraft({
      id: item.id,
      type: item.type,
      title: item.title,
      body: item.body || '',
      visibility: item.visibility,
      pinned: !!item.pinned,
      link: item.link || '',
      expires: toDateInput(item.expiresAt),
      createdAt: item.createdAt
    });
  };

  const persist = async (next: FamilyNewsItem[], okText: string) => {
    setSaving(true);
    setMessage(null);
    try {
      await saveFamilyNews(next);
      setMessage({ text: okText, ok: true });
      return true;
    } catch (err: any) {
      setMessage({ text: `تعذّر الحفظ: ${err?.code || err?.message || 'خطأ غير معروف'}`, ok: false });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    const title = draft.title.trim();
    if (!title) {
      setMessage({ text: 'اكتب عنوان الخبر أولاً', ok: false });
      return;
    }
    const link = draft.link.trim();
    if (link && !isSafeNewsLink(link)) {
      setMessage({ text: 'الرابط يجب أن يبدأ بـ https://', ok: false });
      return;
    }
    let expiresAt: number | undefined;
    if (draft.expires) {
      const t = new Date(`${draft.expires}T23:59:59`).getTime();
      if (!Number.isNaN(t)) expiresAt = t;
    }
    const now = Date.now();
    const item: FamilyNewsItem = {
      id: draft.id || newNewsId(),
      type: draft.type,
      title,
      visibility: draft.visibility,
      createdAt: draft.createdAt || now,
      updatedAt: now
    };
    if (draft.body.trim()) item.body = draft.body.trim();
    if (draft.pinned) item.pinned = true;
    if (link) item.link = link;
    if (expiresAt) item.expiresAt = expiresAt;

    const exists = items.some(i => i.id === item.id);
    if (!exists && items.length >= NEWS_MAX_ITEMS) {
      setMessage({ text: `الحد الأقصى ${NEWS_MAX_ITEMS} خبراً. احذف خبراً قديماً أولاً.`, ok: false });
      return;
    }
    const next = exists ? items.map(i => (i.id === item.id ? item : i)) : [item, ...items];
    const ok = await persist(next, exists ? '✓ تم تعديل الخبر' : '✓ تم نشر الخبر');
    if (ok) setDraft(null);
  };

  const handleDelete = async (id: string) => {
    setConfirmDeleteId(null);
    await persist(items.filter(i => i.id !== id), '✓ تم حذف الخبر');
  };

  const fieldCls = 'w-full min-h-[48px] px-3 py-2 rounded-2xl border-2 border-slate-200 focus:border-emerald-600 focus:outline-none text-base bg-white';

  return (
    <Sheet title={draft ? (draft.id ? 'تعديل الخبر' : 'خبر جديد') : 'إدارة الأخبار'} onClose={onClose}>
      {message && (
        <div className={`mb-3 p-3 rounded-2xl text-base font-bold ${message.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {message.text}
        </div>
      )}

      {draft ? (
        <div className="space-y-4">
          <div>
            <div className="mb-2 text-base font-bold text-slate-800">نوع الخبر</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {TYPE_ORDER.map(t => {
                const meta = TYPE_META[t];
                const active = draft.type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDraft({ ...draft, type: t })}
                    className={`min-h-[48px] flex items-center justify-center gap-1.5 px-2 rounded-2xl border-2 text-sm font-bold transition-colors ${active ? 'bg-emerald-800 border-emerald-800 text-white' : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-400'}`}
                    aria-pressed={active}
                  >
                    {meta.icon}
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-base font-bold text-slate-800">عنوان الخبر *</span>
            <input
              className={fieldCls}
              value={draft.title}
              maxLength={NEWS_TITLE_MAX}
              onChange={e => setDraft({ ...draft, title: e.target.value })}
              placeholder="مثال: رُزق فلان بمولود سمّاه محمد"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-base font-bold text-slate-800">التفاصيل (اختياري)</span>
            <textarea
              className={`${fieldCls} min-h-[110px] leading-relaxed`}
              value={draft.body}
              maxLength={NEWS_BODY_MAX}
              onChange={e => setDraft({ ...draft, body: e.target.value })}
            />
            <span className="block text-xs text-slate-500 mt-1">{draft.body.length}/{NEWS_BODY_MAX}</span>
          </label>

          <div>
            <div className="mb-2 text-base font-bold text-slate-800">من يرى الخبر؟</div>
            <div className="grid grid-cols-2 gap-2">
              {([
                { v: 'public', label: 'الجميع', icon: <Globe className="w-5 h-5" /> },
                { v: 'family', label: 'أفراد العائلة فقط', icon: <Lock className="w-5 h-5" /> }
              ] as const).map(o => {
                const active = draft.visibility === o.v;
                return (
                  <button
                    key={o.v}
                    type="button"
                    onClick={() => setDraft({ ...draft, visibility: o.v })}
                    className={`min-h-[48px] flex items-center justify-center gap-1.5 px-2 rounded-2xl border-2 text-sm font-bold ${active ? 'bg-emerald-800 border-emerald-800 text-white' : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-400'}`}
                    aria-pressed={active}
                  >
                    {o.icon}
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-base font-bold text-slate-800">رابط (اختياري)</span>
            <input
              className={fieldCls}
              dir="ltr"
              inputMode="url"
              value={draft.link}
              onChange={e => setDraft({ ...draft, link: e.target.value })}
              placeholder="https://"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-base font-bold text-slate-800">يختفي الخبر بعد تاريخ (اختياري)</span>
            <div className="flex gap-2">
              <input
                type="date"
                className={fieldCls}
                value={draft.expires}
                onChange={e => setDraft({ ...draft, expires: e.target.value })}
              />
              {draft.expires && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, expires: '' })}
                  className="min-h-[48px] px-3 rounded-2xl border-2 border-slate-200 text-sm font-bold text-slate-700 flex-shrink-0"
                >
                  بدون
                </button>
              )}
            </div>
          </label>

          <label className="flex items-center gap-3 min-h-[48px] cursor-pointer">
            <input
              type="checkbox"
              className="w-6 h-6 accent-emerald-700"
              checked={draft.pinned}
              onChange={e => setDraft({ ...draft, pinned: e.target.checked })}
            />
            <span className="text-base font-bold text-slate-800">تثبيت الخبر في البداية</span>
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="flex-1 min-h-[52px] rounded-2xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white text-lg font-extrabold"
            >
              {saving ? 'جارٍ الحفظ…' : draft.id ? 'حفظ التعديل' : 'نشر الخبر'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => { setDraft(null); setMessage(null); }}
              className="min-h-[52px] px-5 rounded-2xl border-2 border-slate-200 text-slate-800 font-bold"
            >
              إلغاء
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => { setMessage(null); setDraft(emptyDraft()); }}
            className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-amber-400 hover:bg-amber-500 text-emerald-950 text-lg font-extrabold"
          >
            <Plus className="w-6 h-6" /> إضافة خبر جديد
          </button>
          <p className="text-sm text-slate-500">
            {items.length}/{NEWS_MAX_ITEMS} خبراً. الأخبار المنتهية لا تظهر للزوار.
          </p>
          {items.length === 0 && (
            <div className="p-6 text-center text-slate-500 border-2 border-dashed border-slate-200 rounded-3xl">لا توجد أخبار بعد</div>
          )}
          {items.map(item => (
            <div key={item.id} className="p-3 rounded-3xl border border-slate-200 bg-slate-50/60 space-y-3">
              <NewsBody item={item} clamp isAdminView />
              {confirmDeleteId === item.id ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-red-700">حذف هذا الخبر نهائياً؟</span>
                  <button type="button" disabled={saving} onClick={() => handleDelete(item.id)} className="min-h-[44px] px-4 rounded-2xl bg-red-600 text-white font-bold">نعم، احذف</button>
                  <button type="button" onClick={() => setConfirmDeleteId(null)} className="min-h-[44px] px-4 rounded-2xl border-2 border-slate-200 font-bold text-slate-700">لا</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button type="button" onClick={() => startEdit(item)} className="min-h-[44px] flex-1 flex items-center justify-center gap-1.5 rounded-2xl border-2 border-emerald-200 bg-white text-emerald-800 font-bold">
                    <Pencil className="w-4 h-4" /> تعديل
                  </button>
                  <button type="button" onClick={() => setConfirmDeleteId(item.id)} className="min-h-[44px] flex-1 flex items-center justify-center gap-1.5 rounded-2xl border-2 border-red-200 bg-white text-red-700 font-bold">
                    <Trash2 className="w-4 h-4" /> حذف
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
};

// ---------- البطاقة الرئيسية ----------
export const FamilyNewsCard: React.FC<FamilyNewsCardProps> = ({ isAuthorized = false, isPrivacyRestricted = false, onRequestUnlock, embedded = false, rotateMs = ROTATE_MS, onCycleDone, onCount }) => {
  const [allItems, setAllItems] = useState<FamilyNewsItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [touchPausedUntil, setTouchPausedUntil] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [tick, setTick] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1); // 1: الخبر الجديد يدخل من اليمين ويتحرك لليسار
  const reducedMotion = usePrefersReducedMotion();
  const touchStartX = useRef<number | null>(null);

  useEffect(() => subscribeFamilyNews((items, isLoaded) => {
    setAllItems(items);
    setLoaded(isLoaded);
  }), []);

  const visible = useMemo(() => {
    const now = Date.now();
    return allItems.filter(i => !isNewsExpired(i, now) && (!isPrivacyRestricted || i.visibility === 'public'));
  }, [allItems, isPrivacyRestricted]);

  const hiddenFamilyCount = useMemo(() => {
    if (!isPrivacyRestricted) return 0;
    const now = Date.now();
    return allItems.filter(i => !isNewsExpired(i, now) && i.visibility === 'family').length;
  }, [allItems, isPrivacyRestricted]);

  const count = visible.length;
  const safeIndex = count ? index % count : 0;
  const current = count ? visible[safeIndex] : null;

  useEffect(() => {
    if (index >= count && count > 0) setIndex(0);
  }, [count, index]);

  const paused = hovered || Date.now() < touchPausedUntil || showAll || showAdmin;

  useEffect(() => {
    onCount?.(count, loaded);
  }, [count, loaded, onCount]);

  useEffect(() => {
    if (paused) return;
    if (!embedded && count < 2) return;
    if (embedded && count === 0) return;
    const t = window.setTimeout(() => {
      // داخل «آخر التحديثات»: بعد آخر خبر ننتقل إلى القسم التالي
      if (embedded && onCycleDone && safeIndex === count - 1) {
        onCycleDone();
        return;
      }
      setDir(1);
      setIndex(i => (i + 1) % count);
    }, rotateMs);
    return () => window.clearTimeout(t);
  }, [count, paused, safeIndex, tick, embedded, onCycleDone, rotateMs]);

  // عند انتهاء مدة الإيقاف بعد اللمس: إعادة التشغيل
  useEffect(() => {
    if (!touchPausedUntil) return;
    const wait = touchPausedUntil - Date.now();
    if (wait <= 0) return;
    const t = window.setTimeout(() => setTick(x => x + 1), wait + 20);
    return () => window.clearTimeout(t);
  }, [touchPausedUntil]);

  const pauseByTouch = useCallback(() => setTouchPausedUntil(Date.now() + RESUME_AFTER_TOUCH_MS), []);

  const go = useCallback((delta: number) => {
    if (!count) return;
    pauseByTouch();
    setDir(delta > 0 ? 1 : -1);
    setIndex(i => (((i + delta) % count) + count) % count);
  }, [count, pauseByTouch]);

  if (!loaded && !isAuthorized && !embedded) return null;
  if (count === 0 && !isAuthorized && hiddenFamilyCount === 0 && !embedded) return null;

  const meta = current ? TYPE_META[current.type] : null;

  return (
    <section
      dir="rtl"
      aria-label="آخر أخبار العائلة"
      aria-roledescription="carousel"
      className={embedded ? 'w-full overflow-hidden text-right' : 'max-w-2xl mx-auto w-full bg-white/95 border-2 border-amber-200 rounded-3xl shadow-sm overflow-hidden text-right'}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={() => setHovered(false)}
      onTouchStart={e => { pauseByTouch(); touchStartX.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={e => {
        const start = touchStartX.current;
        touchStartX.current = null;
        const end = e.changedTouches[0]?.clientX;
        if (start == null || end == null) return;
        const dx = end - start;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); // السحب لليسار = الخبر التالي (نفس اتجاه الحركة)
      }}
    >
      {/* شريط ملون رفيع حسب نوع الخبر */}
      <div className={`relative h-1.5 ${meta ? meta.bar : 'bg-amber-300'} transition-colors duration-500`}>
        {/* شريط يمتلئ خلال 25 ثانية ليعرف الزائر متى يأتي الخبر التالي */}
        {(count > 1 || (embedded && count > 0)) && !paused && !reducedMotion && (
          <div
            key={`${safeIndex}-${tick}`}
            className="absolute inset-y-0 right-0 bg-emerald-900/40"
            style={{ animation: `newsProgress ${rotateMs}ms linear forwards` }}
          />
        )}
      </div>

      <div className="flex items-center gap-2 px-4 pt-3">
        {embedded ? (
          <span className="flex-1" />
        ) : (
          <>
            <Newspaper className="w-5 h-5 text-emerald-800 flex-shrink-0" />
            <h2 className="flex-1 min-w-0 text-base sm:text-lg font-extrabold text-emerald-900 font-['Alexandria']">آخر الأخبار</h2>
          </>
        )}
        {(count > 1 || (embedded && count > 0)) && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="min-h-[44px] px-3 rounded-2xl text-sm font-bold text-emerald-800 hover:bg-emerald-50 flex-shrink-0"
          >
            كل الأخبار ({count})
          </button>
        )}
        {isAuthorized && (
          <button
            type="button"
            onClick={() => setShowAdmin(true)}
            className="min-h-[44px] px-3 rounded-2xl text-sm font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 flex items-center gap-1 flex-shrink-0"
          >
            <Pencil className="w-4 h-4" /> إدارة
          </button>
        )}
      </div>

      <div className="px-4 pt-2 pb-3 overflow-hidden">
        {current ? (
          <div
            key={current.id}
            style={reducedMotion ? undefined : { animation: `${dir === 1 ? 'newsSlideFromRight' : 'newsSlideFromLeft'} .6s cubic-bezier(.22,.8,.3,1)` }}
            aria-live={paused ? 'polite' : 'off'}
            aria-atomic="true"
          >
            <NewsBody item={current} clamp />
          </div>
        ) : (
          <div className="py-3 text-base text-slate-500">
            {isAuthorized ? 'لا توجد أخبار بعد. اضغط «إدارة» لإضافة أول خبر.' : embedded ? 'لا توجد أخبار حالياً.' : null}
          </div>
        )}

        {hiddenFamilyCount > 0 && onRequestUnlock && (
          <button
            type="button"
            onClick={onRequestUnlock}
            className="mt-2 min-h-[44px] w-full flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-sm font-bold"
          >
            <Lock className="w-4 h-4" />
            {hiddenFamilyCount === 1 ? 'خبر خاص بأفراد العائلة' : `${hiddenFamilyCount} أخبار خاصة بأفراد العائلة`} — أدخل رمز العائلة
          </button>
        )}
      </div>

      {count > 1 && (
        <div className="flex items-center justify-between gap-2 px-3 pb-3">
          <button
            type="button"
            onClick={() => go(-1)}
            className="w-12 h-12 rounded-2xl border-2 border-emerald-100 bg-white hover:bg-emerald-50 text-emerald-800 flex items-center justify-center flex-shrink-0"
            aria-label="الخبر السابق"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          <div className="flex items-center justify-center flex-wrap gap-0 min-w-0">
            {visible.map((item, i) => (
              <button
                key={item.id}
                type="button"
                onClick={() => { pauseByTouch(); setIndex(i); }}
                className="w-7 h-11 flex items-center justify-center"
                aria-label={`الخبر ${i + 1} من ${count}`}
                aria-current={i === safeIndex}
              >
                <span className={`block rounded-full transition-all ${i === safeIndex ? 'w-5 h-2.5 bg-emerald-700' : 'w-2.5 h-2.5 bg-slate-300'}`} />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => go(1)}
            className="w-12 h-12 rounded-2xl border-2 border-emerald-100 bg-white hover:bg-emerald-50 text-emerald-800 flex items-center justify-center flex-shrink-0"
            aria-label="الخبر التالي"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        </div>
      )}

      <style>{`@keyframes newsSlideFromRight{from{opacity:0;transform:translateX(60%)}to{opacity:1;transform:none}}@keyframes newsSlideFromLeft{from{opacity:0;transform:translateX(-60%)}to{opacity:1;transform:none}}@keyframes newsProgress{from{width:0}to{width:100%}}`}</style>

      {showAll && (
        <Sheet title="كل الأخبار" onClose={() => setShowAll(false)}>
          <div className="space-y-3">
            {visible.map(item => (
              <div key={item.id} className="p-4 rounded-3xl border border-slate-200 bg-white">
                <NewsBody item={item} large />
              </div>
            ))}
          </div>
        </Sheet>
      )}

      {showAdmin && isAuthorized && <NewsAdmin items={allItems} onClose={() => setShowAdmin(false)} />}
    </section>
  );
};

export default FamilyNewsCard;
