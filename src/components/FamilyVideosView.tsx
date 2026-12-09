import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Clapperboard,
  Play,
  Plus,
  Search,
  X,
  Edit3,
  Trash2,
  ExternalLink,
  Lock,
  Calendar,
  Tag,
  AlertCircle,
  Users,
  UserPlus,
} from 'lucide-react';
import { FamilyVideo, FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { extractYouTubeId, VIDEO_PEOPLE_MAX } from '../firebase/videosService';
import { searchFamilyMembers, getQuadLineageName } from '../data/treeManager';

export interface FamilyVideosViewProps {
  videos: FamilyVideo[];
  isAuthorized: boolean;
  isFamilyMember: boolean;
  onSave: (v: FamilyVideo) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenAuthModal: () => void;
  onShowToast: (msg: string, type?: any) => void;
  onBack: () => void;
  /** شجرة العائلة: لربط المقطع بالأشخاص الذين يظهرون فيه */
  registry?: FamilyTreeProcessed;
  isPrivacyRestricted?: boolean;
  /** فتح بطاقة الشخص في الشجرة */
  onSelectPerson?: (personKey: string) => void;
}

const VIDEO_CATEGORIES = ['مناسبات', 'لقاءات', 'وثائقي', 'تراث', 'أخرى'] as const;
const FILTER_CATEGORIES = ['الكل', ...VIDEO_CATEGORIES] as const;
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

function normalizeArabicSearch(text: string): string {
  return String(text || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim();
}

export const FamilyVideosView: React.FC<FamilyVideosViewProps> = ({
  videos,
  isAuthorized,
  isFamilyMember,
  onSave,
  onDelete,
  onOpenAuthModal,
  onBack,
  registry,
  isPrivacyRestricted = false,
  onSelectPerson,
}) => {
  // Search & category filter state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('الكل');

  // Player modal state
  const [activeVideo, setActiveVideo] = useState<FamilyVideo | null>(null);

  // Add/Edit modal state (Admin)
  const [isFormModalOpen, setIsFormModalOpen] = useState<boolean>(false);
  const [editingVideo, setEditingVideo] = useState<FamilyVideo | null>(null);
  const [formUrl, setFormUrl] = useState<string>('');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formCategory, setFormCategory] = useState<string>('مناسبات');
  const [formYear, setFormYear] = useState<string>('');
  const [formVisibility, setFormVisibility] = useState<'public' | 'family'>('public');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [formPeople, setFormPeople] = useState<string[]>([]);
  const [peopleQuery, setPeopleQuery] = useState<string>('');

  // اسم مختصر للشخص: الاسم + اسم الأب
  const personShortName = (key: string): string | null => {
    const p = registry?.people.get(key);
    if (!p) return null;
    const parent = p.parentKey ? registry?.people.get(p.parentKey) : undefined;
    return parent ? `${p.name} ${p.gender === 'f' ? 'بنت' : 'بن'} ${parent.name}` : p.name;
  };

  // الأشخاص المرتبطون بمقطع (مع إخفاء النساء عن الزائر حسب إعداد الخصوصية)
  const linkedPeopleOf = (video: FamilyVideo): { key: string; name: string }[] => {
    if (!registry || !Array.isArray(video.people)) return [];
    const out: { key: string; name: string }[] = [];
    for (const key of video.people) {
      const p = registry.people.get(key);
      if (!p) continue;
      if (isPrivacyRestricted && p.gender === 'f') continue;
      const name = personShortName(key);
      if (name) out.push({ key, name });
    }
    return out;
  };

  const peopleResults = useMemo<ProcessedPerson[]>(() => {
    if (!registry || !peopleQuery.trim()) return [];
    return searchFamilyMembers(peopleQuery, registry.people, 8).filter((p) => !formPeople.includes(p.key));
  }, [registry, peopleQuery, formPeople]);

  const addFormPerson = (key: string) => {
    setFormPeople((prev) => (prev.includes(key) || prev.length >= VIDEO_PEOPLE_MAX ? prev : [...prev, key]));
    setPeopleQuery('');
  };
  const removeFormPerson = (key: string) => setFormPeople((prev) => prev.filter((k) => k !== key));

  const goToPerson = (key: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setActiveVideo(null);
    onSelectPerson?.(key);
  };

  // Close player modal on Escape
  useEffect(() => {
    if (!activeVideo) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveVideo(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeVideo]);

  // Visible videos according to role/privacy and valid YouTube ID
  const accessibleVideos = useMemo(() => {
    return (videos || []).filter((v) => {
      if (!v || !YOUTUBE_ID_REGEX.test(v.youtubeId)) return false;
      if (v.visibility === 'family' && !isFamilyMember && !isAuthorized) {
        return false;
      }
      return true;
    });
  }, [videos, isFamilyMember, isAuthorized]);

  // Filtered videos by search query and category
  const filteredVideos = useMemo(() => {
    const normQuery = normalizeArabicSearch(searchQuery);
    return accessibleVideos.filter((v) => {
      if (selectedCategory !== 'الكل') {
        const vCat = v.category || 'مناسبات';
        if (vCat !== selectedCategory) return false;
      }
      if (normQuery) {
        const normTitle = normalizeArabicSearch(v.title || '');
        const normDesc = normalizeArabicSearch(v.description || '');
        const normPeople = normalizeArabicSearch(linkedPeopleOf(v).map((p) => p.name).join(' '));
        if (!normTitle.includes(normQuery) && !normDesc.includes(normQuery) && !normPeople.includes(normQuery)) {
          return false;
        }
      }
      return true;
    });
  }, [accessibleVideos, selectedCategory, searchQuery, registry, isPrivacyRestricted]);

  // Extracted YouTube ID from form input
  const parsedFormYoutubeId = useMemo(() => {
    const extracted = extractYouTubeId(formUrl);
    return extracted && YOUTUBE_ID_REGEX.test(extracted) ? extracted : null;
  }, [formUrl]);

  const isUrlInvalid = formUrl.trim().length > 0 && !parsedFormYoutubeId;
  const canSubmitForm = Boolean(parsedFormYoutubeId) && Boolean(formTitle.trim()) && !isSaving;

  const handleOpenAddModal = () => {
    if (!isAuthorized) {
      onOpenAuthModal();
      return;
    }
    setEditingVideo(null);
    setFormUrl('');
    setFormTitle('');
    setFormDescription('');
    setFormCategory('مناسبات');
    setFormYear('');
    setFormVisibility('public');
    setFormPeople([]);
    setPeopleQuery('');
    setIsSaving(false);
    setIsFormModalOpen(true);
  };

  const handleOpenEditModal = (video: FamilyVideo, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthorized) {
      onOpenAuthModal();
      return;
    }
    setEditingVideo(video);
    setFormUrl(`https://youtu.be/${video.youtubeId}`);
    setFormTitle(video.title || '');
    setFormDescription(video.description || '');
    setFormCategory(video.category || 'مناسبات');
    setFormYear(typeof video.year === 'number' && !isNaN(video.year) ? String(video.year) : '');
    setFormVisibility(video.visibility === 'family' ? 'family' : 'public');
    setFormPeople(Array.isArray(video.people) ? video.people.filter((k) => registry?.people.has(k) ?? true) : []);
    setPeopleQuery('');
    setIsSaving(false);
    setIsFormModalOpen(true);
  };

  const handleDeleteClick = async (video: FamilyVideo, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthorized) {
      onOpenAuthModal();
      return;
    }
    const confirmed = window.confirm(`هل أنت متأكد من حذف الفيديو «${video.title}»؟`);
    if (!confirmed) return;
    await onDelete(video.id);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitForm || !parsedFormYoutubeId) return;

    const now = Date.now();
    const parsedYearNum = formYear.trim() ? parseInt(formYear.trim(), 10) : null;
    const cleanYear = parsedYearNum !== null && !isNaN(parsedYearNum) ? parsedYearNum : null;

    const payload: FamilyVideo = {
      id: editingVideo ? editingVideo.id : `vid_${now}`,
      youtubeId: parsedFormYoutubeId,
      title: formTitle.trim(),
      description: formDescription.trim() || '',
      category: formCategory || 'مناسبات',
      year: cleanYear,
      visibility: formVisibility,
      people: formPeople,
      createdAt: editingVideo ? editingVideo.createdAt : now,
      updatedAt: now,
    };

    setIsSaving(true);
    try {
      await onSave(payload);
      setIsFormModalOpen(false);
      setEditingVideo(null);
    } finally {
      setIsSaving(false);
    }
  };

  const validActiveYoutubeId =
    activeVideo && YOUTUBE_ID_REGEX.test(activeVideo.youtubeId) ? activeVideo.youtubeId : null;

  return (
    <div
      dir="rtl"
      className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 font-['Readex_Pro',sans-serif] overflow-x-clip"
    >
      {/* 1) زر الرجوع */}
      <div className="sticky top-2 z-30 pointer-events-none">
        <button
          type="button"
          onClick={onBack}
          className="pointer-events-auto min-h-[44px] px-4 py-2 bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold rounded-2xl text-xs sm:text-sm inline-flex items-center justify-center transition-colors cursor-pointer shadow-lg shadow-emerald-900/10"
        >
          → الرجوع إلى أعلام العائلة
        </button>
      </div>

      {/* 1) ترويسة الصفحة الفاخرة */}
      <div className="relative bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 rounded-3xl p-6 sm:p-10 text-center overflow-hidden shadow-xl border border-emerald-950/50">
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        ></div>
        <div className="relative z-10 max-w-2xl mx-auto flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 p-0.5 shadow-md mb-4">
            <div className="w-full h-full bg-emerald-900 rounded-[14px] flex items-center justify-center">
              <Clapperboard className="w-6 h-6 text-amber-300" />
            </div>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold font-['Alexandria'] text-white tracking-tight">
            مرئيات العائلة
          </h2>
          <div className="w-24 h-1 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto mt-4 rounded-full"></div>
          <p className="mt-4 text-emerald-100/90 text-sm sm:text-base max-w-lg mx-auto font-medium leading-relaxed">
            مقاطع موثّقة من مناسبات العائلة ولقاءاتها وتراثها
          </p>

          {isAuthorized && (
            <div className="mt-6">
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="min-h-[44px] px-5 py-2.5 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 font-bold rounded-2xl text-xs sm:text-sm shadow-lg inline-flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95"
              >
                <span>＋ إضافة فيديو</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 3) البحث والتصنيف */}
      <div className="bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4">
        {/* حقل البحث */}
        <div className="relative">
          <Search className="w-4 h-4 absolute right-3.5 top-3.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث في عنوان الفيديو أو وصفه..."
            className="w-full min-h-[44px] pr-10 pl-10 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute left-1.5 top-1 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
              aria-label="مسح البحث"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* أزرار التصنيف داخل حاوية overflow-x-auto خاصة بها فقط */}
        <div className="w-full overflow-x-auto pb-1 scrollbar-none">
          <div className="inline-flex items-center gap-2 min-w-max">
            {FILTER_CATEGORIES.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-emerald-900 text-white shadow-sm border border-amber-400/40'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4) الشبكة أو الحالة الفارغة */}
      {filteredVideos.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-3xl p-8 sm:p-12 text-center shadow-sm flex flex-col items-center justify-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <Clapperboard className="w-8 h-8 text-emerald-800" />
          </div>
          <h3 className="text-lg sm:text-xl font-bold font-['Alexandria'] text-slate-800">
            لا توجد مرئيات بعد
          </h3>
          {searchQuery || selectedCategory !== 'الكل' ? (
            <p className="text-xs sm:text-sm text-slate-500 max-w-md">
              لم يتم العثور على مقاطع تطابق البحث أو التصنيف المحدد.
            </p>
          ) : (
            <p className="text-xs sm:text-sm text-slate-500 max-w-md">
              ستُضاف مقاطع الفيديو الخاصة بمناسبات العائلة ولقاءاتها هنا قريباً.
            </p>
          )}
          {isAuthorized && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="min-h-[44px] px-5 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white font-bold rounded-2xl text-xs sm:text-sm shadow-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-amber-300" />
              <span>＋ إضافة فيديو</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredVideos.map((video) => {
            const thumbUrl = `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`;
            return (
              <div
                key={video.id}
                onClick={() => {
                  if (YOUTUBE_ID_REGEX.test(video.youtubeId)) {
                    setActiveVideo(video);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (YOUTUBE_ID_REGEX.test(video.youtubeId)) {
                      setActiveVideo(video);
                    }
                  }
                }}
                className="group bg-white border border-slate-200/90 rounded-3xl overflow-hidden shadow-sm hover:shadow-lg hover:border-emerald-600/60 transition-all duration-300 flex flex-col justify-between cursor-pointer text-right"
              >
                <div>
                  {/* الصورة المصغّرة مع زر التشغيل الذهبي */}
                  <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                    <img
                      src={thumbUrl}
                      alt={video.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent flex items-center justify-center">
                      <div className="w-14 h-14 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-xl flex items-center justify-center group-hover:scale-110 transition-transform duration-300 ring-4 ring-white/25">
                        <Play className="w-6 h-6 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>

                  {/* تفاصيل الفيديو */}
                  <div className="p-4 sm:p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {video.category && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-emerald-50 text-emerald-900 border border-emerald-200">
                          <Tag className="w-3 h-3 text-emerald-700" />
                          {video.category}
                        </span>
                      )}
                      {typeof video.year === 'number' && !isNaN(video.year) && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                          <Calendar className="w-3 h-3 text-amber-700" />
                          {video.year}
                        </span>
                      )}
                      {video.visibility === 'family' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-rose-50 text-rose-900 border border-rose-200">
                          🔒 خاص بالعائلة
                        </span>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-bold font-['Alexandria'] text-slate-900 leading-snug break-words">
                      {video.title}
                    </h3>

                    {video.description && (
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2 break-words">
                        {video.description}
                      </p>
                    )}

                    {(() => {
                      const linked = linkedPeopleOf(video);
                      if (linked.length === 0) return null;
                      const shown = linked.slice(0, 4);
                      return (
                        <div className="pt-1 flex flex-wrap items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                          {shown.map((p) => (
                            <button
                              key={p.key}
                              type="button"
                              onClick={(e) => goToPerson(p.key, e)}
                              title="افتح بطاقته في الشجرة"
                              className="min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-bold bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-200 hover:border-emerald-400 inline-flex items-center gap-1 transition-colors cursor-pointer max-w-full"
                            >
                              <span className="truncate">{p.name}</span>
                              <span aria-hidden="true">🌳</span>
                            </button>
                          ))}
                          {linked.length > shown.length && (
                            <span className="text-[11px] font-bold text-slate-500">+{linked.length - shown.length}</span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* أزرار المشرف (تعديل / حذف) */}
                {isAuthorized && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="px-4 sm:px-5 pb-4 pt-2 border-t border-slate-100 flex items-center justify-end gap-2"
                  >
                    <button
                      type="button"
                      onClick={(e) => handleOpenEditModal(video, e)}
                      className="min-h-[44px] px-3.5 py-2 bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-900 border border-slate-200 hover:border-emerald-300 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteClick(video, e)}
                      className="min-h-[44px] px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 5) نافذة المشغّل (Modal) */}
      {activeVideo && validActiveYoutubeId && createPortal(
        <div
          onClick={() => setActiveVideo(null)}
          className="fixed inset-0 z-[100000] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-slate-900 border border-emerald-800/60 rounded-3xl overflow-hidden shadow-2xl my-auto max-h-[90vh] overflow-y-auto"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            {/* شريط علوي مع زر الإغلاق */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900 border-b border-emerald-800/50">
              <div className="flex items-center gap-2 min-w-0">
                <Clapperboard className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold font-['Alexandria'] text-white truncate">
                  {activeVideo.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="إغلاق المشغل"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* مشغّل يوتيوب */}
            <div className="aspect-video w-full bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${validActiveYoutubeId}?autoplay=1&rel=0&playsinline=1&modestbranding=1`}
                title={activeVideo.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>

            {/* العنوان والوصف وأزرار التحكم */}
            <div className="p-5 sm:p-6 bg-white text-right space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {activeVideo.category && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-900 border border-emerald-200">
                      <Tag className="w-3.5 h-3.5 text-emerald-700" />
                      {activeVideo.category}
                    </span>
                  )}
                  {typeof activeVideo.year === 'number' && !isNaN(activeVideo.year) && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
                      <Calendar className="w-3.5 h-3.5 text-amber-700" />
                      {activeVideo.year}
                    </span>
                  )}
                  {activeVideo.visibility === 'family' && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold bg-rose-50 text-rose-900 border border-rose-200">
                      🔒 خاص بالعائلة
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://www.youtube.com/watch?v=${validActiveYoutubeId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white font-bold rounded-2xl text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                  >
                    <ExternalLink className="w-4 h-4 text-amber-300" />
                    <span>فتح في يوتيوب</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setActiveVideo(null)}
                    className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-2xl text-xs sm:text-sm inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
              </div>

              <h4 className="text-lg sm:text-xl font-bold font-['Alexandria'] text-slate-900 break-words">
                {activeVideo.title}
              </h4>

              {activeVideo.description && (
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                  {activeVideo.description}
                </p>
              )}

              {linkedPeopleOf(activeVideo).length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-700" />
                    يظهر في المقطع — اضغط على الاسم لفتح بطاقته في الشجرة
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {linkedPeopleOf(activeVideo).map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={(e) => goToPerson(p.key, e)}
                        className="min-h-[44px] px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer max-w-full"
                      >
                        <span className="truncate">{p.name}</span>
                        <span aria-hidden="true">🌳</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 6) نافذة الإضافة/التعديل (للمشرف) */}
      {isFormModalOpen && isAuthorized && createPortal(
        <div
          onClick={() => !isSaving && setIsFormModalOpen(false)}
          className="fixed inset-0 z-[100000] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto my-auto"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            {/* رأس النافذة */}
            <div className="sticky top-0 z-10 bg-gradient-to-r from-emerald-900 via-emerald-800 to-slate-900 px-5 py-4 flex items-center justify-between rounded-t-3xl">
              <h3 className="text-base sm:text-lg font-bold font-['Alexandria'] text-white">
                {editingVideo ? 'تعديل الفيديو' : 'إضافة فيديو جديد'}
              </h3>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsFormModalOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* نموذج الإدخال */}
            <form onSubmit={handleFormSubmit} className="p-5 space-y-4 text-right">
              {/* رابط يوتيوب */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                  رابط يوتيوب <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://youtu.be/... أو https://www.youtube.com/watch?v=..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
                {isUrlInvalid && (
                  <p className="mt-1.5 text-xs font-bold text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>الرابط غير صالح</span>
                  </p>
                )}

                {parsedFormYoutubeId && (
                  <div className="mt-3 rounded-2xl overflow-hidden border border-emerald-200 bg-slate-900 aspect-video w-full">
                    <img
                      src={`https://i.ytimg.com/vi/${parsedFormYoutubeId}/hqdefault.jpg`}
                      alt="معاينة الصورة المصغّرة"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* العنوان */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                  العنوان <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="أدخل عنوان المقطع..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
              </div>

              {/* الوصف */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                  الوصف
                </label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="وصف مختصر للمناسبة أو المقطع..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
              </div>

              {/* التصنيف والسنة */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                    التصنيف
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  >
                    {VIDEO_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                    السنة (اختياري)
                  </label>
                  <input
                    type="number"
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    placeholder="مثال: 2024"
                    min="1900"
                    max={new Date().getFullYear() + 1}
                    className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  />
                </div>
              </div>

              {/* الأشخاص الذين يظهرون في المقطع (ربط بالشجرة) */}
              {registry && (
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                    من يظهر في المقطع؟ (اختياري — يمكن اختيار أكثر من شخص)
                  </label>

                  {formPeople.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {formPeople.map((key) => (
                        <span
                          key={key}
                          className="inline-flex items-center gap-1 pr-3 pl-1 py-1 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold max-w-full"
                        >
                          <span className="truncate">{personShortName(key) || key}</span>
                          <button
                            type="button"
                            onClick={() => removeFormPerson(key)}
                            className="min-w-[36px] min-h-[36px] rounded-xl hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer shrink-0"
                            aria-label={`إزالة ${personShortName(key) || ''}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {formPeople.length < VIDEO_PEOPLE_MAX ? (
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={peopleQuery}
                        onChange={(e) => setPeopleQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (peopleResults[0]) addFormPerson(peopleResults[0].key);
                          }
                        }}
                        placeholder="اكتب اسم الشخص للبحث في الشجرة..."
                        className="w-full min-h-[44px] pr-10 pl-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                      />
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-amber-700">وصلت للحد الأقصى ({VIDEO_PEOPLE_MAX} شخصاً).</p>
                  )}

                  {peopleQuery.trim() && (
                    <div className="mt-1.5 max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                      {peopleResults.length === 0 ? (
                        <p className="p-3 text-xs text-slate-500">لا توجد نتائج مطابقة</p>
                      ) : (
                        peopleResults.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            onClick={() => addFormPerson(p.key)}
                            className="w-full min-h-[48px] px-3 py-2 flex items-center gap-2.5 hover:bg-emerald-50 text-right cursor-pointer"
                          >
                            <UserPlus className="w-4 h-4 text-emerald-700 shrink-0" />
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs sm:text-sm font-bold text-slate-900 truncate">{p.name}</span>
                              <span className="block text-[11px] text-slate-500 truncate">
                                {getQuadLineageName(p.key, registry.people, 4)}
                              </span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* الظهور */}
              <div>
                <label className="block text-xs sm:text-sm font-bold text-slate-800 mb-1.5">
                  الظهور
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormVisibility('public')}
                    className={`min-h-[44px] px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold border transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      formVisibility === 'public'
                        ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    <span>عام للجميع</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormVisibility('family')}
                    className={`min-h-[44px] px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold border transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      formVisibility === 'family'
                        ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>خاص بأفراد العائلة</span>
                  </button>
                </div>
              </div>

              {/* أزرار الحفظ والإلغاء */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsFormModalOpen(false)}
                  className="min-h-[44px] px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={!canSubmitForm}
                  className="min-h-[44px] px-6 py-2 bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-2xl text-xs sm:text-sm shadow-sm transition-colors cursor-pointer"
                >
                  {isSaving ? 'جارٍ الحفظ...' : 'حفظ الفيديو'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
