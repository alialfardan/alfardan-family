import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { ActiveTab, FamilyState, AddedMember, MemberOverrides, ArchivalPhoto, SpouseInfo, MotherInfo, ContactInfo, NotableFigure, FamilyVideo } from './types/family';
import {
  loadSavedState,
  saveStateToStorage,
  buildFamilyRegistry,
  RAW_TREE,
  DEFAULT_FAMILY_DATA,
  DEFAULT_NOTABLE_FIGURES,
  deduplicateMembers,
  resolveContactInfo,
  resolveNotableFigures,
  mergeFamilyStates,
  getMonotonicTimestamp,
  normalizeTimestamp,
  loadCustomAvatarsBackup,
  saveTreeToDisk,
  uploadMemberAvatarToDisk,
  deleteMemberAvatarFromDisk,
  resolveMainFardanKey
} from './data/treeManager';
import { unregisterServiceWorkersAndClearCaches } from './pwa/registerServiceWorker';
import { getDefaultAvatarDataUri, markAvatarUrlFailed, clearFailedAvatarUrl } from './components/MemberAvatar';
import {
  subscribeToFamilyState,
  subscribeToContactInfo,
  subscribeToArchivalPhotos,
  subscribeToNotableFigures,
  syncFamilyStateToCloud,
  syncContactInfoToCloud,
  syncArchivalPhotoToCloud,
  deleteArchivalPhotoFromCloud,
  syncNotableFigureToCloud,
  deleteNotableFigureFromCloud,
  ensureCloudInitialized,
  markPhotoDeletedForCloud,
  clearPhotoDeletedForCloud
} from './firebase/treeService';
import {
  saveAvatarToCloud,
  uploadAvatarPhoto,
  deleteAvatarFromCloud,
  subscribeToCloudAvatars
} from './firebase/avatarStore';
import { BackButton, OVERLAY_CLASS, PAGE_CLASS } from './design-system';
import { Navbar } from './components/Navbar';
const Poster = React.lazy(() => import('./poster/Poster'));
const openCrown = () => import('./crown/Crown');
const Crown = React.lazy(openCrown);
import { TreeCanvas } from './components/TreeCanvas';
import { BranchLegend } from './components/BranchLegend';
import { PersonDetailDrawer } from './components/PersonDetailDrawer';
import { AddEditMemberModal } from './components/AddEditMemberModal';
import { DocumentArchiveView } from './components/DocumentArchiveView';
import { NotableFiguresView } from './components/NotableFiguresView';
import { FamilyDirectoryView } from './components/FamilyDirectoryView';
import { FamilyRecordHubView } from './components/FamilyRecordHubView';
import { FamilyHeritageHubView } from './components/FamilyHeritageHubView';
import { FamilyVideosView } from './components/FamilyVideosView';
import { FamilyGravesView } from './components/FamilyGravesView';
import { AboutAndAnalyticsView } from './components/AboutAndAnalyticsView';
import {
  subscribeToFamilyVideos,
  saveFamilyVideo,
  deleteFamilyVideo
} from './firebase/videosService';
import { BackupModal, clearLeftoverGitHubToken, GITHUB_PAT_STORAGE_KEY } from './components/BackupModal';
import { FamilyExplorerView } from './components/FamilyExplorerView';
import { AdminAuthModal } from './components/AdminAuthModal';
import { SearchResultsModal } from './components/SearchResultsModal';
import { AddEditArchivalPhotoModal } from './components/AddEditArchivalPhotoModal';
import { FaceCropModal } from './components/FaceCropModal';
import { AvatarGalleryModal } from './components/AvatarGalleryModal';
import { ContactCreditsModal } from './components/ContactCreditsModal';
import { apiFetch, isStaticProductionHost, getAuthHeaders } from './utils/apiClient';
import { parsePersonPath } from './utils/personLink';
import { parseGravePath } from './utils/memorialShare';
import { fastCompressAvatar } from './utils/imageDownload';
import {
  getNotificationPermission,
  requestNotificationPermission,
  listenToCloudNotifications,
  sendCloudNotification,
  NotificationPermissionState
} from './services/notificationService';
import { enablePush, isPushEnabled, pushHash, refreshPushIfDue, requestPush } from './services/pushService';
import { WelcomeDisclaimerModal } from './components/WelcomeDisclaimerModal';
import { CheckCircle2, AlertTriangle } from './icons';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase/config';
import { setAdminRole, isModeratorMode, onModeratorDirectSave } from './firebase/role';
import ModeratorWelcomeModal from './components/ModeratorWelcomeModal';
import OwnerWelcomeModal from './components/OwnerWelcomeModal';
import NewTaskAlert from './components/NewTaskAlert';
import { subscribeModeratorNotes, type ModeratorNotesDoc, type ModeratorNote } from './firebase/moderatorNotes';
import { isR2Enabled, uploadPhotoToR2 } from './firebase/r2Photos';
import { setNotifyNameResolver } from './firebase/moderatorNotify';
import { R2MigrationPanel, type R2Mapping } from './components/R2MigrationPanel';
import {
  loadRoleFor,
  subscribePendingChanges,
  rebuildPreviewsFrom,
  getAvatarPreviews,
  onPreviewsChange,
  onChangeSubmitted,
  onFlushError,
  type PendingChange
} from './firebase/moderation';
import { setModeratorPending, clearModeratorOverlay } from './firebase/peopleTreeService';
const ModerationCenter = React.lazy(() => import('./components/ModerationCenter'));
const MemoriesView = React.lazy(() => import('./components/MemoriesView'));
// شهادة النسب ومكتباتها الثقيلة (صنع الصورة وPDF) تُحمَّل فقط عند فتح الشهادة، لا مع كل زيارة
const PedigreeCertificateModal = React.lazy(() =>
  import('./components/PedigreeCertificateModal').then((m) => ({ default: m.PedigreeCertificateModal }))
);
const KhatmaView = React.lazy(() => import('./khatma/KhatmaView'));
import { isKhatmaListPath, parseKhatmaPath } from './khatma/nav';
const COLLECTIVE_ID = 'collective';
import { isMemoryPhoto } from './utils/memories';

import { Section3DHost } from './fardan3d/Section3DHost';

