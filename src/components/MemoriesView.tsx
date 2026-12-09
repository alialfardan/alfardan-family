import { createPortal } from 'react-dom';
/**
 * «الصور والذكريات»: معرض الصور التذكارية وصور المناسبات من أرشيف العائلة.
 * يقرأ الصور المحفوظة أصلاً (تصنيف «شخصيات وصور تذكارية» و«مناسبات وتجمعات العائلة»)،
 * والإضافة والتعديل والحذف تمر بالمسار نفسه (والمشرفون عبر الموافقة).
 */
import React, { useEffect, useMemo, useState } from 'react';
import PhotoWatermark from './PhotoWatermark';
import { usePinchZoom } from '../hooks/usePinchZoom';
import { Images, Plus, X, Pencil, Trash2, MapPin, CalendarDays, Users, ChevronRight, ChevronLeft } from 'lucide-react';
import type { ArchivalPhoto, FamilyTreeProcessed } from '../types/family';
import { isMemoryPhoto } from '../utils/memories';


const FILTERS: Array<{ key: 'all' | 'events' | 'portraits'; label: string }> = [
  { key: 'all', label: 'الكل' },
  { key: 'events', label: 'المناسبات والتجمعات' },
  { key: 'portraits', label: 'صور تذكارية' }
];

interface Props {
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

export const MemoriesView: React.FC<Props> = ({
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
  const [filter, setFilter] = useState<'all' | 'events' | 'portraits'>('all');
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const memories = useMemo(
    () => photos.filter(isMemoryPhoto).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [photos]
  );
  const shown = useMemo(() => (filter === 'all' ? memories : memories.filter((p) => p.category === filter)), [memories, filter]);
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

  const people = (p: ArchivalPhoto) =>
    (p.taggedPersonKeys || [])
      .map((k) => registry.people.get(k))
      .filter((x): x is NonNullable<typeof x> => !!x && !(isPrivacyRestricted && x.gender === 'f'));

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 font-['Readex_Pro',sans-serif]">
      <div className="sticky top-2 z-30 pointer-events-none">
        <button
          type="button"
          onClick={onBack}
          className="pointer-events-auto min-h-[44px] px-4 py-2 bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold rounded-2xl text-xs sm:text-sm inline-flex items-center justify-center transition-colors cursor-pointer shadow-lg shadow-emerald-900/10"
        >
          → الرجوع إلى أعلام العائلة
        </button>
      </div>

      <div className="relative bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 rounded-3xl p-6 sm:p-8 text-center overflow-hidden shadow-lg border border-emerald-950/50">
        <div
          className="absolute inset-0 opacity-10"
          style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '24px 24px' }}
        />
        <div className="relative z-10">
          <h2 className="text-2xl sm:text-3xl font-bold font-['Alexandria'] text-white">الصور والذكريات</h2>
          <div className="w-24 h-1 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto mt-3 rounded-full" />
          <p className="mt-3 text-emerald-100/90 text-sm max-w-lg mx-auto leading-relaxed">
            لحظات العائلة ومناسباتها وصورها التذكارية عبر الأجيال
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const n = f.key === 'all' ? memories.length : memories.filter((p) => p.category === f.key).length;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`min-h-[44px] px-3.5 rounded-2xl text-xs sm:text-sm font-bold border cursor-pointer transition-colors ${
                filter === f.key ? 'bg-emerald-800 text-white border-emerald-800' : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
              }`}
            >
              {f.label} <span className="opacity-70">({n})</span>
            </button>
          );
        })}
        {isAuthorized && (
          <button
            type="button"
            onClick={() => onAdd(filter === 'portraits' ? 'portraits' : 'events')}
            className="min-h-[44px] mr-auto flex items-center gap-1.5 px-4 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            إضافة صورة
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-10 text-center text-slate-500 text-sm flex flex-col items-center gap-3">
          <Images className="w-8 h-8 text-slate-400" />
          لا توجد صور بعد في هذا القسم
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {shown.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOpenIndex(i)}
              className="group text-right bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden cursor-pointer hover:shadow-md transition-shadow"
            >
              <div className="aspect-square bg-slate-100 overflow-hidden">
                <img src={p.url} alt={p.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
              </div>
              <div className="p-2.5">
                <p className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 leading-snug">{p.title}</p>
                {p.era && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{p.era}</p>}
              </div>
            </button>
          ))}
        </div>
      )}

      {open && createPortal(
        <div className="fixed inset-0 z-[100000] bg-slate-950 flex flex-col" dir="rtl" onClick={() => setOpenIndex(null)}>
          <div
            className="flex items-center justify-between gap-2 p-3"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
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
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}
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
