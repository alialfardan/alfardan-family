import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FamilyTreeProcessed, ProcessedPerson, SpouseInfo, MotherInfo, ArchivalPhoto } from '../types/family';
import { BRANCH_COLORS, getArabicInitial, getLineageChain, formatLineageString, normalizeArabic, getQuadLineageName, searchFamilyMembers, HISTORICAL_ROOTS_LINE, hasHistoricalRootsSubtitle, getFatherName } from '../data/treeManager';
import { MemberAvatar } from './MemberAvatar';
import { PersonDetailDrawer } from './PersonDetailDrawer';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ArrowUp,
  User,
  Users,
  Search,
  Plus,
  Award,
  Sparkles,
  Calendar,
  Home,
  Copy,
  Check,
  Edit3,
  FileText,
  Share2,
  Compass,
  X,
  Phone,
  MessageCircle,
  Mail,
  Trash2,
  Lock,
  Unlock
} from 'lucide-react';
import { KinshipFinder } from './KinshipFinder';
import { SmartVoiceAdvisor } from './SmartVoiceAdvisor';
import { FamilyNewsCard } from './FamilyNewsCard';
import { FamilyInstagramCard } from './FamilyInstagramCard';
import { InstallAppButton } from './InstallAppButton';
import { TermsOfUseModal } from './TermsOfUseModal';

interface FamilyExplorerViewProps {
  registry: FamilyTreeProcessed;
  currentPersonKey: string;
  onNavigateToPerson: (key: string) => void;
  onOpenAddModal: (parentKey: string) => void;
  onOpenEditModal: (personKey: string) => void;
  onDeletePerson?: (personKey: string) => void;
  onOpenCertificate: (personKey: string) => void;
  onSwitchToFullTree: (key?: string) => void;
  onOpenSearchResults?: (query: string) => void;
  onSelectPerson?: (key: string) => void;
  isAuthorized?: boolean;
  isPrivacyRestricted?: boolean;
  privacyModeEnabled?: boolean;
  isFamilyMember?: boolean;
  onUnlockFamilyMode?: () => void;
  onLockFamilyMode?: () => void;
  onOpenContact?: () => void;
  onUpdateNote?: (personKey: string, note: string) => void;
  onChangePhoto?: (personKey: string) => void;
  onSaveSpouse?: (personKey: string, spouse: SpouseInfo) => void;
  onDeleteSpouse?: (personKey: string, spouseId: string) => void;
  onSaveMother?: (personKey: string, mother: MotherInfo) => void;
  onDeleteMother?: (personKey: string) => void;
  onUpdateDeathStatus?: (personKey: string, isDeceased: boolean, deathYear: number | null) => void;
  onUpdateBirthDate?: (personKey: string, birthDate: string | null, year: number | null) => void;
  archivalPhotos?: ArchivalPhoto[];
  onOpenGraves?: (personKey: string) => void;
}

const PROTECTED_TRUNK_KEYS = new Set(['ot0', 'ot1', 'ot2', 'am_mvzm8u6pyafp', 'ot3', 'oF']);

