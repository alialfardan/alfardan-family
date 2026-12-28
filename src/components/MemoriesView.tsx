import { createPortal } from 'react-dom';
/**
 * «الصور والذكريات»: معرض الصور التذكارية وصور المناسبات من أرشيف العائلة.
 * يقرأ الصور المحفوظة أصلاً (تصنيف «شخصيات وصور تذكارية» و«مناسبات وتجمعات العائلة»)،
 * والإضافة والتعديل والحذف تمر بالمسار نفسه (والمشرفون عبر الموافقة).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { MemoryLayoutSwitch, MemoryPile, MIN_PILE, type MemoryLayout } from '../bits/MemoryPile';
import PhotoWatermark from './PhotoWatermark';
import { PageHeader, BackButton } from '../design-system';
import { usePinchZoom } from '../hooks/usePinchZoom';
import { CirclePlay, Search, Lock, Images, Plus, X, Pencil, Trash2, MapPin, CalendarDays, Users, ChevronRight, ChevronLeft } from '../icons';
import type { ArchivalPhoto, FamilyTreeProcessed } from '../types/family';
import { isMemoryPhoto, videoThumbnail } from '../utils/memories';


import { FamilyVideosView, VIDEO_CATEGORIES, normalizeArabicSearch, type GalleryActions, type FamilyVideosViewProps } from './FamilyVideosView';

const tabs = [['all', 'الكل'], ['photos', 'الصور'], ['videos', 'المرئيات']] as const;

interface Props {
  origin: 'home' | 'heritage';
  videos: FamilyVideosViewProps['videos'];
  isFamilyMember: boolean;
  onSaveVideo: FamilyVideosViewProps['onSave'];
  onDeleteVideo: FamilyVideosViewProps['onDelete'];
  onShowToast: FamilyVideosViewProps['onShowToast'];
  onOpenAuthModal: () => void;
  photos: ArchivalPhoto[];
  registry: FamilyTreeProcessed;
  isAuthorized: boolean;
  isPrivacyRestricted: boolean;
  onBack: () => void;
  onAdd: (category: 'events' | 'portraits') => void;
  onEdit: (photo: ArchivalPhoto) => void;
  onDelete: (id: string) => void;
  onSelectPerson: (key: string) => void;
}

export const MemoriesView: React.FC<Props> = (props) => (
  <FamilyVideosView
    videos={props.videos}
    isAuthorized={props.isAuthorized}
    isFamilyMember={props.isFamilyMember}
    onSave={props.onSaveVideo}
    onDelete={props.onDeleteVideo}
    onShowToast={props.onShowToast}
    onOpenAuthModal={props.onOpenAuthModal}
    registry={props.registry}
    isPrivacyRestricted={props.isPrivacyRestricted}
    onSelectPerson={props.onSelectPerson}
    onBack={props.onBack}
    renderGallery={(actions) => <Gallery {...props} actions={actions} />}
  />
);

const Gallery: React.FC<Props & { actions: GalleryActions }> = ({
  actions,
  origin,
  photos,
  registry,
  isAuthorized,
  isPrivacyRestricted,
  onBack,
  onAdd,
  onEdit,
  onDelete,
  onSelectPerson
}) => {
  const people = (p: ArchivalPhoto) =>
    (p.taggedPersonKeys || [])
      .map((k) => registry.people.get(k))
      .filter((x): x is NonNullable<typeof x> => !!x && !(isPrivacyRestricted && x.gender === 'f'));

  const [tab, setTab] = useState<typeof tabs[number][0]>('all');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const search = normalizeArabicSearch(query.trim());
  const matches = (fields: unknown[]) => normalizeArabicSearch(fields.join(' ')).includes(search);
  const memories = useMemo(
    () => photos.filter(isMemoryPhoto).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [photos]
  );
  const shown = tab === 'videos' ? [] : memories.filter(p =>
    (!category || p.category === category) &&
    (!search || matches([p.title, p.era, p.location, p.notes, ...people(p).map(x => x.name)]))
  );
  const clips = tab === 'photos' ? [] : actions.videos.filter(v =>
    (!category || (v.category || 'مناسبات') === category) &&
    (!search || matches([v.title, v.year, v.description, ...actions.linkedPeople(v).map(x => x.name)]))
  );
  // التقليب للتصفح الحر فقط: عند البحث أو التصفية أو المرئيات يبقى المعرض
  const [layout, setLayout] = useState<MemoryLayout>('grid');
  const canPile = tab !== 'videos' && !search && !category && shown.length >= MIN_PILE;
  const items = [
    ...shown.map((photo, index) => ({ photo, index, time: photo.createdAt || 0 })),
    ...clips.map(video => ({ video, time: video.createdAt || 0 }))
  ].sort((a, b) => b.time - a.time);
  const open = openIndex !== null ? shown[openIndex] : null;
  const zoom = usePinchZoom({
    resetKey: openIndex,
    onSwipeNext: () => setOpenIndex((i) => (i !== null && i < shown.length - 1 ? i + 1 : i)),
    onSwipePrev: () => setOpenIndex((i) => (i !== null && i > 0 ? i - 1 : i))
  });

  useEffect(() => {
    if (openIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenIndex(null);
      if (e.key === 'ArrowLeft') setOpenIndex((i) => (i === null ? i : Math.min(shown.length - 1, i + 1)));
      if (e.key === 'ArrowRight') setOpenIndex((i) => (i === null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openIndex, shown.length]);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="sticky top-2 z-30 pointer-events-none">
        <BackButton label={origin === 'home' ? 'الرجوع إلى الرئيسية' : 'الرجوع إلى أعلام العائلة'} onClick={onBack} />
      </div>
      <PageHeader icon={Images} title="ذكريات العائلة" subtitle="صور ومقابلات ومناسبات تجمع أجيال العائلة" />
      <div className="flex gap-2 flex-wrap">
        <label className="flex flex-1 min-w-[160px] items-center gap-2 px-3 rounded-2xl bg-white border border-slate-200 text-slate-700 focus-within:ring-2 ring-emerald-600">
          <Search size={17} />
          <input type="search" aria-label="بحث في الذكريات" placeholder="ابحث بالاسم أو العنوان أو السنة" value={query}
            onChange={e => setQuery(e.target.value)} className="min-w-0 w-full min-h-[44px] text-xs sm:text-sm bg-transparent outline-none" />
        </label>
        <select aria-label="تصفية حسب التصنيف" value={category} onChange={e => setCategory(e.target.value)}
          className="min-h-[44px] px-2 rounded-2xl border border-slate-200 bg-white text-slate-700 text-xs font-bold">
          <option value="">كل التصنيفات</option>
          {tab !== 'videos' && <optgroup label="الصور">
            <option value="events">المناسبات والتجمعات</option>
            <option value="portraits">صور تذكارية</option>
          </optgroup>}
          {tab !== 'photos' && <optgroup label="المرئيات">
            {VIDEO_CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </optgroup>}
        </select>
      </div>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white border border-slate-200">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setCategory(''); }}
            className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${tab === key ? 'bg-emerald-800 text-white' : 'text-slate-700 hover:bg-emerald-50'}`}>
            {label}
          </button>
        ))}
      </div>
      {isAuthorized && <div className="flex gap-2">
        {tab !== 'videos' && <button onClick={() => onAdd(category === 'portraits' ? 'portraits' : 'events')}
          className="min-h-[44px] flex items-center gap-1 px-3 rounded-2xl text-xs font-bold bg-emerald-800 text-white"><Plus size={16}/>إضافة صورة</button>}
        {tab !== 'photos' && <button onClick={actions.add}
          className="min-h-[44px] flex items-center gap-1 px-3 rounded-2xl text-xs font-bold bg-emerald-800 text-white"><Plus size={16}/>إضافة مرئية</button>}
      </div>}
      {!items.length && <p role="status" className="p-8 text-center text-slate-500 text-sm">
        {search || category ? 'لا توجد نتائج مطابقة' : 'لا توجد ذكريات في هذا القسم بعد'}
      </p>}
      {canPile && <MemoryLayoutSwitch value={layout} onChange={setLayout} />}
      {canPile && layout === 'pile' ? <MemoryPile photos={shown} /> : <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {items.map(item => {
          const video = 'video' in item ? item.video : null;
          const media = 'photo' in item ? item.photo : item.video;
          return (
            <article key={(video ? 'v' : 'p') + media.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md">
              <button type="button" onClick={() => 'video' in item ? actions.play(item.video) : setOpenIndex(item.index)}
                aria-label={(video ? 'تشغيل ' : 'عرض ') + media.title} className="block w-full text-right cursor-pointer">
                <div className="relative aspect-[4/3] bg-slate-100">
                  <img src={'video' in item ? videoThumbnail(item.video) : item.photo.url} alt="" loading="lazy" className="w-full h-full object-cover" />
                  {video && <CirclePlay aria-hidden className="absolute inset-0 m-auto w-11 h-11 rounded-full text-amber-300 bg-black/60" />}
                  {video?.visibility === 'family' && <span className="absolute top-2 right-2 rounded-full bg-black/70 text-white p-1.5"><Lock size={14} aria-label="للعائلة"/></span>}
                </div>
                <div className="p-2.5">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2">{media.title}</p>
                  <p className="text-[11px] text-slate-500 mt-1 truncate">{'video' in item ? item.video.year : item.photo.era}</p>
                </div>
              </button>
              {video && isAuthorized && <div className="flex justify-end">
                <button aria-label="تعديل المرئية" className="p-3.5 text-emerald-800" onClick={e => actions.edit(video, e)}><Pencil size={16}/></button>
                <button aria-label="حذف المرئية" className="p-3.5 text-red-600" onClick={e => actions.remove(video, e)}><Trash2 size={16}/></button>
              </div>}
            </article>
          );
        })}
      </div>}

      {open && createPortal(
        <div className="hds-overlay fixed inset-0 sa-x z-[100000] bg-slate-950 flex flex-col" dir="rtl" onClick={() => setOpenIndex(null)}>
          <div
            className="flex items-center justify-between gap-2 p-3"
            style={{ paddingTop: 'calc(var(--sat) + 12px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpenIndex(null)}
              aria-label="إغلاق"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-white/70 text-xs">
              {openIndex! + 1} / {shown.length}
            </span>
            {isAuthorized ? (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpenIndex(null);
                    onEdit(open);
                  }}
                  aria-label="تعديل"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`حذف «${open.title}» من الصور والذكريات؟`)) {
                      setOpenIndex(null);
                      onDelete(open.id);
                    }
                  }}
                  aria-label="حذف"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-white/10 hover:bg-rose-600 text-white cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <span className="w-[44px]" />
            )}
          </div>

          <div className="relative flex-1 min-h-0 overflow-hidden px-2" onClick={(e) => e.stopPropagation()}>
            <div className="relative w-full h-full flex items-center justify-center select-none" style={zoom.style} {...zoom.bind}>
              <img src={open.url} alt={open.title} draggable={false} className="max-w-full max-h-full object-contain rounded-2xl pointer-events-none" />
              <PhotoWatermark />
            </div>
            {zoom.zoomed && (
              <button
                type="button"
                onClick={zoom.reset}
                className="absolute bottom-2 left-1/2 -translate-x-1/2 min-h-[44px] px-4 rounded-full bg-black/55 text-white text-xs font-bold cursor-pointer z-10"
              >
                إرجاع الحجم
              </button>
            )}
            {openIndex! > 0 && (
              <button
                type="button"
                aria-label="السابقة"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenIndex(openIndex! - 1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-black/40 text-white cursor-pointer"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
            {openIndex! < shown.length - 1 && (
              <button
                type="button"
                aria-label="التالية"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenIndex(openIndex! + 1);
                }}
                className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-black/40 text-white cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}
          </div>

          <div
            className="bg-white rounded-t-3xl p-4 space-y-2 max-h-[40vh] overflow-y-auto"
            style={{ paddingBottom: 'calc(var(--sab) + 16px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold font-['Alexandria'] text-slate-900">{open.title}</h3>
            {(open.era || open.location) && (
              <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                {open.era && (
                  <span className="flex items-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5 text-amber-600" /> {open.era}
                  </span>
                )}
                {open.location && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-600" /> {open.location}
                  </span>
                )}
              </div>
            )}
            {open.notes && <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{open.notes}</p>}
            {people(open).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <Users className="w-4 h-4 text-emerald-700" />
                {people(open).map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    onClick={() => {
                      setOpenIndex(null);
                      onSelectPerson(x.key);
                    }}
                    className="min-h-[44px] px-3 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold cursor-pointer hover:bg-emerald-100"
                  >
                    {x.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default MemoriesView;
