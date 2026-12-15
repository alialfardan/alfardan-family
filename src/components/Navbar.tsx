import React, { useRef, useState, useEffect } from 'react';
import { ActiveTab, FamilyTreeProcessed } from '../types/family';
import { isStaticProductionHost } from '../utils/apiClient';
import { isDarkActive, setThemePref, watchSystemTheme } from '../utils/theme';
import {
  Plus,
  GitBranch,
  BookOpen,
  BarChart3,
  Users,
  Download,
  FileText,
  Lock,
  Unlock,
  Moon,
  Sun,
  ShieldCheck,
  Award,
  UploadCloud,
  Phone,
  Bell,
  BellRing,
  Eye,
  EyeOff,
  ClipboardCheck
} from 'lucide-react';

interface NavbarProps {
  currentTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  registry: FamilyTreeProcessed;
  onSelectPerson: (key: string, opts?: { reveal?: boolean; center?: boolean }) => void;
  onOpenAddModal: () => void;
  onOpenBackupModal: () => void;
  hasUnsavedChanges?: boolean;
  onShowToast?: (message: string) => void;
  isAuthorized?: boolean;
  onOpenAuthModal?: () => void;
  onOpenSearchResults?: (query: string) => void;
  onSaveForPublish?: () => void;
  isSavingForPublish?: boolean;
  isNotificationsGranted?: boolean;
  onEnableNotifications?: () => void;
  privacyModeEnabled?: boolean;
  onTogglePrivacyMode?: (enabled: boolean) => void;
  isFamilyMember?: boolean;
  onUnlockFamilyMode?: () => void;
  onLockFamilyMode?: () => void;
  onOpenFamilyGate?: () => void;
  adminRole?: 'owner' | 'moderator' | null;
  reviewBadge?: number;
  onOpenModeration?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onTabChange,
  registry,
  onOpenAddModal,
  onOpenBackupModal,
  isAuthorized = false,
  onOpenAuthModal,
  onSaveForPublish,
  isSavingForPublish = false,
  privacyModeEnabled = true,
  onTogglePrivacyMode,
  isFamilyMember = false,
  onOpenFamilyGate,
  adminRole = null,
  reviewBadge = 0,
  onOpenModeration,
  isNotificationsGranted = false,
  onEnableNotifications,
  onShowToast,
}) => {
  const isModerator = adminRole === 'moderator';
  const headerRef = useRef<HTMLElement>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return isDarkActive();
    } catch {
      return false;
    }
  });
  useEffect(() => watchSystemTheme(setIsDark), []);
  const toggleTheme = () => setIsDark(setThemePref(isDark ? 'light' : 'dark'));
  const [headerHeight, setHeaderHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const updateHeight = () => {
      const h = el.offsetHeight;
      if (h > 0) {
        setHeaderHeight(h);
      }
    };

    updateHeight();

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateHeight) : null;
    if (observer) {
      observer.observe(el);
    }
    window.addEventListener('resize', updateHeight);

    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', updateHeight);
    };
  }, [isAuthorized, privacyModeEnabled]);

  // جرس الإشعارات (في الرئيسية فقط): بخط ذهبي ونقطة تنبض حين لم تُفعَّل، وذهبي مضيء حين تُفعَّل
  const bellButton =
    currentTab === 'home' && onEnableNotifications ? (
      <button
        type="button"
        onClick={() => (isNotificationsGranted ? onShowToast?.('الإشعارات مفعّلة على هذا الجهاز ✓') : onEnableNotifications())}
        aria-label={isNotificationsGranted ? 'الإشعارات مفعّلة' : 'تفعيل إشعارات العائلة'}
        title={isNotificationsGranted ? 'الإشعارات مفعّلة' : 'تفعيل الإشعارات'}
        className={`relative min-h-[44px] min-w-[44px] w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 cursor-pointer border motion-safe:transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
          isNotificationsGranted
            ? 'bg-gradient-to-br from-amber-300 to-amber-500 border-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
            : 'bg-amber-50 border-amber-200 hover:border-amber-400'
        }`}
      >
        {isNotificationsGranted ? (
          <BellRing className="w-5 h-5 text-[var(--hds-gold-ink)] fill-[var(--hds-gold-ink)]/20" />
        ) : (
          <>
            <Bell className="w-5 h-5 text-amber-600" />
            <span aria-hidden className="absolute top-2 right-2.5 flex w-2.5 h-2.5">
              <span className="absolute inline-flex w-full h-full rounded-full bg-amber-500 opacity-70 motion-safe:animate-ping" />
              <span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white" />
            </span>
          </>
        )}
      </button>
    ) : null;

  // مفتاح الوضع الليلي: شمس خفيفة ↔ قمر خفيف، والدائرة تنزلق بينهما
  const themeSwitch = (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={toggleTheme}
      aria-label={isDark ? 'التحويل إلى الوضع النهاري' : 'التحويل إلى الوضع الليلي'}
      title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
      className="hv3-theme min-h-[44px] min-w-[44px] px-1 max-[389px]:px-0 flex items-center justify-center flex-shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
    >
      {/* الهواتف الصغيرة جداً (أقل من 390): زر دائري بأيقونة الوضع الحالي ليتسع العنوان مع جرس الإشعارات */}
      <span
        aria-hidden
        className={`hidden max-[389px]:flex w-11 h-11 rounded-full border items-center justify-center ${
          isDark ? 'bg-emerald-950 border-emerald-700' : 'bg-amber-50 border-amber-200'
        }`}
      >
        {isDark ? <Moon className="w-[18px] h-[18px] text-amber-300 fill-amber-300/30" /> : <Sun className="w-[18px] h-[18px] text-amber-500" />}
      </span>
      <span
        dir="ltr"
        className={`max-[389px]:hidden relative w-[64px] h-[32px] rounded-full border flex items-center justify-between px-[7px] motion-safe:transition-colors motion-safe:duration-300 ${
          isDark ? 'bg-emerald-950 border-emerald-700' : 'bg-amber-50 border-amber-200'
        }`}
      >
        <Sun className={`w-[15px] h-[15px] ${isDark ? 'text-amber-300/40' : 'text-amber-500/50'}`} />
        <Moon className={`w-[14px] h-[14px] ${isDark ? 'text-emerald-200/50' : 'text-slate-400/60'}`} />
        <span
          className={`absolute top-[3px] left-[3px] w-[24px] h-[24px] rounded-full shadow-md flex items-center justify-center motion-safe:transition-all motion-safe:duration-300 ease-out ${
            isDark ? 'translate-x-[32px] bg-emerald-800 ring-1 ring-emerald-600' : 'translate-x-0 bg-white ring-1 ring-amber-200'
          }`}
        >
          {isDark ? (
            <Moon className="w-[13px] h-[13px] text-amber-300 fill-amber-300/30" />
          ) : (
            <Sun className="w-[14px] h-[14px] text-amber-500" />
          )}
        </span>
      </span>
    </button>
  );

  // زر «أنا من العائلة» (للزوار، بجانب مفتاح الشمس والقمر)
  const familyButton = privacyModeEnabled && onOpenFamilyGate ? (
    <button
      type="button"
      onClick={onOpenFamilyGate}
      title={isFamilyMember ? 'وضع العائلة مفعّل — اضغط للتحكم' : 'أدخل الرمز السري لأفراد العائلة لعرض الشجرة كاملة'}
      aria-label={isFamilyMember ? 'وضع العائلة مفعّل' : 'أنا من العائلة'}
      className={`hv3-family min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 px-0 sm:px-3 rounded-full border-2 text-xs sm:text-sm font-extrabold font-['Alexandria'] whitespace-nowrap flex-shrink-0 shadow-sm active:scale-95 transition-all cursor-pointer ${
        isFamilyMember
          ? 'bg-emerald-800 hover:bg-emerald-900 text-white border-amber-400'
          : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-400'
      }`}
    >
      {isFamilyMember ? <Unlock className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-amber-300 flex-shrink-0" /> : <Lock className="w-[18px] h-[18px] sm:w-4 sm:h-4 text-amber-600 flex-shrink-0" />}
      <span className="hidden sm:inline">{isFamilyMember ? 'وضع العائلة مفعّل' : 'أنا من العائلة'}</span>
    </button>
  ) : null;

  // زر خصوصية النساء (للمشرف)
  const privacyButton = onTogglePrivacyMode ? (
    <button
      type="button"
      onClick={() => onTogglePrivacyMode(!privacyModeEnabled)}
      className={`min-h-[44px] flex items-center gap-1.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer flex-shrink-0 shadow-2xs active:scale-95 ${
        privacyModeEnabled
          ? 'bg-rose-50 hover:bg-rose-100 text-rose-900 border-rose-300'
          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
      }`}
      title={
        privacyModeEnabled
          ? 'نظام خصوصية النساء للزوار: مفعّل حالياً (يخفي أسماء النساء عن الزوار حتى إدخال كلمة مرور العائلة) — اضغط لإيقافه'
          : 'نظام خصوصية النساء للزوار: متوقف حالياً (تظهر الشجرة كاملة لجميع الزوار بدون كلمة مرور) — اضغط لتفعيله'
      }
    >
      {privacyModeEnabled ? (
        <EyeOff className="w-4 h-4 text-rose-600 flex-shrink-0" />
      ) : (
        <Eye className="w-4 h-4 text-emerald-600 flex-shrink-0" />
      )}
      <span className="hidden xl:inline">خصوصية النساء: {privacyModeEnabled ? 'مفعّلة 🔒' : 'متوقفة 🔓'}</span>
      <span className="xl:hidden">{privacyModeEnabled ? 'الخصوصية 🔒' : 'الخصوصية 🔓'}</span>
    </button>
  ) : null;

  // زر إضافة فرد (للمشرف)
  const addMemberButton = (
    <button
      onClick={onOpenAddModal}
      className="min-h-[44px] flex items-center gap-1 px-3 bg-emerald-800 hover:bg-emerald-900 active:scale-95 text-white rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-all flex-shrink-0 cursor-pointer"
      title="إضافة فرد جديد"
    >
      <Plus className="w-4 h-4 flex-shrink-0" />
      <span>إضافة فرد</span>
    </button>
  );

  // زر المراجعات (المشرف العام) أو «تعديلاتي» (المشرف)
  const moderationButton = onOpenModeration && adminRole ? (
    <button
      type="button"
      onClick={onOpenModeration}
      className={`relative min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 px-2.5 rounded-xl border transition-colors flex-shrink-0 cursor-pointer text-xs font-bold ${
        reviewBadge > 0
          ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
      }`}
      title={isModerator ? 'تعديلاتي وتقريري' : 'مراجعة تعديلات المشرفين'}
      aria-label={isModerator ? `تعديلاتي${reviewBadge ? ` (${reviewBadge} بانتظار المراجعة)` : ''}` : `المراجعات${reviewBadge ? ` (${reviewBadge})` : ''}`}
    >
      <ClipboardCheck className="w-4 h-4 flex-shrink-0" />
      <span className={isModerator ? '' : 'hidden xl:inline'}>{isModerator ? 'تعديلاتي' : 'المراجعات'}</span>
      {reviewBadge > 0 && (
        <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-5 px-1 rounded-full bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-white">
          {reviewBadge}
        </span>
      )}
    </button>
  ) : null;

  // زر النسخة الاحتياطية (للمشرف)
  const backupButton = (
    <button
      onClick={onOpenBackupModal}
      className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 px-2.5 text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-xl border border-slate-200 transition-colors flex-shrink-0 cursor-pointer text-xs font-bold"
      title={isStaticProductionHost() ? 'تنزيل نسخة احتياطية من الشجرة' : 'إعدادات GitHub والنسخ الاحتياطي وإدارة البيانات'}
      aria-label="نسخة احتياطية"
    >
      <Download className="w-4 h-4 flex-shrink-0" />
      <span className="hidden xl:inline">{isStaticProductionHost() ? 'نسخة احتياطية' : 'GitHub والنسخ'}</span>
    </button>
  );

  return (
    <>
      {/* Top Navbar */}
      <header
        ref={headerRef}
        // في الآيفون (التطبيق المثبّت وملء الشاشة) تمتد الصفحة تحت شريط الساعة والبطارية:
        // نترك مسافة بقدره حتى لا يختفي الرأس تحته (تساوي صفراً في بقية الأجهزة)
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        className={`hv3-header sticky top-0 w-full right-0 left-0 z-40 backdrop-blur-md border-b font-['Readex_Pro',sans-serif] transition-colors ${
          isAuthorized
            ? isModerator
              ? 'bg-amber-50/95 border-amber-300'
              : 'bg-emerald-100/95 border-emerald-300'
            : 'bg-white/95 border-stone-200/80'
        }`}
      >
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          {/* الصف الأول: الشعار واسم الموقع دائماً كاملين */}
          <div className="flex items-center justify-between gap-3 min-h-16 sm:min-h-18 py-2">
            <div
              className="flex items-center gap-2.5 sm:gap-3.5 cursor-pointer min-w-0"
              onClick={() => onTabChange('home')}
            >
              <div className="hv3-brand relative w-10 h-10 sm:w-11 sm:h-11 rounded-2xl overflow-hidden ring-2 ring-amber-500/30 shadow-md flex-shrink-0">
                <img src="/heritage/logo-family-sm.webp" alt="شعار عائلة الفردان" className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <h1 className="hv3-sitename text-base sm:text-lg font-bold font-['Alexandria'] text-slate-900 tracking-tight leading-tight whitespace-nowrap">
                    شجرة عائلة الفردان
                  </h1>
                  <span className="hv3-badge-gold hidden md:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
                    النسخة المعتمدة
                  </span>
                  <span className="hv3-badge-sync hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap" title="متصل بقاعدة البيانات السحابية الحية (Firestore)">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    مزامنة لحظية
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                  {isModerator ? 'وضع المشرف · التعديلات تنتظر الموافقة' : `ذرية الفردان الكرزكاني · ${registry.stats.totalCount} اسماً`}
                </p>
              </div>
            </div>

            {/* يسار الصف الأول */}
            <div className="flex items-center gap-2 max-[389px]:gap-1 flex-shrink-0">
              {isAuthorized ? (
                /* المشرف على الكمبيوتر: كل الأدوات في صف واحد */
                <>
                  {/* الهاتف والتابلت: زر المراجعات بجانب الشعار */}
                  <div className="xl:hidden">{moderationButton}</div>
                  <div className="hidden xl:flex items-center gap-2">
                    {!isModerator && privacyButton}
                    {bellButton}
                    {themeSwitch}
                    {moderationButton}
                    {addMemberButton}
                    {backupButton}
                  </div>
                </>
              ) : (
                <>
                  {familyButton}
                  {bellButton}
                  {themeSwitch}
                  <button
                    onClick={onOpenAuthModal}
                    className="hv3-admin hidden xl:flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-emerald-900 rounded-xl border border-slate-200 hover:border-emerald-300 transition-all text-sm font-bold flex-shrink-0 shadow-2xs active:scale-95 cursor-pointer"
                    title="بوابة المشرفين والمصرح لهم فقط"
                  >
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                    <span>دخول المشرف</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* الصف الثاني للمشرف على الهاتف والتابلت: الخصوصية والإضاءة تحت الشعار، والإضافة والنسخة في الطرف الآخر */}
          {isAuthorized && (
            <div className="xl:hidden flex items-center justify-between gap-2 pb-2.5">
              <div className="flex items-center gap-1.5">
                {!isModerator && privacyButton}
                {bellButton}
                {themeSwitch}
              </div>
              <div className="flex items-center gap-1.5">
                {addMemberButton}
                {backupButton}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Fixed Right-Side Navigation Rail - Aligned seamlessly right below Header on all devices */}
      <aside
        aria-label="التنقل الرئيسي"
        style={headerHeight ? { top: `${headerHeight}px` } : undefined}
        className="hv3-rail mobile-bottom-nav fixed right-0 top-16 sm:top-18 bottom-0 z-30 w-16 sm:w-20 lg:w-22 bg-white/95 backdrop-blur-md border-l border-stone-200/70 shadow-sm flex flex-col justify-between gap-2 items-center pt-4 pb-24 sm:pb-6 px-1 select-none overflow-y-auto scrollbar-none"
      >
        {/* 1. الرئيسية وتصفح الذرية */}
        <button
          onClick={() => onTabChange('home')}
          className={`w-full min-h-[48px] flex flex-col items-center justify-center py-1 sm:py-1.5 px-1 rounded-2xl transition-all ${
            currentTab === 'home'
              ? 'text-emerald-800 font-bold'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
          }`}
          title="الرئيسية وتصفح الذرية"
        >
          <div
            className={`p-1.5 rounded-2xl transition-all ${
              currentTab === 'home'
                ? 'bg-emerald-800 text-white shadow-md scale-105'
                : 'text-slate-600'
            }`}
          >
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight text-center leading-tight mt-0.5 truncate max-w-full">
            الرئيسية
          </span>
        </button>

        {/* 2. الشجرة التفاعلية */}
        <button
          onClick={() => onTabChange('tree')}
          className={`w-full min-h-[48px] flex flex-col items-center justify-center py-1 sm:py-1.5 px-1 rounded-2xl transition-all ${
            currentTab === 'tree'
              ? 'text-emerald-800 font-bold'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
          }`}
          title="الشجرة التفاعلية"
        >
          <div
            className={`p-1.5 rounded-2xl transition-all ${
              currentTab === 'tree'
                ? 'bg-emerald-800 text-white shadow-md scale-105'
                : 'text-slate-600'
            }`}
          >
            <GitBranch className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight text-center leading-tight mt-0.5 truncate max-w-full">
            الشجرة
          </span>
        </button>

        {/* 3. سجل العائلة */}
        <button
          onClick={() => onTabChange('record')}
          className={`w-full min-h-[48px] flex flex-col items-center justify-center py-1 sm:py-1.5 px-1 rounded-2xl transition-all ${
            currentTab === 'record' || currentTab === 'directory' || currentTab === 'about' || currentTab === 'graves'
              ? 'text-emerald-800 font-bold'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
          }`}
          title="سجل العائلة"
        >
          <div
            className={`p-1.5 rounded-2xl transition-all ${
              currentTab === 'record' || currentTab === 'directory' || currentTab === 'about' || currentTab === 'graves'
                ? 'bg-emerald-800 text-white shadow-md scale-105'
                : 'text-slate-600'
            }`}
          >
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight text-center leading-tight mt-0.5 max-w-full">
            سجل العائلة
          </span>
        </button>

        {/* 5. أعلام العائلة */}
        <button
          onClick={() => onTabChange('heritage')}
          className={`w-full min-h-[48px] flex flex-col items-center justify-center py-1 sm:py-1.5 px-1 rounded-2xl transition-all ${
            currentTab === 'heritage' || currentTab === 'notables' || currentTab === 'videos' || currentTab === 'memories'
              ? 'text-emerald-800 font-bold'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
          }`}
          title="أعلام ورجالات عائلة الفردان"
        >
          <div
            className={`p-1.5 rounded-2xl transition-all ${
              currentTab === 'heritage' || currentTab === 'notables' || currentTab === 'videos' || currentTab === 'memories'
                ? 'bg-emerald-800 text-white shadow-md scale-105'
                : 'text-slate-600'
            }`}
          >
            <Award className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight text-center leading-tight mt-0.5 max-w-full">
            أعلام العائلة
          </span>
        </button>

        {/* 6. الوثائق والمخطوطات */}
        <button
          onClick={() => onTabChange('doc')}
          className={`w-full min-h-[48px] flex flex-col items-center justify-center py-1 sm:py-1.5 px-1 rounded-2xl transition-all ${
            currentTab === 'doc' || currentTab === 'photos'
              ? 'text-emerald-800 font-bold'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
          }`}
          title="الوثائق والمخطوطات والأرشيف التاريخي"
        >
          <div
            className={`p-1.5 rounded-2xl transition-all ${
              currentTab === 'doc' || currentTab === 'photos'
                ? 'bg-emerald-800 text-white shadow-md scale-105'
                : 'text-slate-600'
            }`}
          >
            <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight text-center leading-tight mt-0.5 truncate max-w-full">
            الوثائق
          </span>
        </button>

        {/* 7. التواصل وفريق العمل — مخفي في شريط الهاتف (موجود أسفل الصفحة الرئيسية) */}
        <button
          onClick={() => onTabChange('contact')}
          className={`max-sm:!hidden w-full min-h-[48px] flex flex-col items-center justify-center py-1 sm:py-1.5 px-1 rounded-2xl transition-all ${
            currentTab === 'contact'
              ? 'text-emerald-800 font-bold'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/60'
          }`}
          title="صفحة التواصل وفريق العمل والتحقيق"
        >
          <div
            className={`p-1.5 rounded-2xl transition-all ${
              currentTab === 'contact'
                ? 'bg-emerald-800 text-white shadow-md scale-105'
                : 'text-slate-600'
            }`}
          >
            <Phone className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight text-center leading-tight mt-0.5 truncate max-w-full">
            التواصل
          </span>
        </button>


        {/* زر نشر واعتماد التعديلات في الهاتف للمشرف فقط */}
        {isAuthorized && onSaveForPublish && (
          <button
            onClick={onSaveForPublish}
            disabled={isSavingForPublish}
            className="w-full flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl bg-gradient-to-b from-emerald-700 to-emerald-800 text-white shadow-sm active:scale-95 transition-all my-1 cursor-pointer disabled:opacity-50"
            title="نشر واعتماد كافة التعديلات سحابياً فوراً"
          >
            <div className="p-1 rounded-xl bg-white/20 text-white">
              <UploadCloud className="w-3.5 h-3.5 text-emerald-100" />
            </div>
            <span className="text-[8px] font-bold tracking-tight text-center leading-tight mt-1 truncate max-w-full">
              {isSavingForPublish ? 'نشر...' : 'نشر 🚀'}
            </span>
          </button>
        )}

        {/* زر دخول / حالة المشرف */}
        <div className="w-full flex flex-col items-center gap-2">
        <div className="w-8 border-t border-stone-200" aria-hidden="true" />
        <button
          onClick={onOpenAuthModal}
          className={`w-full min-h-[48px] flex flex-col items-center justify-center py-1 px-1 rounded-2xl transition-all active:scale-95 ${
            isAuthorized ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-700'
          }`}
          title={isAuthorized ? 'وضع المشرف المصرح له' : 'دخول المشرف'}
        >
          <div className={`p-1.5 rounded-xl ${isAuthorized ? 'bg-emerald-100 text-emerald-700' : 'text-slate-500'}`}>
            {isAuthorized ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
          </div>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight text-center leading-tight mt-0.5 truncate max-w-full">
            {isAuthorized ? 'مشرف' : 'دخول'}
          </span>
        </button>
        </div>
      </aside>
    </>
  );
};
