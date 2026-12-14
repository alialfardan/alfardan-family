import React, { useState, useMemo, useEffect, useRef, Suspense } from 'react';
import { createPortal } from 'react-dom';
import PhotoWatermark from './PhotoWatermark';
import {
  formatHijriAr,
  hijriYearRangeAr,
  formatGregorianAr,
  buildHijriLookahead,
  nextHijriAnniversary,
  nextGregorianAnniversary,
  todayYMD,
  daysUntilLabel,
  anniversaryOrdinal,
  AnniversaryInfo
} from '../utils/hijri';
import { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import {
  formatLineageString,
  BRANCH_COLORS,
  normalizeArabic,
  getArabicInitial,
  getGraveMapLink,
  computeAgeAtDeath,
} from '../data/treeManager';
import { MemberAvatar, getSilhouetteDataUri } from './MemberAvatar';
import MemorialShareModal from './MemorialShareModal';
import KhatmaStartModal from '../khatma/KhatmaStartModal';
import { buildMemorialInfo } from '../utils/memorialInfo';
import type { MemorialInfo } from '../utils/memorialShare';
import { Search, X, Camera, Image as ImageIcon, ZoomIn } from 'lucide-react';
import { isLazyGraveUrl, loadGravePhoto, deleteGravePhoto, parseGraveUrl, saveGravePhoto } from '../firebase/gravePhotoStore';

/**
 * صورة قبر تُحمَّل فقط عندما تقترب من الشاشة (توفيراً لقراءات Firestore).
 * الروابط القديمة (cloud: أو روابط عادية) تُعرض مباشرة كما كانت.
 */
const GraveImage: React.FC<{
  url?: string | null;
  resolveImage?: (url?: string | null) => string | null;
  render: (src: string | null, loading: boolean) => React.ReactNode;
}> = ({ url, resolveImage, render }) => {
  const lazy = isLazyGraveUrl(url);
  const holderRef = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);
  const [lazySrc, setLazySrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!lazy) return;
    setLazySrc(null);
    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: '300px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [lazy, url]);

  useEffect(() => {
    if (!lazy || !near || !url) return;
    let alive = true;
    setLoading(true);
    loadGravePhoto(url).then(src => {
      if (!alive) return;
      setLazySrc(src);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [lazy, near, url]);

  if (!lazy) {
    const src = url ? (resolveImage ? resolveImage(url) : url) : null;
    return <>{render(src, false)}</>;
  }
  return <div ref={holderRef}>{render(lazySrc, loading || (!near && !lazySrc))}</div>;
};

// خريطة المقابر تُحمَّل عند فتحها فقط
const GravesMapView = React.lazy(() => import('./GravesMapView'));

export interface DeathRecordPatch {
  isDeceased?: boolean;
  deathDate?: string | null;
  deathYear?: number | null;
  deathPlace?: string | null;
  burialPlace?: string | null;
  ageAtDeath?: number | null;
  graveMapUrl?: string | null;
  graveImageUrl?: string | null;
}

interface FamilyGravesViewProps {
  registry: FamilyTreeProcessed;
  isAuthorized?: boolean;
  /** المشاركة لأفراد العائلة والمشرفين فقط (لا للزائر) */
  canShare?: boolean;
  isPrivacyRestricted?: boolean;
  onSelectPerson: (key: string, opts?: { reveal?: boolean; center?: boolean }) => void;
  onOpenPersonDetail: (key: string) => void;
  onSwitchToHub: () => void;
  onUpdateDeathRecord?: (personKey: string, data: DeathRecordPatch) => void;
  onUploadGravePhoto?: (personKey: string, dataUrl: string) => Promise<void> | void;
  resolveImage?: (url?: string | null) => string | null;
  focusPersonKey?: string | null;
  onFocusHandled?: () => void;
}

/** راحل من خارج العائلة (زوج/زوجة أحد أفراد العائلة) يُعرض في السجل */
type GravePerson = ProcessedPerson & { spouseOwnerKey?: string; spouseOrigin?: string };

/** مفتاح الزوج/الزوجة من خارج العائلة: xs~<مفتاح الفرد>~<معرّف الزوج> */
export const EXTERNAL_SPOUSE_PREFIX = 'xs~';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

function formatArabicDeathDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return dateStr;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (month < 1 || month > 12) return dateStr;
  return `${day} ${ARABIC_MONTHS[month - 1]} ${year}`;
}

function getEffectiveDeathYear(person: ProcessedPerson): number | null {
  if (typeof person.deathYear === 'number' && !isNaN(person.deathYear)) {
    return person.deathYear;
  }
  if (person.deathDate) {
    const m = person.deathDate.trim().match(/^(\d{4})/);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

function getDeathSortValue(person: ProcessedPerson): number | null {
  if (person.deathDate) {
    const m = person.deathDate.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) {
      return (
        parseInt(m[1], 10) * 10000 +
        parseInt(m[2], 10) * 100 +
        parseInt(m[3], 10)
      );
    }
  }
  const yr = getEffectiveDeathYear(person);
  if (yr !== null) {
    return yr * 10000 + 101;
  }
  return null;
}

export const FamilyGravesView: React.FC<FamilyGravesViewProps> = ({
  registry,
  isAuthorized = false,
  canShare = false,
  isPrivacyRestricted = false,
  onSelectPerson,
  onSwitchToHub,
  onUpdateDeathRecord,
  onUploadGravePhoto,
  resolveImage,
  focusPersonKey,
  onFocusHandled,
}) => {
  // Search & Filter states
  const [query, setQuery] = useState('');
  const [isSuggestOpen, setIsSuggestOpen] = useState<boolean>(false);
  const [showSearchFab, setShowSearchFab] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [selectedGender, setSelectedGender] = useState<'all' | 'm' | 'f'>('all');
  const [selectedBurialPlace, setSelectedBurialPlace] = useState<string>('all');
  const [selectedDeathPeriod, setSelectedDeathPeriod] = useState<string>('all');
  const [onlyWithGraveMap, setOnlyWithGraveMap] = useState<boolean>(false);
  const [onlyWithPhoto, setOnlyWithPhoto] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name' | 'age'>('newest');
  const [visibleCount, setVisibleCount] = useState<number>(30);
  const [shareInfo, setShareInfo] = useState<MemorialInfo | null>(null);
  const [khatmaInfo, setKhatmaInfo] = useState<MemorialInfo | null>(null);
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [pendingScrollKey, setPendingScrollKey] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);

  // Lightbox state for grave image
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  // Admin Edit Modal state
  const [editingPersonKey, setEditingPersonKey] = useState<string | null>(null);
  const [editDeathDate, setEditDeathDate] = useState<string>('');
  const [editDeathYear, setEditDeathYear] = useState<string>('');
  const [editDeathPlace, setEditDeathPlace] = useState<string>('');
  const [editBurialPlace, setEditBurialPlace] = useState<string>('');
  const [editAgeAtDeath, setEditAgeAtDeath] = useState<string>('');
  const [editGraveMapUrl, setEditGraveMapUrl] = useState<string>('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [graveUploadMsg, setGraveUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Reset pagination to 30 when search, filters, or sort change
  useEffect(() => {
    setVisibleCount(30);
  }, [
    query,
    selectedBranch,
    selectedGender,
    selectedBurialPlace,
    selectedDeathPeriod,
    onlyWithGraveMap,
    onlyWithPhoto,
    sortBy,
  ]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Observe search container visibility to show/hide floating "العودة للبحث" button
  useEffect(() => {
    const el = searchContainerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowSearchFab(!entry.isIntersecting);
      },
      { threshold: 0 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  // All deceased members (+ الأزواج والزوجات من خارج العائلة المسجلون كمتوفين)
  const { deceasedMembers, gravePeople } = useMemo(() => {
    const list: GravePerson[] = [];
    const map = new Map<string, GravePerson>();
    registry.people.forEach((p) => {
      if (p.deleted) return;
      if (p.isDeceased) {
        list.push(p);
      }
      (p.spouses || []).forEach((sp) => {
        if (sp.isFromFamily || !sp.isDeceased || !sp.id || !sp.name?.trim()) return;
        const key = `${EXTERNAL_SPOUSE_PREFIX}${p.key}~${sp.id}`;
        if (map.has(key)) return;
        const ext = {
          key,
          name: sp.name.trim(),
          gender: p.gender === 'f' ? 'm' : 'f',
          parentKey: undefined,
          childrenKeys: [],
          generation: p.generation,
          branch: p.branch,
          branchName: p.branchName,
          deleted: false,
          photo: undefined,
          isDeceased: true,
          deathYear: sp.deathYear ?? null,
          deathDate: sp.deathDate ?? null,
          deathPlace: sp.deathPlace ?? null,
          burialPlace: sp.burialPlace ?? null,
          ageAtDeath: sp.ageAtDeath ?? null,
          graveMapUrl: sp.graveMapUrl ?? null,
          graveImageUrl: sp.graveImageUrl ?? null,
          spouseOwnerKey: p.key,
          spouseOrigin: sp.familyOrigin
        } as unknown as GravePerson;
        map.set(key, ext);
        list.push(ext);
      });
    });
    return { deceasedMembers: list, gravePeople: map };
  }, [registry]);

  /** سطر النسب: لأفراد العائلة «بن/بنت ...»، وللزوج/الزوجة من الخارج «زوجة فلان» */
  const lineageOf = (p: GravePerson): string => {
    if (p.spouseOwnerKey) {
      const owner = registry.people.get(p.spouseOwnerKey);
      const ownerLine = owner ? formatLineageString(owner.key, registry.people) : '';
      return `${p.gender === 'f' ? 'زوجة' : 'زوج'} ${ownerLine}`.trim();
    }
    return formatLineageString(p.key, registry.people);
  };

  // Search autocomplete suggestions (from deceasedMembers only, max 10)
  const suggestions = useMemo(() => {
    const normQ = normalizeArabic(query).trim();
    if (!normQ) return [];

    const startsWithList: GravePerson[] = [];
    const containsList: GravePerson[] = [];
    const seen = new Set<string>();

    for (const p of deceasedMembers) {
      const normName = normalizeArabic(p.name).trim();
      if (normName.startsWith(normQ)) {
        startsWithList.push(p);
        seen.add(p.key);
      }
    }

    for (const p of deceasedMembers) {
      if (seen.has(p.key)) continue;
      const normName = normalizeArabic(p.name).trim();
      const normLineage = normalizeArabic(lineageOf(p)).trim();
      if (normName.includes(normQ) || normLineage.includes(normQ)) {
        containsList.push(p);
        seen.add(p.key);
      }
    }

    return [...startsWithList, ...containsList].slice(0, 10);
  }, [query, deceasedMembers, registry.people]);

  const handleSelectSuggestion = (personKey: string) => {
    setIsSuggestOpen(false);
    setQuery('');
    setSelectedBranch('all');
    setSelectedGender('all');
    setSelectedBurialPlace('all');
    setSelectedDeathPeriod('all');
    setOnlyWithGraveMap(false);
    setOnlyWithPhoto(false);
    setSortBy('newest');
    setHighlightedKey(personKey);
    setPendingScrollKey(personKey);
  };

  // Existing cemeteries from the actual data
  const existingCemeteries = useMemo(() => {
    const set = new Set<string>();
    deceasedMembers.forEach((p) => {
      const place = p.burialPlace?.trim();
      if (place) {
        set.add(place);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [deceasedMembers]);

  // Helper to resolve grave image URL
  const getResolvedGraveImage = (url?: string | null): string | null => {
    if (!url) return null;
    if (resolveImage) return resolveImage(url);
    return url;
  };

  // ذكرى الوفاة خلال الأيام القادمة (هجري وميلادي) — قراءة فقط
  const ANNIVERSARY_WINDOW_DAYS = 7;
  const upcomingAnniversaries = useMemo(() => {
    const today = todayYMD();
    let lookahead: ReturnType<typeof buildHijriLookahead> | null = null;
    try {
      lookahead = buildHijriLookahead(today, ANNIVERSARY_WINDOW_DAYS);
    } catch {
      lookahead = null;
    }
    const items: Array<{ person: ProcessedPerson; events: AnniversaryInfo[]; soonest: number }> = [];
    for (const p of deceasedMembers) {
      if (!p.deathDate) continue;
      const events: AnniversaryInfo[] = [];
      const h = lookahead ? nextHijriAnniversary(p.deathDate, lookahead) : null;
      const g = nextGregorianAnniversary(p.deathDate, today, ANNIVERSARY_WINDOW_DAYS);
      if (h) events.push(h);
      if (g) events.push(g);
      if (events.length) {
        events.sort((a, b) => a.daysUntil - b.daysUntil);
        items.push({ person: p, events, soonest: events[0].daysUntil });
      }
    }
    return items.sort((a, b) => a.soonest - b.soonest || a.person.name.localeCompare(b.person.name, 'ar'));
  }, [deceasedMembers]);
  const [showAllAnniversaries, setShowAllAnniversaries] = useState(false);

  // Filtered and sorted deceased list
  const filteredDeceased = useMemo(() => {
    const normQ = normalizeArabic(query);

    const filtered = deceasedMembers.filter((p) => {
      // Branch filter
      if (selectedBranch !== 'all' && p.branch !== selectedBranch) return false;

      // Gender filter
      if (selectedGender !== 'all' && p.gender !== selectedGender) return false;

      // Burial place filter
      if (selectedBurialPlace !== 'all') {
        if ((p.burialPlace?.trim() || '') !== selectedBurialPlace) return false;
      }

      // Death period filter
      if (selectedDeathPeriod !== 'all') {
        const yr = getEffectiveDeathYear(p);
        if (selectedDeathPeriod === 'unknown') {
          if (yr !== null) return false;
        } else {
          if (yr === null) return false;
          if (selectedDeathPeriod === 'before_1950' && yr >= 1950) return false;
          if (selectedDeathPeriod === '1950_1979' && (yr < 1950 || yr > 1979)) return false;
          if (selectedDeathPeriod === '1980_1999' && (yr < 1980 || yr > 1999)) return false;
          if (selectedDeathPeriod === '2000_2009' && (yr < 2000 || yr > 2009)) return false;
          if (selectedDeathPeriod === '2010_2019' && (yr < 2010 || yr > 2019)) return false;
          if (selectedDeathPeriod === '2020_plus' && yr < 2020) return false;
        }
      }

      // Checkbox: has grave map location
      if (onlyWithGraveMap) {
        if (!getGraveMapLink(p.graveMapUrl)) return false;
      }

      // Checkbox: has photo (grave photo or visible personal photo)
      if (onlyWithPhoto) {
        const hasGraveImg = isLazyGraveUrl(p.graveImageUrl) || Boolean(getResolvedGraveImage(p.graveImageUrl));
        const hasPersonalImg =
          !(isPrivacyRestricted && p.gender === 'f') && Boolean(p.photo);
        if (!hasGraveImg && !hasPersonalImg) return false;
      }

      // Text query: name, lineage, burialPlace, deathPlace
      if (normQ) {
        const normName = normalizeArabic(p.name);
        const normLineage = normalizeArabic(lineageOf(p));
        const normBurial = normalizeArabic(p.burialPlace || '');
        const normDeathPlace = normalizeArabic(p.deathPlace || '');
        if (
          !normName.includes(normQ) &&
          !normLineage.includes(normQ) &&
          !normBurial.includes(normQ) &&
          !normDeathPlace.includes(normQ)
        ) {
          return false;
        }
      }

      return true;
    });

    // Sorting (those with unknown death date/year go to the end)
    filtered.sort((a, b) => {
      if (sortBy === 'name') {
        const valA = getDeathSortValue(a);
        const valB = getDeathSortValue(b);
        if (valA === null && valB !== null) return 1;
        if (valA !== null && valB === null) return -1;
        return a.name.localeCompare(b.name, 'ar');
      }

      if (sortBy === 'age') {
        const ageA = computeAgeAtDeath(a);
        const ageB = computeAgeAtDeath(b);
        if (ageA === null && ageB !== null) return 1;
        if (ageA !== null && ageB === null) return -1;
        if (ageA !== null && ageB !== null && ageA !== ageB) {
          return ageB - ageA;
        }
        const valA = getDeathSortValue(a);
        const valB = getDeathSortValue(b);
        if (valA === null && valB !== null) return 1;
        if (valA !== null && valB === null) return -1;
        return a.name.localeCompare(b.name, 'ar');
      }

      // 'newest' or 'oldest'
      const valA = getDeathSortValue(a);
      const valB = getDeathSortValue(b);
      if (valA === null && valB === null) {
        return a.name.localeCompare(b.name, 'ar');
      }
      if (valA === null) return 1;
      if (valB === null) return -1;
      if (valA !== valB) {
        return sortBy === 'newest' ? valB - valA : valA - valB;
      }
      return a.name.localeCompare(b.name, 'ar');
    });

    return filtered;
  }, [
    deceasedMembers,
    query,
    selectedBranch,
    selectedGender,
    selectedBurialPlace,
    selectedDeathPeriod,
    onlyWithGraveMap,
    onlyWithPhoto,
    sortBy,
    registry.people,
    isPrivacyRestricted,
    resolveImage,
  ]);

  const visibleDeceased = useMemo(() => {
    return filteredDeceased.slice(0, visibleCount);
  }, [filteredDeceased, visibleCount]);

  // Step 1: When focusPersonKey arrives, reset filters & search to default and trigger pendingScrollKey
  useEffect(() => {
    if (!focusPersonKey) return;
    setQuery('');
    setSelectedBranch('all');
    setSelectedGender('all');
    setSelectedBurialPlace('all');
    setSelectedDeathPeriod('all');
    setOnlyWithGraveMap(false);
    setOnlyWithPhoto(false);
    setSortBy('newest');
    setHighlightedKey(focusPersonKey);
    setPendingScrollKey(focusPersonKey);
  }, [focusPersonKey]);

  // Step 2: Ensure visibleCount includes the person's card, then scroll smoothly to it
  useEffect(() => {
    if (!pendingScrollKey) return;
    const isDefaultFilters =
      query === '' &&
      selectedBranch === 'all' &&
      selectedGender === 'all' &&
      selectedBurialPlace === 'all' &&
      selectedDeathPeriod === 'all' &&
      !onlyWithGraveMap &&
      !onlyWithPhoto;
    if (!isDefaultFilters) return;

    const idx = filteredDeceased.findIndex((p) => p.key === pendingScrollKey);
    if (idx === -1) {
      setPendingScrollKey(null);
      onFocusHandled?.();
      return;
    }

    if (visibleCount < idx + 1) {
      setVisibleCount(Math.max(30, Math.ceil((idx + 1) / 30) * 30));
      return;
    }

    const targetId = `grave-card-${pendingScrollKey}`;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setPendingScrollKey(null);
      onFocusHandled?.();
    }, 60);

    return () => window.clearTimeout(timer);
  }, [
    pendingScrollKey,
    filteredDeceased,
    visibleCount,
    query,
    selectedBranch,
    selectedGender,
    selectedBurialPlace,
    selectedDeathPeriod,
    onlyWithGraveMap,
    onlyWithPhoto,
    onFocusHandled,
  ]);

  // Step 3: Remove golden highlight ring after 3 seconds
  useEffect(() => {
    if (!highlightedKey) return;
    const timer = window.setTimeout(() => {
      setHighlightedKey(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [highlightedKey]);

  const editingPerson: GravePerson | null = editingPersonKey
    ? gravePeople.get(editingPersonKey) || registry.people.get(editingPersonKey) || null
    : null;

  const handleOpenEditModal = (person: ProcessedPerson) => {
    setEditingPersonKey(person.key);
    setEditDeathDate(person.deathDate || '');
    setEditDeathYear(
      person.deathYear
        ? String(person.deathYear)
        : getEffectiveDeathYear(person)
        ? String(getEffectiveDeathYear(person))
        : ''
    );
    setEditDeathPlace(
      person.deathPlace === null || person.deathPlace === undefined
        ? 'البحرين'
        : person.deathPlace
    );
    setEditBurialPlace(
      person.burialPlace === null || person.burialPlace === undefined
        ? 'مقبرة قرية كرزكان'
        : person.burialPlace
    );
    setEditAgeAtDeath(
      typeof person.ageAtDeath === 'number' && !isNaN(person.ageAtDeath)
        ? String(person.ageAtDeath)
        : ''
    );
    setEditGraveMapUrl(person.graveMapUrl || '');
    setGraveUploadMsg(null);
    setIsUploadingPhoto(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingPerson || !onUpdateDeathRecord) return;

    setIsUploadingPhoto(true);
    setGraveUploadMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
      });
      if (dataUrl) {
        // تُحفظ في مجموعة مستقلة (grave_photos) بمقاس 800 بكسل، ولا تُحمَّل إلا عند ظهورها على الشاشة
        const { url: graveUrl, queued } = await saveGravePhoto(editingPerson.key, dataUrl);
        onUpdateDeathRecord(editingPerson.key, { graveImageUrl: graveUrl });
        setGraveUploadMsg({
          ok: true,
          text: queued
            ? '✓ حُفظت الصورة، والرفع يكتمل في الخلفية (الاتصال بطيء). انتظر حتى يكتمل قبل رفع صورة أخرى، وأبقِ الموقع مفتوحاً.'
            : '✓ تم رفع صورة القبر'
        });
      }
    } catch (err: any) {
      const friendly = err?.code === 'previous-upload-pending' || err?.code === 'grave-hourly-cap';
      setGraveUploadMsg({
        ok: false,
        text: friendly ? err.message : `تعذّر رفع الصورة: ${err?.code || err?.message || 'خطأ غير معروف'}`
      });
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDeleteGravePhoto = () => {
    if (!editingPerson || !onUpdateDeathRecord) return;
    const currentUrl = editingPerson.graveImageUrl;
    if (isLazyGraveUrl(currentUrl)) {
      deleteGravePhoto(parseGraveUrl(currentUrl!).key).catch(() => {});
    }
    onUpdateDeathRecord(editingPerson.key, { graveImageUrl: null });
  };

  const handleSaveEditModal = () => {
    if (!editingPerson || !onUpdateDeathRecord) return;
    const trimmedDate = editDeathDate.trim() || null;
    const parsedYear = editDeathYear.trim() ? parseInt(editDeathYear.trim(), 10) : null;
    const parsedAge = editAgeAtDeath.trim() ? parseInt(editAgeAtDeath.trim(), 10) : null;

    onUpdateDeathRecord(editingPerson.key, {
      deathDate: trimmedDate,
      deathYear: parsedYear !== null && !isNaN(parsedYear) ? parsedYear : null,
      deathPlace: editDeathPlace.trim(),
      burialPlace: editBurialPlace.trim(),
      ageAtDeath: parsedAge !== null && !isNaN(parsedAge) ? parsedAge : null,
      graveMapUrl: editGraveMapUrl.trim() || null,
    });
    setEditingPersonKey(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 font-['Readex_Pro',sans-serif] overflow-x-clip">
      {/* 2. زر الرجوع إلى سجل العائلة (واحد فقط بدون تكرار) */}
      <div className="sticky top-2 z-30 pointer-events-none">
        <button
          type="button"
          onClick={onSwitchToHub}
          className="pointer-events-auto min-h-[44px] px-4 py-2 bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold rounded-2xl text-xs sm:text-sm inline-flex items-center justify-center transition-colors cursor-pointer shadow-lg shadow-emerald-900/10"
        >
          → الرجوع إلى سجل العائلة
        </button>
      </div>

      {/* 3. رأس الصفحة الفخم */}
      <div className="relative bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 rounded-3xl p-5 sm:p-8 lg:p-10 text-center overflow-hidden shadow-xl border border-emerald-950/50">
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        ></div>
        <div className="relative z-10 max-w-4xl mx-auto space-y-4">
          <p className="font-['Amiri',serif] font-bold text-white text-lg sm:text-xl break-words">
            بسم الله الرحمن الرحيم
          </p>

          <p className="font-['Amiri',serif] text-xl sm:text-2xl md:text-3xl text-amber-200 leading-loose sm:leading-[2.15] break-words">
            {'﴿الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ \u06DD الرَّحْمَٰنِ الرَّحِيمِ \u06DD مَالِكِ يَوْمِ الدِّينِ \u06DD إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ \u06DD اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ \u06DD صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ﴾'}
          </p>

          <p className="font-['Amiri',serif] text-xs sm:text-sm text-emerald-100 break-words">
            صدق الله العلي العظيم
          </p>

          <div className="w-28 sm:w-44 h-0.5 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto rounded-full opacity-80"></div>

          <p className="text-xs sm:text-sm font-bold text-amber-300 break-words">
            عن الإمام جعفر الصادق (عليه السلام):
          </p>

          <p className="font-['Amiri',serif] text-emerald-50 text-base sm:text-lg leading-relaxed max-w-3xl mx-auto break-words">
            «ليس يتبع الرجلَ بعد موته من الأجر إلا ثلاث خصال: صدقة أجراها في حياته فهي تجري بعد موته، وسنة هدى سنّها فهي يُعمل بها بعد موته، أو ولد صالح يدعو له»
          </p>

          <div className="w-28 sm:w-44 h-0.5 bg-gradient-to-r from-amber-400 to-amber-600 mx-auto rounded-full opacity-80"></div>

          <p className="font-['Amiri',serif] text-emerald-50 text-base sm:text-lg leading-relaxed max-w-3xl mx-auto break-words">
            «اللَّهُمَّ افْسَحْ لَهُمْ فِي قُبُورِهِمْ، وَنَوِّرْ لَهُمْ فِيهَا، وَاجْعَلْ قُبُورَهُمْ رِيَاضاً مِنْ رِيَاضِ الْجَنَّةِ، وَلَا تَجْعَلْهَا حُفَراً مِنْ حُفَرِ النِّيرَانِ، وَاحْشُرْهُمْ مَعَ مُحَمَّدٍ وَآلِ مُحَمَّدٍ الطَّيِّبِينَ الطَّاهِرِينَ»
          </p>
        </div>
      </div>

      {/* 4. العنوان وعدد الراحلين */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold font-['Alexandria'] text-slate-900">
          سجل الراحلين وأماكن قبورهم
        </h1>
        <p className="text-sm font-semibold text-slate-600">
          {deceasedMembers.length} من الراحلين
        </p>
      </div>

      {/* 4أ. زر خريطة المقابر والخريطة نفسها */}
      {!showMap ? (
        <button
          type="button"
          onClick={() => setShowMap(true)}
          className="w-full min-h-[56px] px-5 rounded-3xl bg-gradient-to-l from-emerald-900 via-emerald-800 to-slate-900 text-white shadow-sm flex items-center justify-between gap-3 cursor-pointer hover:shadow-md transition-shadow"
        >
          <span className="flex items-center gap-2.5">
            <span className="text-xl">🗺️</span>
            <span className="text-right">
              <span className="block text-sm font-bold font-['Alexandria'] text-amber-300">خريطة المقابر</span>
              <span className="block text-[11px] text-emerald-100/90">مواقع القبور على صور الأقمار الصناعية، والقبور القريبة منك</span>
            </span>
          </span>
          <span className="text-amber-300 text-lg">‹</span>
        </button>
      ) : (
        <Suspense
          fallback={
            <div className="h-64 rounded-3xl bg-white border border-slate-200 flex items-center justify-center text-sm text-slate-500">
              جارٍ تحميل الخريطة...
            </div>
          }
        >
          <GravesMapView
            people={deceasedMembers}
            lineageOf={lineageOf}
            isAuthorized={isAuthorized}
            onClose={() => setShowMap(false)}
            onOpenCard={(key) => {
              setShowMap(false);
              handleSelectSuggestion(key);
            }}
            onSaveLocation={(key, value) => {
              if (onUpdateDeathRecord) onUpdateDeathRecord(key, { graveMapUrl: value });
            }}
          />
        </Suspense>
      )}

      {/* 4ب. ذكرى الوفاة القريبة (هجري وميلادي) */}
      {upcomingAnniversaries.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-3xl shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-3 bg-gradient-to-l from-emerald-900 via-emerald-800 to-slate-900 text-white flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold font-['Alexandria'] text-amber-300">🕯️ ذكرى الوفاة القريبة</h2>
              <p className="text-[11px] text-emerald-100/90 mt-0.5">خلال الأيام السبعة القادمة، بالتقويمين الهجري والميلادي</p>
            </div>
            <span className="flex-shrink-0 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold">
              {upcomingAnniversaries.length}
            </span>
          </div>
          <ul className="divide-y divide-slate-100">
            {(showAllAnniversaries ? upcomingAnniversaries : upcomingAnniversaries.slice(0, 5)).map(({ person, events }) => {
              const honorific = person.gender === 'f' ? 'المرحومة' : 'المرحوم';
              const isToday = events[0].daysUntil === 0;
              return (
                <li key={`anniv-${person.key}`}>
                  <button
                    type="button"
                    onClick={() => handleSelectSuggestion(person.key)}
                    className={`w-full min-h-[56px] px-4 sm:px-5 py-2.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isToday ? 'bg-amber-50 hover:bg-amber-100' : 'hover:bg-emerald-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-slate-900 truncate">
                        {honorific} {person.name}
                      </span>
                      {(() => {
                        const gp = person as GravePerson;
                        const lineage = gp.spouseOwnerKey
                          ? lineageOf(gp)
                          : person.parentKey
                          ? `${person.gender === 'f' ? 'بنت ' : 'بن '}${formatLineageString(person.parentKey, registry.people)}`
                          : '';
                        return lineage ? (
                          <span className="block text-[11px] font-semibold text-emerald-800 truncate">{lineage}</span>
                        ) : null;
                      })()}
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        توفي{person.gender === 'f' ? 'ت' : ''} {formatGregorianAr(person.deathDate)}
                      </span>
                      <span className="block text-[11px] text-slate-500">{formatHijriAr(person.deathDate)}</span>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      {events.map((ev) => (
                        <span
                          key={ev.calendar}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                            ev.daysUntil === 0
                              ? 'bg-amber-500 text-white border-amber-500'
                              : ev.calendar === 'hijri'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {daysUntilLabel(ev.daysUntil)} · {ev.calendar === 'hijri' ? 'هجري' : 'ميلادي'} · {anniversaryOrdinal(ev.years)}
                        </span>
                      ))}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-[11px] font-['Amiri'] text-emerald-900">رحمهم الله برحمته الواسعة، ولا تنسوهم من قراءة الفاتحة</span>
            {upcomingAnniversaries.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllAnniversaries((v) => !v)}
                className="min-h-[44px] px-3 text-xs font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer flex-shrink-0"
              >
                {showAllAnniversaries ? 'عرض أقل' : `عرض الكل (${upcomingAnniversaries.length})`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 5. البحث المتقدم والفلاتر */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm space-y-4">
        {/* مربع البحث النصي مع قائمة الاقتراحات المنسدلة */}
        <div ref={searchContainerRef} className="relative">
          <div className="relative">
            <Search className="w-4 h-4 absolute right-3.5 top-3.5 text-slate-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsSuggestOpen(true);
              }}
              onFocus={() => setIsSuggestOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setIsSuggestOpen(false);
                }
              }}
              placeholder="ابحث بالاسم، النسب، المقبرة، أو مكان الوفاة..."
              className="w-full min-h-[44px] pr-10 pl-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setIsSuggestOpen(false);
                }}
                className="absolute left-2 top-1.5 min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
                title="مسح البحث"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {isSuggestOpen && query.trim() !== '' && (
            <div className="absolute top-full right-0 left-0 mt-1.5 bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[320px] overflow-y-auto z-30 p-2">
              {suggestions.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-400 font-medium">
                  لا يوجد راحل بهذا الاسم
                </div>
              ) : (
                <div className="space-y-0.5">
                  {suggestions.map((person) => {
                    const branchInfo = BRANCH_COLORS[person.branch] || BRANCH_COLORS.b0;
                    const isRestrictedFemale = isPrivacyRestricted && person.gender === 'f';
                    const honorific = person.gender === 'f' ? 'المرحومة' : 'المرحوم';
                    const parentLineage = person.spouseOwnerKey
                      ? lineageOf(person)
                      : person.parentKey
                      ? `${person.gender === 'f' ? 'بنت ' : 'بن '}${formatLineageString(
                          person.parentKey,
                          registry.people
                        )}`
                      : '';
                    const effectiveYear = getEffectiveDeathYear(person);

                    return (
                      <button
                        key={`grave-suggest-${person.key}`}
                        type="button"
                        onClick={() => handleSelectSuggestion(person.key)}
                        className="w-full min-h-[44px] flex items-center gap-2.5 p-2 hover:bg-emerald-50 rounded-xl transition-colors text-right cursor-pointer group"
                      >
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 overflow-hidden"
                          style={{
                            backgroundColor: branchInfo.bg,
                            color: branchInfo.accent,
                            border: `1px solid ${branchInfo.border}`,
                          }}
                        >
                          {isRestrictedFemale ? (
                            <img src={getSilhouetteDataUri('f')} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <MemberAvatar
                              src={person.photo}
                              personKey={person.key}
                              name={person.name}
                              gender={person.gender}
                              imgClassName="w-full h-full object-cover rounded-xl"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 group-hover:text-emerald-900 truncate">
                            {honorific} {person.name}
                          </div>
                          {(parentLineage || effectiveYear !== null) && (
                            <div className="flex items-center text-[11px] text-slate-500 mt-0.5 min-w-0">
                              {parentLineage && (
                                <span className="truncate">{parentLineage}</span>
                              )}
                              {effectiveYear !== null && (
                                <span className="flex-shrink-0 whitespace-pre">
                                  {parentLineage ? ` · ${effectiveYear}` : `${effectiveYear}`}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* الفلاتر (عمودان على الجوال) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
          {/* الفرع */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">الفرع</label>
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="w-full min-h-[44px] p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            >
              <option value="all">جميع الفروع</option>
              {registry.heads.map((h) => (
                <option key={`graves-branch-${h.branch}`} value={h.branch}>
                  ذرية {h.name}
                </option>
              ))}
            </select>
          </div>

          {/* الجنس */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">الجنس</label>
            <select
              value={selectedGender}
              onChange={(e) => setSelectedGender(e.target.value as 'all' | 'm' | 'f')}
              className="w-full min-h-[44px] p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            >
              <option value="all">الكل</option>
              <option value="m">الذكور</option>
              <option value="f">الإناث</option>
            </select>
          </div>

          {/* المقبرة */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">المقبرة</label>
            <select
              value={selectedBurialPlace}
              onChange={(e) => setSelectedBurialPlace(e.target.value)}
              className="w-full min-h-[44px] p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            >
              <option value="all">جميع المقابر</option>
              {existingCemeteries.map((cemetery) => (
                <option key={`cemetery-opt-${cemetery}`} value={cemetery}>
                  {cemetery}
                </option>
              ))}
            </select>
          </div>

          {/* فترة الوفاة */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">فترة الوفاة</label>
            <select
              value={selectedDeathPeriod}
              onChange={(e) => setSelectedDeathPeriod(e.target.value)}
              className="w-full min-h-[44px] p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            >
              <option value="all">جميع الفترات</option>
              <option value="before_1950">قبل 1950</option>
              <option value="1950_1979">1950–1979</option>
              <option value="1980_1999">1980–1999</option>
              <option value="2000_2009">2000–2009</option>
              <option value="2010_2019">2010–2019</option>
              <option value="2020_plus">2020 فما بعد</option>
              <option value="unknown">غير معروفة</option>
            </select>
          </div>

          {/* الترتيب */}
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">الترتيب</label>
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'oldest' | 'name' | 'age')
              }
              className="w-full min-h-[44px] p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            >
              <option value="newest">الأحدث وفاة</option>
              <option value="oldest">الأقدم وفاة</option>
              <option value="name">الاسم أبجدياً</option>
              <option value="age">العمر</option>
            </select>
          </div>
        </div>

        {/* مربعا الاختيار والعداد */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <label className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50/60 flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none transition-colors">
              <input
                type="checkbox"
                checked={onlyWithGraveMap}
                onChange={(e) => setOnlyWithGraveMap(e.target.checked)}
                className="w-4 h-4 accent-emerald-800 rounded cursor-pointer"
              />
              <span>لهم موقع قبر</span>
            </label>

            <label className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50/60 flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none transition-colors">
              <input
                type="checkbox"
                checked={onlyWithPhoto}
                onChange={(e) => setOnlyWithPhoto(e.target.checked)}
                className="w-4 h-4 accent-emerald-800 rounded cursor-pointer"
              />
              <span>لهم صورة</span>
            </label>
          </div>

          <div className="text-xs font-bold text-slate-600">
            يظهر {visibleDeceased.length} من {filteredDeceased.length}
          </div>
        </div>
      </div>

      {/* 6. شبكة بطاقات الراحلين */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {visibleDeceased.map((person) => {
          const branchInfo = BRANCH_COLORS[person.branch] || BRANCH_COLORS.b0;
          const isRestrictedFemale = isPrivacyRestricted && person.gender === 'f';
          const formattedDate = formatArabicDeathDate(person.deathDate);
          const effectiveYear = getEffectiveDeathYear(person);
          const age = computeAgeAtDeath(person);
          const mapLink = getGraveMapLink(person.graveMapUrl);
          const honorific = person.gender === 'f' ? 'المرحومة' : 'المرحوم';

          return (
            <div
              id={`grave-card-${person.key}`}
              key={`grave-card-${person.key}`}
              className={`bg-white rounded-3xl border border-slate-200 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-300 p-5 flex flex-col justify-between space-y-4 ${
                highlightedKey === person.key ? 'ring-4 ring-amber-400' : ''
              }`}
            >
              <div className="space-y-4">
                {/* أ) صف الصور في أعلى البطاقة */}
                <div className="flex items-start justify-between gap-3">
                  {/* على اليمين: صورة القبر (80×80 بكسل) وتحتها كلمة "القبر" */}
                  <div className="flex flex-col items-center flex-shrink-0">
                    <GraveImage
                      url={person.graveImageUrl}
                      resolveImage={resolveImage}
                      render={(graveSrc, graveLoading) =>
                        graveSrc ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: graveSrc,
                            name: `${honorific} ${person.name}`,
                          })
                        }
                        className="relative w-20 h-20 rounded-2xl border border-slate-200 overflow-hidden shadow-2xs cursor-zoom-in group/grave focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        title="اضغط لتكبير صورة القبر"
                      >
                        <img
                          src={graveSrc}
                          alt={`قبر ${person.name}`}
                          className="w-full h-full object-cover group-hover/grave:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-white/85 backdrop-blur-2xs flex items-center justify-center shadow-xs pointer-events-none">
                          <ZoomIn className="w-3.5 h-3.5 text-slate-800" />
                        </span>
                      </button>
                        ) : graveLoading && person.graveImageUrl ? (
                          <div className="w-20 h-20 rounded-2xl border border-slate-200 bg-slate-100 animate-pulse flex items-center justify-center">
                            <ImageIcon className="w-5 h-5 text-slate-300" />
                          </div>
                        ) : (
                      <div className="w-20 h-20 rounded-2xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center text-slate-400 p-1.5 text-center gap-1">
                        <ImageIcon className="w-4 h-4 text-slate-400 flex-shrink-0" />
                        <span className="text-[10px] font-medium leading-tight">
                          لا توجد صورة
                        </span>
                      </div>
                        )
                      }
                    />
                    <span className="text-[10px] font-bold text-slate-500 mt-1">القبر</span>
                  </div>

                  {/* على اليسار: صورة الراحل (112×112 بكسل ثابتة) */}
                  <div
                    className="w-28 h-28 rounded-2xl border border-slate-200 flex items-center justify-center font-bold text-2xl flex-shrink-0 overflow-hidden shadow-2xs"
                    style={{
                      backgroundColor: branchInfo.bg,
                      color: branchInfo.accent,
                    }}
                  >
                    {isRestrictedFemale ? (
                      <img src={getSilhouetteDataUri('f')} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <MemberAvatar
                        src={person.photo}
                        personKey={person.key}
                        name={person.name}
                        gender={person.gender}
                        imgClassName="w-full h-full object-cover"
                      />
                    )}
                  </div>
                </div>

                {/* ب) الاسم والنسب */}
                <div className="space-y-1">
                  <h3 className="font-['Alexandria'] font-bold text-slate-900 text-base sm:text-lg leading-snug break-words">
                    {honorific} {person.title ? `${person.title} ` : ''}
                    {person.name}
                  </h3>
                  {person.spouseOwnerKey && (
                    <p className="text-xs font-semibold text-rose-800 leading-relaxed break-words">
                      {lineageOf(person)}
                      {person.spouseOrigin ? (
                        <span className="block text-slate-500 font-medium">{person.spouseOrigin}</span>
                      ) : null}
                    </p>
                  )}
                  {person.parentKey && (
                    <p className="text-xs font-semibold text-emerald-800 leading-relaxed break-words">
                      {person.gender === 'f' ? 'بنت ' : 'بن '}
                      {formatLineageString(person.parentKey, registry.people)}
                    </p>
                  )}
                </div>

                {/* ج) سطور المعلومات (تظهر فقط إن وُجدت القيمة) */}
                {(formattedDate ||
                  effectiveYear !== null ||
                  age !== null ||
                  person.deathPlace?.trim() ||
                  person.burialPlace?.trim()) && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-700">
                    {(formattedDate || effectiveYear !== null) && (
                      <div className="flex items-start gap-1.5">
                        <span className="font-bold text-slate-600 flex-shrink-0">
                          🗓️ تاريخ الوفاة:
                        </span>
                        <span className="font-semibold text-slate-900 break-words">
                          {formattedDate ? formattedDate : `${effectiveYear}م`}
                          {(() => {
                            const hijri = formatHijriAr(person.deathDate) || (formattedDate ? null : hijriYearRangeAr(effectiveYear));
                            return hijri ? (
                              <span className="block text-[11px] font-semibold text-emerald-800 mt-0.5">
                                {formattedDate ? hijri : `≈ ${hijri}`}
                              </span>
                            ) : null;
                          })()}
                        </span>
                      </div>
                    )}

                    {age !== null && (
                      <div className="flex items-start gap-1.5">
                        <span className="font-bold text-slate-600 flex-shrink-0">⏳ العمر:</span>
                        <span className="font-semibold text-slate-900">{age} سنة</span>
                      </div>
                    )}

                    {person.deathPlace?.trim() && (
                      <div className="flex items-start gap-1.5">
                        <span className="font-bold text-slate-600 flex-shrink-0">
                          📍 مكان الوفاة:
                        </span>
                        <span className="font-semibold text-slate-900 break-words">
                          {person.deathPlace.trim()}
                        </span>
                      </div>
                    )}

                    {person.burialPlace?.trim() && (
                      <div className="flex items-start gap-1.5">
                        <span className="font-bold text-slate-600 flex-shrink-0">🕌 المقبرة:</span>
                        <span className="font-semibold text-slate-900 break-words">
                          {person.burialPlace.trim()}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* د) الأزرار */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                {mapLink ? (
                  <a
                    href={mapLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <span>📍 موقع القبر على الخريطة</span>
                  </a>
                ) : (
                  <div className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-200/70 rounded-2xl flex items-center justify-center text-xs text-slate-400 font-medium">
                    لم يُوثّق موقع القبر بعد
                  </div>
                )}

                {canShare && !isRestrictedFemale && (
                  <button
                    type="button"
                    onClick={() => setShareInfo(buildMemorialInfo(person, registry))}
                    className="w-full min-h-[44px] px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>🕯️ مشاركة الذكرى في واتساب</span>
                  </button>
                )}

                {isAuthorized && (
                  <button
                    type="button"
                    onClick={() => setKhatmaInfo({ ...buildMemorialInfo(person, registry), graveUrl: person.graveImageUrl || null })}
                    className="w-full min-h-[44px] px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>📖 ختمة القرآن الكريم</span>
                  </button>
                )}

                {!isRestrictedFemale && (
                  <button
                    type="button"
                    onClick={() => onSelectPerson(person.spouseOwnerKey || person.key, { reveal: true, center: true })}
                    className="w-full min-h-[44px] px-4 py-2 bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>{person.spouseOwnerKey ? `🌳 عرض ${person.gender === 'f' ? 'الزوج' : 'الزوجة'} في الشجرة` : '🌳 عرض في الشجرة'}</span>
                  </button>
                )}

                {isAuthorized && (
                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(person)}
                    className="w-full min-h-[44px] px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>✏️ تعديل بيانات الوفاة والقبر</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* زر عرض المزيد */}
      {visibleCount < filteredDeceased.length && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 30)}
            className="min-h-[44px] px-8 py-3 bg-emerald-900 hover:bg-emerald-950 text-white font-bold rounded-2xl text-sm shadow-md transition-all cursor-pointer"
          >
            عرض المزيد ({filteredDeceased.length - visibleCount} متبقٍ)
          </button>
        </div>
      )}

      {filteredDeceased.length === 0 && (
        <div className="text-center py-14 bg-white rounded-3xl border border-dashed border-slate-300 px-4">
          <h3 className="text-base font-bold text-slate-700 font-['Alexandria']">
            لا توجد نتائج مطابقة للبحث أو الفلاتر المحددة
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            جرّب تغيير كلمات البحث أو إعادة ضبط الفلاتر.
          </p>
        </div>
      )}

      {/* نافذة تكبير صورة القبر */}
      {khatmaInfo && (
        <KhatmaStartModal
          personKey={khatmaInfo.key}
          fullName={khatmaInfo.fullName}
          female={khatmaInfo.female}
          info={{
            deathDate: khatmaInfo.deathDate,
            deathYear: khatmaInfo.deathYear,
            burialPlace: khatmaInfo.burialPlace,
            mapUrl: khatmaInfo.mapUrl,
            photoUrl: khatmaInfo.photoUrl,
            graveUrl: khatmaInfo.graveUrl
          }}
          onClose={() => setKhatmaInfo(null)}
        />
      )}
      {shareInfo && <MemorialShareModal info={shareInfo} canEdit={!!isAuthorized} onClose={() => setShareInfo(null)} />}
      {lightboxImage && createPortal(
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[100000] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-6 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl max-h-[94dvh] bg-slate-900 border border-slate-700 rounded-3xl overflow-y-auto shadow-2xl p-3 sm:p-5 flex flex-col items-center"
          >
            <div className="relative w-full flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-800">
              <h3 className="text-sm sm:text-base font-bold font-['Alexandria'] text-white truncate">
                صورة القبر — {lightboxImage.name}
              </h3>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-base flex items-center justify-center cursor-pointer flex-shrink-0"
                aria-label="إغلاق"
              >
                ✕
              </button>
            </div>
            <div className="relative max-w-full">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-w-full max-h-[78dvh] object-contain rounded-2xl"
              />
              <PhotoWatermark className="rounded-2xl" />
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 7. نافذة تعديل بيانات الوفاة والقبر (للمشرف فقط) */}
      {isAuthorized && editingPerson && createPortal(
        <div
          onClick={() => setEditingPersonKey(null)}
          className="fixed inset-0 z-[100000] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[94dvh] bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-y-auto flex flex-col"
          >
            {/* رأس النافذة */}
            <div className="sticky top-0 z-10 bg-gradient-to-r from-emerald-900 via-emerald-800 to-slate-900 text-white px-5 py-4 flex items-center justify-between gap-3 rounded-t-3xl">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold font-['Alexandria'] truncate">
                  تعديل بيانات الوفاة والقبر
                </h3>
                <p className="text-xs text-amber-200 truncate mt-0.5">
                  {editingPerson.gender === 'f' ? 'المرحومة' : 'المرحوم'} {editingPerson.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPersonKey(null)}
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center cursor-pointer flex-shrink-0"
                aria-label="إغلاق"
              >
                ✕
              </button>
            </div>

            {/* محتوى النافذة */}
            <div className="p-5 space-y-4 text-xs sm:text-sm">
              {/* تاريخ الوفاة أو سنة الوفاة فقط */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تاريخ الوفاة
                  </label>
                  <input
                    type="date"
                    value={editDeathDate}
                    onChange={(e) => {
                      setEditDeathDate(e.target.value);
                      const m = e.target.value.match(/^(\d{4})/);
                      if (m) setEditDeathYear(m[1]);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    أو سنة الوفاة فقط
                  </label>
                  <input
                    type="number"
                    value={editDeathYear}
                    onChange={(e) => setEditDeathYear(e.target.value)}
                    placeholder="مثال: 1998"
                    min="1600"
                    max={new Date().getFullYear()}
                    className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  />
                </div>
              </div>

              {/* مكان الوفاة */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  مكان الوفاة
                </label>
                <input
                  type="text"
                  value={editDeathPlace}
                  onChange={(e) => setEditDeathPlace(e.target.value)}
                  placeholder="مثال: كرزكان - مملكة البحرين"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
              </div>

              {/* المقبرة مع datalist */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  المقبرة
                </label>
                <input
                  type="text"
                  list="existing-cemeteries-datalist"
                  value={editBurialPlace}
                  onChange={(e) => setEditBurialPlace(e.target.value)}
                  placeholder="مثال: مقبرة قرية كرزكان"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
                <datalist id="existing-cemeteries-datalist">
                  {existingCemeteries.map((c) => (
                    <option key={`datalist-cemetery-${c}`} value={c} />
                  ))}
                </datalist>
              </div>

              {/* العمر عند الوفاة */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  العمر عند الوفاة
                </label>
                <input
                  type="number"
                  value={editAgeAtDeath}
                  onChange={(e) => setEditAgeAtDeath(e.target.value)}
                  placeholder="اختياري (بالسنوات)"
                  min="0"
                  max="150"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  يُحسب تلقائياً إذا عُرفت سنة الميلاد
                </p>
              </div>

              {/* موقع القبر */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  إحداثيات القبر أو رابط خرائط Google
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={editGraveMapUrl}
                  onChange={(e) => setEditGraveMapUrl(e.target.value)}
                  placeholder="26.2235, 50.5132"
                  className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-left focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                  <span className="text-[11px] text-slate-500">
                    مثال: <code className="font-mono">26.2235, 50.5132</code>
                  </span>
                  {getGraveMapLink(editGraveMapUrl) ? (
                    <span className="text-[11px] font-bold text-emerald-700">
                      ✅ سيفتح الموقع على خرائط Google
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-amber-700">
                      ⚠️ صيغة غير صحيحة
                    </span>
                  )}
                </div>
              </div>

              {/* صورة القبر */}
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <label className="block text-xs font-bold text-slate-700">
                  صورة القبر
                </label>

                {editingPerson.graveImageUrl && (
                  <GraveImage
                    url={editingPerson.graveImageUrl}
                    resolveImage={resolveImage}
                    render={(src, loading) =>
                      src || loading ? (
                        <div className="flex items-center gap-3">
                          {src ? (
                            <img
                              src={src}
                              alt={`قبر ${editingPerson.name}`}
                              className="w-20 h-20 rounded-2xl object-cover border border-slate-200"
                            />
                          ) : (
                            <div className="w-20 h-20 rounded-2xl border border-slate-200 bg-slate-100 animate-pulse" />
                          )}
                          <span className="text-xs text-emerald-800 font-semibold">
                            صورة القبر محفوظة حالياً
                          </span>
                        </div>
                      ) : null
                    }
                  />
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isUploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-4 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white rounded-2xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{isUploadingPhoto ? 'جارٍ الرفع...' : '📷 رفع صورة القبر'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDeleteGravePhoto}
                    className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-2xl text-xs font-bold transition-colors cursor-pointer"
                  >
                    حذف صورة القبر
                  </button>
                </div>
                {graveUploadMsg && (
                  <p className={`text-xs font-bold ${graveUploadMsg.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                    {graveUploadMsg.text}
                  </p>
                )}
              </div>
            </div>

            {/* أزرار الحفظ والإلغاء */}
            <div className="sticky bottom-0 bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5 rounded-b-3xl">
              <button
                type="button"
                onClick={() => setEditingPersonKey(null)}
                className="min-h-[44px] px-5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-2xl text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveEditModal}
                className="min-h-[44px] px-6 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
              >
                حفظ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* زر عائم: العودة للبحث */}
      <button
        type="button"
        onClick={() => {
          searchContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.setTimeout(() => {
            searchInputRef.current?.focus({ preventScroll: true });
          }, 400);
        }}
        aria-label="العودة للبحث"
        className={`fixed left-4 sm:left-6 bottom-[calc(16px+env(safe-area-inset-bottom))] sm:bottom-6 z-40 h-12 sm:h-11 px-4 bg-emerald-900 hover:bg-emerald-950 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-xl border border-amber-400/40 inline-flex items-center justify-center gap-2 cursor-pointer transition-all duration-300 ${
          showSearchFab &&
          !lightboxImage &&
          !(isAuthorized && editingPerson) &&
          !(isSuggestOpen && query.trim() !== '')
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <Search className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="sm:hidden">البحث</span>
        <span className="hidden sm:inline">العودة للبحث</span>
      </button>
    </div>
  );
};