export default function App() {
  // Family Data State
  const [familyState, setFamilyState] = useState<FamilyState>(() => loadSavedState());
  const [familyVideos, setFamilyVideos] = useState<FamilyVideo[]>([]);
  const [cloudAvatars, setCloudAvatars] = useState<Record<string, string>>({});
  const [isSavingForPublish, setIsSavingForPublish] = useState<boolean>(false);
  const [hasUnsavedServerChanges, setHasUnsavedServerChanges] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = subscribeToCloudAvatars((avatars) => {
      setCloudAvatars(avatars);
    });
    return () => unsubscribe();
  }, []);

  // Authorization State (Default: Visitor Mode / false, determined solely by onAuthStateChanged)
  const [isAuthorized, setIsAuthorized] = useState<boolean>(false);
  // الدور: المشرف العام (owner) أو مشرف تُراجع تعديلاته (moderator)
  const [adminRole, setAdminRoleState] = useState<'owner' | 'moderator' | null>(null);
  const [moderatorName, setModeratorName] = useState<string | null>(null);
  // المشرف العام الثاني: صلاحيات المالك، وله مهام من المدير العام مثل المشرفين
  const [isCoOwner, setIsCoOwner] = useState(false);
  const [authUid, setAuthUid] = useState<string | null>(null);
  const [moderationChanges, setModerationChanges] = useState<PendingChange[]>([]);
  const [isModerationOpen, setIsModerationOpen] = useState(false);
  const [avatarPreviews, setAvatarPreviews] = useState<Record<string, string>>({});
  const [showModWelcome, setShowModWelcome] = useState(false);
  const [showOwnerWelcome, setShowOwnerWelcome] = useState(false);
  const [myTaskNotes, setMyTaskNotes] = useState<ModeratorNotesDoc | null>(null);
  const [newTasks, setNewTasks] = useState<ModeratorNote[]>([]);
  const knownTaskIdsRef = useRef<Set<string> | null>(null);
  const showModWelcomeRef = useRef(false);
  const [moderatorPersonKey, setModeratorPersonKey] = useState<string | null>(null);
  const roleToastRef = useRef<((m: string, t?: 'success' | 'info' | 'warning') => void) | null>(null);

  useEffect(() => {
    let seq = 0;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const mySeq = ++seq;
      // هوية الزائر المجهولة (للمشاركة في الختمات فقط) لا تمنح أي صلاحية: تُعامل كزائر
      if (!user || user.isAnonymous) {
        setAdminRole({ role: null, uid: null, name: null });
        setAdminRoleState(null);
        setModeratorName(null);
        setAuthUid(null);
        setIsCoOwner(false);
        setIsAuthorized(false);
        return;
      }
      // نعرف الدور أولاً حتى لا يعدّل المشرف كأنه المشرف العام
      const r = await loadRoleFor(
        user.uid,
        () => mySeq !== seq,
        () => roleToastRef.current?.('الاتصال ضعيف: جارٍ التحقق من حسابك…', 'info')
      );
      if (!r || mySeq !== seq) return;
      if (r.role === 'moderator' && !r.name) {
        roleToastRef.current?.('هذا الحساب موقوف. تواصل مع المشرف العام.', 'warning');
        signOut(auth).catch(() => {});
        return;
      }
      setAdminRole({ role: r.role, uid: user.uid, name: r.name, treeFull: r.treeFull === true, coOwner: r.coOwner === true });
      setIsCoOwner(r.coOwner === true);
      setAdminRoleState(r.role);
      // المشرف: الترحيب والمهام عند كل فتح للموقع وعند كل دخول (حتى بعد الخروج والدخول من جديد)
      // المشرف العام: مرة واحدة في كل فتح للموقع
      if (r.role === 'moderator') {
        setShowModWelcome(true);
      } else {
        const show = setShowOwnerWelcome;
        try {
          const k = `alfardan_welcome_${user.uid}`;
          if (!sessionStorage.getItem(k)) {
            sessionStorage.setItem(k, '1');
            show(true);
          }
        } catch {
          show(true);
        }
      }
      setModeratorName(r.name);
      setModeratorPersonKey(r.personKey || null);
      setAuthUid(user.uid);
      setIsAuthorized(true);
    });
    return () => unsubscribe();
  }, []);

  // المشرف: متابعة مهامه مباشرة؛ أي مهمة جديدة أثناء فتح الموقع تظهر في وسط الشاشة
  useEffect(() => {
    showModWelcomeRef.current = showModWelcome;
  }, [showModWelcome]);
  useEffect(() => {
    knownTaskIdsRef.current = null;
    setMyTaskNotes(null);
    setNewTasks([]);
    if ((adminRole !== 'moderator' && !isCoOwner) || !authUid) return;
    return subscribeModeratorNotes(
      authUid,
      (d) => {
        setMyTaskNotes(d);
        const ids = new Set(d.items.map((n) => n.id));
        const known = knownTaskIdsRef.current;
        knownTaskIdsRef.current = ids;
        if (!known || showModWelcomeRef.current) return; // الأولى تعرضها رسالة الترحيب
        const fresh = d.items.filter((n) => !known.has(n.id) && !d.done[n.id]);
        if (fresh.length) setNewTasks((prev) => [...prev.filter((p) => !fresh.some((f) => f.id === p.id)), ...fresh]);
      },
      () => {}
    );
  }, [adminRole, authUid, isCoOwner]);

  // طلبات المراجعة: المشرف يرى طلباته (وتظهر له فوق الشجرة)، والمشرف العام يرى الكل
  useEffect(() => {
    if (!authUid || !adminRole) {
      setModerationChanges([]);
      clearModeratorOverlay();
      rebuildPreviewsFrom([]);
      return;
    }
    // الطلبات المنتظرة فقط؛ السجل يُقرأ عند فتح المراجعات (توفير القراءة عند كل فتح للموقع)
    if (adminRole === 'moderator') {
      return subscribePendingChanges(
        authUid,
        (list) => {
          setModerationChanges(list);
          setModeratorPending(list);
          rebuildPreviewsFrom(list);
        },
        (c) => {
          if (c.status === 'approved') roleToastRef.current?.(`✓ وافق ${c.reviewedByName || 'المدير العام'} على تعديلك ونُشر للجميع`, 'success');
          else if (c.status === 'rejected') roleToastRef.current?.(`رُفض تعديلك${c.reviewNote ? `: ${c.reviewNote}` : ''}`, 'warning');
        }
      );
    }
    return subscribePendingChanges(null, setModerationChanges);
  }, [authUid, adminRole]);

  useEffect(() => onPreviewsChange(() => setAvatarPreviews({ ...getAvatarPreviews() })), []);

  // Family Member Unlocked Mode State (Default: false unless unlocked via password in localStorage)
  const [isFamilyMember, setIsFamilyMember] = useState<boolean>(() => {
    try {
      return localStorage.getItem('alfardan_family_unlocked') === 'true';
    } catch (_) {
      return false;
    }
  });

  // Whether women privacy filter is enabled in site settings (defaults to true)
  const privacyModeEnabled = familyState.privacyModeEnabled !== false;
  // Effective read-only UI filter: active ONLY when privacyModeEnabled is true AND visitor has not unlocked family mode or admin mode
  const isPrivacyRestricted = privacyModeEnabled && !isFamilyMember && !isAuthorized;

  // Notification State
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermissionState>(() => getNotificationPermission());
  const [pushOn, setPushOn] = useState<boolean>(() => isPushEnabled());

  // رسالة التنويه: تظهر مرة كل أسبوع على الجهاز بعد الضغط على «فهمت ذلك»
  // (ومهما طال الغياب تظهر في أول زيارة بعد مرور الأسبوع)
  const DISCLAIMER_ACK_KEY = 'alfardan-disclaimer-ack';
  const DISCLAIMER_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
  // زر «أنا من العائلة» في الرأس: يفتح نافذة الرمز السري في الرئيسية
  const [familyGateRequest, setFamilyGateRequest] = useState(0);
  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState<boolean>(() => {
    try {
      const last = Number(localStorage.getItem(DISCLAIMER_ACK_KEY) || 0);
      return !last || Date.now() - last >= DISCLAIMER_EVERY_MS;
    } catch {
      return true;
    }
  });

  // Avatar Gallery Modal State
  const [avatarGalleryModal, setAvatarGalleryModal] = useState<{
    isOpen: boolean;
    targetKey: string;
    memberName: string;
    currentPhoto: string | null;
  }>({
    isOpen: false,
    targetKey: '',
    memberName: '',
    currentPhoto: null,
  });

  const isApplyingCloudUpdateRef = useRef(false);
  const lastImmediateSyncAtRef = useRef<number>(0);
  const isModalEditingRef = useRef<boolean>(false);
  const hasInitializedCloudRef = useRef<boolean>(false);

  // Global fallback for any <img> tag whose /avatars/{key}.jpg is missing or fails to load:
  // Immediately falls back to local base64 backup or an inline SVG Data URI without making failed network requests.
  useEffect(() => {
    const handleImageError = (e: Event) => {
      const target = e.target;
      if (!(target instanceof HTMLImageElement)) return;
      const src = target.getAttribute('src') || '';
      if (!src || src.startsWith('data:image/svg+xml')) return;
      if (src.includes('/avatars/')) {
        markAvatarUrlFailed(src);
        const match = src.match(/\/avatars\/([^/?#]+)/i);
        const key = match ? decodeURIComponent(match[1]).replace(/\.[a-zA-Z0-9]+$/, '') : '';
        const backups = loadCustomAvatarsBackup();
        if (key && backups[key] && backups[key].startsWith('data:image/') && target.src !== backups[key]) {
          target.src = backups[key];
          return;
        }
        target.src = getDefaultAvatarDataUri(target.alt || '');
      }
    };
    window.addEventListener('error', handleImageError, true);
    return () => window.removeEventListener('error', handleImageError, true);
  }, []);

  useEffect(clearLeftoverGitHubToken, []);

  // Clear stale Service Workers & CacheStorage on load
  useEffect(() => {
    unregisterServiceWorkersAndClearCaches();
  }, []);

  // Sync from server (/api/family-data) AND GitHub Raw live stream so both AI Studio and alfardanfamily.com update instantaneously
  useEffect(() => {
    let isMounted = true;
    const GITHUB_RAW_JSON = 'https://raw.githubusercontent.com/alialfardan/alfardan-family/main/src/data/initialTreeData.json';

    async function loadRemoteData() {
      if (isModalEditingRef.current || Date.now() - lastImmediateSyncAtRef.current < 15000) {
        return;
      }
      const ts = Date.now();
      const onStaticHost = isStaticProductionHost();
      const fetchPromises: Promise<any>[] = [
        onStaticHost
          ? Promise.resolve(null)
          : apiFetch(`/api/family-data?t=${ts}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null),
        onStaticHost
          ? fetch(`${GITHUB_RAW_JSON}?t=${ts}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
          : Promise.resolve(null)
      ];

      const settled = await Promise.allSettled(fetchPromises);
      if (!isMounted) return;

      const serverData = settled[0]?.status === 'fulfilled' ? settled[0].value : null;
      const githubData = settled[1]?.status === 'fulfilled' ? settled[1].value : null;

      const effectiveServerData = serverData;

      if (!effectiveServerData && !githubData) return;

      isApplyingCloudUpdateRef.current = true;
      setFamilyState(prev => {
        // Skip overwriting if an admin is editing or just performed an immediate save within the last 15 seconds
        if (isModalEditingRef.current || Date.now() - lastImmediateSyncAtRef.current < 15000) {
          return prev;
        }
        let next = prev;
        const currentTs = normalizeTimestamp(next.updatedAt);
        if (githubData && typeof githubData === 'object') {
          const unwrappedGithub = githubData.familyData || githubData;
          const githubTs = normalizeTimestamp(unwrappedGithub.updatedAt);
          if (githubTs > currentTs) {
            next = mergeFamilyStates(next, unwrappedGithub);
          }
        }
        if (effectiveServerData && typeof effectiveServerData === 'object') {
          const unwrappedServer = effectiveServerData.familyData || effectiveServerData;
          const serverTs = normalizeTimestamp(unwrappedServer.updatedAt);
          if (serverTs >= normalizeTimestamp(next.updatedAt)) {
            next = mergeFamilyStates(next, unwrappedServer);
          } else if (
            normalizeTimestamp(next.updatedAt) > serverTs ||
            (next.members?.length || 0) > (unwrappedServer.members?.length || 0) ||
            Object.keys(next.photos || {}).length > Object.keys(unwrappedServer.photos || {}).length
          ) {
            next = mergeFamilyStates(unwrappedServer, next);
          }
        }
        saveStateToStorage(next);
        return next;
      });
    }

    loadRemoteData();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        loadRemoteData();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const interval = setInterval(loadRemoteData, 25000);

    return () => {
      isMounted = false;
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      clearInterval(interval);
    };
  }, []);

  // Seed Firestore only when isAuthorized is true, and only once per session
  useEffect(() => {
    if (isAuthorized === true && adminRole === 'owner' && !hasInitializedCloudRef.current) {
      hasInitializedCloudRef.current = true;
      ensureCloudInitialized(familyState);
    }
  }, [isAuthorized, adminRole]);

  // 1. Real-time Live Subscription from Cloud Firestore
  useEffect(() => {
    // Subscribe to instant updates from Firestore (< 300ms latency across all browsers & domains)
    const unsubscribeState = subscribeToFamilyState((cloudUpdate) => {
      isApplyingCloudUpdateRef.current = true;
      setFamilyState(prev => {
        const nextMergedState = mergeFamilyStates(prev, cloudUpdate);
        saveStateToStorage(nextMergedState);
        return nextMergedState;
      });
    });

    // Subscribe to dedicated archival_photos collection for instant cross-site photo & document sync
    const unsubscribeArchival = subscribeToArchivalPhotos((cloudPhotos, deletedIds) => {
      isApplyingCloudUpdateRef.current = true;
      setFamilyState(prev => {
        const nextDeletedArchivalIds: Record<string, number> = { ...(prev.deletedArchivalIds || {}) };
        const delTs = getMonotonicTimestamp(prev);
        for (const delId of deletedIds) {
          if (delId && !nextDeletedArchivalIds[delId]) {
            nextDeletedArchivalIds[delId] = delTs;
          }
        }
        const currentList = [...(prev.archivalPhotos || [])];
        const byId = new Map<string, ArchivalPhoto>();
        for (const p of currentList) {
          if (p && p.id && !deletedIds.includes(p.id) && !(p.id in nextDeletedArchivalIds)) {
            byId.set(p.id, p);
          }
        }
        for (const cp of cloudPhotos) {
          if (cp && cp.id && !deletedIds.includes(cp.id) && !(cp.id in nextDeletedArchivalIds)) {
            byId.set(cp.id, cp);
          }
        }
        const nextArchival = Array.from(byId.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        const nextState: FamilyState = {
          ...prev,
          archivalPhotos: nextArchival,
          deletedArchivalIds: nextDeletedArchivalIds
        };
        saveStateToStorage(nextState);
        return nextState;
      });
    });

    // Subscribe to dedicated notable_figures collection for instant cross-site sync of أعلام العائلة
    const unsubscribeNotables = subscribeToNotableFigures((cloudNotables, deletedIds) => {
      isApplyingCloudUpdateRef.current = true;
      setFamilyState(prev => {
        const currentList = Array.isArray(prev.notableFigures)
          ? [...prev.notableFigures]
          : [...DEFAULT_NOTABLE_FIGURES];
        const byId = new Map<string, NotableFigure>();
        for (const item of currentList) {
          if (item && item.id) {
            byId.set(item.id, item);
          }
        }
        for (const delId of deletedIds) {
          const existing = byId.get(delId);
          byId.set(delId, {
            ...(existing || {
              id: delId,
              personKey: 'oF',
              name: delId,
              title: '',
              branch: '',
              birthDeath: '',
              biography: ''
            }),
            deleted: true,
            updatedAt: Math.max(existing?.updatedAt || 0, 1743850000000)
          });
        }
        for (const cn of cloudNotables) {
          if (cn && cn.id && !deletedIds.includes(cn.id)) {
            const existing = byId.get(cn.id);
            const exAt = existing?.updatedAt || existing?.createdAt || 0;
            const cnAt = cn.updatedAt || cn.createdAt || 0;
            if (!existing || cnAt >= exAt) {
              byId.set(cn.id, { ...cn, deleted: false });
            }
          }
        }
        const nextNotables = resolveNotableFigures(Array.from(byId.values()));
        const nextState: FamilyState = {
          ...prev,
          notableFigures: nextNotables
        };
        saveStateToStorage(nextState);
        return nextState;
      });
    });

    // Subscribe to dedicated settings/contactInfo Firestore document
    const unsubscribeContact = subscribeToContactInfo((info) => {
      setFamilyState(prev => {
        const resolved = resolveContactInfo(info);
        const currentResolved = resolveContactInfo(prev.contactInfo);
        if (JSON.stringify(resolved) === JSON.stringify(currentResolved)) {
          return prev;
        }
        isApplyingCloudUpdateRef.current = true;
        const nextState = {
          ...prev,
          contactInfo: resolved
        };
        saveStateToStorage(nextState);
        return nextState;
      });
    });

    return () => {
      unsubscribeState();
      unsubscribeArchival();
      unsubscribeNotables();
      unsubscribeContact();
    };
  }, []);

  const isInitialMountRef = useRef(true);

  // 2. Save to localStorage automatically & Sync changes when modified
  useEffect(() => {
    saveStateToStorage(familyState);

    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }

    if (isApplyingCloudUpdateRef.current) {
      isApplyingCloudUpdateRef.current = false;
      return;
    }

    // Skip redundant auto-sync if persistAndSyncImmediately already synced within the last 1.5s
    if (Date.now() - lastImmediateSyncAtRef.current < 1500) {
      return;
    }

    setHasUnsavedServerChanges(true);

    const timer = setTimeout(() => {
      if (isAuthorized) {
        syncFamilyStateToCloud(familyState).catch(() => {});
      }
      saveTreeToDisk(familyState).catch(() => {});
    }, 800);

    return () => clearTimeout(timer);
  }, [familyState, isAuthorized]);

  const resolveImage = useCallback((url?: string | null): string | null => {
    if (!url || typeof url !== 'string') return url ?? null;
    if (url.startsWith('cloud:')) {
      const key = url.slice(6).split('?')[0];
      if (key in avatarPreviews) return avatarPreviews[key] || null;
      return cloudAvatars[key] || null;
    }
    return url;
  }, [cloudAvatars, avatarPreviews]);

  // Compute Processed Registry
  const registry = useMemo(() => {
    const resolvedPhotos: Record<string, string> = {};
    if (familyState.photos && typeof familyState.photos === 'object') {
      for (const [k, v] of Object.entries(familyState.photos)) {
        if (typeof v === 'string' && v.startsWith('cloud:')) {
          // صورة رفعها المشرف وتنتظر الموافقة تظهر له وحده
          const preview = avatarPreviews[k];
          if (preview !== undefined) {
            if (preview) resolvedPhotos[k] = preview;
          } else if (cloudAvatars[k]) {
            resolvedPhotos[k] = cloudAvatars[k];
          }
        } else {
          resolvedPhotos[k] = v;
        }
      }
    }
    return buildFamilyRegistry({
      ...familyState,
      photos: resolvedPhotos
    });
  }, [familyState, cloudAvatars, avatarPreviews]);
  // أسماء الأشخاص لإشعار تيليغرام بطلبات المشرفين
  useEffect(() => {
    setNotifyNameResolver((k) => registry.people.get(k)?.name || null);
  }, [registry]);

  // Primary founding Fardan (son of Abdulhussain ot2, father of Mohammad o4 & Hussain o15)
  const mainFardanKey = useMemo(() => {
    return resolveMainFardanKey(registry.people);
  }, [registry.people]);

  // Navigation State - defaults to 'home'
  // الشجرة المصوّرة بدل التفاعلية، ما دام المستخدم في صفحة الشجرة
  const [crown, setCrown] = useState(false);
  const [currentTab, setCurrentTab] = useState<ActiveTab>(() => location.hash.startsWith('#poster=') ? 'poster' : 'home');
  useEffect(() => { if (currentTab !== 'tree') setCrown(false); }, [currentTab]);
  // لوحة الشجرة: رابط مشارك يُفتح والموقع مفتوح، والعودة إليها بعد «أنا من العائلة»
  const posterWantedRef = useRef(false);
  useEffect(() => {
    const open = () => location.hash.startsWith('#poster=') && setCurrentTab('poster');
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  const [explorerPersonKey, setExplorerPersonKey] = useState<string>('home');

  const [memoriesOrigin, setMemoriesOrigin] = useState<'home' | 'heritage'>('home');
  const videosSubscribedRef = useRef(false);
  const videosUnsubRef = useRef<null | (() => void)>(null);

  useEffect(() => {
    if (
      (currentTab === 'home' || currentTab === 'memories' || currentTab === 'heritage' || currentTab === 'notables' || currentTab === 'videos') &&
      videosSubscribedRef.current === false
    ) {
      videosSubscribedRef.current = true;
      videosUnsubRef.current = subscribeToFamilyVideos((videos) => {
        setFamilyVideos(videos);
      });
    }
  }, [currentTab]);

  useEffect(() => {
    return () => {
      videosUnsubRef.current?.();
      videosSubscribedRef.current = false;
    };
  }, []);

  // Selected Person State - defaults to Fardan (son of Abdulhussain, father of Mohammad & Hussain)
  const [selectedKey, setSelectedKey] = useState<string>(() => resolveMainFardanKey(registry.people));
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);

  // Tree Expansion State (Keys of nodes that are expanded)
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => {
    const initialSet = new Set<string>();
    // Expand root path down to Grandfather Fardan (am_mvzm8u6pyafp) so his ancestors are visible, sons collapsed
    initialSet.add('ot0');
    initialSet.add('ot1');
    initialSet.add('ot2');
    initialSet.add(resolveMainFardanKey(registry.people));
    return initialSet;
  });

  // Branch filter & show/hide females toggle for family members
  const [filterBranch, setFilterBranch] = useState<string | null>(null);
  const [showFemales, setShowFemales] = useState<boolean>(true);
  const handleToggleFemales = useCallback(() => setShowFemales(prev => !prev), []);

  // Modals state
  const [addEditModal, setAddEditModal] = useState<{
    isOpen: boolean;
    mode: 'add' | 'edit';
    targetKey: string;
    defaultGender?: 'm' | 'f';
  }>({
    isOpen: false,
    mode: 'add',
    targetKey: 'oF',
    defaultGender: 'm'
  });

  const [certificateModal, setCertificateModal] = useState<{
    isOpen: boolean;
    personKey: string;
  }>({
    isOpen: false,
    personKey: 'oF'
  });

  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);

  // Dedicated Search Results Frame Modal
  const [searchResultsModal, setSearchResultsModal] = useState<{
    isOpen: boolean;
    query: string;
  }>({
    isOpen: false,
    query: ''
  });

  // Archival Photo Modal State
  const [archivalPhotoModal, setArchivalPhotoModal] = useState<{
    isOpen: boolean;
    photoToEdit: ArchivalPhoto | null;
    defaultCategory?: ArchivalPhoto['category'];
  }>({
    isOpen: false,
    photoToEdit: null,
    defaultCategory: 'documents'
  });
  const pendingArchivalModalCategoryRef = useRef<ArchivalPhoto['category'] | null>(null);

  // Face Crop Modal State (Focus and center member face)
  const [faceCropModal, setFaceCropModal] = useState<{
    isOpen: boolean;
    imageSrc: string;
    targetKey: string;
    memberName: string;
  }>({
    isOpen: false,
    imageSrc: '',
    targetKey: '',
    memberName: ''
  });

  // Keep isModalEditingRef in sync so window.onfocus (e.g. when closing the OS file picker)
  // never triggers a remote state overwrite while an edit/photo modal is open
  useEffect(() => {
    isModalEditingRef.current = Boolean(
      addEditModal.isOpen ||
      faceCropModal.isOpen ||
      avatarGalleryModal.isOpen ||
      archivalPhotoModal.isOpen
    );
  }, [addEditModal.isOpen, faceCropModal.isOpen, avatarGalleryModal.isOpen, archivalPhotoModal.isOpen]);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [gravesFocusKey, setGravesFocusKey] = useState<string | null>(null);
  // ختمة القرآن: /k/<id> تفتح صفحة الختمة فوق الموقع
  const [khatmaId, setKhatmaId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseKhatmaPath(window.location.pathname) : null
  );
  // صفحة متابعة الختمات العامة: /k
  const [khatmaList, setKhatmaList] = useState<boolean>(() => typeof window !== 'undefined' && isKhatmaListPath(window.location.pathname));
  useEffect(() => {
    const onPop = () => {
      setKhatmaId(parseKhatmaPath(window.location.pathname));
      setKhatmaList(isKhatmaListPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const closeKhatmaList = useCallback(() => {
    if (window.history.state && window.history.state.khatmaList) {
      window.history.back();
      return;
    }
    try {
      window.history.replaceState(null, '', '/');
    } catch {
      /* تجاهل */
    }
    setKhatmaList(false);
    setCurrentTab('graves');
  }, []);
  const closeKhatma = useCallback(() => {
    if (window.history.state && window.history.state.khatma) {
      window.history.back();
      return;
    }
    try {
      window.history.replaceState(null, '', '/');
    } catch {
      /* تجاهل */
    }
    setKhatmaId(null);
    setCurrentTab('graves');
  }, []);

  // ─────────────── زر الرجوع والتقدم الأصلي (الهاتف والمتصفح وPWA) ───────────────
  // «لقطة تنقل» صغيرة: القسم، وبطاقة الفرد المفتوحة، وفرد الرئيسية، والنوافذ الرئيسية.
  // تُسجَّل في سجل المتصفح فقط عند تغيّرها بفعل المستخدم، وتُستعاد عند الرجوع/التقدم.
  // لا تغيّر الروابط (pushState بلا عنوان)، ولا تحمل بيانات شخصية أو رموزاً، ولا تمنع الخروج الطبيعي.
  // تتعايش مع سجل الختمة (khatma/khatmaList) وأدوات الرئيسية (alfardanHomeTool): لا تمسّ مدخلاتها.
  type NavSnap = { t: ActiveTab; p: string | null; x: string; c?: 1; m?: 1; s?: string; ce?: string; e?: 1; o?: 1 };
  const navSnap: NavSnap = useMemo(() => {
    const snap: NavSnap = { t: currentTab, p: isDrawerOpen && selectedKey ? selectedKey : null, x: currentTab === 'home' ? explorerPersonKey : 'home' };
    if (isContactModalOpen) snap.c = 1;
    if (isModerationOpen) snap.m = 1;
    if (searchResultsModal.isOpen) snap.s = searchResultsModal.query.slice(0, 80);
    if (certificateModal.isOpen) snap.ce = certificateModal.personKey;
    if (addEditModal.isOpen || archivalPhotoModal.isOpen) snap.e = 1; // نوافذ إدخال بيانات
    if (faceCropModal.isOpen || avatarGalleryModal.isOpen || isAuthModalOpen || isBackupModalOpen) snap.o = 1;
    return snap;
  }, [currentTab, isDrawerOpen, selectedKey, explorerPersonKey, isContactModalOpen, isModerationOpen, searchResultsModal.isOpen, searchResultsModal.query, certificateModal.isOpen, certificateModal.personKey, addEditModal.isOpen, archivalPhotoModal.isOpen, faceCropModal.isOpen, avatarGalleryModal.isOpen, isAuthModalOpen, isBackupModalOpen]);
  const navSnapJson = JSON.stringify(navSnap);
  const navSnapJsonRef = useRef(navSnapJson);
  const navRestoringRef = useRef<string | null>(null);
  const adminRoleRef = useRef(adminRole);
  adminRoleRef.current = adminRole;
  const navApplyRef = useRef<(raw: string) => void>(() => {});
  // ذاكرة مدخلات هذه الجلسة: لقطة كل مدخل وموضعه، ليصبح الإغلاق الداخلي (زر ×) رجوعاً حقيقياً
  const navStackRef = useRef<string[]>([]);
  const navIndexRef = useRef(-1);
  const navFirstRef = useRef(true);

  // تسجيل الانتقال الفعلي فقط (لا تكرار، ولا تسجيل أثناء استعادة حالة سابقة)
  useEffect(() => {
    navSnapJsonRef.current = navSnapJson;
    if (navFirstRef.current) {
      navFirstRef.current = false;
      // تحديث الصفحة: المتصفح يحتفظ بلقطة هذا المدخل، فنستعيدها بدل إضافة مدخل جديد
      const saved = window.history.state && window.history.state.__nav;
      if (typeof saved === 'string' && typeof window.history.state.__i === 'number') {
        navIndexRef.current = window.history.state.__i;
        navStackRef.current[window.history.state.__i] = saved;
      }
      if (typeof saved === 'string' && saved !== navSnapJson) {
        setTimeout(() => navApplyRef.current(saved), 0);
        return;
      }
    }
    if (navRestoringRef.current !== null) {
      if (navRestoringRef.current === navSnapJson) navRestoringRef.current = null;
      return;
    }
    try {
      const st = window.history.state;
      if (st && st.__nav === navSnapJson) return;
      const i = navIndexRef.current;
      // الإغلاق الداخلي الذي يعيد الحالة السابقة تماماً = رجوع حقيقي (لا مدخل جديد ولا تعارض مع زر الرجوع)
      if (st && typeof st.__nav === 'string' && i > 0 && navStackRef.current[i - 1] === navSnapJson && st.__i === i) {
        navRestoringRef.current = navSnapJson;
        window.history.back();
        return;
      }
      // أول مدخل (أو مدخل نظّفه رابط مباشر): يُوسم دون إضافة مدخل جديد
      if (!st || i < 0) {
        const at = Math.max(i, 0);
        navStackRef.current[at] = navSnapJson;
        navIndexRef.current = at;
        window.history.replaceState({ ...(st && typeof st === 'object' && !st.__nav ? st : {}), __nav: navSnapJson, __i: at }, '');
      } else {
        const at = i + 1;
        navStackRef.current = navStackRef.current.slice(0, at).concat(navSnapJson);
        navIndexRef.current = at;
        window.history.pushState({ __nav: navSnapJson, __i: at }, '');
      }
    } catch {
      /* تجاهل: المتصفح يرفض أحياناً عند كثرة النداءات */
    }
  }, [navSnapJson]);

  useEffect(() => {
    const apply = (raw: string) => {
      let s: NavSnap;
      try {
        s = JSON.parse(raw);
      } catch {
        return;
      }
      if (raw === navSnapJsonRef.current) return;
      const cur: NavSnap = JSON.parse(navSnapJsonRef.current);
      // حماية التعديلات غير المحفوظة: الرجوع وفوقه نافذة إدخال يسأل أولاً
      if (cur.e && !s.e && !window.confirm('توجد نافذة تعديل مفتوحة. هل تريد إغلاقها دون حفظ؟')) {
        try {
          window.history.pushState({ __nav: navSnapJsonRef.current }, '');
        } catch {
          /* تجاهل */
        }
        return;
      }
      navRestoringRef.current = raw;
      setCurrentTab(s.t);
      if (s.p) setSelectedKey(s.p);
      setIsDrawerOpen(!!s.p);
      setExplorerPersonKey(s.x || 'home');
      setIsContactModalOpen(!!s.c);
      // لوحة المشرف لا تُستعاد إلا لمن ما زال مشرفاً
      setIsModerationOpen(!!s.m && !!adminRoleRef.current);
      setSearchResultsModal(s.s !== undefined ? { isOpen: true, query: s.s } : (prev) => ({ ...prev, isOpen: false }));
      setCertificateModal(s.ce ? { isOpen: true, personKey: s.ce } : (prev) => ({ ...prev, isOpen: false }));
      // نوافذ الإدخال والمساعدة تُغلق بالرجوع ولا تُعاد فتحها بالتقدم (لا تحمل محتواها)
      if (!s.e) {
        setAddEditModal((prev) => ({ ...prev, isOpen: false }));
        setArchivalPhotoModal((prev) => ({ ...prev, isOpen: false }));
      }
      if (!s.o) {
        setFaceCropModal((prev) => ({ ...prev, isOpen: false }));
        setAvatarGalleryModal((prev) => ({ ...prev, isOpen: false }));
        setIsAuthModalOpen(false);
        setIsBackupModalOpen(false);
      }
      // إن لم تتغير اللقطة فعلياً (مثل نافذة لا تُعاد فتحها) لا ننتظر تسجيلاً لن يأتي
      setTimeout(() => {
        if (navRestoringRef.current === raw) navRestoringRef.current = null;
      }, 400);
    };
    navApplyRef.current = apply;
    const onPop = (e: PopStateEvent) => {
      const raw = e.state && typeof e.state.__nav === 'string' ? e.state.__nav : null;
      if (!raw) return;
      if (typeof e.state.__i === 'number') {
        navIndexRef.current = e.state.__i;
        navStackRef.current[e.state.__i] = raw;
      }
      // رجوع أطلقه الإغلاق الداخلي: الحالة مطابقة أصلاً، فقط نُنهي وضع الاستعادة
      if (raw === navSnapJsonRef.current) {
        navRestoringRef.current = null;
        return;
      }
      apply(raw);
    };
    // Safari: العودة من ذاكرة الرجوع/التقدم (bfcache) تعيد الصفحة كما هي؛ نطابق الحالة مع السجل
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      const raw = window.history.state && window.history.state.__nav;
      if (typeof raw === 'string') apply(raw);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);


  const handleAuthorize = useCallback(() => {
    if (pendingArchivalModalCategoryRef.current) {
      const cat = pendingArchivalModalCategoryRef.current;
      pendingArchivalModalCategoryRef.current = null;
      setTimeout(() => {
        setArchivalPhotoModal({ isOpen: true, photoToEdit: null, defaultCategory: cat });
      }, 150);
    }
  }, []);

  const handleDeauthorize = useCallback(() => {
    signOut(auth).catch(() => {});
  }, []);

  // Toast Notification
  const [toast, setToast] = useState<{ message: string; type?: 'success' | 'info' | 'warning' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'warning' = 'success') => {
    // المشرف: رسائل «تم الحفظ/التحديث» تُستبدل برسالة الإرسال للمراجعة عند وصول الطلب
    if (isModeratorMode() && type === 'success' && /حفظ|تحديث|توثيق|تعيين|حذف|إضافة|تمت|تم /.test(message)) return;
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  useEffect(() => {
    roleToastRef.current = showToast;
  }, [showToast]);
  useEffect(
    () =>
      onChangeSubmitted(() => {
        setToast({ message: '📨 أُرسل تعديلك للمراجعة — يظهر للجميع بعد الموافقة', type: 'success' });
        setTimeout(() => setToast(null), 4500);
      }),
    []
  );
  // المشرف: أعلام العائلة ومرئياتها وصورها تُنشر مباشرة بلا مراجعة
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = onModeratorDirectSave(() => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        setToast({ message: '✓ نُشر للجميع مباشرة', type: 'success' });
        setTimeout(() => setToast(null), 3500);
      }, 400);
    });
    return () => {
      off();
      if (t) clearTimeout(t);
    };
  }, []);
  useEffect(
    () =>
      onFlushError((e) => {
        const code = e?.code || e?.message || 'خطأ';
        setToast({
          message: code === 'pending-too-large' ? '⛔ الملف كبير جداً لطلب واحد — صغّر الصورة ثم أعد المحاولة' : `⛔ لم يُرسل التعديل للمراجعة: ${code}`,
          type: 'warning'
        });
        setTimeout(() => setToast(null), 6000);
      }),
    []
  );
  const prevPendingCountRef = useRef<number | null>(null);
  useEffect(() => {
    // إشعار المشرف بنتيجة المراجعة، والمشرف العام بطلب جديد
    const n = moderationChanges.filter((c) => c.status === 'pending').length;
    const prev = prevPendingCountRef.current;
    prevPendingCountRef.current = n;
    if (prev === null) return;
    if (adminRole === 'owner' && n > prev) showToast(`📥 طلب تعديل جديد بانتظار مراجعتك (${n})`, 'info');
    // نتيجة المراجعة للمشرف تأتي من subscribePendingChanges (onReviewed)
  }, [moderationChanges, adminRole, showToast]);
  useEffect(() => {
    if (!adminRole) prevPendingCountRef.current = null;
  }, [adminRole]);

  // Family Mode Unlock / Lock Handlers (Header Button «أنا من آل فردان 🔒»)
  const handleUnlockFamilyMode = useCallback(() => {
    try {
      localStorage.setItem('alfardan_family_unlocked', 'true');
    } catch (_) {}
    setIsFamilyMember(true);
    if (posterWantedRef.current || location.hash.startsWith('#poster=')) setCurrentTab('poster');
    posterWantedRef.current = false;
    showToast('مرحباً بك في وضع العائلة الكامل — تم إظهار كافة البيانات والأسماء 🔓', 'success');
  }, [showToast]);

  const handleLockFamilyMode = useCallback(() => {
    try {
      localStorage.removeItem('alfardan_family_unlocked');
    } catch (_) {}
    setIsFamilyMember(false);
    setSelectedKey(prevKey => {
      const p = registry.people.get(prevKey);
      return p?.gender === 'f' ? mainFardanKey : prevKey;
    });
    setExplorerPersonKey(prevKey => {
      if (prevKey === 'home') return 'home';
      const p = registry.people.get(prevKey);
      return p?.gender === 'f' ? registry.fardanKey : prevKey;
    });
    showToast('تم قفل وضع العائلة والعودة إلى وضع الزوار العام 🔒', 'info');
  }, [registry, mainFardanKey, showToast]);

  // Real-time Cloud Notifications Listener (Dual-path: SW system alert + In-App Toast)
  useEffect(() => {
    const unsubscribe = listenToCloudNotifications((notif) => {
      showToast(notif.body ? `📢 ${notif.title}: ${notif.body}` : `📢 ${notif.title}`, 'info');
    });
    return () => unsubscribe();
  }, [showToast]);

  // Handler to enable notifications
  const handleEnableNotifications = useCallback(async () => {
    const res = await enablePush();
    setNotificationPermission(getNotificationPermission());
    setPushOn(isPushEnabled());
    showToast(res.message, res.ok ? undefined : 'info');
  }, [showToast]);

  // تجديد رقم الجهاز للإشعارات الحقيقية مرة في الأسبوع (كتابة واحدة)
  useEffect(() => {
    const t = setTimeout(() => refreshPushIfDue(), 8000);
    return () => clearTimeout(t);
  }, []);

  // المالك: إشعار تجريبي على جهازه فقط
  const handleTestPush = useCallback(async () => {
    const h = pushHash();
    if (!h) return { ok: false, message: 'فعّل الإشعارات على هذا الجهاز أولاً.' };
    const r = await requestPush({ test: h });
    return r.ok ? { ok: true, message: 'طُلب الإشعار التجريبي ✓ يصل لهذا الجهاز خلال دقيقة تقريباً (جرّب إغلاق الموقع).' } : { ok: false, message: r.message || 'تعذّر الطلب.' };
  }, []);

  // Handler for Admin to send push notifications
  const handleSendNotification = useCallback(async (title: string, body: string) => {
    return await sendCloudNotification(title, body);
  }, []);

  // Reset Tree to foundational Fardan path
  const handleResetTree = useCallback(() => {
    setFilterBranch(null);
    const basicSet = new Set<string>(['ot0', 'ot1', 'ot2', mainFardanKey]);
    setExpandedKeys(basicSet);
    setSelectedKey(mainFardanKey);
    setIsDrawerOpen(false);
    showToast('تم إعادة ضبط الشجرة والتركيز على الجد فردان 🌿', 'info');
  }, [mainFardanKey, showToast]);

  // Tab switch handler: When entering the interactive tree, ensure the detail drawer is closed
  // and ensure a valid default Fardan selection + visible ancestor/children expansion if cleared
  const handleTabChange = useCallback((tab: ActiveTab) => {
    if (tab === 'home') {
      setExplorerPersonKey('home');
      setIsDrawerOpen(false);
    }
    setCurrentTab(tab);
    if (tab === 'tree') {
      setIsDrawerOpen(false);
      setFilterBranch(null);
      if (!selectedKey) {
        setSelectedKey(mainFardanKey);
        setExpandedKeys(prev => {
          const next = new Set<string>();
          next.add('ot0');
          next.add('ot1');
          next.add('ot2');
          next.add(mainFardanKey);
          return next;
        });
      }
    }
  }, [selectedKey, mainFardanKey]);

  // Selection handler with auto-reveal parent nodes
  const handleSelectPerson = useCallback((key: string, opts?: { reveal?: boolean; center?: boolean; openDrawer?: boolean }) => {
    setSelectedKey(key);
    setExplorerPersonKey(key);
    if (opts?.openDrawer !== false) {
      setIsDrawerOpen(true);
    }

    // «اعرضه في الشجرة» يقصد الشجرة التفاعلية
    if (opts?.openDrawer === false) setCrown(false);
    if (opts?.reveal) {
      setExpandedKeys(prev => {
        const next = new Set(prev);
        let cur = registry.people.get(key);
        let guard = 0;
        while (cur && guard++ < 50) {
          if (cur.parentKey) {
            next.add(cur.parentKey);
            cur = registry.people.get(cur.parentKey);
          } else {
            break;
          }
        }
        return next;
      });
    }
  }, [registry]);

  // رابط خاص لكل شخص: /p/<المفتاح> يفتح بطاقته مباشرة
  const pendingPersonLinkRef = useRef<string | null>(
    typeof window !== 'undefined' ? parsePersonPath(window.location.pathname) : null
  );
  // رابط الذكرى /r/<مفتاح>: يفتح سجل الراحلين على بطاقة الشخص
  const pendingGraveLinkRef = useRef<string | null>(
    typeof window !== 'undefined' ? parseGravePath(window.location.pathname) : null
  );
  useEffect(() => {
    const key = pendingGraveLinkRef.current;
    if (!key) return;
    if (!registry.people.get(key) && !key.startsWith('xs~')) return; // ننتظر اكتمال تحميل الشجرة
    pendingGraveLinkRef.current = null;
    try {
      window.history.replaceState(null, '', '/');
    } catch {
      /* تجاهل */
    }
    setGravesFocusKey(key);
    setCurrentTab('graves');
  }, [registry]);
  useEffect(() => {
    const key = pendingPersonLinkRef.current;
    if (!key) return;
    const person = registry.people.get(key);
    if (!person) return; // ننتظر اكتمال تحميل الشجرة
    pendingPersonLinkRef.current = null;
    try {
      window.history.replaceState(null, '', '/');
    } catch {
      /* تجاهل */
    }
    if (person.gender === 'f' && isPrivacyRestricted) {
      showToast('هذه البطاقة متاحة لأفراد العائلة فقط. اضغط «أنا من العائلة» في الصفحة الرئيسية', 'info');
      return;
    }
    setCurrentTab('tree');
    handleSelectPerson(key, { reveal: true, center: true });
  }, [registry, isPrivacyRestricted, handleSelectPerson, showToast]);
  useEffect(() => {
    if (!pendingPersonLinkRef.current) return;
    const t = setTimeout(() => {
      if (!pendingPersonLinkRef.current) return;
      pendingPersonLinkRef.current = null;
      try {
        window.history.replaceState(null, '', '/');
      } catch {
        /* تجاهل */
      }
      showToast('لم نعثر على صاحب هذا الرابط في الشجرة', 'warning');
    }, 15000);
    return () => clearTimeout(t);
  }, [showToast]);

  // Clear active tree selection
  const handleClearSelection = useCallback(() => {
    setSelectedKey('');
    setIsDrawerOpen(false);
  }, []);

  // Toggle node expansion
  const handleToggleExpand = useCallback((key: string) => {
    setExpandedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  // Expand All nodes
  const handleExpandAll = useCallback(() => {
    const allKeys = new Set<string>();
    registry.people.forEach(p => {
      if (!p.deleted && p.childrenKeys.length > 0) {
        allKeys.add(p.key);
      }
    });
    setExpandedKeys(allKeys);
    showToast('تم توسيع جميع فروع الشجرة', 'info');
  }, [registry, showToast]);

  // Collapse All to Founding Trunk
  const handleCollapseAll = useCallback(() => {
    const basicSet = new Set<string>(['ot0', 'ot1', 'ot2', mainFardanKey, 'ot3', 'oF']);
    setExpandedKeys(basicSet);
    setSelectedKey(mainFardanKey);
    showToast('تم طي الشجرة للوضع التأسيسي', 'info');
  }, [mainFardanKey, showToast]);

  // Helper to immediately and permanently anchor state across disk (initialTreeData.json), localStorage, Firestore, and live server
  const persistAndSyncImmediately = useCallback((
    nextState: FamilyState,
    options?: { deletedPhotoKeys?: string[]; replacePhotos?: boolean }
  ) => {
    const nextTs = getMonotonicTimestamp(nextState);
    lastImmediateSyncAtRef.current = Date.now();
    const stampedState: FamilyState = {
      ...nextState,
      updatedAt: nextTs
    };
    saveStateToStorage(stampedState);
    setHasUnsavedServerChanges(false);

    // 1. Direct physical write to src/data/initialTreeData.json & public/fardan_family_tree_backup.json via /api/save-tree
    saveTreeToDisk(stampedState, options).catch(err => {
      console.warn('Immediate disk write error:', err);
    });

    // 2. Direct instant write to Firebase Firestore
    syncFamilyStateToCloud(stampedState)
      .then((res) => {
        if (res === 'TIMEOUT_OR_BACKOFF') {
          showToast('⏳ الاتصال بطيء — جارٍ إكمال الحفظ في الخلفية', 'info');
        }
      })
      .catch((err: any) => {
        const errCode = err?.code || err?.message || 'unknown';
        if (errCode === 'TIMEOUT_OR_BACKOFF' || err?.message === 'TIMEOUT_OR_BACKOFF') {
          showToast('⏳ الاتصال بطيء — جارٍ إكمال الحفظ في الخلفية', 'info');
          return;
        }
        if (errCode === 'mass-change-guard') {
          showToast('⛔ أُوقف الحفظ: التعديل يغيّر عدداً كبيراً من الأسماء دفعة واحدة. أعد تحميل الصفحة وتحقق', 'warning');
          return;
        }
        if (errCode === 'pending-too-large') {
          showToast('⛔ التعديل كبير جداً لطلب واحد — ارفع الصور واحدة تلو الأخرى', 'warning');
          return;
        }
        if (errCode === 'permission-denied' && isModeratorMode()) {
          showToast('⛔ لم يُرسل التعديل: صلاحية المشرف غير مفعّلة. تواصل مع المشرف العام.', 'warning');
          return;
        }
        if (errCode === 'local-write-cap') {
          showToast('⛔ تم إيقاف الحفظ مؤقتاً لحماية حصة قاعدة البيانات — أعد تحميل الصفحة بعد قليل', 'warning');
          return;
        }
        console.warn('Immediate cloud sync error:', err);
        showToast(`فشل الحفظ في السحابة: ${errCode}`, 'warning');
      });
  }, [showToast]);

  // فشل حفظ قسم (الأرشيف، الأعلام، التواصل): يُبلَّغ المشرف بدل بقاء رسالة «تم بنجاح»
  const warnCloudSave = useCallback((err: any) => {
    const code = err?.code || err?.message || 'خطأ';
    console.warn('section cloud save:', code);
    // بعد رسالة النجاح الفورية حتى لا تغطي عليها
    setTimeout(() => {
      if (code === 'TIMEOUT_OR_BACKOFF') showToast('⏳ الاتصال بطيء — جارٍ إكمال الحفظ في الخلفية', 'info');
      else if (code === 'image-too-large') showToast('⛔ لم تُحفظ: الصورة كبيرة جداً. صغّرها ثم أعد المحاولة', 'warning');
      else if (code === 'permission-denied') showToast('⛔ لم يُحفظ التعديل في السحابة: لا توجد صلاحية', 'warning');
      else if (code === 'resource-exhausted') showToast('⛔ لم يُحفظ التعديل في السحابة: الحصة اليومية ممتلئة. أعد المحاولة لاحقاً', 'warning');
      else showToast(`⛔ لم يُحفظ التعديل في السحابة: ${code}`, 'warning');
    }, 300);
  }, [showToast]);

  // Admin Toggle for Women's Privacy Mode (persisted in initialTreeData.json, Firestore, and GitHub)
  const handleTogglePrivacyMode = useCallback((enabled: boolean) => {
    if (!isAuthorized || isModeratorMode()) {
      showToast('هذا الإعداد مخصص للمشرف فقط', 'info');
      return;
    }
    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const nextState: FamilyState = {
        ...prev,
        privacyModeEnabled: enabled,
        updatedAt: nextTs
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });
    showToast(
      enabled
        ? 'تم تفعيل نظام خصوصية النساء للزوار 🔒 (يظهر زر «أنا من العائلة» وتُخفى أسماء النساء للزوار)'
        : 'تم إيقاف نظام خصوصية النساء 🔓 (الشجرة الكاملة بجميع الأسماء متاحة لجميع الزوار بدون كلمة مرور)',
      'success'
    );
  }, [isAuthorized, persistAndSyncImmediately, showToast]);

  // Add / Edit submission
  const handleAddEditSubmit = async (data: {
    name: string;
    gender: 'm' | 'f';
    year: number | null;
    note: string;
    parentKey: string;
    photo?: string | null;
    motherInfo?: MotherInfo | null;
    isDeceased?: boolean;
    deathYear?: number | null;
    birthDate?: string | null;
  }) => {
    if (!isAuthorized) {
      showToast('هذه العملية تتطلب صلاحيات المشرف المصرح له', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    if (addEditModal.mode === 'add') {
      const newId = 'm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const newMemberKey = 'a' + newId;
      const hasPhoto = Boolean(data.photo && typeof data.photo === 'string' && data.photo.trim());
      const vNow = getMonotonicTimestamp(familyState);

      if (isStaticProductionHost()) {
        let cloudPhotoValue: string | undefined = undefined;
        if (hasPhoto && data.photo) {
          try {
            cloudPhotoValue = (await uploadAvatarPhoto(newMemberKey, data.photo, vNow)).value;
            clearFailedAvatarUrl(newMemberKey);
            clearFailedAvatarUrl(cloudPhotoValue);
            clearPhotoDeletedForCloud(newMemberKey);
          } catch (err: any) {
            const errCode = err?.code || err?.message || 'unknown';
            showToast(`فشل رفع الصورة: ${errCode}`, 'warning');
          }
        }

        lastImmediateSyncAtRef.current = Date.now();
        setFamilyState(prev => {
          const nextTs = getMonotonicTimestamp(prev);
          const newMember: AddedMember = {
            id: newId,
            name: data.name,
            gender: data.gender,
            year: data.year,
            birthDate: data.birthDate,
            note: data.note,
            parent: data.parentKey,
            isDeceased: data.isDeceased,
            deathYear: data.deathYear,
            at: nextTs,
            del: false,
            motherInfo: data.motherInfo || undefined
          };
          const nextState: FamilyState = {
            ...prev,
            members: deduplicateMembers([...prev.members, newMember]),
            photos: cloudPhotoValue ? { ...prev.photos, [newMemberKey]: cloudPhotoValue } : prev.photos,
            mothers: data.motherInfo ? { ...(prev.mothers || {}), [newMemberKey]: data.motherInfo } : prev.mothers,
            updatedAt: nextTs
          };
          persistAndSyncImmediately(nextState);
          saveStateToStorage(nextState);
          return nextState;
        });

        setExpandedKeys(prev => new Set(prev).add(data.parentKey));
        setSelectedKey(newMemberKey);
        setIsDrawerOpen(true);
        setAddEditModal({ isOpen: false, mode: 'add', targetKey: '' });
        showToast(`تمت إضافة «${data.name}» وحفظها فوراً في ملفات المشروع و Firebase 🌿`);
        return;
      }

      const cleanAvatarPath = hasPhoto ? `/avatars/${newMemberKey}.jpg?v=${vNow}` : undefined;

      if (hasPhoto && data.photo) {
        clearFailedAvatarUrl(newMemberKey);
        if (cleanAvatarPath) clearFailedAvatarUrl(cleanAvatarPath);
        clearPhotoDeletedForCloud(newMemberKey);
        uploadMemberAvatarToDisk(newMemberKey, data.photo).catch(() => {});
      }

      lastImmediateSyncAtRef.current = Date.now();
      setFamilyState(prev => {
        const nextTs = getMonotonicTimestamp(prev);
        const newMember: AddedMember = {
          id: newId,
          name: data.name,
          gender: data.gender,
          year: data.year,
          birthDate: data.birthDate,
          note: data.note,
          parent: data.parentKey,
          isDeceased: data.isDeceased,
          deathYear: data.deathYear,
          at: nextTs,
          del: false,
          motherInfo: data.motherInfo || undefined
        };
        const nextStateForDisk: FamilyState = {
          ...prev,
          members: deduplicateMembers([...prev.members, newMember]),
          photos: hasPhoto && data.photo ? { ...prev.photos, [newMemberKey]: data.photo } : prev.photos,
          mothers: data.motherInfo ? { ...(prev.mothers || {}), [newMemberKey]: data.motherInfo } : prev.mothers,
          updatedAt: nextTs
        };
        persistAndSyncImmediately(nextStateForDisk);
        const cleanNextState: FamilyState = {
          ...nextStateForDisk,
          photos: cleanAvatarPath ? { ...prev.photos, [newMemberKey]: cleanAvatarPath } : prev.photos
        };
        saveStateToStorage(cleanNextState);
        return cleanNextState;
      });

      // Expand parent and select new person
      setExpandedKeys(prev => new Set(prev).add(data.parentKey));
      setSelectedKey(newMemberKey);
      setIsDrawerOpen(true);
      setAddEditModal({ isOpen: false, mode: 'add', targetKey: '' });
      showToast(`تمت إضافة «${data.name}» وحفظها فوراً في ملفات المشروع و Firebase 🌿`);
    } else {
      // Edit existing
      const key = addEditModal.targetKey;
      const clearedMotherMarker: MotherInfo = { name: '', isFromFamily: false };
      const currentPerson = registry.people.get(key);
      const existingPhoto = familyState.photos?.[key] || currentPerson?.photo || '';
      const isPhotoExplicitlyRemoved = data.photo === '';
      const finalPhoto = isPhotoExplicitlyRemoved
        ? ''
        : ((data.photo && typeof data.photo === 'string' && data.photo.trim())
            ? data.photo.trim()
            : existingPhoto);

      const isNewOrUpdatedPhoto = Boolean(
        !isPhotoExplicitlyRemoved &&
        finalPhoto &&
        (finalPhoto.startsWith('data:image/') || finalPhoto !== existingPhoto)
      );
      const vNow = getMonotonicTimestamp(familyState);

      if (isStaticProductionHost()) {
        let cloudPhotoValue: string | null = null;
        if (isPhotoExplicitlyRemoved) {
          markPhotoDeletedForCloud(key);
          deleteMemberAvatarFromDisk(key).catch(() => {});
          deleteAvatarFromCloud(key).catch(() => {});
        } else if (isNewOrUpdatedPhoto && finalPhoto) {
          try {
            cloudPhotoValue = (await uploadAvatarPhoto(key, finalPhoto, vNow)).value;
            clearFailedAvatarUrl(key);
            clearFailedAvatarUrl(cloudPhotoValue);
            clearPhotoDeletedForCloud(key);
          } catch (err: any) {
            const errCode = err?.code || err?.message || 'unknown';
            showToast(`فشل رفع الصورة: ${errCode}`, 'warning');
            cloudPhotoValue = null;
          }
        }

        lastImmediateSyncAtRef.current = Date.now();

        if (key.startsWith('a')) {
          const memberId = key.slice(1);
          setFamilyState(prev => {
            const nextTs = getMonotonicTimestamp(prev);
            const nextPhotos = { ...(prev.photos || {}) };
            const nextDeletedPhotos = { ...(prev.deletedPhotos || {}) };
            if (isPhotoExplicitlyRemoved) {
              delete nextPhotos[key];
              nextDeletedPhotos[key] = nextTs;
            } else if (isNewOrUpdatedPhoto) {
              if (cloudPhotoValue) {
                nextPhotos[key] = cloudPhotoValue;
              }
            } else if (finalPhoto) {
              nextPhotos[key] = finalPhoto;
            }

            const nextState: FamilyState = {
              ...prev,
              members: prev.members.map(m =>
                m.id === memberId
                  ? {
                      ...m,
                      name: data.name,
                      gender: data.gender,
                      year: data.year,
                      birthDate: data.birthDate,
                      note: data.note,
                      parent: data.parentKey,
                      isDeceased: data.isDeceased,
                      deathYear: data.deathYear,
                      motherInfo: data.motherInfo ? data.motherInfo : clearedMotherMarker,
                      at: nextTs
                    }
                  : m
              ),
              photos: nextPhotos,
              deletedPhotos: nextDeletedPhotos,
              mothers: {
                ...(prev.mothers || {}),
                [key]: data.motherInfo ? data.motherInfo : clearedMotherMarker
              },
              updatedAt: nextTs
            };
            persistAndSyncImmediately(nextState, {
              deletedPhotoKeys: isPhotoExplicitlyRemoved ? [key] : [],
              replacePhotos: true
            });
            saveStateToStorage(nextState);
            return nextState;
          });
        } else {
          setFamilyState(prev => {
            const nextTs = getMonotonicTimestamp(prev);
            const ov: MemberOverrides = {
              ...(prev.over[key] || {}),
              name: data.name,
              gender: data.gender,
              year: data.year,
              birthDate: data.birthDate,
              note: data.note,
              parent: data.parentKey,
              isDeceased: data.isDeceased,
              deathYear: data.deathYear,
              motherInfo: data.motherInfo ? data.motherInfo : clearedMotherMarker,
              at: nextTs
            };
            const nextPhotos = { ...(prev.photos || {}) };
            const nextDeletedPhotos = { ...(prev.deletedPhotos || {}) };
            if (isPhotoExplicitlyRemoved) {
              delete nextPhotos[key];
              nextDeletedPhotos[key] = nextTs;
            } else if (isNewOrUpdatedPhoto) {
              if (cloudPhotoValue) {
                nextPhotos[key] = cloudPhotoValue;
              }
            } else if (finalPhoto) {
              nextPhotos[key] = finalPhoto;
            }

            const nextState: FamilyState = {
              ...prev,
              over: { ...prev.over, [key]: ov },
              photos: nextPhotos,
              deletedPhotos: nextDeletedPhotos,
              mothers: {
                ...(prev.mothers || {}),
                [key]: data.motherInfo ? data.motherInfo : clearedMotherMarker
              },
              updatedAt: nextTs
            };
            persistAndSyncImmediately(nextState, {
              deletedPhotoKeys: isPhotoExplicitlyRemoved ? [key] : [],
              replacePhotos: true
            });
            saveStateToStorage(nextState);
            return nextState;
          });
        }

        setAddEditModal({ isOpen: false, mode: 'edit', targetKey: '' });
        showToast(`تم تحديث «${data.name}» وحفظها فوراً في ملفات المشروع و Firebase 🌿`);
        return;
      }

      const cleanAvatarPath = isPhotoExplicitlyRemoved
        ? ''
        : (finalPhoto ? (isNewOrUpdatedPhoto ? `/avatars/${key}.jpg?v=${vNow}` : finalPhoto) : '');

      if (isPhotoExplicitlyRemoved) {
        markPhotoDeletedForCloud(key);
        deleteMemberAvatarFromDisk(key).catch(() => {});
      } else if (isNewOrUpdatedPhoto && finalPhoto) {
        clearFailedAvatarUrl(key);
        if (cleanAvatarPath) clearFailedAvatarUrl(cleanAvatarPath);
        clearPhotoDeletedForCloud(key);
        uploadMemberAvatarToDisk(key, finalPhoto).catch(() => {});
      }

      lastImmediateSyncAtRef.current = Date.now();

      if (key.startsWith('a')) {
        // Was an added member
        const memberId = key.slice(1);
        setFamilyState(prev => {
          const nextTs = getMonotonicTimestamp(prev);
          const nextPhotosForDisk = { ...(prev.photos || {}) };
          const nextPhotosClean = { ...(prev.photos || {}) };
          const nextDeletedPhotos = { ...(prev.deletedPhotos || {}) };
          if (isPhotoExplicitlyRemoved) {
            delete nextPhotosForDisk[key];
            delete nextPhotosClean[key];
            nextDeletedPhotos[key] = nextTs;
          } else if (finalPhoto) {
            nextPhotosForDisk[key] = finalPhoto;
            nextPhotosClean[key] = cleanAvatarPath;
          }

          const nextStateForDisk: FamilyState = {
            ...prev,
            members: prev.members.map(m =>
              m.id === memberId
                ? {
                    ...m,
                    name: data.name,
                    gender: data.gender,
                    year: data.year,
                    birthDate: data.birthDate,
                    note: data.note,
                    parent: data.parentKey,
                    isDeceased: data.isDeceased,
                    deathYear: data.deathYear,
                    motherInfo: data.motherInfo ? data.motherInfo : clearedMotherMarker,
                    at: nextTs
                  }
                : m
            ),
            photos: nextPhotosForDisk,
            deletedPhotos: nextDeletedPhotos,
            mothers: {
              ...(prev.mothers || {}),
              [key]: data.motherInfo ? data.motherInfo : clearedMotherMarker
            },
            updatedAt: nextTs
          };
          persistAndSyncImmediately(nextStateForDisk, {
            deletedPhotoKeys: isPhotoExplicitlyRemoved ? [key] : [],
            replacePhotos: true
          });
          const cleanNextState: FamilyState = {
            ...nextStateForDisk,
            photos: nextPhotosClean
          };
          saveStateToStorage(cleanNextState);
          return cleanNextState;
        });
      } else {
        // Original member override
        setFamilyState(prev => {
          const nextTs = getMonotonicTimestamp(prev);
          const ov: MemberOverrides = {
            ...(prev.over[key] || {}),
            name: data.name,
            gender: data.gender,
            year: data.year,
            birthDate: data.birthDate,
            note: data.note,
            parent: data.parentKey,
            isDeceased: data.isDeceased,
            deathYear: data.deathYear,
            motherInfo: data.motherInfo ? data.motherInfo : clearedMotherMarker,
            at: nextTs
          };
          const nextPhotosForDisk = { ...(prev.photos || {}) };
          const nextPhotosClean = { ...(prev.photos || {}) };
          const nextDeletedPhotos = { ...(prev.deletedPhotos || {}) };
          if (isPhotoExplicitlyRemoved) {
            delete nextPhotosForDisk[key];
            delete nextPhotosClean[key];
            nextDeletedPhotos[key] = nextTs;
          } else if (finalPhoto) {
            nextPhotosForDisk[key] = finalPhoto;
            nextPhotosClean[key] = cleanAvatarPath;
          }

          const nextStateForDisk: FamilyState = {
            ...prev,
            over: { ...prev.over, [key]: ov },
            photos: nextPhotosForDisk,
            deletedPhotos: nextDeletedPhotos,
            mothers: {
              ...(prev.mothers || {}),
              [key]: data.motherInfo ? data.motherInfo : clearedMotherMarker
            },
            updatedAt: nextTs
          };
          persistAndSyncImmediately(nextStateForDisk, {
            deletedPhotoKeys: isPhotoExplicitlyRemoved ? [key] : [],
            replacePhotos: true
          });
          const cleanNextState: FamilyState = {
            ...nextStateForDisk,
            photos: nextPhotosClean
          };
          saveStateToStorage(cleanNextState);
          return cleanNextState;
        });
      }

      setAddEditModal({ isOpen: false, mode: 'edit', targetKey: '' });
      showToast(`تم تحديث «${data.name}» وحفظها فوراً في ملفات المشروع و Firebase 🌿`);
    }
  };

  // Update Death Record (isDeceased, deathDate, deathYear, deathPlace, burialPlace, ageAtDeath, graveMapUrl, graveImageUrl)
  const handleUpdateDeathRecord = useCallback((
    personKey: string,
    data: {
      isDeceased?: boolean;
      deathDate?: string | null;
      deathYear?: number | null;
      deathPlace?: string | null;
      burialPlace?: string | null;
      ageAtDeath?: number | null;
      graveMapUrl?: string | null;
      graveImageUrl?: string | null;
    }
  ) => {
    if (!isAuthorized) {
      showToast('تعديل سجل الوفاة والقبور مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    const patch: Record<string, any> = { ...data };
    if (data.deathDate) {
      const m = String(data.deathDate).match(/\b(18|19|20)\d{2}\b/);
      if (m) {
        patch.deathYear = parseInt(m[0], 10);
      }
    }

    // زوج/زوجة من خارج العائلة متوفى: المفتاح بالشكل xs~<مفتاح الفرد>~<معرّف الزوج>
    if (personKey.startsWith('xs~')) {
      const [, ownerKey, spouseId] = personKey.split('~');
      setFamilyState(prev => {
        const nextTs = getMonotonicTimestamp(prev);
        const base: SpouseInfo[] =
          prev.spouses?.[ownerKey] ?? registry.people.get(ownerKey)?.spouses ?? [];
        if (!base.some(s => s.id === spouseId)) return prev;
        const { isDeceased: _ignored, ...rest } = patch;
        const nextList = base.map(s => (s.id === spouseId ? { ...s, ...rest, isDeceased: true } : s));
        const nextState: FamilyState = {
          ...prev,
          spouses: { ...(prev.spouses || {}), [ownerKey]: nextList },
          updatedAt: nextTs
        };
        persistAndSyncImmediately(nextState);
        return nextState;
      });
      return;
    }

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      let nextState: FamilyState;
      if (personKey.startsWith('a')) {
        const id = personKey.slice(1);
        nextState = {
          ...prev,
          members: prev.members.map(m =>
            m.id === id ? { ...m, ...patch, at: nextTs } : m
          ),
          updatedAt: nextTs
        };
      } else {
        nextState = {
          ...prev,
          over: {
            ...prev.over,
            [personKey]: {
              ...(prev.over[personKey] || {}),
              ...patch,
              at: nextTs
            }
          },
          updatedAt: nextTs
        };
      }
      persistAndSyncImmediately(nextState);
      return nextState;
    });
  }, [isAuthorized, persistAndSyncImmediately, registry, showToast]);

  // Update Death Status directly from Person Drawer
  const handleUpdateDeathStatus = useCallback((
    key: string,
    isDeceased: boolean,
    deathYear: number | null,
    deathDate?: string | null
  ) => {
    if (!isAuthorized) {
      showToast('توثيق حالة وسنة الوفاة مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    handleUpdateDeathRecord(key, {
      isDeceased,
      deathYear,
      deathDate: isDeceased ? (deathDate ?? null) : null
    });
    showToast(isDeceased ? 'تم توثيق حالة الوفاة وتحديث السحابة بنجاح 🖤' : 'تم تحديث حالة الفرد إلى: على قيد الحياة');
  }, [isAuthorized, handleUpdateDeathRecord, showToast]);

  // Update Grave Info (Image and Map URL)
  const handleUpdateGraveInfo = useCallback((personKey: string, graveImageUrl: string | null, graveMapUrl: string | null) => {
    if (!isAuthorized) {
      showToast('تعديل معلومات القبور مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    handleUpdateDeathRecord(personKey, { graveImageUrl, graveMapUrl });
    showToast('تم تحديث معلومات القبر والموقع بنجاح 📍');
  }, [isAuthorized, handleUpdateDeathRecord, showToast]);

  // Upload Grave Photo to Cloud
  const handleUploadGravePhoto = useCallback(async (personKey: string, dataUrl: string) => {
    if (!isAuthorized) {
      showToast('رفع صورة القبر مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    try {
      const up = await uploadAvatarPhoto('grave_' + personKey, dataUrl, Date.now());
      handleUpdateDeathRecord(personKey, {
        graveImageUrl: up.value
      });
    } catch (err: any) {
      const errCode = err?.code || err?.message || 'unknown';
      showToast(`فشل رفع صورة القبر: ${errCode}`, 'warning');
    }
  }, [isAuthorized, handleUpdateDeathRecord, showToast]);

  // Update Birth Date directly from Person Drawer
  const handleUpdateBirthDate = (key: string, birthDate: string | null, year: number | null) => {
    if (!isAuthorized) {
      showToast('تعديل تاريخ الميلاد مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      let nextState: FamilyState;
      if (key.startsWith('a')) {
        const id = key.slice(1);
        nextState = {
          ...prev,
          members: prev.members.map(m =>
            m.id === id ? { ...m, birthDate, year, at: nextTs } : m
          ),
          updatedAt: nextTs
        };
      } else {
        nextState = {
          ...prev,
          over: {
            ...prev.over,
            [key]: {
              ...(prev.over[key] || {}),
              birthDate,
              year,
              at: nextTs
            }
          },
          updatedAt: nextTs
        };
      }
      persistAndSyncImmediately(nextState);
      return nextState;
    });
    showToast(birthDate || year ? 'تم توثيق تاريخ الميلاد بنجاح 📅' : 'تم مسح تاريخ الميلاد');
  };

  // ترتيب الولادة بين أبناء الأب (عرض فقط): يغيّر رقم الترتيب وحده، لا الأب ولا الأم ولا الزوجات.
  // كل الأبناء في حفظ واحد، بآلية الحفظ الحالية (المالك مباشرة، والمشرف إلى المراجعة كسائر تعديلاته).
  const handleSaveBirthOrder = (parentKey: string, orders: Record<string, number | null>) => {
    if (!isAuthorized) {
      showToast('ترتيب الأبناء مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }
    const used = new Set<number>();
    for (const v of Object.values(orders)) {
      if (v == null) continue;
      if (!Number.isInteger(v) || v < 1 || used.has(v)) {
        showToast('أرقام الترتيب غير صالحة أو مكررة — لم يُحفظ شيء', 'warning');
        return;
      }
      used.add(v);
    }
    const parent = registry.people.get(parentKey);
    const keys = Object.keys(orders).filter((k) => parent?.childrenKeys.includes(k));
    if (keys.length === 0) return;
    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const members = prev.members.map(m => {
        const k = 'a' + m.id;
        if (!keys.includes(k)) return m;
        const order = orders[k] ?? null;
        return (m.birthOrder ?? null) === order ? m : { ...m, birthOrder: order, at: nextTs };
      });
      const over = { ...prev.over };
      for (const k of keys) {
        if (k.startsWith('a')) continue;
        const order = orders[k] ?? null;
        if ((over[k]?.birthOrder ?? null) === order) continue;
        over[k] = { ...(over[k] || {}), birthOrder: order, at: nextTs };
      }
      const nextState: FamilyState = { ...prev, members, over, updatedAt: nextTs };
      persistAndSyncImmediately(nextState);
      return nextState;
    });
    showToast('تم حفظ ترتيب الأبناء حسب العمر ✓');
  };

  // ترتيب الزوجات حسب أسبقية الزواج (عرض فقط): يغيّر spouseOrder داخل علاقة الزواج المسجلة نفسها،
  // دون إضافة أو حذف أو تعديل أي زوجة، ودون المساس بترتيب الأبناء. يمر بآلية الحفظ والمراجعة الحالية.
  const handleSaveSpouseOrder = (personKey: string, orders: Record<string, number | null>) => {
    if (!isAuthorized) {
      showToast('ترتيب الزوجات مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }
    const used = new Set<number>();
    for (const v of Object.values(orders)) {
      if (v == null) continue;
      if (!Number.isInteger(v) || v < 1 || used.has(v)) {
        showToast('أرقام الترتيب غير صالحة أو مكررة — لم يُحفظ شيء', 'warning');
        return;
      }
      used.add(v);
    }
    // عدد الزوجات المرتبطات تلقائياً (غير مسجّلات في بطاقة هذا الشخص) يُحسب قبل الحفظ لا داخل دالة التحديث
    const storedIds = new Set(
      (familyState.spouses?.[personKey] ?? familyState.over[personKey]?.spouses ?? familyState.members.find(m => 'a' + m.id === personKey)?.spouses ?? []).map(s => s.id)
    );
    const skipped = Object.keys(orders).filter(id => !storedIds.has(id)).length;
    setFamilyState(prev => {
      const member = personKey.startsWith('a') ? prev.members.find(m => 'a' + m.id === personKey) : undefined;
      const base: SpouseInfo[] = prev.spouses?.[personKey] ?? prev.over[personKey]?.spouses ?? member?.spouses ?? [];
      let changed = false;
      const updated = base.map(s => {
        if (!(s.id in orders)) return s;
        const order = orders[s.id] ?? null;
        if ((s.spouseOrder ?? null) === order) return s;
        changed = true;
        return order == null ? (({ spouseOrder, ...rest }) => rest)(s) : { ...s, spouseOrder: order };
      });
      if (!changed) return prev;
      const nextTs = getMonotonicTimestamp(prev);
      const nextState: FamilyState = { ...prev, spouses: { ...(prev.spouses || {}), [personKey]: updated }, updatedAt: nextTs };
      persistAndSyncImmediately(nextState);
      return nextState;
    });
    showToast(skipped ? `تم حفظ الترتيب ✓ (${skipped} مرتبطة تلقائياً من بطاقة الطرف الآخر لم تُحفظ هنا)` : 'تم حفظ ترتيب الزوجات ✓');
  };

  // Update Note
  const handleUpdateNote = (key: string, noteText: string) => {
    if (!isAuthorized) {
      showToast('تعديل الملاحظات مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      let nextState: FamilyState;
      if (key.startsWith('a')) {
        const id = key.slice(1);
        nextState = {
          ...prev,
          members: prev.members.map(m => (m.id === id ? { ...m, note: noteText, at: nextTs } : m)),
          updatedAt: nextTs
        };
      } else {
        nextState = {
          ...prev,
          over: {
            ...prev.over,
            [key]: { ...(prev.over[key] || {}), note: noteText, at: nextTs }
          },
          updatedAt: nextTs
        };
      }
      persistAndSyncImmediately(nextState);
      return nextState;
    });
    showToast('تم حفظ الملاحظة وتحديث السحابة بنجاح');
  };

  // Update / Delete Photo with Avatar Gallery (GitHub) & Face Cropping
  const handleChangePhoto = (key: string) => {
    const p = registry.people.get(key);
    setAvatarGalleryModal({
      isOpen: true,
      targetKey: key,
      memberName: p?.name || 'فرد من العائلة',
      currentPhoto: familyState.photos?.[key] || null
    });
  };

  const handleRemovePhoto = (key?: string) => {
    const targetKey = key || avatarGalleryModal.targetKey;
    if (!targetKey) return;
    markPhotoDeletedForCloud(targetKey);
    deleteMemberAvatarFromDisk(targetKey).catch(() => {});
    if (isStaticProductionHost()) {
      deleteAvatarFromCloud(targetKey).catch(() => {});
    }

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const nextPhotos = { ...(prev.photos || {}) };
      delete nextPhotos[targetKey];
      const nextDeletedPhotos = { ...(prev.deletedPhotos || {}), [targetKey]: nextTs };
      const nextState: FamilyState = {
        ...prev,
        photos: nextPhotos,
        deletedPhotos: nextDeletedPhotos,
        updatedAt: nextTs
      };
      persistAndSyncImmediately(nextState, {
        deletedPhotoKeys: [targetKey],
        replacePhotos: true
      });
      return nextState;
    });
    showToast('تم حذف الصورة نهائياً من public/avatars/ وملفات المشروع و Firebase بنجاح');
  };

  const handleSelectGalleryPhoto = async (url: string) => {
    if (!avatarGalleryModal.targetKey) return;
    const key = avatarGalleryModal.targetKey;

    if (isStaticProductionHost()) {
      const versionedUrl = `${url.split('?')[0]}?v=${getMonotonicTimestamp(familyState)}`;
      clearFailedAvatarUrl(key);
      clearFailedAvatarUrl(url);
      clearFailedAvatarUrl(versionedUrl);
      clearPhotoDeletedForCloud(key);

      setFamilyState(prev => {
        const nextTs = getMonotonicTimestamp(prev);
        const nextState: FamilyState = {
          ...prev,
          photos: { ...(prev.photos || {}), [key]: versionedUrl },
          updatedAt: nextTs
        };
        persistAndSyncImmediately(nextState, { replacePhotos: true });
        saveStateToStorage(nextState);
        return nextState;
      });

      showToast(`تم تعيين الصورة لـ «${avatarGalleryModal.memberName}» وحفظها في public/avatars/ بنجاح`, 'success');
      return;
    }

    const vNow = getMonotonicTimestamp(familyState);
    const cleanAvatarPath = `/avatars/${key}.jpg?v=${vNow}`;
    clearFailedAvatarUrl(key);
    clearFailedAvatarUrl(cleanAvatarPath);
    clearPhotoDeletedForCloud(key);
    await uploadMemberAvatarToDisk(key, url).catch(() => {});

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const nextStateForDisk: FamilyState = {
        ...prev,
        photos: { ...(prev.photos || {}), [key]: url },
        updatedAt: nextTs
      };
      persistAndSyncImmediately(nextStateForDisk, { replacePhotos: true });
      const nextCleanState: FamilyState = {
        ...nextStateForDisk,
        photos: { ...(prev.photos || {}), [key]: cleanAvatarPath }
      };
      saveStateToStorage(nextCleanState);
      return nextCleanState;
    });

    showToast(`تم تعيين الصورة لـ «${avatarGalleryModal.memberName}» وحفظها في public/avatars/ بنجاح`, 'success');
  };

  const handleTriggerUploadNew = () => {
    if (!avatarGalleryModal.targetKey) return;
    const key = avatarGalleryModal.targetKey;
    isModalEditingRef.current = true;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e: any) => {
      const file = e.target?.files?.[0];
      if (!file) {
        isModalEditingRef.current = false;
        return;
      }
      const p = registry.people.get(key);
      try {
        const quickUrl = await fastCompressAvatar(file, 900, 0.85);
        setFaceCropModal({
          isOpen: true,
          imageSrc: quickUrl,
          targetKey: key,
          memberName: p?.name || 'فرد من العائلة'
        });
      } catch {
        const reader = new FileReader();
        reader.onload = (event) => {
          const rawUrl = event.target?.result as string;
          setFaceCropModal({
            isOpen: true,
            imageSrc: rawUrl,
            targetKey: key,
            memberName: p?.name || 'فرد من العائلة'
          });
        };
        reader.readAsDataURL(file);
      }
    };
    input.click();
  };

  const handleFaceCropComplete = async (croppedDataUrl: string) => {
    if (!faceCropModal.targetKey) return;
    const key = faceCropModal.targetKey;
    const vNow = getMonotonicTimestamp(familyState);

    if (isStaticProductionHost()) {
      let saveResult: 'ok' | 'queued';
      let cloudPhotoValue: string;
      try {
        const up = await uploadAvatarPhoto(key, croppedDataUrl, vNow);
        saveResult = up.queued ? 'queued' : 'ok';
        cloudPhotoValue = up.value;
      } catch (err: any) {
        const errCode = err?.code || err?.message || 'unknown';
        const reason =
          errCode === 'permission-denied' ? 'لا توجد صلاحية — سجّل دخولك كمشرف من جديد' :
          errCode === 'resource-exhausted' ? 'انتهت حصة Firebase اليومية، تتجدد الساعة 11 صباحاً' :
          errCode === 'image-too-large' ? 'الصورة كبيرة جداً، اختر صورة أصغر' :
          errCode;
        showToast(`فشل رفع الصورة: ${reason}`, 'warning');
        return;
      }

      clearFailedAvatarUrl(key);
      clearFailedAvatarUrl(cloudPhotoValue);
      clearPhotoDeletedForCloud(key);
      lastImmediateSyncAtRef.current = Date.now();

      setFamilyState(prev => {
        const nextTs = getMonotonicTimestamp(prev);
        const nextState: FamilyState = {
          ...prev,
          photos: { ...(prev.photos || {}), [key]: cloudPhotoValue },
          updatedAt: nextTs
        };
        persistAndSyncImmediately(nextState, { replacePhotos: true });
        saveStateToStorage(nextState);
        return nextState;
      });

      setFaceCropModal({ isOpen: false, imageSrc: '', targetKey: '', memberName: '' });
      showToast(
        saveResult === 'queued'
          ? '⏳ الاتصال بطيء — حُفظت الصورة على الجهاز ويكتمل رفعها في الخلفية، أبقِ الموقع مفتوحاً'
          : 'تم حفظ الصورة ويراها الجميع الآن 🌿',
        saveResult === 'queued' ? 'info' : 'success'
      );
      return;
    }

    const cleanAvatarPath = `/avatars/${key}.jpg?v=${vNow}`;

    // 1. Immediately write physical .jpg file to public/avatars/[key].jpg on disk
    clearFailedAvatarUrl(key);
    clearFailedAvatarUrl(cleanAvatarPath);
    clearPhotoDeletedForCloud(key);
    await uploadMemberAvatarToDisk(key, croppedDataUrl).catch(() => {});

    lastImmediateSyncAtRef.current = Date.now();

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const nextStateWithBase64: FamilyState = {
        ...prev,
        photos: { ...(prev.photos || {}), [key]: croppedDataUrl },
        updatedAt: nextTs
      };
      persistAndSyncImmediately(nextStateWithBase64, { replacePhotos: true });
      const nextCleanState: FamilyState = {
        ...nextStateWithBase64,
        photos: { ...(prev.photos || {}), [key]: cleanAvatarPath }
      };
      saveStateToStorage(nextCleanState);
      return nextCleanState;
    });

    setFaceCropModal({ isOpen: false, imageSrc: '', targetKey: '', memberName: '' });
    showToast('تم حفظ الصورة في مجلد public/avatars/ وتحديث ملفات المشروع و Firebase فوراً 🌿', 'success');
  };

  // Delete Member (إلغاء / حذف اسم من الشجرة مع تحديث فوري على Firebase و GitHub)
  const handleDeletePerson = (key: string) => {
    if (!isAuthorized) {
      showToast('الحذف مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    if (['ot0', 'ot1', 'ot2', 'am_mvzm8u6pyafp', 'ot3', 'oF'].includes(key)) {
      showToast('لا يمكن حذف الأجداد المؤسسين في الجذع الرئيسي للشجرة', 'info');
      return;
    }

    const p = registry.people.get(key);
    const parentKey = p?.parentKey || registry.fardanKey;

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      let nextState: FamilyState;
      if (key.startsWith('a')) {
        const id = key.slice(1);
        nextState = {
          ...prev,
          members: prev.members.map(m => (m.id === id ? { ...m, del: true, at: nextTs } : m)),
          removed: Array.from(new Set([...(prev.removed || []), key, id])),
          updatedAt: nextTs
        };
      } else {
        nextState = {
          ...prev,
          over: {
            ...(prev.over || {}),
            [key]: {
              ...(prev.over?.[key] || {}),
              del: true,
              at: nextTs
            }
          },
          removed: Array.from(new Set([...(prev.removed || []), key])),
          updatedAt: nextTs
        };
      }
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    if (explorerPersonKey === key) {
      setExplorerPersonKey(parentKey);
    }
    setSelectedKey(parentKey);
    showToast(`تم إلغاء وحذف «${p?.name || 'الفرد'}» وتحديث Firebase و GitHub فوراً`);
  };

  // Restore Member
  const handleRestorePerson = (key: string) => {
    if (!isAuthorized) {
      showToast('استرجاع المحذوفات مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      let nextState: FamilyState;
      if (key.startsWith('a')) {
        const id = key.slice(1);
        nextState = {
          ...prev,
          members: prev.members.map(m => (m.id === id ? { ...m, del: false, at: nextTs } : m)),
          removed: (prev.removed || []).filter(k => k !== key && k !== id),
          updatedAt: nextTs
        };
      } else {
        nextState = {
          ...prev,
          over: {
            ...(prev.over || {}),
            [key]: {
              ...(prev.over?.[key] || {}),
              del: false,
              at: nextTs
            }
          },
          removed: (prev.removed || []).filter(k => k !== key),
          updatedAt: nextTs
        };
      }
      persistAndSyncImmediately(nextState);
      return nextState;
    });
    setSelectedKey(key);
    showToast('تمت استعادة الفرد وتحديث Firebase و GitHub بنجاح');
  };

  // Archival Photos & Documents Handlers (Admin Only - Instant Cloud & GitHub Sync)
  const handleSaveArchivalPhoto = (data: Omit<ArchivalPhoto, 'id' | 'createdAt'> & { id?: string }) => {
    if (!isAuthorized) {
      showToast('إضافة وتعديل الصور والوثائق مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }
    // R2: الصورة تُرفع ملفاً دائماً أولاً، ويُحفظ رابطها فقط
    if (isR2Enabled() && typeof data.url === 'string' && data.url.startsWith('data:image/')) {
      showToast('⏳ جارٍ رفع الصورة…', 'info');
      uploadPhotoToR2('archive', data.url)
        .then((url) => handleSaveArchivalPhoto({ ...data, url }))
        .catch((err: any) => showToast(`فشل رفع الصورة: ${err?.code || err?.message || 'خطأ'}`, 'warning'));
      return;
    }

    const photoId = data.id || ('arch_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    const existingPhoto = (familyState.archivalPhotos || []).find(p => p.id === photoId);
    const savedPhoto: ArchivalPhoto = {
      id: photoId,
      title: data.title,
      url: data.url,
      notes: data.notes,
      era: data.era,
      location: data.location,
      category: data.category,
      taggedPersonKeys: data.taggedPersonKeys,
      createdAt: existingPhoto?.createdAt || Date.now(),
      addedBy: data.addedBy || 'إدارة الأرشيف'
    };

    // 1. Immediately sync individual photo/document to dedicated Firestore collection archival_photos/{id}
    syncArchivalPhotoToCloud(savedPhoto).catch(warnCloudSave);

    // 2. Immediately update local state, localStorage, family_tree/state, and server
    setFamilyState(prev => {
      const currentList = prev.archivalPhotos || [];
      const exists = currentList.some(p => p.id === photoId);
      const updatedList = exists
        ? currentList.map(p => (p.id === photoId ? savedPhoto : p))
        : [savedPhoto, ...currentList];

      const nextState: FamilyState = {
        ...prev,
        archivalPhotos: updatedList
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    showToast(
      data.id
        ? `تم تحديث «${data.title}» ومزامنتها على جميع المواقع بنجاح 🚀`
        : `تم رفع «${data.title}» ونشرها مباشرة على جميع المواقع بنجاح 🚀`
    );
    setArchivalPhotoModal({ isOpen: false, photoToEdit: null, defaultCategory: 'documents' });
  };

  const handleDeleteArchivalPhoto = (photoId: string) => {
    if (!isAuthorized) {
      showToast('حذف الصور والوثائق مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    deleteArchivalPhotoFromCloud(photoId, (familyState.archivalPhotos || []).find(p => p.id === photoId) || null).catch(warnCloudSave);

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const nextDeletedArchivalIds = { ...(prev.deletedArchivalIds || {}), [photoId]: nextTs };
      const nextState: FamilyState = {
        ...prev,
        archivalPhotos: (prev.archivalPhotos || []).filter(p => p.id !== photoId),
        deletedArchivalIds: nextDeletedArchivalIds
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    getAuthHeaders()
      .then(headers => apiFetch('/api/publish-to-github', { method: 'POST', headers }))
      .catch(() => {});
    showToast('تم حذف الصورة/الوثيقة ومزامنة التحديث على جميع المواقع بنجاح');
  };

  // Notable Figures ("أعلام العائلة") Handlers (Admin Only - Instant Cloud & GitHub Sync)
  const saveNotableFigureNow = useCallback((figure: NotableFigure) => {
    if (!isAuthorized) {
      showToast('إضافة وتعديل أعلام العائلة مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    const nextTs = getMonotonicTimestamp(familyState.updatedAt);
    const savedFigure: NotableFigure = {
      ...figure,
      deleted: false,
      updatedAt: nextTs
    };

    syncNotableFigureToCloud(savedFigure).catch(warnCloudSave);

    setFamilyState(prev => {
      const rowTs = getMonotonicTimestamp(prev.updatedAt);
      const figWithTs: NotableFigure = { ...savedFigure, updatedAt: rowTs };
      const currentList = Array.isArray(prev.notableFigures)
        ? prev.notableFigures
        : DEFAULT_NOTABLE_FIGURES;
      const exists = currentList.some(item => item.id === figWithTs.id);
      const updatedList = exists
        ? currentList.map(item => (item.id === figWithTs.id ? figWithTs : item))
        : [figWithTs, ...currentList];

      const nextState: FamilyState = {
        ...prev,
        notableFigures: resolveNotableFigures(updatedList),
        updatedAt: rowTs
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    getAuthHeaders()
      .then(headers => apiFetch('/api/publish-to-github', { method: 'POST', headers }))
      .catch(() => {});
    showToast(`تم حفظ وتثبيت بيانات «${figure.name}» ومزامنتها في جميع المواقع بنجاح 🌿`);
  }, [isAuthorized, familyState.updatedAt, getMonotonicTimestamp, persistAndSyncImmediately, showToast]);

  // نقل الصور الحالية إلى R2: استبدال الروابط على دفعات (حد الحفظ الواحد 60 شخصاً)
  const applyR2Migration = useCallback(
    async (m: R2Mapping, onProgress: (done: number, total: number) => void) => {
      const changes: Array<(s: FamilyState) => FamilyState> = [];
      for (const [k, url] of Object.entries(m.photos)) {
        changes.push((s) => ({ ...s, photos: { ...(s.photos || {}), [k]: url } }));
      }
      for (const [k, { from, to }] of Object.entries(m.graves)) {
        changes.push((s) => {
          let next = s;
          const o: any = s.over?.[k];
          if (o && o.graveImageUrl === from) next = { ...next, over: { ...(next.over || {}), [k]: { ...o, graveImageUrl: to } } };
          if (k.startsWith('a')) {
            const id = k.slice(1);
            if ((next.members || []).some((mm: any) => mm.id === id && mm.graveImageUrl === from)) {
              next = { ...next, members: next.members.map((mm: any) => (mm.id === id ? { ...mm, graveImageUrl: to } : mm)) };
            }
          }
          return next;
        });
      }
      const archIds = Object.keys(m.archival);
      const total = changes.length + archIds.length;
      const BATCH = 40;
      for (let i = 0; i < changes.length; i += BATCH) {
        const batch = changes.slice(i, i + BATCH);
        setFamilyState((prev) => {
          let next = batch.reduce((s, f) => f(s), prev);
          next = { ...next, updatedAt: getMonotonicTimestamp(prev) };
          persistAndSyncImmediately(next, { replacePhotos: true });
          return next;
        });
        onProgress(Math.min(i + BATCH, changes.length), total);
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (archIds.length) {
        setFamilyState((prev) => {
          const list = (prev.archivalPhotos || []).map((p) => (m.archival[p.id] ? { ...p, url: m.archival[p.id] } : p));
          list.forEach((p) => {
            if (m.archival[p.id]) syncArchivalPhotoToCloud(p).catch(warnCloudSave);
          });
          const next = { ...prev, archivalPhotos: list, updatedAt: getMonotonicTimestamp(prev) };
          persistAndSyncImmediately(next);
          return next;
        });
        onProgress(total, total);
      }
    },
    [persistAndSyncImmediately]
  );

  // R2: صورة العَلَم تُرفع ملفاً دائماً قبل الحفظ
  const handleSaveNotableFigure = useCallback((figure: NotableFigure) => {
    if (isAuthorized && isR2Enabled() && typeof figure.photo === 'string' && figure.photo.startsWith('data:image/')) {
      showToast('⏳ جارٍ رفع الصورة…', 'info');
      uploadPhotoToR2('notables', figure.photo)
        .then((url) => saveNotableFigureNow({ ...figure, photo: url }))
        .catch((err: any) => showToast(`فشل رفع الصورة: ${err?.code || err?.message || 'خطأ'}`, 'warning'));
      return;
    }
    saveNotableFigureNow(figure);
  }, [isAuthorized, saveNotableFigureNow, showToast]);

  const handleDeleteNotableFigure = useCallback((figureId: string) => {
    if (!isAuthorized) {
      showToast('حذف بطاقات أعلام العائلة مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    const nextTs = getMonotonicTimestamp(familyState.updatedAt);
    deleteNotableFigureFromCloud(figureId, nextTs).catch(warnCloudSave);

    setFamilyState(prev => {
      const rowTs = getMonotonicTimestamp(prev.updatedAt);
      const currentList = Array.isArray(prev.notableFigures)
        ? prev.notableFigures
        : DEFAULT_NOTABLE_FIGURES;
      const exists = currentList.some(item => item.id === figureId);
      const updatedList = exists
        ? currentList.map(item =>
            item.id === figureId
              ? { ...item, deleted: true, updatedAt: rowTs }
              : item
          )
        : [
            ...currentList,
            {
              id: figureId,
              personKey: 'oF',
              name: figureId,
              title: '',
              branch: '',
              birthDeath: '',
              biography: '',
              deleted: true,
              updatedAt: rowTs
            }
          ];
      const nextState: FamilyState = {
        ...prev,
        notableFigures: resolveNotableFigures(updatedList),
        updatedAt: rowTs
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    getAuthHeaders()
      .then(headers => apiFetch('/api/publish-to-github', { method: 'POST', headers }))
      .catch(() => {});
    showToast('تم تثبيت حذف الشخصية من أعلام العائلة ومزامنة التحديث في جميع المواقع بنجاح');
  }, [isAuthorized, familyState.updatedAt, getMonotonicTimestamp, persistAndSyncImmediately, showToast]);

  // Family Videos ("مرئيات العائلة") Handlers (Admin Only - Independent family_videos Firestore collection)
  const handleSaveVideo = useCallback(async (video: FamilyVideo) => {
    if (!isAuthorized) {
      setIsAuthModalOpen(true);
      return;
    }
    const now = Date.now();
    const payload: FamilyVideo = {
      ...video,
      createdAt: video.createdAt || now,
      updatedAt: now
    };
    try {
      const res = await saveFamilyVideo(payload);
      showToast(
        res === 'queued'
          ? '⏳ الاتصال بطيء — حُفظ الفيديو على الجهاز ويكتمل رفعه في الخلفية، أبقِ الموقع مفتوحاً'
          : '✓ تم حفظ الفيديو',
        res === 'queued' ? 'info' : 'success'
      );
    } catch (err: any) {
      showToast(`فشل حفظ الفيديو: ${err?.code || err?.message}`, 'warning');
    }
  }, [isAuthorized, showToast]);

  const handleDeleteVideo = useCallback(async (id: string) => {
    if (!isAuthorized) {
      setIsAuthModalOpen(true);
      return;
    }
    try {
      await deleteFamilyVideo(id);
      showToast('✓ تم حذف الفيديو');
    } catch (err: any) {
      showToast(`فشل حذف الفيديو: ${err?.code || err?.message}`, 'warning');
    }
  }, [isAuthorized, showToast]);

  // Spouse Management Handlers with Immediate Bi-directional Linkage (Admin Only)
  const handleSaveSpouse = useCallback((personKey: string, spouse: SpouseInfo) => {
    const p = registry.people.get(personKey);
    const spouseNoun = p?.gender === 'f' ? 'الزوج' : 'الزوجة';

    if (!isAuthorized) {
      showToast(`إضافة وتعديل بيانات ${spouseNoun} مخصص للمشرفين والمصرح لهم فقط`, 'info');
      setIsAuthModalOpen(true);
      return;
    }

    setFamilyState(prev => {
      const nextSpouses: Record<string, SpouseInfo[]> = { ...(prev.spouses || {}) };

      // 1. Update primary person's spouse list
      const currentSpouses = nextSpouses[personKey] || [];
      const existingIdx = currentSpouses.findIndex(s => s.id === spouse.id);
      const oldSpouse = existingIdx >= 0 ? currentSpouses[existingIdx] : null;

      let updatedSpouses: SpouseInfo[];
      if (existingIdx >= 0) {
        updatedSpouses = currentSpouses.map((s, idx) => (idx === existingIdx ? spouse : s));
      } else {
        updatedSpouses = [...currentSpouses, spouse];
      }
      nextSpouses[personKey] = updatedSpouses;

      // 2. Clean up previous partner reciprocal link if changed
      if (oldSpouse?.isFromFamily && oldSpouse.personKey && oldSpouse.personKey !== spouse.personKey) {
        const oldPartnerKey = oldSpouse.personKey;
        if (nextSpouses[oldPartnerKey]) {
          nextSpouses[oldPartnerKey] = nextSpouses[oldPartnerKey].filter(
            s => s.personKey !== personKey && s.id !== `recip_${personKey}_${oldPartnerKey}` && s.id !== `recip_${oldPartnerKey}_${personKey}`
          );
        }
      }

      // 3. Bi-directional reciprocal link for the partner if from family tree!
      if (spouse.isFromFamily && spouse.personKey && registry.people.has(spouse.personKey)) {
        const partnerKey = spouse.personKey;
        const partnerSpouses = nextSpouses[partnerKey] || [];

        // Check if partner already has a reciprocal link pointing to personKey
        const existingRecipIdx = partnerSpouses.findIndex(
          s => s.personKey === personKey || s.id === `recip_${personKey}_${partnerKey}` || s.id === `recip_${partnerKey}_${personKey}`
        );

        const reciprocalSpouse: SpouseInfo = {
          id: existingRecipIdx >= 0 ? partnerSpouses[existingRecipIdx].id : `recip_${personKey}_${partnerKey}`,
          name: p?.name || 'فرد من العائلة',
          isFromFamily: true,
          personKey: personKey,
          familyOrigin: 'عائلة الفردان',
          notes: spouse.notes
        };

        if (existingRecipIdx >= 0) {
          nextSpouses[partnerKey] = partnerSpouses.map((s, idx) => (idx === existingRecipIdx ? reciprocalSpouse : s));
        } else {
          nextSpouses[partnerKey] = [...partnerSpouses, reciprocalSpouse];
        }
      }

      const nextState: FamilyState = {
        ...prev,
        spouses: nextSpouses
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    showToast(`تم حفظ وتحديث الربط التبادلي لـ ${spouseNoun} «${spouse.name}» في كلا البطاقتين بنجاح`);
  }, [isAuthorized, persistAndSyncImmediately, registry, showToast]);

  const handleDeleteSpouse = useCallback((personKey: string, spouseId: string) => {
    const p = registry.people.get(personKey);
    const spouseNoun = p?.gender === 'f' ? 'الزوج' : 'الزوجة';

    if (!isAuthorized) {
      showToast(`حذف بيانات ${spouseNoun} مخصص للمشرفين والمصرح لهم فقط`, 'info');
      setIsAuthModalOpen(true);
      return;
    }

    setFamilyState(prev => {
      const nextSpouses: Record<string, SpouseInfo[]> = {};
      Object.entries(prev.spouses || {}).forEach(([k, list]) => {
        nextSpouses[k] = [...list];
      });

      const personInRegistry = registry.people.get(personKey);
      const registrySpouses = personInRegistry?.spouses || [];
      const currentSpouses = nextSpouses[personKey] || registrySpouses;

      const targetSpouse =
        currentSpouses.find(s => s.id === spouseId) ||
        registrySpouses.find(s => s.id === spouseId) ||
        currentSpouses.find(s => s.personKey === spouseId);

      const partnerKey = targetSpouse?.personKey;
      const spouseName = targetSpouse?.name;

      // 1. Remove from personKey
      nextSpouses[personKey] = (nextSpouses[personKey] || registrySpouses).filter(s => {
        if (s.id === spouseId) return false;
        if (partnerKey && s.personKey === partnerKey) return false;
        if (spouseName && s.name === spouseName && !s.isFromFamily) return false;
        return true;
      });

      // 2. If partner is from family, remove reciprocal link on partner side
      if (partnerKey) {
        const partnerInReg = registry.people.get(partnerKey);
        const partnerSpouses = nextSpouses[partnerKey] || partnerInReg?.spouses || [];
        nextSpouses[partnerKey] = partnerSpouses.filter(s => {
          if (s.personKey === personKey) return false;
          if (s.id === spouseId) return false;
          if (s.id === `recip_${personKey}_${partnerKey}` || s.id === `recip_${partnerKey}_${personKey}`) return false;
          if (p?.name && s.name === p.name && !s.isFromFamily) return false;
          return true;
        });
      }

      // 3. Clean up any remaining references anywhere
      Object.keys(nextSpouses).forEach(k => {
        nextSpouses[k] = nextSpouses[k].filter(s => {
          if (s.id === spouseId) return false;
          if (partnerKey && k === partnerKey && s.personKey === personKey) return false;
          if (partnerKey && k === personKey && s.personKey === partnerKey) return false;
          return true;
        });
      });

      const updatedOver = { ...prev.over };
      if (updatedOver[personKey]?.spouses) {
        updatedOver[personKey] = {
          ...updatedOver[personKey],
          spouses: (updatedOver[personKey].spouses || []).filter(s => s.id !== spouseId && (!partnerKey || s.personKey !== partnerKey))
        };
      }
      if (partnerKey && updatedOver[partnerKey]?.spouses) {
        updatedOver[partnerKey] = {
          ...updatedOver[partnerKey],
          spouses: (updatedOver[partnerKey].spouses || []).filter(s => s.personKey !== personKey && s.id !== spouseId)
        };
      }

      const updatedMembers = prev.members.map(m => {
        const mKey = 'a' + m.id;
        if (mKey === personKey && m.spouses) {
          return {
            ...m,
            spouses: m.spouses.filter(s => s.id !== spouseId && (!partnerKey || s.personKey !== partnerKey))
          };
        }
        if (partnerKey && mKey === partnerKey && m.spouses) {
          return {
            ...m,
            spouses: m.spouses.filter(s => s.personKey !== personKey && s.id !== spouseId)
          };
        }
        return m;
      });

      const nextState = {
        ...prev,
        spouses: nextSpouses,
        over: updatedOver,
        members: updatedMembers
      };

      persistAndSyncImmediately(nextState);
      return nextState;
    });

    showToast(`تم حذف بيانات ${spouseNoun} وإلغاء الربط التبادلي بنجاح`);
  }, [isAuthorized, persistAndSyncImmediately, registry, showToast]);

  // Mother Management Handlers (Admin Only)
  const handleSaveMother = useCallback((personKey: string, mother: MotherInfo) => {
    if (!isAuthorized) {
      showToast('توثيق وتعديل بيانات الوالدة مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const nextState: FamilyState = {
        ...prev,
        mothers: {
          ...(prev.mothers || {}),
          [personKey]: mother
        },
        members: personKey.startsWith('a')
          ? prev.members.map(m => (m.id === personKey.slice(1) ? { ...m, motherInfo: mother, at: nextTs } : m))
          : prev.members,
        over: !personKey.startsWith('a')
          ? {
              ...(prev.over || {}),
              [personKey]: { ...(prev.over?.[personKey] || {}), motherInfo: mother, at: nextTs }
            }
          : prev.over,
        updatedAt: nextTs
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    showToast(`تم توثيق بيانات الوالدة «${mother.name}» وتحديث السحابة بنجاح`);
  }, [isAuthorized, persistAndSyncImmediately, showToast]);

  const handleDeleteMother = useCallback((personKey: string) => {
    if (!isAuthorized) {
      showToast('حذف بيانات الوالدة مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    const clearedMother: MotherInfo = { name: '', isFromFamily: false };

    setFamilyState(prev => {
      const nextTs = getMonotonicTimestamp(prev);
      const nextState: FamilyState = {
        ...prev,
        mothers: {
          ...(prev.mothers || {}),
          [personKey]: clearedMother
        },
        members: personKey.startsWith('a')
          ? prev.members.map(m => (m.id === personKey.slice(1) ? { ...m, motherInfo: clearedMother, at: nextTs } : m))
          : prev.members,
        over: !personKey.startsWith('a')
          ? {
              ...(prev.over || {}),
              [personKey]: { ...(prev.over?.[personKey] || {}), motherInfo: clearedMother, at: nextTs }
            }
          : prev.over,
        updatedAt: nextTs
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    showToast('تم حذف توثيق الوالدة وتحديث السحابة بنجاح');
  }, [isAuthorized, persistAndSyncImmediately, showToast]);

  // Update Contact Info & Credits (Admin Only)
  const handleUpdateContactInfo = useCallback(async (newContactInfo: ContactInfo) => {
    if (!isAuthorized) {
      showToast('تعديل بيانات التواصل مخصص للمشرفين والمصرح لهم فقط', 'info');
      setIsAuthModalOpen(true);
      return;
    }

    const resolved = resolveContactInfo(newContactInfo);

    setFamilyState(prev => {
      const nextState: FamilyState = {
        ...prev,
        contactInfo: resolved
      };
      persistAndSyncImmediately(nextState);
      return nextState;
    });

    // Synchronize to dedicated Firestore document settings/contactInfo
    syncContactInfoToCloud(resolved).catch(warnCloudSave);

    // Save to initialTreeData.json so it bakes into git commits and GitHub releases
    try {
      const authHeaders = await getAuthHeaders();
      await apiFetch('/api/save-family-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ ...familyState, contactInfo: resolved })
      });
    } catch (e) {
      console.warn('Backend save contact notice:', e);
    }

    showToast('تم حفظ وتحديث بيانات التواصل وفريق العمل بنجاح 💾', 'success');
  }, [isAuthorized, persistAndSyncImmediately, familyState, showToast]);

  // Save and Commit All Photos & Data to Project Files and Push Directly to GitHub via GitHub REST API
  const handleSaveForPublish = async () => {
    // الموقع الرسمي (GitHub Pages) لا يملك خادماً: التعديلات تُحفظ مباشرة في Firestore،
    // ونسخة GitHub الاحتياطية تُؤخذ تلقائياً كل يوم عبر GitHub Actions.
    if (isStaticProductionHost()) {
      setIsSavingForPublish(true);
      try {
        const result = await syncFamilyStateToCloud({
          ...familyState,
          members: deduplicateMembers(familyState.members || [])
        });
        if (result === 'TIMEOUT_OR_BACKOFF') {
          showToast('⏳ الاتصال بطيء — التعديلات محفوظة على الجهاز وتكتمل في الخلفية، أبقِ الموقع مفتوحاً', 'info');
        } else {
          setHasUnsavedServerChanges(false);
          showToast('✓ التعديلات محفوظة في قاعدة البيانات ويراها الجميع الآن. والنسخة الاحتياطية في GitHub تُحدَّث تلقائياً كل يوم', 'success');
        }
      } catch (err: any) {
        showToast(`تعذّر الحفظ في قاعدة البيانات الآن: ${err?.message || 'تحقق من الاتصال وحاول مجدداً'}`, 'warning');
      } finally {
        setIsSavingForPublish(false);
      }
      return;
    }
    setIsSavingForPublish(true);
    showToast('⏳ جاري تحويل الصور ورفع التعديلات فعلياً إلى GitHub...', 'info');
    try {
      const nextTs = getMonotonicTimestamp(familyState);
      lastImmediateSyncAtRef.current = Date.now();
      const cleanPhotos = { ...(familyState.photos || {}) };
      for (const [k, v] of Object.entries(cleanPhotos)) {
        if (!v || !v.trim()) {
          delete cleanPhotos[k];
        }
      }

      const stateToSave: FamilyState = {
        ...familyState,
        members: deduplicateMembers(familyState.members || []),
        photos: cleanPhotos,
        archivalPhotos: [...(familyState.archivalPhotos || [])],
        updatedAt: nextTs
      };

      // 0. Ensure any locally cached Base64 custom avatars are also written to public/avatars/ on disk
      const customBackups = loadCustomAvatarsBackup();
      for (const [k, b64] of Object.entries(customBackups)) {
        if (cleanPhotos[k] && b64 && b64.startsWith('data:image/')) {
          await uploadMemberAvatarToDisk(k, b64).catch(() => {});
        }
      }

      // 1. Write full tree data + extract any Base64 photos into public/avatars/ and update JSON files on disk
      await saveTreeToDisk(stateToSave, { replacePhotos: true, isPublishAction: true });
      saveStateToStorage(stateToSave);

      // 2. Sync metadata to Cloud Firestore
      try {
        await syncFamilyStateToCloud(stateToSave);
      } catch (cloudErr) {
        console.warn('Cloud sync on publish warning:', cloudErr);
      }

      // 3. Push all changed/new files and photos directly to GitHub (alialfardan/alfardan-family main branch)
      let storedToken = '';
      try {
        storedToken = localStorage.getItem(GITHUB_PAT_STORAGE_KEY) || '';
      } catch {}

      const authHeaders = await getAuthHeaders();
      const pubRes = await apiFetch('/api/publish-to-github', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
          ...(storedToken ? { 'X-GitHub-Token': storedToken } : {})
        },
        body: JSON.stringify({
          token: storedToken || undefined,
          treeData: RAW_TREE,
          replacePhotos: true,
          isPublishAction: true,
          familyData: stateToSave
        })
      });

      const pubData = await pubRes.json();

      setFamilyState(stateToSave);
      setHasUnsavedServerChanges(false);

      if (pubData && pubData.isPushed) {
        const filesPushed: string[] = Array.isArray(pubData.filesPushed) ? pubData.filesPushed : [];
        const shortSha = pubData.commitSha ? pubData.commitSha.slice(0, 7) : '';
        if (filesPushed.length > 0) {
          showToast(
            `تم رفع ${filesPushed.length} ملف فعلياً إلى GitHub${shortSha ? ` (Commit: ${shortSha})` : ''}: ${filesPushed.join('، ')}`,
            'success'
          );
        } else {
          showToast(
            `جميع الملفات والصور على GitHub مطابقة لأحدث نسخة بالفعل${shortSha ? ` (Commit: ${shortSha})` : ''}`,
            'success'
          );
        }
      } else if (pubData && !pubData.hasToken) {
        setIsBackupModalOpen(true);
        showToast(
          'يرجى إدخال وحفظ رمز GitHub Token في النافذة المفتوحة لإتمام الرفع المباشر إلى GitHub',
          'warning'
        );
      } else {
        setIsBackupModalOpen(true);
        showToast(
          pubData?.message || 'لم تُكتب أو تُرفع الملفات إلى GitHub. افتح الموقع من معاينة AI Studio وتأكد من صلاحية التوكن',
          'warning'
        );
      }
    } catch (err) {
      console.error('Error saving for publish:', err);
      showToast('لم تُكتب الملفات على المشروع. افتح الموقع من معاينة AI Studio', 'warning');
    } finally {
      setIsSavingForPublish(false);
    }
  };

  // Export Backup File
  const handleExportBackup = () => {
    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(familyState, null, 2)
    )}`;
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', jsonString);
    downloadAnchor.setAttribute('download', `fardan-family-tree-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('تم تنزيل ملف النسخة الاحتياطية بنجاح');
  };

  // Import Backup File
  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const rawParsed = JSON.parse(event.target?.result as string);
        const parsed = rawParsed?.familyData ? rawParsed.familyData : rawParsed;
        if (parsed && Array.isArray(parsed.members)) {
          setFamilyState(prev => {
            const nextTs = getMonotonicTimestamp(prev);
            const nextState: FamilyState = {
              members: deduplicateMembers(parsed.members || []),
              photos: parsed.photos || prev.photos || {},
              over: parsed.over || prev.over || {},
              removed: parsed.removed || prev.removed || [],
              archivalPhotos: Array.isArray(parsed.archivalPhotos) ? parsed.archivalPhotos : (prev.archivalPhotos || []),
              notableFigures: Array.isArray(parsed.notableFigures) ? resolveNotableFigures(parsed.notableFigures) : prev.notableFigures,
              spouses: parsed.spouses || prev.spouses || {},
              mothers: parsed.mothers || prev.mothers || {},
              contactInfo: parsed.contactInfo ? resolveContactInfo(parsed.contactInfo) : prev.contactInfo,
              privacyModeEnabled: typeof parsed.privacyModeEnabled === 'boolean' ? parsed.privacyModeEnabled : prev.privacyModeEnabled !== false,
              updatedAt: nextTs
            };
            persistAndSyncImmediately(nextState);
            return nextState;
          });
          setIsBackupModalOpen(false);
          showToast('تم استيراد النسخة الاحتياطية وحفظ الصور والبيانات في ملفات المشروع و Firebase بنجاح');
        } else {
          showToast('الملف المحدد غير صالح أو لا يحتوي على بنية شجرة عائلة الفردان', 'info');
        }
      } catch (err) {
        showToast('تعذر قراءة ملف النسخة الاحتياطية', 'info');
      }
    };
    reader.readAsText(file);
  };

  // Reset to default
  const handleResetToDefaults = () => {
    setFamilyState(DEFAULT_FAMILY_DATA);
    setSelectedKey(mainFardanKey);
    showToast('تمت إعادة ضبط الشجرة على الوثيقة الأصلية');
  };

  return (
    <div className="flex flex-col h-screen h-[100dvh] w-full overflow-hidden bg-[#f4f6f1] text-[#121714]">
      {/* Top Navbar */}
      <Navbar
        currentTab={currentTab}
        onTabChange={handleTabChange}
        registry={registry}
        onSelectPerson={handleSelectPerson}
        onOpenAddModal={() => setAddEditModal({ isOpen: true, mode: 'add', targetKey: selectedKey || mainFardanKey })}
        onOpenBackupModal={() => setIsBackupModalOpen(true)}
        hasUnsavedChanges={hasUnsavedServerChanges}
        onShowToast={showToast}
        isAuthorized={isAuthorized}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenSearchResults={(q) => setSearchResultsModal({ isOpen: true, query: q })}
        onSaveForPublish={undefined /* زر «نشر التعديلات» أُلغي: التعديلات تُحفظ مباشرة */}
        isSavingForPublish={isSavingForPublish}
        isNotificationsGranted={pushOn}
        onEnableNotifications={handleEnableNotifications}
        privacyModeEnabled={privacyModeEnabled}
        onTogglePrivacyMode={adminRole === 'moderator' ? undefined : handleTogglePrivacyMode}
        adminRole={adminRole}
        reviewBadge={moderationChanges.filter((c) => c.status === 'pending').length}
        onOpenModeration={() => setIsModerationOpen(true)}
        isFamilyMember={isFamilyMember}
        onUnlockFamilyMode={handleUnlockFamilyMode}
        onLockFamilyMode={handleLockFamilyMode}
        onOpenFamilyGate={() => {
          handleTabChange('home');
          setFamilyGateRequest((n) => n + 1);
        }}
      />

      {/* Main View Area - Margin right on all screens to accommodate right-side navigation rail */}
      <main className="mobile-nav-offset flex-1 relative overflow-hidden mr-0 sm:mr-20 lg:mr-22">
        {currentTab === 'home' && (
          <div
            id="home-scroll-view"
            className="w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <FamilyExplorerView
              registry={registry}
              isNotificationsGranted={pushOn}
              onEnableNotifications={handleEnableNotifications}
              onShowToast={(m: string) => showToast(m, 'info')}
              currentPersonKey={explorerPersonKey}
              onNavigateToPerson={(key) => {
                setExplorerPersonKey(key);
                setSelectedKey(key);
              }}
              onOpenAddModal={(parentKey) =>
                setAddEditModal({ isOpen: true, mode: 'add', targetKey: parentKey })
              }
              onOpenEditModal={(personKey) =>
                setAddEditModal({ isOpen: true, mode: 'edit', targetKey: personKey })
              }
              onDeletePerson={handleDeletePerson}
              onOpenCertificate={(personKey) =>
                setCertificateModal({ isOpen: true, personKey })
              }
              onSwitchToFullTree={(key) => {
                if (key) {
                  handleSelectPerson(key, { reveal: true, center: true, openDrawer: false });
                }
                setIsDrawerOpen(false);
                setCurrentTab('tree');
              }}
              onSelectPerson={(key) => {
                handleSelectPerson(key, { reveal: true, center: true, openDrawer: false });
                setIsDrawerOpen(false);
                setCurrentTab('tree');
              }}
              isAuthorized={isAuthorized}
              isPrivacyRestricted={isPrivacyRestricted}
              privacyModeEnabled={privacyModeEnabled}
              isFamilyMember={isFamilyMember}
              familyGateRequest={familyGateRequest}
              onFamilyGateHandled={() => setFamilyGateRequest(0)}
              onUnlockFamilyMode={handleUnlockFamilyMode}
              onLockFamilyMode={handleLockFamilyMode}
              onOpenContact={() => setIsContactModalOpen(true)}
              onUpdateNote={handleUpdateNote}
              onChangePhoto={handleChangePhoto}
              onSaveSpouse={handleSaveSpouse}
              onDeleteSpouse={handleDeleteSpouse}
              onSaveMother={handleSaveMother}
              onDeleteMother={handleDeleteMother}
              onUpdateDeathStatus={handleUpdateDeathStatus}
              onUpdateBirthDate={handleUpdateBirthDate}
              onSaveBirthOrder={handleSaveBirthOrder}
              onSaveSpouseOrder={handleSaveSpouseOrder}
              archivalPhotos={familyState.archivalPhotos || []}
              onOpenGraves={(key) => {
                setGravesFocusKey(key);
                setCurrentTab('graves');
              }}
              videos={familyVideos}
              onOpenMemories={() => { setMemoriesOrigin('home'); setCurrentTab('memories'); }}
              onQuickNav={(tab) => {
                if (tab === 'memories') setMemoriesOrigin('home');
                handleTabChange(tab);
              }}
            />
          </div>
        )}

        {currentTab === 'poster' && (
          <div className={`${PAGE_CLASS} w-full h-full overflow-y-auto`}>
            <React.Suspense fallback={<p className="p-6">جارٍ تجهيز اللوحة…</p>}>
              <Poster registry={registry} root={mainFardanKey} allowed={isFamilyMember || isAuthorized}
                unlock={() => { posterWantedRef.current = true; handleTabChange('home'); setFamilyGateRequest(n=>n+1); }}
                from="الرئيسية" back={() => handleTabChange('home')} />
            </React.Suspense>
          </div>
        )}
        {currentTab === 'tree' && (
          <div className="hds-skin relative w-full h-full">
            {crown ? (
              <React.Suspense fallback={null}>
                <Crown
                  registry={registry}
                  family={isFamilyMember && !isPrivacyRestricted}
                  showFemales={showFemales}
                  onToggleFemales={handleToggleFemales}
                  onOpenPerson={handleSelectPerson}
                  onSwitch={async () => { setIsDrawerOpen(false); setCrown(false); }}
                />
              </React.Suspense>
            ) : (
            <TreeCanvas
              onCrown={() => openCrown().then(() => { setIsDrawerOpen(false); setCrown(true); }, (e) => { showToast('تعذّر فتح الشجرة المصوّرة. تحقق من الاتصال ثم أعد المحاولة.', 'warning'); throw e; })}
              registry={registry}
              selectedKey={selectedKey}
              onSelectPerson={handleSelectPerson}
              onClearSelection={handleClearSelection}
              onAddChild={(parentKey, defaultGender) =>
                setAddEditModal({ isOpen: true, mode: 'add', targetKey: parentKey, defaultGender })
              }
              expandedKeys={expandedKeys}
              onToggleExpand={handleToggleExpand}
              onExpandAll={handleExpandAll}
              onCollapseAll={handleCollapseAll}
              filterBranch={filterBranch}
              onFilterBranch={setFilterBranch}
              onResetTree={handleResetTree}
              isFamilyMember={isFamilyMember}
              showFemales={showFemales}
              onToggleFemales={handleToggleFemales}
              isAuthorized={isAuthorized}
              isPrivacyRestricted={isPrivacyRestricted}
              onOpenSearchResults={(q) => setSearchResultsModal({ isOpen: true, query: q })}
            />
            )}

            {/* Selected Person Details Drawer (Right side on desktop, adapted on mobile) */}
            {isDrawerOpen && selectedKey && (
              <div
                className="member-modal-wrapper absolute top-2 sm:top-4 right-2 sm:right-4 z-30 w-full sm:w-96 max-w-[calc(100vw-76px)] sm:max-w-96 max-h-[calc(100vh-80px)] max-h-[calc(100dvh-80px)] rounded-3xl overflow-hidden shadow-2xl border border-slate-200/90 transition-all flex flex-col touch-pan-y"
                style={{
                  maxHeight: 'calc(100dvh - 80px)',
                  touchAction: 'pan-y'
                }}
              >
                <PersonDetailDrawer
                  personKey={selectedKey}
                  registry={registry}
                  onSelectPerson={handleSelectPerson}
                  onClose={() => setIsDrawerOpen(false)}
                  onAddChild={(parentKey) => setAddEditModal({ isOpen: true, mode: 'add', targetKey: parentKey })}
                  onEditPerson={(personKey) => setAddEditModal({ isOpen: true, mode: 'edit', targetKey: personKey })}
                  onDeletePerson={handleDeletePerson}
                  onUpdateNote={handleUpdateNote}
                  onChangePhoto={handleChangePhoto}
                  onOpenCertificate={(personKey) => setCertificateModal({ isOpen: true, personKey })}
                  isAuthorized={isAuthorized}
                  isPrivacyRestricted={isPrivacyRestricted}
                  canShare={isFamilyMember || isAuthorized}
                  onSaveSpouse={handleSaveSpouse}
                  onDeleteSpouse={handleDeleteSpouse}
                  onSaveMother={handleSaveMother}
                  onDeleteMother={handleDeleteMother}
                  onUpdateDeathStatus={handleUpdateDeathStatus}
                  onUpdateBirthDate={handleUpdateBirthDate}
                  onSaveBirthOrder={handleSaveBirthOrder}
                  onSaveSpouseOrder={handleSaveSpouseOrder}
                  archivalPhotos={familyState.archivalPhotos || []}
                  onOpenGraves={(key) => {
                    setGravesFocusKey(key);
                    setIsDrawerOpen(false);
                    setCurrentTab('graves');
                  }}
                />
              </div>
            )}
          </div>
        )}

        {currentTab === 'record' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <FamilyRecordHubView
              registry={registry}
              onNavigate={(tab) => setCurrentTab(tab)}
            />
          </div>
        )}

        <Section3DHost
          tab={currentTab}
          registry={registry}
          restricted={!isFamilyMember}
          back={() => setCurrentTab('record')}
          openPerson={key => {
            setCurrentTab('tree');
            handleSelectPerson(key, { reveal: true, center: true, openDrawer: true });
          }}
        />

        {currentTab === 'directory' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <div className="sticky top-2 z-30 pointer-events-none max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
              <BackButton label="الرجوع إلى سجل العائلة" onClick={() => setCurrentTab('record')} />
            </div>
            <FamilyDirectoryView
              registry={registry}
              onSelectPerson={(key, opts) => {
                setCurrentTab('tree');
                handleSelectPerson(key, opts);
              }}
              onOpenPersonDetail={(key) => {
                handleSelectPerson(key);
                setCurrentTab('tree');
              }}
              onOpenAddModal={(parentKey) =>
                setAddEditModal({ isOpen: true, mode: 'add', targetKey: parentKey || registry.fardanKey })
              }
              onOpenEditModal={(personKey) =>
                setAddEditModal({ isOpen: true, mode: 'edit', targetKey: personKey })
              }
              onDeletePerson={handleDeletePerson}
              isAuthorized={isAuthorized}
              isPrivacyRestricted={isPrivacyRestricted}
              onOpenSearchResults={(q) => setSearchResultsModal({ isOpen: true, query: q })}
            />
          </div>
        )}

        {currentTab === 'graves' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <FamilyGravesView
              registry={registry}
              isAuthorized={isAuthorized}
              canShare={isFamilyMember || isAuthorized}
              isPrivacyRestricted={isPrivacyRestricted}
              onSelectPerson={(key, opts) => {
                setCurrentTab('tree');
                handleSelectPerson(key, opts);
              }}
              onOpenPersonDetail={(key) => {
                handleSelectPerson(key);
                setCurrentTab('tree');
              }}
              onSwitchToHub={() => setCurrentTab('record')}
              onUpdateDeathRecord={handleUpdateDeathRecord}
              onUploadGravePhoto={handleUploadGravePhoto}
              resolveImage={resolveImage}
              focusPersonKey={gravesFocusKey}
              onFocusHandled={() => setGravesFocusKey(null)}
            />
          </div>
        )}

        {(currentTab === 'doc' || currentTab === 'photos') && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <DocumentArchiveView
              photos={familyState.archivalPhotos || []}
              registry={registry}
              isAuthorized={isAuthorized}
              onOpenAddDocumentModal={(defaultCat) => {
                if (!isAuthorized) {
                  pendingArchivalModalCategoryRef.current = defaultCat || 'documents';
                  showToast('يرجى تسجيل دخول المشرف لرفع الوثائق والصور التاريخية مباشرة', 'info');
                  setIsAuthModalOpen(true);
                  return;
                }
                setArchivalPhotoModal({ isOpen: true, photoToEdit: null, defaultCategory: defaultCat || 'documents' });
              }}
              onOpenEditDocumentModal={(photo) => {
                if (!isAuthorized) {
                  showToast('تعديل الوثائق والصور مخصص للمشرفين والمصرح لهم فقط', 'info');
                  setIsAuthModalOpen(true);
                  return;
                }
                setArchivalPhotoModal({ isOpen: true, photoToEdit: photo, defaultCategory: photo.category || 'documents' });
              }}
              onDeleteDocument={handleDeleteArchivalPhoto}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onSelectPerson={(key, opts) => handleSelectPerson(key, opts)}
              onSwitchToTree={(key) => {
                if (key) {
                  handleSelectPerson(key, { reveal: true, center: true });
                }
                setCurrentTab('tree');
              }}
              onShowToast={showToast}
              isPrivacyRestricted={isPrivacyRestricted}
            />
          </div>
        )}

        {currentTab === 'heritage' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <FamilyHeritageHubView
              notablesCount={familyState.notableFigures?.length || 0}
              videosCount={
                isAuthorized || isFamilyMember
                  ? familyVideos.length
                  : familyVideos.filter((v) => v.visibility === 'public').length
              }
              memoriesCount={(familyState.archivalPhotos || []).filter(isMemoryPhoto).length}
              showEmpty={isAuthorized}
              onNavigate={(tab) => {
                if (tab === 'memories') setMemoriesOrigin('heritage');
                setCurrentTab(tab);
              }}
            />
          </div>
        )}

        {currentTab === 'memories' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <React.Suspense fallback={null}>
              <MemoriesView
                videos={familyVideos}
                isFamilyMember={isFamilyMember}
                onSaveVideo={handleSaveVideo}
                onDeleteVideo={handleDeleteVideo}
                onOpenAuthModal={() => setIsAuthModalOpen(true)}
                onShowToast={showToast}
                origin={memoriesOrigin}
                photos={familyState.archivalPhotos || []}
                registry={registry}
                isAuthorized={isAuthorized}
                isPrivacyRestricted={isPrivacyRestricted}
                onBack={() => setCurrentTab(memoriesOrigin)}
                onAdd={(cat) => setArchivalPhotoModal({ isOpen: true, photoToEdit: null, defaultCategory: cat })}
                onEdit={(photo) => setArchivalPhotoModal({ isOpen: true, photoToEdit: photo, defaultCategory: photo.category || 'events' })}
                onDelete={handleDeleteArchivalPhoto}
                onSelectPerson={(key) => {
                  handleSelectPerson(key, { reveal: true, center: true });
                  setCurrentTab('tree');
                }}
              />
            </React.Suspense>
          </div>
        )}

        {currentTab === 'videos' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <FamilyVideosView
              videos={familyVideos}
              isAuthorized={isAuthorized}
              isFamilyMember={isFamilyMember}
              onSave={handleSaveVideo}
              onDelete={handleDeleteVideo}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onShowToast={showToast}
              onBack={() => setCurrentTab('heritage')}
              registry={registry}
              isPrivacyRestricted={isPrivacyRestricted}
              onSelectPerson={(key) => {
                handleSelectPerson(key, { reveal: true, center: true });
                setCurrentTab('tree');
              }}
            />
          </div>
        )}

        {currentTab === 'notables' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <div className="sticky top-2 z-30 pointer-events-none max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
              <BackButton label="الرجوع إلى أعلام العائلة" onClick={() => setCurrentTab('heritage')} />
            </div>
            <NotableFiguresView
              notableFigures={familyState.notableFigures}
              registry={registry}
              isAuthorized={isAuthorized}
              onGoToTree={(personKey) => {
                setCurrentTab('tree');
                handleSelectPerson(personKey, { reveal: true, center: true });
              }}
              onSaveNotableFigure={handleSaveNotableFigure}
              onDeleteNotableFigure={handleDeleteNotableFigure}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onShowToast={showToast}
            />
          </div>
        )}

        {currentTab === 'about' && (
          <div
            className="hds-skin hds-page w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
            style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
          >
            <div className="sticky top-2 z-30 pointer-events-none max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
              <BackButton label="الرجوع إلى سجل العائلة" onClick={() => setCurrentTab('record')} />
            </div>
            <AboutAndAnalyticsView
              registry={registry}
              onSelectPerson={(key, opts) => {
                setCurrentTab('tree');
                handleSelectPerson(key, opts);
              }}
              onRestorePerson={handleRestorePerson}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onOpenInteractiveTree={() => {
                setIsDrawerOpen(false);
                setCurrentTab('tree');
              }}
              isAuthorized={isAuthorized}
              isPrivacyRestricted={isPrivacyRestricted}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onOpenSearchResults={(q) => setSearchResultsModal({ isOpen: true, query: q })}
            />
          </div>
        )}

      </main>

      {/* Add / Edit Member Modal (Only opens if authorized) */}
      {addEditModal.isOpen && isAuthorized && (
        <AddEditMemberModal
          isOpen={addEditModal.isOpen}
          mode={addEditModal.mode}
          targetKey={addEditModal.targetKey}
          registry={registry}
          defaultGender={addEditModal.defaultGender}
          onClose={() => setAddEditModal({ isOpen: false, mode: 'add', targetKey: '', defaultGender: 'm' })}
          onDelete={handleDeletePerson}
          onSubmit={handleAddEditSubmit}
        />
      )}

      {/* Standalone Certificate Modal (Rendered at Root Level to prevent margin clipping) */}
      {(certificateModal.isOpen || currentTab === 'certificate') && (isFamilyMember || isAuthorized) && (
        <React.Suspense fallback={null}>
        <PedigreeCertificateModal
          isOpen={true}
          onClose={() => {
            setCertificateModal({ isOpen: false, personKey: '' });
            if (currentTab === 'certificate') {
              setCurrentTab('tree');
              setIsDrawerOpen(false);
            }
          }}
          personKey={certificateModal.personKey || selectedKey || registry.fardanKey}
          registry={registry}
          onSelectPerson={(key) => setSelectedKey(key)}
          isPrivacyRestricted={isPrivacyRestricted}
        />
        </React.Suspense>
      )}

      {/* Contact & Credits Modal - Rendered at Root Level to guarantee full viewport centering and zero collision with side rail */}
      {(isContactModalOpen || currentTab === 'contact') && (
        <ContactCreditsModal
          isOpen={true}
          onClose={() => {
            setIsContactModalOpen(false);
            if (currentTab === 'contact') {
              setCurrentTab('home');
            }
          }}
          contactInfo={familyState.contactInfo}
          onSaveContactInfo={handleUpdateContactInfo}
          isAuthorized={isAuthorized}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          isNotificationsGranted={pushOn}
          onEnableNotifications={handleEnableNotifications}
          onSendNotification={handleSendNotification}
          onTestPush={handleTestPush}
          onShowToast={showToast}
        />
      )}

      {/* Backup & Management Modal (Only opens if authorized) */}
      {isBackupModalOpen && isAuthorized && (
        <BackupModal
          isOpen={isBackupModalOpen}
          onClose={() => setIsBackupModalOpen(false)}
          state={familyState}
          onExport={handleExportBackup}
          onImport={handleImportBackup}
          onResetToDefaults={handleResetToDefaults}
          extra={
            adminRole === 'owner' && isR2Enabled() ? (
              <R2MigrationPanel state={familyState} onApply={applyR2Migration} />
            ) : null
          }
        />
      )}

      {/* Dedicated Search Results Frame Modal */}
      <SearchResultsModal
        isOpen={searchResultsModal.isOpen}
        initialQuery={searchResultsModal.query}
        registry={registry}
        onClose={() => setSearchResultsModal({ isOpen: false, query: '' })}
        onSelectPerson={handleSelectPerson}
        onOpenPersonDetail={(key) => {
          setSelectedKey(key);
          setIsDrawerOpen(true);
        }}
        onOpenCertificate={(key) => {
          setCertificateModal({ isOpen: true, personKey: key });
        }}
        canOpenCertificate={isFamilyMember || isAuthorized}
        onGoToTree={(key) => {
          setCurrentTab('tree');
          handleSelectPerson(key, { reveal: true, center: true });
        }}
        isAuthorized={isAuthorized}
        isPrivacyRestricted={isPrivacyRestricted}
        onOpenAddModal={(parentKey) => setAddEditModal({ isOpen: true, mode: 'add', targetKey: parentKey })}
        onOpenEditModal={(personKey) => setAddEditModal({ isOpen: true, mode: 'edit', targetKey: personKey })}
        onDeletePerson={handleDeletePerson}
      />

      {/* Add / Edit Archival Photo Modal (Admin Only) */}
      <AddEditArchivalPhotoModal
        isOpen={archivalPhotoModal.isOpen && isAuthorized}
        onClose={() => setArchivalPhotoModal({ isOpen: false, photoToEdit: null, defaultCategory: 'documents' })}
        onSubmit={handleSaveArchivalPhoto}
        photoToEdit={archivalPhotoModal.photoToEdit}
        registry={registry}
        defaultCategory={archivalPhotoModal.defaultCategory}
      />

      {/* مركز المراجعة: المشرف العام والمشرفون */}
      {newTasks.length > 0 && (adminRole === 'moderator' || isCoOwner) && authUid && myTaskNotes && !showModWelcome && !showOwnerWelcome && (
        <NewTaskAlert
          uid={authUid}
          notes={myTaskNotes}
          items={newTasks}
          photoOf={(k) => registry.people.get(k)?.photo || null}
          onLocalChange={setMyTaskNotes}
          onOpenMine={() => {
            setNewTasks([]);
            setIsModerationOpen(true);
          }}
          onClose={() => setNewTasks([])}
        />
      )}
      {showOwnerWelcome && adminRole === 'owner' && (
        <OwnerWelcomeModal
          self={isCoOwner && authUid ? { uid: authUid, name: moderatorName || 'المشرف العام', personKey: moderatorPersonKey } : null}
          pendingCount={moderationChanges.filter((c) => c.status === 'pending').length}
          photoOf={(k) => registry.people.get(k)?.photo || null}
          onOpenReviews={() => {
            setShowOwnerWelcome(false);
            setIsModerationOpen(true);
          }}
          onClose={() => setShowOwnerWelcome(false)}
        />
      )}
      {showModWelcome && adminRole === 'moderator' && authUid && (
        <ModeratorWelcomeModal
          uid={authUid}
          name={moderatorName || 'المشرف'}
          personKey={moderatorPersonKey}
          photo={moderatorPersonKey ? registry.people.get(moderatorPersonKey)?.photo || null : null}
          gender={moderatorPersonKey ? registry.people.get(moderatorPersonKey)?.gender : undefined}
          photoOf={(k) => registry.people.get(k)?.photo || null}
          pendingCount={moderationChanges.filter((c) => c.status === 'pending').length}
          onClose={() => setShowModWelcome(false)}
        />
      )}
      {/* الختمة القرآنية الجماعية: /k، والروابط الفردية القديمة /k/<id> تفتحها مع سياق الإهداء (V3) */}
      {(khatmaList || khatmaId) && (
        <React.Suspense fallback={<div className={`${OVERLAY_CLASS} ${PAGE_CLASS} fixed inset-0 z-[90]`} />}>
          <KhatmaView
            id={COLLECTIVE_ID}
            dedicationFrom={khatmaId}
            registry={registry}
            canManage={!!adminRole}
            isPrivacyRestricted={isPrivacyRestricted}
            onClose={khatmaId ? closeKhatma : closeKhatmaList}
          />
        </React.Suspense>
      )}
      {isModerationOpen && adminRole && (
        <React.Suspense fallback={null}>
          <ModerationCenter
            isOpen={isModerationOpen}
            onClose={() => setIsModerationOpen(false)}
            role={adminRole}
            myName={moderatorName}
            changes={moderationChanges}
            myUid={authUid}
            registry={registry}
            onSelectPerson={(key) => {
              setIsModerationOpen(false);
              // «عرض» يفتح الشخص في الشجرة: البطاقة لا تظهر إلا في صفحة الشجرة، فننتقل إليها أولاً
              setCurrentTab('tree');
              handleSelectPerson(key, { reveal: true, center: true, openDrawer: true });
            }}
            onSaveBirthOrder={handleSaveBirthOrder}
            onSaveSpouseOrder={handleSaveSpouseOrder}
            onShowToast={showToast}
          />
        </React.Suspense>
      )}

      {/* Admin Authorization Modal */}
      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        isAuthorized={isAuthorized}
        onAuthorize={handleAuthorize}
        onDeauthorize={handleDeauthorize}
        onShowToast={showToast}
      />

      {/* Face Focus & Cropping Modal */}
      {faceCropModal.isOpen && (
        <FaceCropModal
          isOpen={faceCropModal.isOpen}
          imageSrc={faceCropModal.imageSrc}
          memberName={faceCropModal.memberName}
          onClose={() => setFaceCropModal({ isOpen: false, imageSrc: '', targetKey: '', memberName: '' })}
          onCropComplete={handleFaceCropComplete}
        />
      )}

      {/* Avatar Gallery Modal (Choose from GitHub uploaded avatars) */}
      <AvatarGalleryModal
        isOpen={avatarGalleryModal.isOpen}
        onClose={() => setAvatarGalleryModal(prev => ({ ...prev, isOpen: false }))}
        personName={avatarGalleryModal.memberName}
        personKey={avatarGalleryModal.targetKey}
        currentPhoto={avatarGalleryModal.currentPhoto}
        onSelectPhoto={handleSelectGalleryPhoto}
        onUploadNew={handleTriggerUploadNew}
        onRemovePhoto={() => handleRemovePhoto(avatarGalleryModal.targetKey)}
      />

      {/* Toast Banner */}
      {toast && (
        <div
          className={`sa-lift fixed bottom-6 right-1/2 translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 text-white text-xs font-semibold rounded-2xl shadow-2xl border animate-in fade-in slide-in-from-bottom-2 max-w-[92vw] ${
            toast.type === 'warning'
              ? 'bg-amber-600 border-amber-400'
              : 'bg-slate-900 border-slate-700'
          }`}
        >
          {toast.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-white flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Welcome & Disclaimer Modal (Centred modal with backdrop-blur, appears on every session/visit) */}
      <WelcomeDisclaimerModal
        isOpen={isWelcomeModalOpen}
        onClose={() => setIsWelcomeModalOpen(false)}
        onAcknowledge={() => {
          try {
            localStorage.setItem(DISCLAIMER_ACK_KEY, String(Date.now()));
          } catch {
            /* تجاهل */
          }
          setIsWelcomeModalOpen(false);
        }}
      />
    </div>
  );
}