export const FamilyExplorerView: React.FC<FamilyExplorerViewProps> = ({
  registry,
  currentPersonKey,
  onNavigateToPerson,
  onOpenAddModal,
  onOpenEditModal,
  onDeletePerson,
  onOpenCertificate,
  onSwitchToFullTree,
  onOpenSearchResults,
  onSelectPerson,
  isAuthorized = false,
  isPrivacyRestricted = false,
  privacyModeEnabled = true,
  isFamilyMember = false,
  onUnlockFamilyMode,
  onLockFamilyMode,
  onOpenContact,
  onUpdateNote,
  onChangePhoto,
  onSaveSpouse,
  onDeleteSpouse,
  onSaveMother,
  onDeleteMother,
  onUpdateDeathStatus,
  onUpdateBirthDate,
  archivalPhotos = [],
  onOpenGraves,
}) => {
  // Navigation mode: 'home' or 'person'
  const [isHome, setIsHome] = useState<boolean>(() => currentPersonKey === 'home');
  const [copied, setCopied] = useState(false);
  // Full Member Card Modal State («🪪 البطاقة الشاملة»)
  const [fullCardPersonKey, setFullCardPersonKey] = useState<string | null>(null);
  // Hero Search State
  const [heroSearchQuery, setHeroSearchQuery] = useState('');
  const [isHeroSearchOpen, setIsHeroSearchOpen] = useState(false);
  const heroSearchRef = useRef<HTMLDivElement>(null);

  // Family Password Modal State
  const [isFamilyPassModalOpen, setIsFamilyPassModalOpen] = useState(false);
  const [familyPassInput, setFamilyPassInput] = useState('');
  const [familyPassError, setFamilyPassError] = useState('');
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);

  const handleFamilyPassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (familyPassInput.trim().toLowerCase() === 'alfardan2026') {
      setFamilyPassError('');
      setFamilyPassInput('');
      setIsFamilyPassModalOpen(false);
      onUnlockFamilyMode?.();
    } else {
      setFamilyPassError('كلمة المرور غير صحيحة، يرجى التأكد من كلمة مرور العائلة');
    }
  };

  // Close search dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (heroSearchRef.current && !heroSearchRef.current.contains(event.target as Node)) {
        setIsHeroSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const heroSearchResults = useMemo(() => {
    const q = heroSearchQuery.trim();
    if (!q) return [];
    return searchFamilyMembers(q, registry.people, 20, { excludeFemales: isPrivacyRestricted });
  }, [heroSearchQuery, registry.people, isPrivacyRestricted]);

  // Active person
  const personKeyToUse = currentPersonKey === 'home' ? registry.fardanKey : currentPersonKey;
  const currentPerson = registry.people.get(personKeyToUse) || registry.people.get(registry.fardanKey)!;

  // Scroll to Top state & helper
  const [showScrollTop, setShowScrollTop] = useState(false);
  // Home tools (voice advisor / kinship finder) open as a separate full-screen page
  const [homeTool, setHomeTool] = useState<'advisor' | 'kinship' | null>(null);
  const homeToolHistoryRef = useRef<boolean>(false);
  const openHomeTool = (tool: 'advisor' | 'kinship') => {
    setHomeTool(tool);
    // Let the phone's Back button close the tool page instead of leaving the site
    try {
      window.history.pushState({ alfardanHomeTool: tool }, '');
      homeToolHistoryRef.current = true;
    } catch (_) {}
  };
  const closeHomeTool = () => {
    if (homeToolHistoryRef.current) {
      homeToolHistoryRef.current = false;
      try {
        window.history.back(); // popstate below hides the page
        return;
      } catch (_) {}
    }
    setHomeTool(null);
  };
  useEffect(() => {
    const onPop = () => {
      homeToolHistoryRef.current = false;
      setHomeTool(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (!homeTool) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeHomeTool();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [homeTool]);

  useEffect(() => {
    const container = document.getElementById('home-scroll-view');
    if (!container) return;

    const handleScroll = () => {
      if (container.scrollTop > 260) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    const container = document.getElementById('home-scroll-view');
    if (container) {
      container.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (currentPersonKey === 'home') {
      setIsHome(true);
      scrollToTop();
    }
  }, [currentPersonKey]);

  // When clicking on grandfather / person:
  const handleOpenPerson = (key: string) => {
    setIsHome(false);
    onNavigateToPerson(key);
    scrollToTop();
  };

  const handleGoHome = () => {
    setIsHome(true);
    scrollToTop();
  };

  // Lineage Breadcrumb for current person
  const lineageChain = useMemo(() => {
    if (!currentPerson) return [];
    return getLineageChain(currentPerson.key, registry.people).reverse();
  }, [currentPerson, registry]);

  // Current person's children
  const children = useMemo(() => {
    if (!currentPerson) return [];
    return currentPerson.childrenKeys
      .map(k => registry.people.get(k))
      .filter((c): c is ProcessedPerson => !!c && !c.deleted);
  }, [currentPerson, registry]);

  const sons = useMemo(() => children.filter(c => c.gender === 'm'), [children]);
  const daughters = useMemo(() => children.filter(c => c.gender === 'f'), [children]);

  // Parent of current person for the "Back" button
  const parent = currentPerson?.parentKey ? registry.people.get(currentPerson.parentKey) : null;

  const branchInfo = currentPerson ? (BRANCH_COLORS[currentPerson.branch] || BRANCH_COLORS.b0) : BRANCH_COLORS.b0;

  const handleCopyLineage = () => {
    if (!currentPerson) return;
    const text = formatLineageString(currentPerson.key, registry.people);
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Reusable Family Password Modal (Responsive & Mobile Keyboard Friendly)
  const renderFamilyPasswordModal = () => {
    if (!isFamilyPassModalOpen || !privacyModeEnabled) return null;
    return (
      <div
        className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4 pb-24 sm:pb-4 animate-in fade-in font-['Readex_Pro',sans-serif]"
        onClick={() => setIsFamilyPassModalOpen(false)}
      >
        <div
          className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-7 shadow-2xl border-2 border-amber-200/80 space-y-5 relative text-right my-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setIsFamilyPassModalOpen(false)}
            className="absolute top-4 left-4 p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>

          {isFamilyMember ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3.5">
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-emerald-100 border-2 border-emerald-300 text-emerald-800 flex items-center justify-center flex-shrink-0 shadow-sm">
                  <Unlock className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-700" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold font-['Alexandria'] text-slate-900">
                    أنا من العائلة 🔓 - وضع العائلة مفعل
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                    جميع بيانات الشجرة وأسماء البنات والأمهات والزوجات والمصاهرات ظاهرة بالكامل على هذا الجهاز.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFamilyPassModalOpen(false)}
                  className="py-3 px-5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-sm font-bold transition-colors cursor-pointer"
                >
                  البقاء في وضع العائلة
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsFamilyPassModalOpen(false);
                    onLockFamilyMode?.();
                  }}
                  className="py-3.5 px-6 bg-rose-600 hover:bg-rose-700 active:scale-98 text-white rounded-2xl text-sm font-extrabold shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  <span>قفل وعودة لوضع الزوار</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleFamilyPassSubmit} className="space-y-5">
              <div className="flex items-center gap-3.5">
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-amber-100 to-amber-200 border-2 border-amber-300 text-amber-900 flex items-center justify-center flex-shrink-0 shadow-sm">
                  <Lock className="w-6 h-6 sm:w-7 sm:h-7 text-amber-800" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold font-['Alexandria'] text-slate-900">
                    بوابة «أنا من العائلة 🔒»
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                    أدخل الرمز السري الخاص بأفراد العائلة لفتح العرض الكامل للشجرة (أسماء البنات والأمهات والزوجات والمصاهرات).
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs sm:text-sm font-bold text-slate-800">
                  الرمز السري للعائلة:
                </label>
                <input
                  type="password"
                  value={familyPassInput}
                  onChange={(e) => {
                    setFamilyPassInput(e.target.value);
                    if (familyPassError) setFamilyPassError('');
                  }}
                  placeholder="أدخل الرمز السري هنا..."
                  className="w-full px-4 py-3.5 bg-slate-50 focus:bg-white border-2 border-slate-300 focus:border-amber-600 rounded-2xl text-base font-bold text-center text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-4 focus:ring-amber-500/20 transition-all"
                  autoFocus
                />
                {familyPassError && (
                  <p className="text-xs sm:text-sm font-bold text-rose-600 pt-1 text-center">
                    {familyPassError}
                  </p>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFamilyPassModalOpen(false)}
                  className="py-3.5 px-5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-sm font-bold transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="flex-1 sm:flex-initial py-3.5 px-7 bg-gradient-to-r from-emerald-700 to-emerald-800 hover:from-emerald-800 hover:to-emerald-900 active:scale-98 text-white rounded-2xl text-sm sm:text-base font-extrabold shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <Unlock className="w-4 h-4" />
                  <span>تأكيد ودخول وضع العائلة 🔓</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  };

  // أجزاء مشتركة بين التصميم الحالي والتصميم الجديد (المعاينة)
  const heroSearch = (
            <div ref={heroSearchRef} className="pt-2 max-w-xl mx-auto w-full relative z-50 text-right">
              <div className="relative shadow-md hover:shadow-lg rounded-2xl bg-white border border-slate-200 hover:border-emerald-600 focus-within:border-emerald-700 focus-within:ring-4 focus-within:ring-emerald-600/15 transition-all">
                <Search className="w-5 h-5 absolute right-4 top-3.5 text-emerald-700 pointer-events-none" />
                <input
                  type="text"
                  value={heroSearchQuery}
                  onChange={e => {
                    setHeroSearchQuery(e.target.value);
                    setIsHeroSearchOpen(true);
                  }}
                  onFocus={() => setIsHeroSearchOpen(true)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && heroSearchQuery.trim() && onOpenSearchResults) {
                      setIsHeroSearchOpen(false);
                      onOpenSearchResults(heroSearchQuery.trim());
                    }
                  }}
                  placeholder="ابحث عن أي فرد في شجرة العائلة بالاسم أو اللقب أو النسب..."
                  className="w-full pr-12 pl-10 py-3.5 bg-transparent rounded-2xl text-xs sm:text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none"
                />
                {heroSearchQuery && (
                  <button
                    onClick={() => {
                      setHeroSearchQuery('');
                      setIsHeroSearchOpen(false);
                    }}
                    className="absolute left-3.5 top-3.5 p-1 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Instant Search Results Dropdown */}
              {isHeroSearchOpen && heroSearchQuery.trim().length > 0 && (
                <div className="absolute top-full right-0 left-0 mt-2 bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-96 overflow-y-auto z-[999] p-2 animate-in fade-in ring-1 ring-black/10">
                  <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-100 mb-1">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      نتائج البحث المطابقة ({heroSearchResults.length})
                    </span>
                    {onOpenSearchResults && (
                      <button
                        onClick={() => {
                          setIsHeroSearchOpen(false);
                          onOpenSearchResults(heroSearchQuery.trim());
                        }}
                        className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>عرض كافة النتائج في إطار منفرد ⇱</span>
                      </button>
                    )}
                  </div>

                  {heroSearchResults.length === 0 ? (
                    <div className="p-5 text-center text-xs text-slate-500">
                      لا توجد أسماء مطابقة لـ «{heroSearchQuery}»
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {heroSearchResults.map((result: ProcessedPerson) => {
                        const branchInfo = BRANCH_COLORS[result.branch] || BRANCH_COLORS.b0;
                        const quadName = getQuadLineageName(result.key, registry.people, 4);

                        return (
                          <button
                            key={`hero-search-${result.key}`}
                            onClick={() => {
                              setIsHeroSearchOpen(false);
                              if (onSelectPerson) {
                                onSelectPerson(result.key);
                              } else {
                                onSwitchToFullTree(result.key);
                              }
                            }}
                            className="w-full flex items-center justify-between p-2.5 hover:bg-emerald-50 rounded-xl transition-colors text-right cursor-pointer group gap-2.5 border border-transparent hover:border-emerald-200"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-2xs overflow-hidden relative"
                                style={{
                                  backgroundColor: branchInfo.bg,
                                  color: branchInfo.accent,
                                  border: result.photo ? '1.5px solid #059669' : `1px solid ${branchInfo.border}`
                                }}
                              >
                                <MemberAvatar
                                  src={result.photo}
                                  personKey={result.key}
                                  name={result.name}
                                  gender={result.gender}
                                  imgClassName="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-slate-900 text-xs sm:text-sm group-hover:text-emerald-900 transition-colors">
                                    {result.name}
                                  </span>
                                  <span
                                    className="text-[10px] px-2 py-0.5 rounded-full font-bold"
                                    style={{ backgroundColor: branchInfo.badge, color: branchInfo.text }}
                                  >
                                    الجيل {result.generation} · {result.branchName}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {quadName}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-emerald-800 bg-emerald-100/90 group-hover:bg-emerald-200 px-3 py-1.5 rounded-xl flex-shrink-0 border border-emerald-300/80 shadow-2xs">
                              تحديد موقعه في الشجرة 🌲 ←
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
  );

  const homeToolPortal =
    homeTool &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                role="dialog"
                aria-modal="true"
                aria-label={homeTool === 'advisor' ? 'اسأل المستشار' : 'كاشف صلة القرابة'}
                className="fixed inset-0 z-[90] flex flex-col bg-gradient-to-b from-[#f8f9f6] to-[#f1f4ee] font-['Readex_Pro',sans-serif]"
                dir="rtl"
              >
                {/* Top bar */}
                <div
                  className="flex items-center justify-between gap-3 px-3 sm:px-6 py-2.5 bg-white border-b border-slate-200 shadow-sm flex-shrink-0"
                  style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
                >
                  <button
                    type="button"
                    onClick={closeHomeTool}
                    className="inline-flex items-center gap-2 min-h-[48px] px-4 bg-emerald-800 hover:bg-emerald-900 text-white rounded-2xl text-base font-bold cursor-pointer flex-shrink-0"
                  >
                    <ArrowRight className="w-5 h-5" />
                    <span>رجوع</span>
                  </button>
                  <h2 className="text-lg sm:text-xl font-extrabold font-['Alexandria'] text-emerald-950 truncate">
                    {homeTool === 'advisor' ? 'اسأل المستشار' : 'كاشف صلة القرابة'}
                  </h2>
                  <button
                    type="button"
                    onClick={closeHomeTool}
                    aria-label="إغلاق"
                    title="إغلاق"
                    className="w-12 h-12 flex items-center justify-center rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer flex-shrink-0"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>

                {/* Page content */}
                <div
                  className="flex-1 overflow-y-auto overflow-x-hidden"
                  style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
                >
                  <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
                    {homeTool === 'advisor' ? (
                      <SmartVoiceAdvisor
                        registry={registry}
                        onSelectPerson={(key) => {
                          closeHomeTool();
                          handleOpenPerson(key);
                        }}
                        onSwitchToTree={onSwitchToFullTree}
                        isPrivacyRestricted={isPrivacyRestricted}
                      />
                    ) : (
                      <div id="kinship-finder-section">
                        <KinshipFinder
                          registry={registry}
                          onSelectPerson={(key) => {
                            closeHomeTool();
                            handleOpenPerson(key);
                          }}
                          onSwitchToTree={onSwitchToFullTree}
                          isPrivacyRestricted={isPrivacyRestricted}
                          onRequestFamilyUnlock={() => setIsFamilyPassModalOpen(true)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>,
              document.body
            );

  // ===== التصميم الجديد للصفحة الرئيسية (معاينة فقط: يظهر مع ?design=new) =====
  const homeDesignV2 =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('design') === 'new';

  if (isHome && homeDesignV2) {
    // سلسلة النسب التأسيسية: الخيط الذهبي في الواجهة
    const founders = ['الشيخ علي', 'يوسف', 'عبد الحسين'];
    const starPattern =
      "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'><g fill='none' stroke='%23fcd34d' stroke-width='0.8'><path d='M28 4 L34 22 L52 28 L34 34 L28 52 L22 34 L4 28 L22 22 Z'/><rect x='17' y='17' width='22' height='22' transform='rotate(45 28 28)'/></g></svg>\")";
    return (
      <div className="min-h-full bg-slate-50 text-slate-800 font-['Readex_Pro',sans-serif] pb-24" dir="rtl">
        <style>{`
          @keyframes fardanThread { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
          @keyframes fardanLine { from { transform: scaleY(0); } to { transform: scaleY(1); } }
          .fardan-name { animation: fardanThread .7s cubic-bezier(.2,.7,.2,1) both; }
          .fardan-line { transform-origin: top; animation: fardanLine .5s ease-out both; }
          @media (prefers-reduced-motion: reduce) { .fardan-name, .fardan-line { animation: none; } }
        `}</style>
        {renderFamilyPasswordModal()}

        {/* ====== الواجهة: ليل كرزكان وخيط النسب الذهبي ====== */}
        <header className="relative overflow-hidden bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 text-white rounded-b-[2.75rem] px-4 pt-8 pb-28 sm:pb-32">
          <div className="absolute inset-0 opacity-[0.09] pointer-events-none" style={{ backgroundImage: starPattern, backgroundSize: '56px 56px' }} />
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />

          <div className="relative max-w-xl mx-auto text-center">
            <div className="inline-flex flex-col items-center gap-2">
              <span className="w-20 h-20 sm:w-24 sm:h-24 rounded-full p-[3px] bg-gradient-to-tr from-amber-500 via-amber-200 to-amber-500 shadow-2xl shadow-black/40">
                <img src="/fardan-logo.jpg" alt="شعار عائلة الفردان" className="w-full h-full rounded-full object-cover bg-white" />
              </span>
              <span className="text-[11px] font-bold text-amber-200/90 border border-amber-300/40 rounded-full px-3 py-0.5">الوثيقة المعتمدة</span>
            </div>

            <h1 className="mt-5 text-[2.6rem] leading-[1.15] sm:text-6xl font-black font-['Alexandria'] tracking-tight text-white">
              شجرة عائلة الفردان
            </h1>
            <p className="mt-2 text-base sm:text-lg font-bold font-['Alexandria'] text-amber-200">كرزكان - البحرين</p>

            {/* خيط النسب: أبرز ما في الصفحة */}
            <nav aria-label="سلسلة النسب التأسيسية" className="mt-8 flex flex-col items-center">
              {founders.map((name, i) => (
                <React.Fragment key={name}>
                  <span
                    className="fardan-name font-['Amiri'] text-[1.7rem] sm:text-3xl leading-none text-amber-100"
                    style={{ animationDelay: `${150 + i * 260}ms`, fontWeight: i === 0 ? 700 : 400, fontSize: i === 0 ? '2.15rem' : undefined }}
                  >
                    {name}
                  </span>
                  <span
                    className="fardan-line block w-px h-7 my-2 bg-gradient-to-b from-amber-300 to-amber-500/60"
                    style={{ animationDelay: `${300 + i * 260}ms` }}
                    aria-hidden="true"
                  />
                </React.Fragment>
              ))}
              {/* الفرعان التأسيسيان يتفرعان من الخيط */}
              <span className="fardan-line block w-40 sm:w-52 h-px bg-amber-400/70" style={{ animationDelay: '1050ms' }} aria-hidden="true" />
              <div className="w-40 sm:w-52 flex justify-between">
                <span className="fardan-line block w-px h-5 bg-amber-400/70" style={{ animationDelay: '1150ms' }} aria-hidden="true" />
                <span className="fardan-line block w-px h-5 bg-amber-400/70" style={{ animationDelay: '1150ms' }} aria-hidden="true" />
              </div>
              <div className="w-56 sm:w-72 flex justify-between font-['Amiri'] text-2xl sm:text-[1.7rem] text-amber-100">
                <span className="fardan-name" style={{ animationDelay: '1250ms' }}>فردان</span>
                <span className="fardan-name" style={{ animationDelay: '1350ms' }}>أيوب</span>
              </div>
            </nav>

            <p className="mt-6 text-sm sm:text-base text-emerald-100/85 leading-relaxed">
              موثقة ومحققة عبر الأجيال ابتداءً من الجد الأكبر <strong className="text-white">الشيخ علي</strong>
            </p>

            <dl className="mt-6 flex items-stretch justify-center">
              <div className="px-6 border-l border-white/15">
                <dt className="sr-only">عدد الأفراد</dt>
                <dd className="font-['Alexandria'] font-black text-4xl sm:text-5xl text-amber-300 tabular-nums">{registry.stats.totalCount}</dd>
                <dd className="text-xs text-emerald-100/80 mt-1">فرداً مسجلاً</dd>
              </div>
              <div className="px-6">
                <dt className="sr-only">عدد الأجيال</dt>
                <dd className="font-['Alexandria'] font-black text-4xl sm:text-5xl text-amber-300 tabular-nums">{registry.stats.totalGenerations}</dd>
                <dd className="text-xs text-emerald-100/80 mt-1">أجيال متعاقبة</dd>
              </div>
            </dl>
          </div>
        </header>

        {/* ====== البحث يطفو على حافة الواجهة ====== */}
        <div className="relative z-40 -mt-20 sm:-mt-24 px-4">
          <div className="max-w-xl mx-auto">
            <p className="text-center text-sm font-bold text-emerald-50 mb-2">ابحث عن أي فرد في الشجرة</p>
            {heroSearch}
          </div>
        </div>

        <main className="max-w-2xl mx-auto px-4 mt-6 space-y-8">
          {/* ====== وضع العائلة ====== */}
          {privacyModeEnabled && (
            <section aria-label="وضع العائلة" className="text-center space-y-3">
              {!isFamilyMember && (
                <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
                  <span className="font-bold text-amber-800">لأفراد عائلة الفردان:</span> لإظهار كافة التفاصيل (الأمهات، الزوجات، والبنات)، اضغط «أنا من العائلة» وأدخل الرمز السري. للحصول على الرمز تواصل معنا عبر الواتساب في{' '}
                  <button type="button" onClick={() => onOpenContact?.()} className="font-bold text-emerald-800 underline underline-offset-4 decoration-amber-500 cursor-pointer">
                    قسم التواصل
                  </button>
                  .
                </p>
              )}
              {isFamilyMember ? (
                <button
                  type="button"
                  onClick={() => {
                    setFamilyPassError('');
                    setIsFamilyPassModalOpen(true);
                  }}
                  className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2.5 px-8 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white text-base font-extrabold font-['Alexandria'] shadow-lg shadow-emerald-900/20 cursor-pointer"
                  title="وضع العائلة مفعل حالياً — اضغط لقفل الوضع والعودة لوضع الزوار"
                >
                  <Unlock className="w-5 h-5 text-amber-300" />
                  وضع العائلة مفعّل
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFamilyPassError('');
                    setFamilyPassInput('');
                    setIsFamilyPassModalOpen(true);
                  }}
                  className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2.5 px-10 rounded-2xl bg-gradient-to-l from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white text-base font-extrabold font-['Alexandria'] shadow-lg shadow-amber-700/25 cursor-pointer"
                  title="أدخل الرمز السري لأفراد العائلة لعرض الشجرة العائلية الكاملة"
                >
                  <Lock className="w-5 h-5 text-amber-100" />
                  أنا من العائلة
                </button>
              )}
              <InstallAppButton />
            </section>
          )}
          {!privacyModeEnabled && <InstallAppButton />}

          {/* ====== بابا الفرعين التأسيسيين ====== */}
          <section aria-labelledby="founders-title" className="space-y-4">
            <div className="text-center">
              <h2 id="founders-title" className="text-xl sm:text-2xl font-extrabold font-['Alexandria'] text-slate-900">ذرية الجد الأكبر الشيخ علي</h2>
              <p className="mt-1.5 text-sm text-slate-500 leading-relaxed max-w-md mx-auto">
                يتفرع من <strong className="text-slate-700">عبد الحسين بن يوسف بن الشيخ علي</strong> الجدان فردان وأيوب. ادخل من أحد البابين لتتصفح الذرية جيلاً بعد جيل.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-5">
              {[
                { key: 'am_mvzm8u6pyafp', name: 'فردان', sub: 'والد الجدين محمد وحسين' },
                { key: 'ot3', name: 'أيوب', sub: 'ابن عبد الحسين' }
              ].map((door) => (
                <button
                  key={door.key}
                  type="button"
                  onClick={() => handleOpenPerson(door.key)}
                  className="group relative h-56 sm:h-64 rounded-t-[999px] rounded-b-3xl bg-gradient-to-b from-emerald-800 to-emerald-950 text-white border-2 border-amber-400/70 hover:border-amber-300 shadow-xl shadow-emerald-950/20 overflow-hidden flex flex-col items-center justify-end pb-6 px-3 cursor-pointer focus-visible:outline-4 focus-visible:outline-amber-400"
                >
                  <span className="absolute inset-0 opacity-[0.12] pointer-events-none" style={{ backgroundImage: starPattern, backgroundSize: '44px 44px' }} />
                  <span className="absolute top-6 left-1/2 -translate-x-1/2 w-14 h-14 rounded-full border border-amber-300/50 flex items-center justify-center">
                    <Users className="w-6 h-6 text-amber-300" />
                  </span>
                  <span className="relative text-xs text-amber-200/90">ذرية الجد</span>
                  <span className="relative font-['Amiri'] text-4xl sm:text-5xl font-bold leading-tight text-amber-100">{door.name}</span>
                  <span className="relative mt-1 text-[11px] sm:text-xs text-emerald-100/80 text-center">{door.sub}</span>
                  <span className="relative mt-3 inline-flex items-center gap-1 text-xs font-bold text-amber-300 group-hover:gap-2 transition-all">
                    ادخل <ChevronLeft className="w-4 h-4" />
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* ====== أدوات ====== */}
          <section aria-label="أدوات" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { tool: 'advisor' as const, Icon: Sparkles, title: 'اسأل المستشار', sub: 'تكلّم واسأل عن أي فرد بصوتك' },
              { tool: 'kinship' as const, Icon: Compass, title: 'كاشف صلة القرابة', sub: 'اعرف القرابة بين شخصين' }
            ].map(({ tool, Icon, title, sub }) => (
              <button
                key={tool}
                type="button"
                onClick={() => openHomeTool(tool)}
                className="flex items-center gap-3.5 min-h-[72px] p-3.5 rounded-3xl bg-white border border-slate-200 hover:border-emerald-600 text-right cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-emerald-900 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-6 h-6 text-amber-300" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-base font-extrabold font-['Alexandria'] text-slate-900">{title}</span>
                  <span className="block text-sm text-slate-500">{sub}</span>
                </span>
                <ChevronLeft className="w-5 h-5 text-amber-600 flex-shrink-0" />
              </button>
            ))}
          </section>

          {/* ====== الأخبار وإنستغرام (كما هما) ====== */}
          <FamilyNewsCard
            isAuthorized={isAuthorized}
            isPrivacyRestricted={isPrivacyRestricted}
            onRequestUnlock={() => setIsFamilyPassModalOpen(true)}
          />
          <FamilyInstagramCard isAuthorized={isAuthorized} />

          {/* ====== فروع العائلة: أغصان على الخيط الذهبي ====== */}
          <section aria-labelledby="branches-title">
            <h2 id="branches-title" className="text-xl font-extrabold font-['Alexandria'] text-slate-900 mb-4">فروع العائلة الرئيسية</h2>
            <ol className="relative border-r-2 border-amber-400/70 pr-5 space-y-3">
              {registry.heads.map((head) => {
                const branchStat = registry.stats.branchesStats.find((b) => b.key === head.key);
                const count = branchStat ? branchStat.count : 0;
                return (
                  <li key={`v2-head-${head.key}`} className="relative">
                    <span className="absolute -right-[27px] top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-amber-500 ring-4 ring-slate-50" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => handleOpenPerson(head.key)}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white border border-slate-200 hover:border-emerald-600 text-right cursor-pointer"
                    >
                      <span className="w-12 h-12 rounded-2xl overflow-hidden flex-shrink-0 border border-amber-300">
                        <MemberAvatar src={head.photo} personKey={head.key} name={head.name} gender={head.gender} imgClassName="w-full h-full object-cover" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold text-slate-900 font-['Alexandria']">ذرية {head.name}</span>
                        <span className="block text-xs text-emerald-800 truncate">{formatLineageString(head.key, registry.people)}</span>
                        {hasHistoricalRootsSubtitle(head.key, registry.people) && (
                          <span className="block text-[11px] text-slate-400">{HISTORICAL_ROOTS_LINE}</span>
                        )}
                        <span className="block text-xs text-slate-500 mt-0.5">
                          {head.childrenKeys.length} أبناء مباشرين، و{count} من الذرية
                        </span>
                      </span>
                      <ChevronLeft className="w-5 h-5 text-slate-400 flex-shrink-0" />
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* ====== التوثيق والتواصل ====== */}
          <section aria-labelledby="verify-title" className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 text-white p-6 sm:p-8">
            <span className="absolute inset-0 opacity-[0.07] pointer-events-none" style={{ backgroundImage: starPattern, backgroundSize: '56px 56px' }} />
            <div className="relative">
              <h2 id="verify-title" className="text-lg font-extrabold font-['Alexandria'] text-amber-200">التوثيق والتواصل</h2>
              <blockquote className="mt-3 font-['Amiri'] text-xl sm:text-2xl leading-loose text-white">
                «تم بعون الله وفضله التحقيق بدقة المعلومات بواسطة الأستاذ / عبدالله عبدالكريم حسين الفردان»
              </blockquote>
              <p className="mt-3 text-sm text-emerald-100/80 leading-relaxed">
                قنوات التواصل (الواتساب والبريد الإلكتروني) والقائمون على العمل في صفحة التواصل.
              </p>
              <button
                type="button"
                onClick={onOpenContact}
                className="mt-5 w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2 px-4 whitespace-nowrap rounded-2xl bg-amber-400 hover:bg-amber-300 text-emerald-950 font-extrabold font-['Alexandria'] cursor-pointer"
              >
                <MessageCircle className="w-5 h-5" />
                صفحة التواصل والتوثيق
              </button>
            </div>
          </section>

          <footer className="pb-2 text-center text-xs text-slate-400 space-x-2 space-x-reverse">
            <span>© 2026 عائلة الفردان. جميع الحقوق محفوظة.</span>
            <button type="button" onClick={() => setIsTermsModalOpen(true)} className="text-slate-500 hover:text-emerald-700 underline underline-offset-4 cursor-pointer">
              شروط الاستخدام
            </button>
          </footer>
        </main>

        {homeToolPortal}
        <TermsOfUseModal isOpen={isTermsModalOpen} onClose={() => setIsTermsModalOpen(false)} />
        {showScrollTop && (
          <button
            onClick={scrollToTop}
            className="fixed bottom-6 left-5 sm:left-8 z-40 flex items-center gap-1.5 min-h-[44px] px-4 bg-emerald-900/95 hover:bg-emerald-950 text-white rounded-full shadow-2xl border border-amber-400/40 text-xs font-bold cursor-pointer"
            title="العودة إلى أعلى الصفحة"
          >
            <ArrowUp className="w-4 h-4 text-amber-300" />
            للأعلى
          </button>
        )}
      </div>
    );
  }

  // If in Home Mode: Show the Family Logo, Grandfather portal, and Major Branches
  if (isHome) {
    return (
      <div className="min-h-full bg-gradient-to-b from-[#f8f9f6] via-[#f4f6f1] to-[#eef2ec] text-slate-800 font-['Readex_Pro',sans-serif] pb-24">
        {renderFamilyPasswordModal()}

        {/* Hero Section with Official Logo */}
        <div className="relative pt-6 sm:pt-8 pb-8 sm:pb-10 px-3 sm:px-4 text-center z-30">
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Logo with Golden Glow */}
            <div className="relative inline-block mx-auto group">
              <div className="w-32 h-32 sm:w-44 sm:h-44 mx-auto rounded-full p-1.5 bg-gradient-to-tr from-amber-400 via-amber-200 to-amber-500 shadow-2xl transition-transform duration-300 group-hover:scale-105">
                <div className="w-full h-full rounded-full overflow-hidden bg-white p-1">
                  <img
                    src="/fardan-logo.jpg"
                    alt="شعار عائلة الفردان"
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>
              </div>
              <div className="absolute -bottom-2 right-1/2 translate-x-1/2 bg-amber-700 text-white text-[11px] font-bold px-3 py-0.5 rounded-full shadow-md whitespace-nowrap">
                الوثيقة المعتمدة
              </div>
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold font-['Alexandria'] text-slate-900 tracking-tight pt-2">
              شجرة عائلة الفردان
            </h1>

            <p className="text-sm sm:text-lg font-bold font-['Alexandria'] text-emerald-800 tracking-wide text-center -mt-1">
              كرزكان - البحرين
            </p>

            <p className="text-xs sm:text-base text-slate-600 max-w-lg mx-auto leading-relaxed px-2">
              موثقة ومحققة عبر الأجيال ابتداءً من الجد الأكبر <strong>الشيخ علي</strong>
            </p>

            {/* Registered Members & Generations Counter */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs text-slate-600">
              <span className="px-3.5 py-1.5 bg-white border border-slate-200 rounded-full font-bold shadow-2xs">
                {registry.stats.totalCount} فرداً مسجلاً
              </span>
              <span className="px-3.5 py-1.5 bg-white border border-slate-200 rounded-full font-bold shadow-2xs">
                {registry.stats.totalGenerations} أجيال متعاقبة
              </span>
            </div>

            {/* Centered Family Privacy Mode Guidance & Button («أنا من العائلة 🔒» / «أنا من العائلة 🔓 - وضع العائلة مفعل»)
                Positioned directly under the Registered Members counter and directly above the Search box */}
            {privacyModeEnabled && (
              <div className="pt-2 pb-1 space-y-3 px-2">
                {!isFamilyMember && (
                  <div className="max-w-xl mx-auto bg-white/85 backdrop-blur-xs border border-amber-200/80 rounded-2xl px-4 py-3 shadow-2xs text-center">
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                      <span className="font-bold text-amber-900">لأفراد عائلة الفردان:</span>{' '}
                      لإظهار كافة التفاصيل (الأمهات، الزوجات، والبنات)، اضغط على زر &quot;أنا من العائلة&quot; أدناه وأدخل الرمز السري. (للحصول على الرمز السري يُرجى التواصل عبر الواتساب في{' '}
                      <button
                        type="button"
                        onClick={() => onOpenContact?.()}
                        className="font-bold text-emerald-800 hover:text-emerald-950 underline decoration-emerald-600/80 underline-offset-4 transition-colors cursor-pointer"
                      >
                        قسم التواصل
                      </button>
                      ).
                    </p>
                  </div>
                )}

                <div className="flex justify-center">
                  {isFamilyMember ? (
                    <button
                      type="button"
                      onClick={() => {
                        setFamilyPassError('');
                        setIsFamilyPassModalOpen(true);
                      }}
                      className="w-full sm:w-auto max-w-md inline-flex items-center justify-center gap-2.5 px-6 sm:px-8 py-3 sm:py-3.5 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-700 hover:via-emerald-800 hover:to-emerald-900 text-white border-2 border-emerald-300/90 ring-4 ring-emerald-500/20 rounded-2xl text-sm sm:text-base font-extrabold font-['Alexandria'] shadow-lg shadow-emerald-700/25 hover:shadow-xl transition-all transform hover:-translate-y-0.5 active:scale-95 cursor-pointer"
                      title="وضع العائلة مفعل حالياً — اضغط لقفل الوضع والعودة لوضع الزوار"
                    >
                      <Unlock className="w-5 h-5 text-emerald-100 flex-shrink-0" />
                      <span>أنا من العائلة 🔓 - وضع العائلة مفعل</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setFamilyPassError('');
                        setFamilyPassInput('');
                        setIsFamilyPassModalOpen(true);
                      }}
                      className="w-full sm:w-auto max-w-xs sm:max-w-md inline-flex items-center justify-center gap-2.5 px-7 sm:px-9 py-3 sm:py-3.5 bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 hover:from-amber-600 hover:via-amber-700 hover:to-amber-800 text-white border-2 border-amber-300/90 ring-4 ring-amber-400/25 rounded-2xl text-sm sm:text-base font-extrabold font-['Alexandria'] shadow-lg shadow-amber-600/25 hover:shadow-xl hover:shadow-amber-600/35 transition-all transform hover:-translate-y-0.5 active:scale-95 cursor-pointer"
                      title="أدخل الرمز السري لأفراد العائلة لعرض الشجرة العائلية الكاملة"
                    >
                      <Lock className="w-5 h-5 text-amber-100 flex-shrink-0" />
                      <span>أنا من العائلة 🔒</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Mobile PWA Install Button directly under the 'أنا من العائلة' button */}
            <InstallAppButton />

            {/* Prominent Search Bar directly under the 'أنا من العائلة' button */}
            {heroSearch}

            {/* Family news: a calm rotating card (admin manages it) */}
            <div className="pt-3">
              <FamilyNewsCard
                isAuthorized={isAuthorized}
                isPrivacyRestricted={isPrivacyRestricted}
                onRequestUnlock={() => setIsFamilyPassModalOpen(true)}
              />
            </div>

            {/* Family Instagram account + selected posts (under the news, above the two big buttons) */}
            <div className="pt-3">
              <FamilyInstagramCard isAuthorized={isAuthorized} />
            </div>

            {/* Two big buttons: the tools open only when asked (keeps the home screen calm) */}
            <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto w-full">
              {[
                {
                  tool: 'advisor' as const,
                  icon: <Sparkles className="w-7 h-7 text-amber-300" />,
                  iconBg: 'bg-gradient-to-br from-emerald-700 to-emerald-950',
                  title: 'اسأل المستشار',
                  sub: 'تكلّم واسأل عن أي فرد بصوتك 🎤'
                },
                {
                  tool: 'kinship' as const,
                  icon: <Compass className="w-7 h-7 text-emerald-800" />,
                  iconBg: 'bg-gradient-to-br from-amber-200 to-amber-400',
                  title: 'كاشف صلة القرابة',
                  sub: 'اعرف القرابة بين شخصين'
                }
              ].map(item => {
                return (
                  <button
                    key={item.tool}
                    type="button"
                    onClick={() => openHomeTool(item.tool)}
                    className="flex items-center gap-3 min-h-[76px] p-3 sm:p-4 rounded-3xl border-2 text-right transition-all shadow-sm hover:shadow-md active:scale-[0.98] cursor-pointer bg-white border-amber-300 hover:border-amber-500 text-slate-900"
                  >
                    <span className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 shadow ${item.iconBg}`}>{item.icon}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-lg font-extrabold font-['Alexandria']">{item.title}</span>
                      <span className="block text-sm mt-0.5 text-slate-600">{item.sub}</span>
                    </span>
                    <ChevronLeft className="w-6 h-6 flex-shrink-0 text-amber-600" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Main Grandfather Portal Card & Smart Voice Advisor */}
        <div className="max-w-3xl mx-auto px-4 space-y-8 relative z-10">
          {/* The opened tool: a separate full-screen page the visitor can close */}
          {homeToolPortal}

          {/* Founding Ancestors Portal */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border-2 border-amber-500/40 hover:border-amber-500 transition-all text-center space-y-5 relative overflow-hidden group">
            <div className="absolute top-0 right-0 left-0 h-2 bg-gradient-to-r from-amber-500 via-emerald-600 to-amber-500" />

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>عمود النسب والجد الأكبر الجامع</span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold font-['Alexandria'] text-slate-900">
                ذرية الجد الأكبر الشيخ علي
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5 leading-relaxed max-w-xl mx-auto">
                يتفرع من <strong>عبد الحسين بن يوسف بن الشيخ علي</strong> كلٌ من: <strong>الجد فردان</strong> (والد الجدين محمد وحسين وذريتهما) و<strong>الجد أيوب</strong> وذريته
              </p>
            </div>

            <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              اختر أحد الفرعين التأسيسيين أو ادخل إلى عمود النسب الكامل لاستعراض جميع الآباء والأبناء جيلاً بعد جيل.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                onClick={() => handleOpenPerson('am_mvzm8u6pyafp')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-gradient-to-r from-emerald-800 to-slate-900 hover:from-emerald-900 hover:to-black text-white text-sm font-bold rounded-2xl shadow-xl transition-all transform active:scale-98 cursor-pointer"
              >
                <Users className="w-4 h-4 text-amber-400" />
                <span>ذرية الجد فردان (فرعا محمد وحسين)</span>
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                onClick={() => handleOpenPerson('ot3')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-gradient-to-r from-amber-700 to-slate-900 hover:from-amber-800 hover:to-black text-white text-sm font-bold rounded-2xl shadow-xl transition-all transform active:scale-98 cursor-pointer"
              >
                <Users className="w-4 h-4 text-amber-300" />
                <span>ذرية أيوب بن عبد الحسين</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quick Access to Main Branches */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-base sm:text-lg font-bold font-['Alexandria'] text-slate-900">
                فروع العائلة الرئيسية
              </h3>
              <span className="text-xs text-slate-500">اختر الفرع للتصفح المباشر</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {registry.heads.map(head => {
                const branchInfo = BRANCH_COLORS[head.branch] || BRANCH_COLORS.b0;
                const branchStat = registry.stats.branchesStats.find(b => b.key === head.key);
                const count = branchStat ? branchStat.count : 0;
                const headLineageText = formatLineageString(head.key, registry.people);

                return (
                  <button
                    key={`head-card-${head.key}`}
                    onClick={() => handleOpenPerson(head.key)}
                    className="flex items-center justify-between p-4 bg-white hover:bg-slate-50 border border-slate-200/90 hover:border-emerald-600 rounded-2xl shadow-sm hover:shadow-md transition-all text-right group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-lg flex-shrink-0 group-hover:scale-105 transition-transform"
                        style={{
                          backgroundColor: branchInfo.bg,
                          color: branchInfo.accent,
                          border: `1.5px solid ${branchInfo.border}`
                        }}
                      >
                        <MemberAvatar
                          src={head.photo}
                          personKey={head.key}
                          name={head.name}
                          gender={head.gender}
                          imgClassName="w-full h-full object-cover rounded-2xl"
                        />
                      </div>

                      <div className="min-w-0">
                        <h4 className="font-bold text-slate-900 text-base font-['Alexandria'] group-hover:text-emerald-700 transition-colors">
                          ذرية {head.name}
                        </h4>
                        <p className="text-[11px] text-emerald-800 font-semibold truncate mt-0.5">
                          {headLineageText}
                        </p>
                        {hasHistoricalRootsSubtitle(head.key, registry.people) && (
                          <span className="text-[11px] text-stone-400 dark:text-slate-500 font-normal mt-0.5 block">
                            {HISTORICAL_ROOTS_LINE}
                          </span>
                        )}
                        <p className="text-xs text-slate-500 mt-0.5">
                          {head.childrenKeys.length} أبناء مباشرين · {count} من الذرية
                        </p>
                      </div>
                    </div>

                    <div className="p-2 text-slate-400 group-hover:text-emerald-700 transition-colors">
                      <ChevronLeft className="w-5 h-5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contact, Team & Verification Section at the bottom of the Home Page */}
          <div className="pt-6 border-t border-slate-200/80">
            <div className="bg-gradient-to-br from-white via-emerald-50/40 to-amber-50/50 border-2 border-emerald-700/20 rounded-3xl p-5 sm:p-7 shadow-sm hover:shadow-md transition-all flex flex-col sm:flex-row items-center justify-between gap-5">
              <div className="flex items-center gap-4 text-center sm:text-right">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-800 to-slate-900 text-white flex items-center justify-center flex-shrink-0 shadow-md ring-4 ring-emerald-100">
                  <Phone className="w-7 h-7 text-emerald-300" />
                </div>
                <div>
                  <div className="flex items-center justify-center sm:justify-start gap-2">
                    <h4 className="text-base sm:text-lg font-bold font-['Alexandria'] text-slate-900">
                      صفحة التواصل وفريق العمل
                    </h4>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                      معتمد
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 max-w-lg leading-relaxed">
                    قنوات التواصل (الواتساب والبريد الإلكتروني)، القائمون على العمل، وخاتم التحقيق: «تم بعون الله وفضله التحقيق بدقة المعلومات بواسطة الأستاذ / عبدالله عبدالكريم حسين الفردان».
                  </p>
                </div>
              </div>

              <button
                onClick={onOpenContact}
                className="w-full sm:w-auto flex items-center justify-center gap-2.5 px-6 py-3.5 bg-gradient-to-r from-emerald-800 to-emerald-950 hover:from-emerald-900 hover:to-black text-white rounded-2xl font-bold text-sm shadow-md hover:shadow-lg active:scale-95 transition-all cursor-pointer flex-shrink-0 border border-emerald-500/30"
              >
                <MessageCircle className="w-4 h-4 text-emerald-300" />
                <span>فتح صفحة التواصل والتوثيق ✉️</span>
              </button>
            </div>
          </div>

          <div className="pt-4 pb-2 text-center text-xs text-slate-400 flex flex-wrap items-center justify-center gap-2">
            <span>© 2026 عائلة الفردان. جميع الحقوق محفوظة.</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => setIsTermsModalOpen(true)}
              className="text-slate-500 hover:text-emerald-700 underline underline-offset-4 transition-colors cursor-pointer"
            >
              شروط الاستخدام
            </button>
          </div>
        </div>

        <TermsOfUseModal isOpen={isTermsModalOpen} onClose={() => setIsTermsModalOpen(false)} />

        {/* Floating Scroll-to-Top Button */}
        {showScrollTop && (
          <button
            onClick={scrollToTop}
            className="fixed bottom-6 left-5 sm:left-8 z-40 flex items-center gap-1.5 px-4 py-2.5 bg-emerald-900/95 hover:bg-emerald-950 text-white rounded-full shadow-2xl backdrop-blur-md border border-emerald-600/60 active:scale-95 transition-all text-xs font-bold animate-in fade-in cursor-pointer"
            title="العودة السريعة إلى أعلى الصفحة"
          >
            <ArrowUp className="w-4 h-4 text-emerald-300" />
            <span>العودة للأعلى ↑</span>
          </button>
        )}
      </div>
    );
  }

  // Person & Children View (When browsing a father/mother and their children)
  return (
    <div
      className="min-h-full bg-[#f8f9f6] text-slate-800 font-['Readex_Pro',sans-serif] pb-28 touch-pan-y"
      style={{
        paddingBottom: 'calc(120px + env(safe-area-inset-bottom, 0px))',
        touchAction: 'pan-y'
      }}
    >
      {renderFamilyPasswordModal()}
      {/* Top Sticky Breadcrumbs & Back Bar */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          {/* Back Button */}
          {parent ? (
            <button
              onClick={() => handleOpenPerson(parent.key)}
              className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors flex-shrink-0"
              title={`العودة إلى ${parent.name}`}
            >
              <ArrowRight className="w-4 h-4" />
              <span>الرجوع إلى {parent.name}</span>
            </button>
          ) : (
            <button
              onClick={handleGoHome}
              className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors flex-shrink-0"
            >
              <Home className="w-4 h-4 text-emerald-700" />
              <span>الرئيسية</span>
            </button>
          )}

          {/* Breadcrumb Trail */}
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none text-xs text-slate-500 py-1">
            <button
              onClick={handleGoHome}
              className="hover:text-emerald-700 font-medium whitespace-nowrap"
            >
              الرئيسية
            </button>

            {lineageChain.map((item, idx) => (
              <React.Fragment key={`crumb-${item.key}`}>
                <ChevronLeft className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />
                {idx === lineageChain.length - 1 ? (
                  <span className="font-bold text-slate-900 whitespace-nowrap bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-lg">
                    {item.name}
                  </span>
                ) : (
                  <button
                    onClick={() => handleOpenPerson(item.key)}
                    className="hover:text-emerald-700 whitespace-nowrap font-medium"
                  >
                    {item.name}
                  </button>
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Switch to Canvas Tree Button */}
          <button
            onClick={() => onSwitchToFullTree(currentPerson.key)}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-colors flex-shrink-0"
            title="عرض في الشجرة التفاعلية الكاملة"
          >
            <span>الشجرة الكاملة</span>
          </button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Current Person Header Card */}
        <div
          className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-md transition-all space-y-4"
          style={{
            borderRight: `6px solid ${branchInfo.accent}`
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {/* Profile Avatar / Photo */}
              <div
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center font-bold text-2xl flex-shrink-0 shadow-md overflow-hidden"
                style={{
                  backgroundColor: branchInfo.bg,
                  color: branchInfo.accent,
                  border: `2px solid ${branchInfo.border}`
                }}
              >
                <MemberAvatar
                  src={currentPerson.photo}
                  personKey={currentPerson.key}
                  name={currentPerson.name}
                  gender={currentPerson.gender}
                  imgClassName="w-full h-full object-cover"
                />
              </div>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-xs font-bold"
                    style={{ backgroundColor: branchInfo.badge, color: branchInfo.text }}
                  >
                    {currentPerson.branchName || 'سلسلة الأجداد'}
                  </span>
                  <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full text-xs font-medium">
                    الجيل {currentPerson.generation}
                  </span>
                  {currentPerson.year && (
                    <span className="text-xs text-slate-500 font-medium">
                      (ولد {currentPerson.year}م)
                    </span>
                  )}
                </div>

                <h2 className="text-2xl sm:text-3xl font-extrabold font-['Alexandria'] text-slate-900 mt-1">
                  {currentPerson.title && (
                    <span className="text-emerald-700 font-semibold ml-1.5 text-xl">
                      {currentPerson.title}
                    </span>
                  )}
                  {currentPerson.name}
                </h2>

                {parent && (
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    {currentPerson.gender === 'f' ? 'ابنة' : 'ابن'}{' '}
                    {parent.gender === 'f' ? (
                      <span className="font-bold text-slate-700">
                        {getFatherName(currentPerson.key, registry.people)}
                      </span>
                    ) : (
                      <button
                        onClick={() => handleOpenPerson(parent.key)}
                        className="font-bold text-slate-700 hover:text-emerald-700 underline"
                      >
                        {parent.name}
                      </button>
                    )}
                  </p>
                )}
              </div>
            </div>

            {/* Quick Action Buttons */}
            <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
              <button
                type="button"
                onClick={() => setFullCardPersonKey(currentPerson.key)}
                className="bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                title="فتح البطاقة الشاملة بكافة تفاصيل الفرد (الوالدين، الزوجات، الأبناء، البنات، الإخوة، والوثائق)"
              >
                <span>🪪 البطاقة الشاملة</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onSelectPerson) {
                    onSelectPerson(currentPerson.key);
                  } else {
                    onSwitchToFullTree(currentPerson.key);
                  }
                }}
                className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                title="الانتقال مباشرة إلى قسم الشجرة مع التركيز التلقائي على موقع هذا الفرد"
              >
                <span>🌲 موقعه في الشجرة</span>
              </button>

              <button
                onClick={() => onOpenCertificate(currentPerson.key)}
                className="flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-md transition-colors cursor-pointer"
                title="إصدار وثيقة النسب"
              >
                <Award className="w-4 h-4" />
                <span className="hidden sm:inline">وثيقة النسب</span>
              </button>

              {isAuthorized && (
                <button
                  onClick={() => onOpenAddModal(currentPerson.key)}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold shadow-md transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة ابن / ابنة</span>
                </button>
              )}

              {isAuthorized && (
                <>
                  <button
                    onClick={() => onOpenEditModal(currentPerson.key)}
                    className="flex items-center gap-1.5 px-3 py-2 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    title="تعديل الاسم والبيانات"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>تعديل</span>
                  </button>
                  {onDeletePerson && !PROTECTED_TRUNK_KEYS.has(currentPerson.key) && (
                    <button
                      onClick={() => onDeletePerson(currentPerson.key)}
                      className="flex items-center gap-1.5 px-3 py-2 text-rose-700 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 hover:border-rose-600 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                      title="إلغاء وحذف هذا الاسم من الشجرة"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>إلغاء الاسم</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Full Nasab Banner */}
          <div className="bg-gradient-to-r from-amber-50/60 to-emerald-50/40 border border-amber-200/60 rounded-2xl p-3 sm:p-4 text-xs sm:text-sm leading-relaxed text-slate-800 flex items-center justify-between gap-3">
            <div>
              <span className="font-bold text-amber-900 block text-xs mb-1">النسب المتصل:</span>
              <p className="text-slate-900 font-semibold">
                {formatLineageString(currentPerson.key, registry.people)}
              </p>
              {hasHistoricalRootsSubtitle(currentPerson.key, registry.people) && (
                <span className="text-[11px] text-stone-400 dark:text-slate-500 font-normal mt-0.5 block">
                  {HISTORICAL_ROOTS_LINE}
                </span>
              )}
            </div>

            <button
              onClick={handleCopyLineage}
              className="p-2 bg-white hover:bg-amber-100 border border-amber-200 rounded-xl text-amber-900 shadow-2xs flex-shrink-0 transition-colors"
              title="نسخ النسب"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          {currentPerson.note && (
            <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-2xl border border-slate-100 leading-relaxed italic">
              «{currentPerson.note}»
            </p>
          )}
        </div>

        {/* Section Header: Children (الأولاد والبنات) */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xl font-bold font-['Alexandria'] text-slate-900">
                {isPrivacyRestricted
                  ? `أبناء وذرية ${currentPerson.name} (${sons.length})`
                  : `أبناء وبنات ${currentPerson.name} (${children.length})`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                اضغط على أي فرد للدخول إلى قسم أبنائه وذريته
              </p>
            </div>

            {isAuthorized && (
              <button
                onClick={() => onOpenAddModal(currentPerson.key)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            )}
          </div>

          {/* Sons List (الذكور) */}
          {sons.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-600" />
                <span>الأبناء الذكور ({sons.length})</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sons.map(son => {
                  const sonBranch = BRANCH_COLORS[son.branch] || BRANCH_COLORS.b0;
                  const visibleSonChildrenCount = isPrivacyRestricted
                    ? son.childrenKeys.map(k => registry.people.get(k)).filter(c => c && !c.deleted && c.gender !== 'f').length
                    : son.childrenKeys.length;
                  const hasChildren = visibleSonChildrenCount > 0;

                  return (
                    <div
                      key={`son-${son.key}`}
                      onClick={() => handleOpenPerson(son.key)}
                      className="group bg-white hover:bg-emerald-50/40 border border-slate-200 hover:border-emerald-500 rounded-2xl p-4 shadow-2xs hover:shadow-md transition-all cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Avatar */}
                        <div
                          className="w-12 h-12 rounded-xl flex items-center justify-center font-bold text-base flex-shrink-0 overflow-hidden group-hover:scale-105 transition-transform"
                          style={{
                            backgroundColor: sonBranch.bg,
                            color: sonBranch.accent,
                            border: `1.5px solid ${sonBranch.border}`
                          }}
                        >
                          <MemberAvatar
                            src={son.photo}
                            personKey={son.key}
                            name={son.name}
                            gender={son.gender}
                            imgClassName="w-full h-full object-cover"
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h5 className="font-bold text-slate-900 text-sm font-['Alexandria'] group-hover:text-emerald-800 transition-colors truncate">
                              {son.title ? `${son.title} ` : ''}
                              {son.name}
                            </h5>
                            {son.isNew && (
                              <span className="text-[9px] px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded font-medium">
                                جديد
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-500 mt-0.5">
                            {hasChildren ? (
                              <span className="font-semibold text-emerald-700">
                                لديه {visibleSonChildrenCount} من الأبناء (اضغط للاستعراض)
                              </span>
                            ) : (
                              <span className="text-slate-400">لا يوجد أبناء مسجلون حالياً</span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        {isAuthorized && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenEditModal(son.key);
                              }}
                              className="p-2 text-slate-500 hover:text-emerald-800 hover:bg-emerald-100/80 rounded-xl transition-colors cursor-pointer"
                              title={`تعديل بيانات ${son.name}`}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {onDeletePerson && !PROTECTED_TRUNK_KEYS.has(son.key) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeletePerson(son.key);
                                }}
                                className="p-2 text-rose-500 hover:text-white hover:bg-rose-600 rounded-xl transition-colors cursor-pointer"
                                title={`إلغاء وحذف ${son.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                        <div className="p-2 text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-[-3px] transition-all">
                          <ChevronLeft className="w-5 h-5" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Daughters List (الإناث) */}
          {daughters.length > 0 && (
            isPrivacyRestricted ? (
              <div className="p-4 bg-white border border-slate-200 rounded-2xl flex items-center justify-between text-xs text-slate-700 shadow-2xs">
                <span className="font-bold text-slate-700">البنات:</span>
                <span className="px-3 py-1 bg-slate-50 border border-slate-200 rounded-full font-bold text-slate-800">
                  {daughters.length === 1 ? 'بنت واحدة' : daughters.length === 2 ? 'بنتان' : `${daughters.length} بنات`}
                </span>
              </div>
            ) : (
              <div className="space-y-2.5 pt-2">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  <span>البنات ({daughters.length})</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {daughters.map(dau => {
                    const hasChildren = dau.childrenKeys.length > 0;

                    return (
                      <div
                        key={`dau-${dau.key}`}
                        onClick={() => handleOpenPerson(dau.key)}
                        className="group bg-white hover:bg-rose-50/40 border border-slate-200 hover:border-rose-400 rounded-2xl p-4 shadow-2xs hover:shadow-md transition-all cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl flex items-center justify-center font-bold text-base flex-shrink-0 overflow-hidden bg-rose-50 text-rose-700 border border-rose-200 group-hover:scale-105 transition-transform">
                            <MemberAvatar
                              src={dau.photo}
                              personKey={dau.key}
                              name={dau.name}
                              gender={dau.gender}
                              imgClassName="w-full h-full object-cover"
                            />
                          </div>

                          <div className="min-w-0">
                            <h5 className="font-bold text-slate-900 text-sm font-['Alexandria'] group-hover:text-rose-900 transition-colors truncate">
                              {dau.name}
                            </h5>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {hasChildren ? (
                                <span className="font-semibold text-rose-700">
                                  {dau.childrenKeys.length} من الذرية (اضغط للاستعراض)
                                </span>
                              ) : (
                                <span className="text-slate-400">ابنة {currentPerson.name}</span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          {isAuthorized && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenEditModal(dau.key);
                                }}
                                className="p-2 text-slate-500 hover:text-rose-800 hover:bg-rose-100/80 rounded-xl transition-colors cursor-pointer"
                                title={`تعديل بيانات ${dau.name}`}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {onDeletePerson && !PROTECTED_TRUNK_KEYS.has(dau.key) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeletePerson(dau.key);
                                  }}
                                  className="p-2 text-rose-500 hover:text-white hover:bg-rose-600 rounded-xl transition-colors cursor-pointer"
                                  title={`إلغاء وحذف ${dau.name}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                          <div className="p-2 text-slate-400 group-hover:text-rose-700 group-hover:translate-x-[-3px] transition-all">
                            <ChevronLeft className="w-5 h-5" />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          )}

          {/* Empty state if no children registered */}
          {children.length === 0 && (
            <div className="text-center py-12 px-4 bg-white border border-dashed border-slate-300 rounded-3xl space-y-3">
              <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-400">
                <Users className="w-6 h-6" />
              </div>
              <h4 className="text-base font-bold text-slate-800">
                لا يوجد أبناء مسجلون لـ {currentPerson.name} حتى الآن
              </h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                يمكنك توثيق الأبناء والبنات وإضافتهم إلى هذه الشجرة المباركة بسهولة.
              </p>
              <button
                onClick={() => onOpenAddModal(currentPerson.key)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold shadow-md transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة ابن أو ابنة الآن</span>
              </button>
            </div>
          )}

          {/* Kinship / Relationship Analyzer at bottom of Person View */}
          <div className="pt-4 border-t border-slate-200/80">
            <KinshipFinder
              registry={registry}
              onSelectPerson={(key) => handleOpenPerson(key)}
              onSwitchToTree={onSwitchToFullTree}
              isPrivacyRestricted={isPrivacyRestricted}
              onRequestFamilyUnlock={() => setIsFamilyPassModalOpen(true)}
            />
          </div>

          {/* Contact, Team & Verification Section at the bottom */}
          <div className="pt-4 border-t border-slate-200/80">
            <div className="bg-gradient-to-br from-white via-emerald-50/40 to-amber-50/50 border-2 border-emerald-700/20 rounded-3xl p-5 sm:p-6 shadow-sm hover:shadow-md transition-all flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 text-center sm:text-right">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-800 to-slate-900 text-white flex items-center justify-center flex-shrink-0 shadow-md ring-4 ring-emerald-100">
                  <Phone className="w-6 h-6 text-emerald-300" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-bold font-['Alexandria'] text-slate-900">
                    صفحة التواصل وفريق العمل والتحقيق
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    «تم بعون الله وفضله التحقيق بدقة المعلومات بواسطة الأستاذ / عبدالله عبدالكريم حسين الفردان»
                  </p>
                </div>
              </div>

              <button
                onClick={onOpenContact}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer flex-shrink-0"
              >
                <MessageCircle className="w-4 h-4 text-emerald-300" />
                <span>فتح صفحة التواصل ✉️</span>
              </button>
            </div>
          </div>

          <div className="pt-4 pb-2 text-center text-xs text-slate-400 flex flex-wrap items-center justify-center gap-2">
            <span>© 2026 عائلة الفردان. جميع الحقوق محفوظة.</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => setIsTermsModalOpen(true)}
              className="text-slate-500 hover:text-emerald-700 underline underline-offset-4 transition-colors cursor-pointer"
            >
              شروط الاستخدام
            </button>
          </div>
        </div>
      </div>

      <TermsOfUseModal isOpen={isTermsModalOpen} onClose={() => setIsTermsModalOpen(false)} />

      {/* Floating Scroll-to-Top Button */}
      {showScrollTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-6 left-5 sm:left-8 z-40 flex items-center gap-1.5 px-4 py-2.5 bg-emerald-900/95 hover:bg-emerald-950 text-white rounded-full shadow-2xl backdrop-blur-md border border-emerald-600/60 active:scale-95 transition-all text-xs font-bold animate-in fade-in cursor-pointer"
          title="العودة السريعة إلى أعلى الصفحة"
        >
          <ArrowUp className="w-4 h-4 text-emerald-300" />
          <span>العودة للأعلى ↑</span>
        </button>
      )}

      {/* Full Member Comprehensive Card Modal («🪪 البطاقة الشاملة») via React Portal */}
      {fullCardPersonKey && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[99999] bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center pt-[max(env(safe-area-inset-top,44px),48px)] sm:pt-4 p-0 sm:p-4 md:p-6 animate-in fade-in font-['Readex_Pro',sans-serif]"
          onClick={() => setFullCardPersonKey(null)}
        >
          <div
            className="w-full h-[calc(100dvh-max(env(safe-area-inset-top,44px),48px))] sm:h-auto sm:max-h-[92vh] sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border-t sm:border border-slate-200 overflow-hidden flex flex-col relative mt-12 sm:mt-0"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Top Header Bar with Prominent Close Button (✕ إغلاق) */}
            <div className="flex-shrink-0 sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base sm:text-lg">🪪</span>
                <h3 className="text-sm sm:text-base font-extrabold font-['Alexandria'] text-slate-900 truncate">
                  البطاقة الشاملة — {registry.people.get(fullCardPersonKey)?.name || ''}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setFullCardPersonKey(null)}
                aria-label="إغلاق البطاقة الشاملة"
                className="min-h-[44px] px-4 py-2 rounded-full bg-stone-100 hover:bg-red-50 active:bg-red-100 text-stone-800 hover:text-red-700 border border-stone-200/90 font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95 flex-shrink-0"
                title="إغلاق البطاقة الشاملة والعودة لتصفح الفرع"
              >
                <span className="text-base leading-none font-black">✕</span>
                <span>إغلاق</span>
              </button>
            </div>

            {/* Comprehensive Member Details Body (Matching Tree Section Card) */}
            <PersonDetailDrawer
              personKey={fullCardPersonKey}
              registry={registry}
              isModalView={true}
              onSelectPerson={(key) => {
                setFullCardPersonKey(key);
                handleOpenPerson(key);
              }}
              onClose={() => setFullCardPersonKey(null)}
              onGoToTree={(key) => {
                setFullCardPersonKey(null);
                if (onSelectPerson) {
                  onSelectPerson(key);
                } else {
                  onSwitchToFullTree(key);
                }
              }}
              onAddChild={(parentKey) => {
                setFullCardPersonKey(null);
                onOpenAddModal(parentKey);
              }}
              onEditPerson={(personKey) => {
                setFullCardPersonKey(null);
                onOpenEditModal(personKey);
              }}
              onDeletePerson={(personKey) => {
                setFullCardPersonKey(null);
                onDeletePerson?.(personKey);
              }}
              onUpdateNote={(personKey, note) => onUpdateNote?.(personKey, note)}
              onChangePhoto={(personKey) => {
                setFullCardPersonKey(null);
                onChangePhoto?.(personKey);
              }}
              onOpenCertificate={(personKey) => {
                setFullCardPersonKey(null);
                onOpenCertificate(personKey);
              }}
              isAuthorized={isAuthorized}
              isPrivacyRestricted={isPrivacyRestricted}
              onSaveSpouse={onSaveSpouse}
              onDeleteSpouse={onDeleteSpouse}
              onSaveMother={onSaveMother}
              onDeleteMother={onDeleteMother}
              onUpdateDeathStatus={onUpdateDeathStatus}
              onUpdateBirthDate={onUpdateBirthDate}
              archivalPhotos={archivalPhotos}
              onOpenGraves={(key) => {
                setFullCardPersonKey(null);
                onOpenGraves?.(key);
              }}
            />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
