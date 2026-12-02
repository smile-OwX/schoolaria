import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  GraduationCap,
  LayoutGrid,
  UserPlus,
  ClipboardList,
  FileSpreadsheet,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  MessageSquare,
  Bell,
  Shield,
  ShieldCheck,
  Building2,
  PlusCircle,
  Lock,
  Archive,
  CalendarClock,
  Check,
  CheckCircle2,
  AlertTriangle,
  Megaphone,
  RefreshCw,
  Trash2,
  Trophy,
  CalendarDays,
  BellRing,
  Volume2,
  VolumeX,
  HelpCircle,
} from 'lucide-react';
import {
  auth,
  authInitReady,
  formatReadableFirestoreError,
  isCompiledShell,
  processAuthRedirectResult,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase.ts';
import {
  formatAuthIdentifierForDisplay,
  isUserAccountVerified,
  resolveIdentifierToAuthEmail,
} from './lib/phoneAuth.ts';
import {
  LocalSessionInfo,
  clearLocalSession,
  getActiveServerMode,
  getLocalSession,
  setActiveServerMode,
  subscribeLocalSession,
} from './lib/apiClient.ts';
import {
  fetchLocalSchoolSnapshot,
  fetchLocalWorkspaces,
  logoutLocalServer,
  registerLocalSchoolAccount,
  subscribeLocalDataRefresh,
} from './lib/localServerClient.ts';
import {
  cleanupNotificationsBulk,
  createNotification,
  deleteSchoolCascade,
  dismissOrDeleteNotification,
  initializeDefaultClassrooms,
  markAllNotificationsRead,
  markNotificationRead,
  normalizeEmail,
  recordAuditLog,
  saveSchoolProfile,
  seedDemoSchoolData,
  setAuditActorContext,
  subscribeSchoolResources,
  subscribeWorkspaceDiscovery,
  syncAccessPropagation,
  syncTogoCurriculum,
  updateSchoolTheme,
} from './lib/schoolService.ts';
import {
  SchoolUniformTheme,
  applySchoolThemeToDocument,
  getSavedPreviewTheme,
  normalizeSchoolTheme,
  savePreviewTheme,
} from './lib/schoolTheme.ts';
import {
  canAccessTab,
  canAnyRoleManageTimetable,
  canBatchPrintBulletinsForRole,
  canChangeSchoolThemeForRole,
  canEditBulletinsForRole,
  canManageLeadershipForRole,
  canManageSecretaireForRole,
  canManageTimetableForRole,
  canManageYearLifecycleForRole,
} from './lib/rolePermissions.ts';
import { filterChildrenForParent } from './lib/parentHelpers.ts';
import {
  UpcomingTeacherTransition,
  findUpcomingTeacherTransition,
} from './lib/timetableUtils.ts';
import {
  buildOfflineWorkspaceFallback,
  clearTimetableOfflineSnapshotForSchool,
  loadLocalTimetableNotifications,
  loadTimetableOfflineSnapshot,
  playClassChangeChime,
  saveLocalTimetableNotification,
  saveTimetableOfflineSnapshot,
  sendDeviceTimetableNotification,
  unlockTimetableAudio,
  updateLocalTimetableNotificationState,
} from './lib/timetableOffline.ts';
import {
  ALL_CLASSES,
  AcademicArchive,
  AttendanceEvent,
  AuditLogEntry,
  BulletinRemark,
  Classroom,
  ClassroomMotif,
  DEFAULT_SUBJECTS_BY_CYCLE,
  GradeRecord,
  Membership,
  MessageItem,
  NotificationItem,
  PeriodLock,
  ROLE_SHORT_LABELS,
  SchoolProfile,
  SchoolServerMode,
  Student,
  Subject,
  TimetableSlot,
  UserRole,
  WorkspaceOption,
  canEditGrades,
  canManageClasses,
  canManageStudents,
  canManageSubjects,
  getClassroomTheme,
  isNotificationVisibleForUser,
  isTeacherTitulaire,
  normalizeSubjectKey,
  sortClassrooms,
} from './types/school.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SplashScreen } from './components/SplashScreen.tsx';
import {
  AuthGate,
  DesktopBrowserAuthBridge,
  SchoolSetupForm,
} from './components/OnboardingSetup.tsx';
import { FloatingAcademicBackdrop } from './components/FloatingAcademicBackdrop.tsx';
import { UniformThemePicker } from './components/UniformThemePicker.tsx';
import {
  ActiveTab,
  PersonalizedDashboard,
  RoleManagementView,
} from './components/RoleDashboards.tsx';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallBanner.tsx';
import {
  ExpressiveNavSweep,
  GoogleAppsLauncher,
  NavDirection,
  SpatialViewStage,
  computeNavDirection,
  useGlobalMaterialRipple,
} from './components/MaterialMotion.tsx';

const InscriptionView = lazy(() =>
  import('./components/InscriptionView.tsx').then((m) => ({ default: m.InscriptionView }))
);
const MakeListView = lazy(() =>
  import('./components/MakeListView.tsx').then((m) => ({ default: m.MakeListView }))
);
const ClassRosterView = lazy(() =>
  import('./components/ClassRosterView.tsx').then((m) => ({ default: m.ClassRosterView }))
);
const TimetableView = lazy(() =>
  import('./components/TimetableView.tsx').then((m) => ({ default: m.TimetableView }))
);
const BulletinView = lazy(() =>
  import('./components/BulletinView.tsx').then((m) => ({ default: m.BulletinView }))
);
const StatisticsView = lazy(() =>
  import('./components/StatisticsView.tsx').then((m) => ({ default: m.StatisticsView }))
);
const ProclamationView = lazy(() =>
  import('./components/ProclamationView.tsx').then((m) => ({ default: m.ProclamationView }))
);
const MessagingView = lazy(() =>
  import('./components/MessagingNotificationsView.tsx').then((m) => ({ default: m.MessagingView }))
);
const NotificationsCenterView = lazy(() =>
  import('./components/MessagingNotificationsView.tsx').then((m) => ({
    default: m.NotificationsCenterView,
  }))
);
const AuditLogsView = lazy(() =>
  import('./components/AuditLogsView.tsx').then((m) => ({ default: m.AuditLogsView }))
);
const AcademicYearModal = lazy(() =>
  import('./components/AcademicYearModal.tsx').then((m) => ({ default: m.AcademicYearModal }))
);
const ArchivesView = lazy(() =>
  import('./components/AcademicYearModal.tsx').then((m) => ({ default: m.ArchivesView }))
);
const TutorialModal = lazy(() =>
  import('./components/TutorialModal.tsx').then((m) => ({ default: m.TutorialModal }))
);

function ViewLoadingFallback() {
  return (
    <div className="bg-white/95 border theme-border-soft rounded-2xl p-10 text-center text-xs font-semibold theme-text-accent shadow-xs">
      Chargement du module...
    </div>
  );
}

function AppShell() {
  useGlobalMaterialRipple();
  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('autostart') !== '1';
    }
    return true;
  });
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [serverMode, setServerMode] = useState<SchoolServerMode>(() => getActiveServerMode());
  const [localSession, setLocalSessionState] = useState<LocalSessionInfo | null>(() =>
    getLocalSession()
  );
  const [verifiedVersion, setVerifiedVersion] = useState(0);

  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [activeWorkspaceKey, setActiveWorkspaceKey] = useState<string | null>(null);
  const [creatingOwnSchool, setCreatingOwnSchool] = useState(false);

  const [savingTheme, setSavingTheme] = useState(false);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [remarks, setRemarks] = useState<BulletinRemark[]>([]);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [archives, setArchives] = useState<AcademicArchive[]>([]);
  const [timetableSlots, setTimetableSlots] = useState<TimetableSlot[]>([]);
  const [attendanceEvents, setAttendanceEvents] = useState<AttendanceEvent[]>([]);
  const [periodLocks, setPeriodLocks] = useState<PeriodLock[]>([]);
  const [classroomsLoaded, setClassroomsLoaded] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [soundMuted, setSoundMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('schoolaria_tt_sound_muted') === '1';
    } catch {
      return false;
    }
  });
  const [activeTransitionAlert, setActiveTransitionAlert] = useState<{
    title: string;
    detail: string;
    classe?: string;
    isTest?: boolean;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('hub');
  const [navDirection, setNavDirection] = useState<NavDirection>('forward');
  const [selectedClass, setSelectedClass] = useState<string>('6ème A');
  const [bulletinTarget, setBulletinTarget] = useState<{
    studentId: string | null;
    trimester: 1 | 2 | 3;
  }>({ studentId: null, trimester: 1 });
  const [proclamationTarget, setProclamationTarget] = useState<{
    classe?: string;
    trimester?: 1 | 2 | 3;
  }>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifPanelOpen, setNotifPanelOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialFirstVisit, setTutorialFirstVisit] = useState(false);
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [yearSuccessBanner, setYearSuccessBanner] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [liveTimetableLoaded, setLiveTimetableLoaded] = useState(false);
  const [localTimetableNotifs, setLocalTimetableNotifs] = useState<NotificationItem[]>([]);
  const [offlineSavedAtIso, setOfflineSavedAtIso] = useState<string | null>(null);
  const didInitClassrooms = useRef(false);
  const didSyncStaff = useRef(false);
  const didSyncTogo = useRef(false);
  const didAutoOpenTutorial = useRef(false);

  const hasExpiringNotifications = useMemo(
    () =>
      notifications.some((n) => Boolean(n.expiresAt)) ||
      localTimetableNotifs.some((n) => Boolean(n.expiresAt)),
    [notifications, localTimetableNotifs]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const handleUnlockAudio = () => {
      unlockTimetableAudio();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pointerdown', handleUnlockAudio, { once: true, passive: true });
    window.addEventListener('keydown', handleUnlockAudio, { once: true, passive: true });
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pointerdown', handleUnlockAudio);
      window.removeEventListener('keydown', handleUnlockAudio);
    };
  }, []);

  useEffect(() => {
    if (!hasExpiringNotifications) return;
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, [hasExpiringNotifications]);

  useEffect(() => {
    return subscribeLocalSession((sess) => {
      setLocalSessionState(sess);
      setServerMode(getActiveServerMode());
    });
  }, []);

  const resetAllWorkspaceData = () => {
    setWorkspaces([]);
    setDiscoveryLoading(true);
    setActiveWorkspaceKey(null);
    setCreatingOwnSchool(false);
    setClassrooms([]);
    setMemberships([]);
    setStudents([]);
    setSubjects([]);
    setGrades([]);
    setRemarks([]);
    setMessages([]);
    setNotifications([]);
    setAuditLogs([]);
    setArchives([]);
    setTimetableSlots([]);
    setAttendanceEvents([]);
    setPeriodLocks([]);
    setActiveTransitionAlert(null);
    setDbError(null);
    setClassroomsLoaded(false);
    didInitClassrooms.current = false;
    didSyncStaff.current = false;
    didSyncTogo.current = false;
  };

  useEffect(() => {
    let cancelled = false;
    let unsubAuth = () => {};

    void (async () => {
      await authInitReady;
      if (cancelled) return;
      void processAuthRedirectResult();
      testFirestoreConnection();
      unsubAuth = onAuthStateChanged(auth, (currentUser) => {
        setUser(currentUser);
        setAuthReady(true);
        if (getActiveServerMode() === 'schoolaria') {
          didInitClassrooms.current = false;
          didSyncStaff.current = false;
          didSyncTogo.current = false;
          setClassroomsLoaded(false);
          if (!currentUser) {
            resetAllWorkspaceData();
            applySchoolThemeToDocument(getSavedPreviewTheme());
          } else {
            try {
              const savedKey = localStorage.getItem(`schoolaria_ws_${currentUser.uid}`);
              setActiveWorkspaceKey(savedKey);
            } catch {
              setActiveWorkspaceKey(null);
            }
          }
        }
      });
    })();

    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, []);

  const isLocalMode = serverMode === 'school_local';
  const accountVerified = isUserAccountVerified(user);
  const activeSessionUser = useMemo(() => {
    if (isLocalMode) {
      if (!localSession) return null;
      return {
        uid: localSession.uid,
        email: localSession.email,
        displayName: localSession.displayName,
      };
    }
    if (!user || !accountVerified) return null;
    return {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || '',
    };
  }, [isLocalMode, localSession, user, accountVerified]);

  const handleUnifiedSignOut = async () => {
    if (isLocalMode) {
      await logoutLocalServer();
      clearLocalSession();
      resetAllWorkspaceData();
      applySchoolThemeToDocument(getSavedPreviewTheme());
      return;
    }
    resetAllWorkspaceData();
    await signOutUser();
  };

  const handleSwitchRuntimeMode = (targetMode?: SchoolServerMode) => {
    const nextMode: SchoolServerMode =
      targetMode || (serverMode === 'school_local' ? 'schoolaria' : 'school_local');
    resetAllWorkspaceData();
    setActiveServerMode(nextMode);
    setServerMode(nextMode);
    setActiveTab('hub');
    setVerifiedVersion((v) => v + 1);
  };

  // Step 1: Discover all establishments & roles (Cloud OR Local Server PC + offline fallback)
  useEffect(() => {
    if (!activeSessionUser) return;
    setDbError(null);
    setDiscoveryLoading(true);

    const tryHydrateOfflineWorkspace = () => {
      const offlineSnap = loadTimetableOfflineSnapshot(activeSessionUser.uid);
      if (!offlineSnap) return false;
      const fallbackWs = buildOfflineWorkspaceFallback(offlineSnap);
      setWorkspaces([fallbackWs]);
      setTimetableSlots(offlineSnap.slots);
      setOfflineSavedAtIso(offlineSnap.savedAtIso);
      setDiscoveryLoading(false);
      return true;
    };

    if (isLocalMode) {
      let active = true;
      const loadLocal = async () => {
        try {
          const list = await fetchLocalWorkspaces();
          if (!active) return;
          setWorkspaces(list);
          setDiscoveryLoading(false);
          try {
            const savedKey = localStorage.getItem(`schoolaria_local_ws_${activeSessionUser.uid}`);
            if (savedKey) setActiveWorkspaceKey((prev) => prev || savedKey);
          } catch {
            // Ignore storage error
          }
        } catch (err) {
          if (!active) return;
          if (!tryHydrateOfflineWorkspace()) {
            setDbError(formatReadableFirestoreError(err, 'Serveur Scolaire PC injoignable.'));
            setDiscoveryLoading(false);
          }
        }
      };
      void loadLocal();
      const unsubRefresh = subscribeLocalDataRefresh(() => void loadLocal());
      return () => {
        active = false;
        unsubRefresh();
      };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      tryHydrateOfflineWorkspace();
    }

    const unsubs = subscribeWorkspaceDiscovery(activeSessionUser.uid, activeSessionUser.email, {
      onWorkspaces: (list, loading) => {
        if (list.length === 0 && !loading && typeof navigator !== 'undefined' && !navigator.onLine) {
          if (tryHydrateOfflineWorkspace()) return;
        }
        setWorkspaces(list);
        setDiscoveryLoading(loading);
      },
      onError: (err) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine && tryHydrateOfflineWorkspace()) {
          return;
        }
        setDbError(formatReadableFirestoreError(err));
      },
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [activeSessionUser?.uid, activeSessionUser?.email, isLocalMode, verifiedVersion]);

  const activeWorkspace = useMemo(() => {
    if (workspaces.length === 0) return null;
    if (activeWorkspaceKey) {
      const found = workspaces.find((w) => w.key === activeWorkspaceKey);
      if (found) return found;
    }
    return workspaces[0];
  }, [workspaces, activeWorkspaceKey]);

  const school: SchoolProfile | null | undefined = discoveryLoading
    ? undefined
    : activeWorkspace?.school ?? null;
  const actualRole: UserRole = activeWorkspace?.role ?? 'admin';
  const effectiveRole: UserRole = actualRole;
  const activeMembership: Membership | null = activeWorkspace?.membership ?? null;

  const activeSchoolTheme: SchoolUniformTheme = school
    ? normalizeSchoolTheme(school.theme)
    : getSavedPreviewTheme();

  useEffect(() => {
    applySchoolThemeToDocument(activeSchoolTheme);
  }, [activeSchoolTheme]);

  // Ensure activeTab never points to a panel forbidden for the user's strict role
  useEffect(() => {
    if (!canAccessTab(effectiveRole, activeTab)) {
      setActiveTab('hub');
    }
  }, [effectiveRole, activeTab]);

  useEffect(() => {
    if (didAutoOpenTutorial.current || !activeSessionUser?.uid || !school?.id) return;
    didAutoOpenTutorial.current = true;
    try {
      const seen = localStorage.getItem(`schoolaria_tut_seen_${activeSessionUser.uid}`);
      if (!seen) {
        setTutorialFirstVisit(true);
        setTutorialOpen(true);
      }
    } catch {
      // Ignore storage error
    }
  }, [activeSessionUser?.uid, school?.id]);

  const handleSelectWorkspace = (wsKey: string) => {
    setActiveWorkspaceKey(wsKey);
    if (activeSessionUser) {
      try {
        const prefix = isLocalMode ? 'schoolaria_local_ws_' : 'schoolaria_ws_';
        localStorage.setItem(`${prefix}${activeSessionUser.uid}`, wsKey);
      } catch {
        // Ignore storage error
      }
    }
    setActiveTab('hub');
    setMobileMenuOpen(false);
  };

  const handleQuickThemeChange = async (nextTheme: SchoolUniformTheme) => {
    savePreviewTheme(nextTheme);
    applySchoolThemeToDocument(nextTheme);
    if (!school || !canChangeSchoolThemeForRole(effectiveRole)) return;
    setSavingTheme(true);
    try {
      await updateSchoolTheme(school.id, nextTheme);
    } catch (err: unknown) {
      setDbError(formatReadableFirestoreError(err, 'Erreur lors du changement de thème.'));
    } finally {
      setSavingTheme(false);
    }
  };

  // Step 2: Subscribe strictly to the active workspace's resources (blocked if studentLocked or unverified)
  useEffect(() => {
    if (!activeSessionUser || !activeWorkspace) return;
    didInitClassrooms.current = false;
    didSyncStaff.current = false;
    didSyncTogo.current = false;
    setClassroomsLoaded(false);
    setLiveTimetableLoaded(false);
    setClassrooms([]);
    setMemberships([]);
    setStudents([]);
    setSubjects([]);
    setGrades([]);
    setRemarks([]);
    setMessages([]);
    setNotifications([]);
    setAuditLogs([]);
    setArchives([]);
    setAttendanceEvents([]);
    setPeriodLocks([]);
    setActiveTransitionAlert(null);

    // Pré-hydratation immédiate de l'emploi du temps depuis le cache appareil (fonctionne sans connexion)
    const cachedSnapshot = loadTimetableOfflineSnapshot(
      activeSessionUser.uid,
      activeWorkspace.school.id,
      activeWorkspace.school.academicYear
    );
    if (cachedSnapshot) {
      setTimetableSlots(cachedSnapshot.slots);
      setOfflineSavedAtIso(cachedSnapshot.savedAtIso);
    } else {
      setTimetableSlots([]);
      setOfflineSavedAtIso(null);
    }

    if (
      activeWorkspace.studentLocked &&
      (activeWorkspace.role === 'teacher' ||
        activeWorkspace.role === 'censeur' ||
        activeWorkspace.role === 'secretaire')
    ) {
      return;
    }

    if (isLocalMode) {
      let active = true;
      const loadLocalSnapshot = async () => {
        try {
          const snap = await fetchLocalSchoolSnapshot(
            activeWorkspace.school.id,
            activeWorkspace.role
          );
          if (!active) return;
          setClassrooms(snap.classrooms);
          setClassroomsLoaded(true);
          setMemberships(snap.memberships);
          setStudents(snap.students);
          setSubjects(snap.subjects);
          setGrades(snap.grades);
          setRemarks(snap.remarks);
          setMessages(snap.messages);
          setNotifications(snap.notifications);
          setAuditLogs(snap.auditLogs);
          setArchives(snap.archives);
          setTimetableSlots(snap.timetableSlots);
          setLiveTimetableLoaded(true);
          setAttendanceEvents(snap.attendanceEvents);
          setPeriodLocks(snap.periodLocks);
          setDbError(null);
        } catch (err) {
          if (!active) return;
          if (!cachedSnapshot) {
            setDbError(formatReadableFirestoreError(err, 'Erreur lecture Serveur Scolaire PC.'));
          }
        }
      };

      void loadLocalSnapshot();
      const unsubLocal = subscribeLocalDataRefresh(() => void loadLocalSnapshot());
      const pollId = window.setInterval(() => {
        if (typeof document === 'undefined' || !document.hidden) {
          void loadLocalSnapshot();
        }
      }, 15_000);

      return () => {
        active = false;
        unsubLocal();
        window.clearInterval(pollId);
      };
    }

    const unsubs = subscribeSchoolResources(
      activeWorkspace,
      activeSessionUser.uid,
      activeSessionUser.email,
      {
        onClassrooms: (list) => setClassrooms(list),
        onClassroomsLoaded: () => setClassroomsLoaded(true),
        onMemberships: (list) => setMemberships(list),
        onStudents: (list) => setStudents(list),
        onSubjects: (list) => setSubjects(list),
        onGrades: (list) => setGrades(list),
        onRemarks: (list) => setRemarks(list),
        onMessages: (list) => setMessages(list),
        onNotifications: (list) => setNotifications(list),
        onAuditLogs: (list) => setAuditLogs(list),
        onArchives: (list) => setArchives(list),
        onTimetableSlots: (list) => {
          setTimetableSlots(list);
          setLiveTimetableLoaded(true);
        },
        onAttendanceEvents: (list) => setAttendanceEvents(list),
        onPeriodLocks: (list) => setPeriodLocks(list),
        onError: (err) => {
          if (typeof navigator !== 'undefined' && !navigator.onLine && cachedSnapshot) {
            return;
          }
          setDbError(formatReadableFirestoreError(err));
        },
      }
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    activeSessionUser?.uid,
    activeSessionUser?.email,
    isLocalMode,
    verifiedVersion,
    activeWorkspace?.key,
    activeWorkspace?.studentLocked,
  ]);

  useEffect(() => {
    if (isLocalMode || !school || !classroomsLoaded) return;
    const initKey = `schoolaria_cls_init_${school.id}`;
    if (classrooms.length > 0) {
      try {
        localStorage.setItem(initKey, '1');
      } catch {
        // Ignore storage error
      }
      return;
    }
    let alreadyInitialized = false;
    try {
      alreadyInitialized = localStorage.getItem(initKey) === '1';
    } catch {
      alreadyInitialized = false;
    }
    if (
      user &&
      actualRole === 'admin' &&
      !alreadyInitialized &&
      !didInitClassrooms.current
    ) {
      didInitClassrooms.current = true;
      try {
        localStorage.setItem(initKey, '1');
      } catch {
        // Ignore storage error
      }
      initializeDefaultClassrooms(user.uid, school.id, school.memberEmails ?? []).catch(() => {
        // Ignore if already initialized concurrently
      });
    }
  }, [isLocalMode, user, actualRole, school, classroomsLoaded, classrooms.length]);

  useEffect(() => {
    if (
      !isLocalMode &&
      user &&
      actualRole === 'admin' &&
      school &&
      (school.staffEmails === undefined ||
        school.ownerEmail === undefined ||
        school.censeurEmails === undefined ||
        school.teacherEmails === undefined) &&
      !didSyncStaff.current
    ) {
      didSyncStaff.current = true;
      syncAccessPropagation(user.uid, school.id).catch(() => {
        // Non-blocking backfill for pre-existing schools
      });
    }
  }, [isLocalMode, user, actualRole, school]);


  useEffect(() => {
    if (
      isLocalMode ||
      !user ||
      actualRole !== 'admin' ||
      !school ||
      !classroomsLoaded ||
      subjects.length === 0 ||
      classrooms.length === 0 ||
      didSyncTogo.current
    ) {
      return;
    }

    const collegeKeys = new Set(
      subjects.filter((s) => s.cycle === 'Collège').map((s) => normalizeSubjectKey(s.name))
    );
    const lyceeKeys = new Set(
      subjects.filter((s) => s.cycle === 'Lycée').map((s) => normalizeSubjectKey(s.name))
    );
    const missingSubject =
      DEFAULT_SUBJECTS_BY_CYCLE.Collège.some(
        (item) => !collegeKeys.has(normalizeSubjectKey(item.name))
      ) ||
      DEFAULT_SUBJECTS_BY_CYCLE.Lycée.some(
        (item) => !lyceeKeys.has(normalizeSubjectKey(item.name))
      ) ||
      subjects.some(
        (s) =>
          (s.cycle === 'Collège' && normalizeSubjectKey(s.name) === 'physique' && s.name !== 'PCT') ||
          (s.cycle === 'Lycée' && normalizeSubjectKey(s.name) === 'anglais' && s.name !== 'Anglais (LV1)') ||
          (s.cycle === 'Lycée' && !s.facultatif && normalizeSubjectKey(s.name) === 'lv2' && s.name !== 'Allemand')
      );
    const officialNames = new Set(ALL_CLASSES.map((c) => c.name));
    const seenClassNames = new Set<string>();
    let hasDuplicateOrObsoleteClass = false;
    for (const c of classrooms) {
      const isAutoDefault =
        c.id.startsWith(`${school.id}_cls_`) || c.id.startsWith(`${school.id}_tg_cls_`);
      const hasStudents = students.some((s) => s.classe === c.name);
      if ((seenClassNames.has(c.name) && isAutoDefault) || (isAutoDefault && !officialNames.has(c.name) && !hasStudents)) {
        hasDuplicateOrObsoleteClass = true;
        break;
      }
      seenClassNames.add(c.name);
    }

    if (missingSubject || hasDuplicateOrObsoleteClass) {
      didSyncTogo.current = true;
      syncTogoCurriculum(
        user.uid,
        school.id,
        subjects,
        classrooms,
        school.memberEmails ?? [],
        students
      ).catch(() => {
        // Non-blocking curriculum sync
      });
    } else {
      didSyncTogo.current = true;
    }
  }, [isLocalMode, user, actualRole, school, classroomsLoaded, subjects, classrooms, students]);

  const ownerUid = school?.ownerId ?? activeSessionUser?.uid ?? '';
  const actorEmail = activeSessionUser?.email || school?.email || 'direction@ecole.com';
  const actorName =
    activeMembership?.memberName || activeSessionUser?.displayName || school?.adminName || 'Utilisateur';

  useEffect(() => {
    if (!activeSessionUser) {
      setAuditActorContext(null);
      return;
    }
    setAuditActorContext({
      ownerId: school?.ownerId ?? activeSessionUser.uid,
      schoolId: school?.id ?? '',
      actorUid: activeSessionUser.uid,
      actorEmail: activeSessionUser.email || school?.email || 'utilisateur@ecole.com',
      actorName:
        activeMembership?.memberName || activeSessionUser.displayName || school?.adminName || 'Utilisateur',
      actorRole: actualRole,
    });
  }, [activeSessionUser, school, actualRole, activeMembership]);

  // Active v1 cycles: Collège & Lycée (Primaire reserved for future version), deduplicated & sorted chronologically
  const uiClassrooms = useMemo(() => {
    const seen = new Set<string>();
    const list: Classroom[] = [];
    for (const c of classrooms) {
      if (c.cycle !== 'Collège' && c.cycle !== 'Lycée') continue;
      if (seen.has(c.name)) continue;
      seen.add(c.name);
      list.push(c);
    }
    return sortClassrooms(list);
  }, [classrooms]);

  const uiStudents = useMemo(
    () => students.filter((s) => s.cycle === 'Collège' || s.cycle === 'Lycée'),
    [students]
  );

  // Scoped students & classrooms for Teacher and Parent views (no fallback leak for real accounts)
  const scopedClassrooms = useMemo(() => {
    if (effectiveRole === 'teacher') {
      const teacherMem = activeMembership ?? memberships.find((m) => m.role === 'teacher');
      const assigned = teacherMem?.assignedClasses ?? [];
      return uiClassrooms.filter(
        (c) => assigned.includes(c.name) || isTeacherTitulaire(c, teacherMem)
      );
    }
    return uiClassrooms;
  }, [effectiveRole, activeMembership, memberships, uiClassrooms]);

  const scopedStudents = useMemo(() => {
    if (effectiveRole === 'parent') {
      return filterChildrenForParent({
        students: uiStudents,
        activeMembership,
        memberships,
        parentEmail: activeSessionUser?.email,
        isPreview: false,
      });
    }
    if (effectiveRole === 'teacher') {
      const assigned = scopedClassrooms.map((c) => c.name);
      return uiStudents.filter((s) => assigned.includes(s.classe));
    }
    return uiStudents;
  }, [effectiveRole, activeMembership, memberships, activeSessionUser?.email, uiStudents, scopedClassrooms]);

  const activeMotif: ClassroomMotif = useMemo(() => {
    if (activeTab === 'classdetail') {
      const clsObj = classrooms.find((c) => c.name === selectedClass);
      return getClassroomTheme(selectedClass, clsObj).motif;
    }
    return 'general';
  }, [activeTab, classrooms, selectedClass]);

  const endOfYearAlert = useMemo(() => {
    if (!canManageYearLifecycleForRole(effectiveRole) || !school?.endOfYearDate) return null;
    const target = new Date(`${school.endOfYearDate}T23:59:59`);
    if (Number.isNaN(target.getTime())) return null;
    const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 14) {
      return { diffDays, dateStr: school.endOfYearDate };
    }
    return null;
  }, [effectiveRole, school?.endOfYearDate]);

  const cleanActorEmail = normalizeEmail(actorEmail);
  const heldSchoolRoles = useMemo<UserRole[]>(() => {
    if (!school) return [effectiveRole];
    const roles = workspaces
      .filter((w) => w.school.id === school.id && !w.studentLocked)
      .map((w) => w.role);
    return roles.length > 0 ? Array.from(new Set(roles)) : [effectiveRole];
  }, [school, workspaces, effectiveRole]);

  const canEditTimetable =
    canManageTimetableForRole(effectiveRole) || canAnyRoleManageTimetable(heldSchoolRoles);

  // Sauvegarde automatique du planning de l'année en cours sur l'appareil pour fonctionnement hors connexion
  useEffect(() => {
    if (!liveTimetableLoaded || !activeSessionUser || !school) return;
    const savedAtIso = new Date().toISOString();
    saveTimetableOfflineSnapshot({
      schoolId: school.id,
      schoolName: school.schoolName,
      academicYear: school.academicYear,
      ownerId: school.ownerId,
      userUid: activeSessionUser.uid,
      userEmail: activeSessionUser.email,
      userName: activeSessionUser.displayName || school.adminName,
      role: effectiveRole,
      theme: school.theme,
      serverMode: school.serverMode,
      slots: timetableSlots,
      savedAtIso,
    });
    setOfflineSavedAtIso(savedAtIso);
  }, [
    liveTimetableLoaded,
    timetableSlots,
    school?.id,
    school?.schoolName,
    school?.academicYear,
    school?.ownerId,
    school?.theme,
    school?.serverMode,
    school?.adminName,
    activeSessionUser?.uid,
    activeSessionUser?.email,
    activeSessionUser?.displayName,
    effectiveRole,
  ]);

  // Chargement des rappels locaux hors connexion stockés sur l'appareil
  useEffect(() => {
    if (!school?.id || !cleanActorEmail) {
      setLocalTimetableNotifs([]);
      return;
    }
    setLocalTimetableNotifs(
      loadLocalTimetableNotifications(school.id, cleanActorEmail, school.academicYear, nowTick)
    );
  }, [school?.id, school?.academicYear, cleanActorEmail, nowTick]);

  const visibleNotifications = useMemo(() => {
    const cloudVisible = notifications.filter((n) =>
      isNotificationVisibleForUser(n, actorEmail, nowTick)
    );
    const localVisible = localTimetableNotifs.filter((localItem) => {
      if (!isNotificationVisibleForUser(localItem, actorEmail, nowTick)) return false;
      return !cloudVisible.some(
        (c) => c.type === 'timetable' && c.title === localItem.title && c.message === localItem.message
      );
    });
    return [...localVisible, ...cloudVisible];
  }, [notifications, localTimetableNotifs, actorEmail, nowTick]);

  const handleToggleSoundMuted = () => {
    setSoundMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('schoolaria_tt_sound_muted', next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const triggerClassTransitionAlert = (
    transition: UpcomingTeacherTransition | null,
    isTest = false
  ) => {
    if (isTest) {
      const title = 'Test — Rappel de cours dans 15 min';
      const detail = transition
        ? `Prochain cours : ${transition.nextSlot.classe} · ${transition.nextSlot.subjectName} (${transition.nextSlot.startTime}–${transition.nextSlot.endTime})${
            transition.nextSlot.room ? ` · Salle ${transition.nextSlot.room}` : ''
          }`
        : 'Exemple d’alerte app, sonnerie et notification appareil déclenchée 15 min avant chaque cours (même sans connexion).';
      setActiveTransitionAlert({
        title,
        detail,
        classe: transition?.nextSlot.classe,
        isTest: true,
      });
      if (!soundMuted) {
        playClassChangeChime();
      }
      void sendDeviceTimetableNotification(title, detail, 'schoolaria-tt-test');
      return;
    }

    if (!transition || !school) return;

    const timingText = transition.isExactTransition
      ? `Le cours commence maintenant (${transition.nextSlot.startTime})`
      : `Dans ${transition.minutesUntilStart} min (${transition.nextSlot.startTime})`;
    const title = `Cours imminent · ${transition.nextSlot.classe}`;
    const detail = `${timingText} — ${transition.nextSlot.subjectName}${
      transition.nextSlot.room ? ` · Salle ${transition.nextSlot.room}` : ''
    }${
      transition.previousSlot
        ? ` (après ${transition.previousSlot.classe})`
        : ''
    }`;

    setActiveTransitionAlert({
      title,
      detail,
      classe: transition.nextSlot.classe,
    });
    if (!soundMuted) {
      playClassChangeChime();
    }
    void sendDeviceTimetableNotification(title, detail, transition.triggerKey);

    if (cleanActorEmail) {
      const localRecord = saveLocalTimetableNotification({
        ownerId: ownerUid || school.ownerId,
        schoolId: school.id,
        academicYear: school.academicYear,
        userEmail: cleanActorEmail,
        userName: actorName,
        userRole: effectiveRole,
        triggerKey: transition.triggerKey,
        title,
        message: detail,
        targetClasse: transition.nextSlot.classe,
      });
      setLocalTimetableNotifs((prev) => [
        localRecord,
        ...prev.filter((item) => item.id !== localRecord.id),
      ]);
    }

    const canSelfNotify =
      effectiveRole === 'teacher' ||
      effectiveRole === 'censeur' ||
      effectiveRole === 'admin';
    const shouldSyncRemote = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (canSelfNotify && cleanActorEmail && shouldSyncRemote) {
      void createNotification(ownerUid, school.id, {
        type: 'timetable',
        title,
        message: detail,
        targetClasse: transition.nextSlot.classe,
        audienceEmails: [cleanActorEmail],
        createdByEmail: cleanActorEmail,
        createdByName: actorName,
        createdByRole: effectiveRole,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }).catch(() => {
        // Non-blocking: alerte app, sonnerie et notif locale déjà délivrées
      });
    }
  };

  useEffect(() => {
    if (!school || !cleanActorEmail || timetableSlots.length === 0) return;
    const hasOwnSlots = timetableSlots.some(
      (s) => normalizeEmail(s.teacherEmail) === cleanActorEmail
    );
    if (!hasOwnSlots) return;

    const checkTransition = () => {
      const transition = findUpcomingTeacherTransition(
        timetableSlots,
        cleanActorEmail,
        new Date(),
        15
      );
      if (!transition) return;

      const storageKey = `schoolaria_tt_alerted_${school.id}_${school.academicYear}_${cleanActorEmail}`;
      try {
        const raw = localStorage.getItem(storageKey);
        const sentKeys: string[] = raw ? JSON.parse(raw) : [];
        if (sentKeys.includes(transition.triggerKey)) return;
        const nextKeys = [...sentKeys.slice(-40), transition.triggerKey];
        localStorage.setItem(storageKey, JSON.stringify(nextKeys));
      } catch {
        // Fallback in-memory check handled cleanly even if storage unavailable
      }

      triggerClassTransitionAlert(transition, false);
    };

    checkTransition();
    const timer = setInterval(checkTransition, 20000);
    return () => clearInterval(timer);
  }, [school?.id, school?.academicYear, cleanActorEmail, timetableSlots, soundMuted, effectiveRole]);

  const handleNavigate = (tab: ActiveTab) => {
    if (!canAccessTab(effectiveRole, tab)) {
      setActiveTab('hub');
      setMobileMenuOpen(false);
      return;
    }
    setNavDirection(computeNavDirection(activeTab, tab));
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleOpenClass = (classe: string) => {
    setNavDirection(computeNavDirection(activeTab, 'classdetail'));
    setSelectedClass(classe);
    setActiveTab('classdetail');
    setMobileMenuOpen(false);
  };

  const handleOpenBulletin = (studentId: string, trimester: 1 | 2 | 3) => {
    setNavDirection(computeNavDirection(activeTab, 'bulletins'));
    setBulletinTarget({ studentId, trimester });
    setActiveTab('bulletins');
  };

  const handleOpenProclamation = (classe?: string, trimester?: 1 | 2 | 3) => {
    if (!canAccessTab(effectiveRole, 'proclamation')) return;
    setNavDirection(computeNavDirection(activeTab, 'proclamation'));
    setProclamationTarget({ classe, trimester });
    setActiveTab('proclamation');
    setMobileMenuOpen(false);
  };

  const handleExportLocalBackup = () => {
    if (!school) return;
    const backup = {
      exportedAt: new Date().toISOString(),
      school,
      classrooms,
      memberships,
      students,
      subjects,
      grades,
      remarks,
      messages,
      notifications,
      timetableSlots,
      attendanceEvents,
      periodLocks,
      auditLogs,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSchoolName = school.schoolName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Schoolaria';
    const safeYear = school.academicYear.replace(/[^a-zA-Z0-9_-]+/g, '_');
    a.download = `Backup_${safeSchoolName}_${safeYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
    void recordAuditLog({
      category: 'export',
      severity: 'info',
      action: 'Sauvegarde JSON complète',
      details: `Export complet (${students.length} élèves, ${grades.length} notes, ${auditLogs.length} journaux).`,
    });
  };

  if (showSplash) {
    return <SplashScreen onFinish={() => setShowSplash(false)} />;
  }

  if (!isLocalMode && !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center relative">
        <FloatingAcademicBackdrop />
        <div className="relative z-10 text-sm font-medium text-zinc-600">Initialisation...</div>
      </div>
    );
  }

  if (!activeSessionUser) {
    return (
      <div className="relative min-h-screen">
        <FloatingAcademicBackdrop />
        <AuthGate
          pendingVerificationUser={!isLocalMode && user && !accountVerified ? user : null}
          onVerificationComplete={(verifiedUser) => {
            setUser(verifiedUser);
            setServerMode(getActiveServerMode());
            setVerifiedVersion((v) => v + 1);
          }}
          onLocalAuthenticated={() => {
            setServerMode(getActiveServerMode());
            setLocalSessionState(getLocalSession());
            setVerifiedVersion((v) => v + 1);
          }}
        />
      </div>
    );
  }

  if (school === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center relative">
        <FloatingAcademicBackdrop />
        <div className="relative z-10 text-sm font-medium text-zinc-600">
          Chargement de votre établissement...
        </div>
      </div>
    );
  }

  if (creatingOwnSchool) {
    return (
      <div className="relative min-h-screen">
        <FloatingAcademicBackdrop />
        <SchoolSetupForm
          defaultAdminName={activeSessionUser.displayName || 'Directeur'}
          defaultDirectorEmail={activeSessionUser.email || ''}
          cancelLabel={school !== null ? 'Retour à mes espaces' : 'Retour'}
          onCancel={() => setCreatingOwnSchool(false)}
          onSubmit={async (values) => {
            if (values.serverMode === 'school_local') {
              const rawId = values.initialDirectorEmail || activeSessionUser.email || '';
              const resolvedId = resolveIdentifierToAuthEmail(rawId, '228').authEmail || rawId;
              const created = await registerLocalSchoolAccount(
                {
                  directorEmailOrPhone: resolvedId,
                  directorName: values.adminName,
                  password: values.initialDirectorPassword || '',
                  schoolData: {
                    schoolName: values.schoolName,
                    academicYear: values.academicYear,
                    endOfYearDate: values.endOfYearDate,
                    motto: values.motto,
                    phone: values.phone,
                    email: values.email,
                    address: values.address,
                    city: values.city,
                    registrationCode: values.registrationCode,
                    theme: values.theme,
                    showFacultativeOnBulletin: values.showFacultativeOnBulletin,
                    localServerUrl: values.localServerUrl,
                  },
                },
                values.localServerUrl || undefined
              );
              setServerMode('school_local');
              setLocalSessionState(created.user);
              const wsKey = `${created.school.id}:admin`;
              setActiveWorkspaceKey(wsKey);
              try {
                localStorage.setItem(`schoolaria_local_ws_${created.user.uid}`, wsKey);
              } catch {
                // Ignore storage error
              }
              setCreatingOwnSchool(false);
              setActiveTab('hub');
              return;
            }

            if (!user) {
              throw new Error(
                'Pour créer un établissement Cloud (Serveur Schoolaria), connectez-vous d’abord en mode Serveur Schoolaria.'
              );
            }
            setActiveServerMode('schoolaria');
            setServerMode('schoolaria');
            const createdId = await saveSchoolProfile(user.uid, values, true);
            const wsKey = `${createdId}:admin`;
            setActiveWorkspaceKey(wsKey);
            try {
              localStorage.setItem(`schoolaria_ws_${user.uid}`, wsKey);
            } catch {
              // Ignore storage error
            }
            setCreatingOwnSchool(false);
            setActiveTab('hub');
          }}
        />
      </div>
    );
  }

  if (school === null) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 relative">
        <FloatingAcademicBackdrop />
        <div className="relative z-10 max-w-lg w-full bg-white/95 border theme-border-soft rounded-2xl overflow-hidden shadow-xl">
          <div className="theme-surface-header p-6 flex items-center gap-3 border-b">
            <div className="w-11 h-11 rounded-xl theme-nav-active flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold">Aucun établissement rattaché</h1>
              <p className="text-xs theme-header-subtext break-all">
                {activeSessionUser.displayName ? `${activeSessionUser.displayName} · ` : ''}
                {formatAuthIdentifierForDisplay(activeSessionUser.email)}
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-7 space-y-4">
            <div className="p-4 rounded-xl theme-pill-soft border text-xs sm:text-sm leading-relaxed space-y-2">
              <p className="font-bold">Vous êtes parent d’élève ou membre du personnel ?</p>
              <p className="text-zinc-700 text-xs leading-relaxed">
                Demandez au secrétariat de votre établissement d’enregistrer exactement cet identifiant (
                <strong className="theme-text-ink">{formatAuthIdentifierForDisplay(activeSessionUser.email)}</strong>) sur la fiche de votre enfant ou dans{' '}
                <em>Rôles & Direction</em>, puis cliquez sur <strong>Actualiser mon accès</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setVerifiedVersion((v) => v + 1)}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl theme-btn-primary text-xs font-bold transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Actualiser mon accès
              </button>
              <button
                type="button"
                onClick={() => void handleUnifiedSignOut()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Changer de compte
              </button>
            </div>

            <div className="pt-4 border-t theme-border-soft flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs text-zinc-600">
                Vous êtes Directeur et créez une nouvelle école ?
              </span>
              <button
                type="button"
                onClick={() => setCreatingOwnSchool(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl theme-pill-soft border text-xs font-bold transition-colors shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Créer mon établissement scolaire
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isStaffBlockedByStudentLock =
    Boolean(activeWorkspace?.studentLocked) &&
    (activeWorkspace?.role === 'teacher' ||
      activeWorkspace?.role === 'censeur' ||
      activeWorkspace?.role === 'secretaire');

  if (isStaffBlockedByStudentLock) {
    const safeAlternatives = workspaces.filter(
      (w) =>
        !(
          w.studentLocked &&
          (w.role === 'teacher' || w.role === 'censeur' || w.role === 'secretaire')
        )
    );
    return (
      <div className="min-h-screen flex items-center justify-center p-6 relative">
        <FloatingAcademicBackdrop />
        <div className="relative z-10 max-w-lg w-full bg-white/95 border border-rose-200 rounded-2xl p-6 sm:p-8 shadow-xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-zinc-900">
                Accès Personnel bloqué dans cet établissement
              </h2>
              <p className="text-xs text-rose-700 font-medium">{school.schoolName}</p>
            </div>
          </div>
          <p className="text-sm text-zinc-600 leading-relaxed">
            Votre identifiant (<strong>{formatAuthIdentifierForDisplay(activeSessionUser.email)}</strong>) figure dans le registre des élèves de{' '}
            <strong>{school.schoolName}</strong>. Par sécurité académique, un compte élève ne peut jamais accéder à l’espace Enseignant de son propre établissement.
          </p>
          <p className="text-xs text-zinc-500">
            Si vous dirigez ou enseignez dans un autre établissement, vous pouvez basculer sur un autre espace ou créer votre propre école ci-dessous.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {safeAlternatives.map((alt) => (
              <button
                key={alt.key}
                type="button"
                onClick={() => handleSelectWorkspace(alt.key)}
                className="px-4 py-2 rounded-xl theme-btn-primary text-xs font-semibold"
              >
                Ouvrir {alt.school.schoolName} ({alt.role})
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCreatingOwnSchool(true)}
              className="px-4 py-2 rounded-xl theme-pill-soft border text-xs font-semibold"
            >
              + Créer mon établissement
            </button>
              <button
              type="button"
              onClick={() => void handleUnifiedSignOut()}
              className="px-4 py-2 rounded-xl border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold"
            >
              Changer de compte
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unreadMessagesCount = messages.filter(
    (m) => !m.read && m.senderEmail.trim().toLowerCase() !== cleanActorEmail
  ).length;
  const unreadNotifsCount = visibleNotifications.filter((n) => !n.read).length;

  const allNavItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }> = [
    { id: 'hub', label: 'Tableau de bord', icon: LayoutGrid },
    { id: 'inscription', label: 'Inscription', icon: UserPlus },
    {
      id: 'makelist',
      label:
        effectiveRole === 'teacher'
          ? 'Mes Classes & Notes'
          : effectiveRole === 'admin'
          ? 'Classes & Divisions'
          : effectiveRole === 'secretaire'
          ? 'Classes & Listes'
          : 'Classes & Notes',
      icon: ClipboardList,
    },
    { id: 'timetable', label: 'Emploi du temps', icon: CalendarDays },
    { id: 'bulletins', label: 'Bulletins & Suivi', icon: FileSpreadsheet },
    { id: 'stats', label: 'Suivi & Stats', icon: BarChart3 },
    { id: 'proclamation', label: 'Proclamation', icon: Trophy },
    {
      id: 'messages',
      label: 'Messagerie',
      icon: MessageSquare,
      badge: unreadMessagesCount,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifsCount,
    },
    {
      id: 'roles',
      label:
        effectiveRole === 'admin'
          ? 'Rôles & Direction'
          : effectiveRole === 'censeur'
          ? 'Secrétaire, Profs & Parents'
          : 'Profs & Parents',
      icon: Shield,
    },
    { id: 'archives', label: 'Archives', icon: Archive },
    { id: 'audit', label: 'Journaux & Sécurité', icon: ShieldCheck },
    { id: 'settings', label: 'Établissement', icon: Settings },
  ];

  const visibleNavItems = allNavItems.filter((item) => canAccessTab(effectiveRole, item.id));
  const currentRouteKey =
    effectiveRole + '_' + activeTab + (activeTab === 'classdetail' ? selectedClass : '');

  const renderSidebarBody = (scope: 'desktop' | 'mobile') => (
    <>
      <div className="space-y-1">
        <div className="px-3.5 py-3 mb-3 rounded-2xl theme-header-chip border space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-extrabold truncate">{school.schoolName}</p>
              <p className="text-[11px] theme-header-subtext truncate">
                {school.adminName} · {school.academicYear}
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-md theme-nav-active text-[10px] font-bold uppercase shrink-0">
              {ROLE_SHORT_LABELS[actualRole]}
            </span>
          </div>

          {school.city && (
            <p className="text-[10px] theme-header-subtext truncate">
              {school.city}
              {school.registrationCode ? ` · ${school.registrationCode}` : ''}
            </p>
          )}
          <p className="text-[10px] theme-header-subtext font-semibold truncate">
            {isLocalMode
              ? `Mode : Serveur Scolaire (${school.schoolName})`
              : 'Mode : Serveur Schoolaria (Cloud)'}
          </p>

          {workspaces.length > 1 && (
            <div className="pt-1.5 border-t border-current/15">
              <label className="text-[10px] font-semibold theme-header-subtext flex items-center gap-1 mb-1">
                <Building2 className="w-3 h-3 shrink-0" />
                Changer d'établissement / rôle
              </label>
              <select
                value={activeWorkspace?.key ?? ''}
                onChange={(e) => handleSelectWorkspace(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white border border-zinc-300 text-zinc-900 text-[11px] font-semibold outline-none theme-input"
              >
                {workspaces.map((ws) => {
                  const roleTag = ws.studentLocked
                    ? `${ROLE_SHORT_LABELS[ws.role]} (bloqué élève)`
                    : ROLE_SHORT_LABELS[ws.role];
                  return (
                    <option key={ws.key} value={ws.key}>
                      {ws.school.schoolName} · {roleTag}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setCreatingOwnSchool(true);
            }}
            className="w-full mt-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl theme-header-chip border text-[11px] font-semibold transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Créer mon établissement</span>
          </button>
        </div>

        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id || (activeTab === 'classdetail' && item.id === 'makelist');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`group relative w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl text-sm transition-colors whitespace-nowrap ${
                isActive ? 'font-bold text-[var(--theme-nav-active-fg)]' : 'font-medium theme-nav-inactive'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={`sidebar-active-pill-${scope}`}
                  transition={{ duration: 0.18, ease: [0.05, 0.7, 0.1, 1] }}
                  className="absolute inset-0 rounded-2xl bg-[var(--theme-nav-active-bg)] shadow-md"
                />
              )}
              <span className="relative z-10 flex items-center gap-3">
                <span className={`inline-flex transition-transform duration-150 ${isActive ? 'scale-105' : ''}`}>
                  <Icon className="w-4 h-4 shrink-0" />
                </span>
                <span>{item.label}</span>
              </span>
              {item.badge ? (
                <span
                  className={`relative z-10 px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono-nums ${
                    isActive ? 'theme-btn-primary' : 'theme-header-chip border'
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="pt-4 mt-4 border-t border-current/15 space-y-2.5">
        {canChangeSchoolThemeForRole(effectiveRole) && (
          <div className="px-3 py-2.5 rounded-2xl theme-header-chip border space-y-1.5">
            <p className="text-[10px] font-semibold theme-header-subtext">
              Uniforme de l’école
            </p>
            <UniformThemePicker
              variant="header"
              value={activeSchoolTheme}
              disabled={savingTheme}
              onChange={(nextTheme) => void handleQuickThemeChange(nextTheme)}
            />
          </div>
        )}
        {!isCompiledShell() && <PWAInstallButton variant="sidebar" />}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setTutorialFirstVisit(false);
            setTutorialOpen(true);
          }}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-semibold theme-nav-inactive hover:bg-white/10 transition-colors"
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span>Aide & Tutoriel</span>
        </button>
        <button
          type="button"
          onClick={() => void handleUnifiedSignOut()}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-semibold theme-nav-inactive hover:bg-rose-500/20 transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="truncate">
            Déconnexion ({activeSessionUser.displayName || formatAuthIdentifierForDisplay(activeSessionUser.email).split('@')[0]})
          </span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen theme-text-ink flex flex-col relative overflow-x-clip">
      <OfflineIndicator />
      <FloatingAcademicBackdrop motif={activeMotif} />

      {/* Top Bar — Dynamic School Uniform Theme */}
      <header className="no-print sticky top-0 z-30 theme-surface-header border-b shadow-md px-3 sm:px-6 h-16 flex items-center justify-between gap-3 max-w-full">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-full theme-header-chip border shrink-0"
            aria-label="Menu"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={mobileMenuOpen ? 'close' : 'open'}
                initial={{ rotate: -45, opacity: 0, scale: 0.8 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 45, opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.14 }}
                className="inline-flex"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </motion.span>
            </AnimatePresence>
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => handleNavigate('hub')}
            className="group flex items-center gap-2 sm:gap-2.5 whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl group-hover:rounded-2xl theme-nav-active flex items-center justify-center shadow-xs transition-all duration-200 group-hover:-rotate-6 shrink-0">
              <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
            <span className="text-sm sm:text-base font-extrabold tracking-tight">
              School<span className="theme-header-subtext">aria</span>
            </span>
          </motion.button>

          {workspaces.length > 1 ? (
            <div className="flex items-center gap-1.5 min-w-0 max-w-[165px] sm:max-w-[250px]">
              <Building2 className="w-3.5 h-3.5 shrink-0 hidden sm:block theme-header-subtext" />
              <select
                aria-label="Basculer d'établissement ou de rôle"
                value={activeWorkspace?.key ?? ''}
                onChange={(e) => handleSelectWorkspace(e.target.value)}
                className="w-full min-w-0 truncate px-2.5 py-1.5 rounded-full bg-white/95 border border-zinc-300 text-zinc-900 text-[11px] font-bold outline-none shadow-xs"
              >
                {workspaces.map((ws) => {
                  const roleTag = ws.studentLocked
                    ? `${ROLE_SHORT_LABELS[ws.role]} (bloqué)`
                    : ROLE_SHORT_LABELS[ws.role];
                  return (
                    <option key={ws.key} value={ws.key}>
                      {ws.school.schoolName} · {roleTag}
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full theme-header-chip border text-xs font-semibold max-w-[260px] truncate">
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{school.schoolName}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isCompiledShell() && (
            <div className="hidden sm:block lg:hidden">
              <PWAInstallButton variant="header" />
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setTutorialFirstVisit(false);
              setTutorialOpen(true);
            }}
            aria-label="Ouvrir le guide rapide"
            title="Aide et tutoriel par rôle"
            className={`h-10 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-bold transition-colors border whitespace-nowrap shrink-0 ${
              tutorialOpen ? 'theme-nav-active shadow-md' : 'theme-header-chip'
            }`}
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Aide</span>
          </button>
          <button
            type="button"
            onClick={() => setNotifPanelOpen((v) => !v)}
            aria-expanded={notifPanelOpen}
            aria-label="Notifications rapides"
            title="Notifications"
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors border ${
              notifPanelOpen
                ? 'theme-nav-active shadow-md'
                : 'theme-header-chip'
            }`}
          >
            <Bell className="w-4 h-4" />
            {unreadNotifsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold font-mono-nums flex items-center justify-center shadow-xs">
                {unreadNotifsCount > 99 ? '99+' : unreadNotifsCount}
              </span>
            )}
          </button>
          <GoogleAppsLauncher
            items={visibleNavItems}
            activeTab={activeTab}
            onSelect={handleNavigate}
          />
          {canManageStudents(effectiveRole) && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => handleNavigate('inscription')}
              className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-full theme-nav-active text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <span className="sm:hidden">+ Élève</span>
              <span className="hidden sm:inline">+ Inscrire un élève</span>
            </motion.button>
          )}
        </div>

        <ExpressiveNavSweep routeKey={currentRouteKey} />
      </header>

      {notifPanelOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              onClick={() => setNotifPanelOpen(false)}
              className="fixed inset-0 z-40 bg-black/25 sm:bg-transparent"
              aria-hidden="true"
            />
            <div className="fixed top-[4.25rem] left-3 right-3 sm:left-auto sm:right-6 sm:w-[380px] max-h-[78dvh] flex flex-col rounded-3xl bg-white border theme-border-soft shadow-2xl z-50 text-zinc-900 overflow-hidden">
              <div className="px-4 py-3 border-b theme-border-soft flex items-center justify-between gap-2 theme-pill-soft">
                <div>
                  <p className="text-xs font-extrabold theme-text-ink">Notifications</p>
                  <p className="text-[11px] theme-text-accent">
                    {unreadNotifsCount > 0
                      ? `${unreadNotifsCount} non lue${unreadNotifsCount > 1 ? 's' : ''}`
                      : 'Tout est à jour'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {unreadNotifsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const unread = visibleNotifications.filter((n) => !n.read);
                        const localIds = unread.filter((n) => n.id.startsWith('local_tt_')).map((n) => n.id);
                        const remoteIds = unread.filter((n) => !n.id.startsWith('local_tt_')).map((n) => n.id);
                        if (localIds.length > 0 && school) {
                          for (const id of localIds) {
                            updateLocalTimetableNotificationState(school.id, cleanActorEmail, { type: 'markRead', id });
                          }
                          setLocalTimetableNotifs((prev) =>
                            prev.map((n) => (localIds.includes(n.id) ? { ...n, read: true } : n))
                          );
                        }
                        if (remoteIds.length > 0) {
                          void markAllNotificationsRead(remoteIds);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg theme-btn-primary text-[11px] font-bold"
                    >
                      Tout lu
                    </button>
                  )}
                  {visibleNotifications.some((n) => n.read) && (
                    <button
                      type="button"
                      onClick={() => {
                        const readList = visibleNotifications.filter((n) => n.read);
                        const localReadIds = readList
                          .filter((n) => n.id.startsWith('local_tt_'))
                          .map((n) => n.id);
                        const remoteReadList = readList.filter((n) => !n.id.startsWith('local_tt_'));
                        if (localReadIds.length > 0 && school) {
                          for (const id of localReadIds) {
                            updateLocalTimetableNotificationState(school.id, cleanActorEmail, { type: 'dismiss', id });
                          }
                          setLocalTimetableNotifs((prev) =>
                            prev.filter((n) => !localReadIds.includes(n.id))
                          );
                        }
                        if (remoteReadList.length > 0) {
                          void cleanupNotificationsBulk(remoteReadList, actorEmail, effectiveRole);
                        }
                      }}
                      className="px-2 py-1 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-bold text-zinc-700"
                    >
                      Nettoyer lues
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifPanelOpen(false)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100"
                    aria-label="Fermer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="overflow-y-auto divide-y divide-zinc-100 flex-1">
                {visibleNotifications.length === 0 ? (
                  <p className="p-6 text-center text-xs text-zinc-500">Aucune notification pour le moment.</p>
                ) : (
                  [...visibleNotifications]
                    .sort((a, b) => b.id.localeCompare(a.id))
                    .slice(0, 6)
                    .map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 flex items-start gap-2.5 text-xs ${!n.read ? 'bg-zinc-50/80' : ''}`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            n.type === 'grade'
                              ? 'bg-emerald-100 text-emerald-700'
                              : n.type === 'absence'
                              ? 'bg-amber-100 text-amber-700'
                              : n.type === 'timetable'
                              ? 'bg-sky-100 text-sky-700'
                              : 'theme-pill-soft border'
                          }`}
                        >
                          {n.type === 'grade' ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : n.type === 'absence' ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : n.type === 'timetable' ? (
                            <BellRing className="w-4 h-4" />
                          ) : (
                            <Megaphone className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-bold text-zinc-900 break-words">{n.title}</p>
                            <div className="flex items-center gap-1 shrink-0">
                              {!n.read && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (n.id.startsWith('local_tt_') && school) {
                                      updateLocalTimetableNotificationState(school.id, cleanActorEmail, {
                                        type: 'markRead',
                                        id: n.id,
                                      });
                                      setLocalTimetableNotifs((prev) =>
                                        prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
                                      );
                                      return;
                                    }
                                    void markNotificationRead(n.id);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-zinc-900 text-white text-[10px] font-bold"
                                >
                                  <Check className="w-3 h-3" />
                                  Vu
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (n.id.startsWith('local_tt_') && school) {
                                    updateLocalTimetableNotificationState(school.id, cleanActorEmail, {
                                      type: 'dismiss',
                                      id: n.id,
                                    });
                                    setLocalTimetableNotifs((prev) => prev.filter((item) => item.id !== n.id));
                                    return;
                                  }
                                  void dismissOrDeleteNotification(n, actorEmail, effectiveRole);
                                }}
                                title="Supprimer"
                                className="p-1 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-[11px] text-zinc-600 mt-0.5 line-clamp-2 break-words">
                            {n.message}
                          </p>
                        </div>
                      </div>
                    ))
                )}
              </div>

              <div className="p-2.5 border-t theme-border-soft bg-zinc-50/70">
                <button
                  type="button"
                  onClick={() => {
                    setNotifPanelOpen(false);
                    handleNavigate('notifications');
                  }}
                  className="w-full py-2 rounded-xl theme-btn-primary text-xs font-bold transition-colors"
                >
                  Ouvrir le centre de notifications ({visibleNotifications.length})
                </button>
              </div>
            </div>
          </>,
          document.body
        )}

      <div className="flex-1 flex max-w-[1440px] w-full mx-auto relative z-10">
        {/* Desktop Sidebar — Dynamic School Uniform Theme */}
        <aside className="no-print hidden lg:flex w-64 shrink-0 border-r theme-surface-header p-4 flex-col justify-between">
          {renderSidebarBody('desktop')}
        </aside>

        {/* Expressive Animated Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setMobileMenuOpen(false)}
                className="no-print lg:hidden fixed inset-0 top-16 z-30 bg-black/55"
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                className="no-print lg:hidden fixed inset-y-16 bottom-0 left-0 z-40 w-72 overflow-y-auto border-r theme-surface-header p-4 flex flex-col justify-between shadow-2xl"
              >
                {renderSidebarBody('mobile')}
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        {/* Main Content Viewport with Google Shared-Axis Spatial Transitions */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0 overflow-x-clip">
          {activeTransitionAlert && (
            <div className="no-print mb-5 p-4 rounded-2xl theme-pill-soft border-2 theme-border-soft shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl theme-nav-active flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-extrabold theme-text-ink">
                    {activeTransitionAlert.title}
                  </p>
                  <p className="text-xs text-zinc-700 mt-0.5">{activeTransitionAlert.detail}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeTransitionAlert.classe && canAccessTab(effectiveRole, 'classdetail') && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetCls = activeTransitionAlert.classe!;
                      setActiveTransitionAlert(null);
                      handleOpenClass(targetCls);
                    }}
                    className="px-3 py-1.5 rounded-xl theme-btn-primary text-xs font-bold"
                  >
                    Ouvrir {activeTransitionAlert.classe}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTransitionAlert(null);
                    handleNavigate('timetable');
                  }}
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700"
                >
                  Voir l’emploi du temps
                </button>
                <button
                  type="button"
                  onClick={handleToggleSoundMuted}
                  title={soundMuted ? 'Activer le son' : 'Couper le son'}
                  className="p-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700"
                >
                  {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTransitionAlert(null)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-zinc-500 hover:bg-zinc-100"
                >
                  Fermer
                </button>
              </div>
            </div>
          )}

          {dbError && (
            <div className="no-print mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {dbError}
            </div>
          )}

          {yearSuccessBanner && (
            <div className="no-print mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-3">
              <span>{yearSuccessBanner}</span>
              <button
                type="button"
                onClick={() => setYearSuccessBanner(null)}
                className="text-emerald-700 font-bold hover:underline shrink-0"
              >
                Fermer
              </button>
            </div>
          )}

          {endOfYearAlert && (
            <div className="no-print mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CalendarClock className="w-5 h-5 text-amber-700 shrink-0" />
                <div>
                  <p className="font-bold">
                    {endOfYearAlert.diffDays <= 0
                      ? `Date de fin d'année scolaire atteinte (${endOfYearAlert.dateStr})`
                      : `Fin d'année scolaire proche : ${endOfYearAlert.dateStr} (J-${endOfYearAlert.diffDays})`}
                  </p>
                  <p className="text-amber-800 mt-0.5">
                    Archivez l'année {school.academicYear} et lancez la promotion automatique par classe.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setYearModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold whitespace-nowrap shrink-0"
              >
                Passer à une nouvelle année
              </button>
            </div>
          )}

          <SpatialViewStage routeKey={currentRouteKey} direction={navDirection}>
            <Suspense fallback={<ViewLoadingFallback />}>
              {activeTab === 'hub' && (
                <PersonalizedDashboard
                  effectiveRole={effectiveRole}
                  actorEmail={actorEmail}
                  activeMembership={activeMembership}
                  school={school}
                  classrooms={uiClassrooms}
                  students={uiStudents}
                  subjects={subjects}
                  grades={grades}
                  remarks={remarks}
                  attendanceEvents={attendanceEvents}
                  timetableSlots={timetableSlots}
                  messages={messages}
                  notifications={visibleNotifications}
                  memberships={memberships}
                  onNavigate={handleNavigate}
                  onOpenClass={handleOpenClass}
                  onOpenBulletin={handleOpenBulletin}
                  onSeedDemo={() =>
                    seedDemoSchoolData(
                      ownerUid,
                      school.id,
                      subjects,
                      actorEmail,
                      school.adminName
                    )
                  }
                  />
              )}

              {activeTab === 'inscription' && canAccessTab(effectiveRole, 'inscription') && canManageStudents(effectiveRole) && (
                <InscriptionView
                  uid={ownerUid}
                  schoolId={school.id}
                  classrooms={uiClassrooms}
                  students={uiStudents}
                  onBack={() => handleNavigate('hub')}
                  onSelectClass={handleOpenClass}
                />
              )}

              {activeTab === 'makelist' && canAccessTab(effectiveRole, 'makelist') && (
                <MakeListView
                  uid={ownerUid}
                  schoolId={school.id}
                  canManageClasses={canManageClasses(effectiveRole)}
                  canOpenClassDetail={canAccessTab(effectiveRole, 'classdetail')}
                  classrooms={effectiveRole === 'teacher' ? scopedClassrooms : uiClassrooms}
                  students={scopedStudents}
                  subjects={subjects}
                  grades={grades}
                  memberships={memberships}
                  schoolMemberEmails={school.memberEmails ?? []}
                  onBack={() => handleNavigate('hub')}
                  onSelectClass={handleOpenClass}
                />
              )}

              {activeTab === 'classdetail' && canAccessTab(effectiveRole, 'classdetail') && (
                <ClassRosterView
                  ownerUid={ownerUid}
                  actorEmail={actorEmail}
                  actorName={actorName}
                  actorRole={effectiveRole}
                  canManageSchool={canManageSubjects(effectiveRole)}
                  canManageClasses={canManageClasses(effectiveRole)}
                  canEditGrades={canEditGrades(effectiveRole)}
                  school={school}
                  classe={selectedClass}
                  classroom={uiClassrooms.find((c) => c.name === selectedClass)}
                  classrooms={uiClassrooms}
                  students={effectiveRole === 'teacher' ? scopedStudents : uiStudents}
                  subjects={subjects}
                  grades={grades}
                  memberships={memberships}
                  attendanceEvents={attendanceEvents}
                  periodLocks={periodLocks}
                  onBack={() => handleNavigate('makelist')}
                  onOpenBulletin={handleOpenBulletin}
                />
              )}

              {activeTab === 'timetable' && canAccessTab(effectiveRole, 'timetable') && (
                <TimetableView
                  ownerUid={ownerUid}
                  actorEmail={actorEmail}
                  actorName={actorName}
                  actorRole={effectiveRole}
                  canEditTimetable={canEditTimetable}
                  school={school}
                  classrooms={uiClassrooms}
                  students={scopedStudents}
                  subjects={subjects}
                  memberships={memberships}
                  slots={timetableSlots}
                  soundMuted={soundMuted}
                  isOnline={isOnline}
                  offlineSavedAtIso={offlineSavedAtIso}
                  onToggleSoundMuted={handleToggleSoundMuted}
                  onTestTransitionAlert={() => {
                    const nextUpcoming = findUpcomingTeacherTransition(
                      timetableSlots,
                      cleanActorEmail,
                      new Date(),
                      60 * 12
                    );
                    triggerClassTransitionAlert(nextUpcoming, true);
                  }}
                />
              )}

              {activeTab === 'bulletins' && canAccessTab(effectiveRole, 'bulletins') && (
                <BulletinView
                  ownerUid={ownerUid}
                  actorEmail={actorEmail}
                  actorName={actorName}
                  actorRole={effectiveRole}
                  readOnly={!canEditBulletinsForRole(effectiveRole)}
                  allowBatchPrint={canBatchPrintBulletinsForRole(effectiveRole)}
                  school={school}
                  classrooms={uiClassrooms}
                  students={scopedStudents}
                  subjects={subjects}
                  grades={grades}
                  remarks={remarks}
                  attendanceEvents={attendanceEvents}
                  periodLocks={periodLocks}
                  initialStudentId={bulletinTarget.studentId}
                  initialTrimester={bulletinTarget.trimester}
                />
              )}

              {activeTab === 'stats' && canAccessTab(effectiveRole, 'stats') && (
                <StatisticsView
                  school={school}
                  classrooms={uiClassrooms}
                  students={uiStudents}
                  subjects={subjects}
                  grades={grades}
                  onSelectClass={handleOpenClass}
                  onOpenProclamation={
                    canAccessTab(effectiveRole, 'proclamation') ? handleOpenProclamation : undefined
                  }
                />
              )}

              {activeTab === 'proclamation' && canAccessTab(effectiveRole, 'proclamation') && (
                <ProclamationView
                  ownerUid={ownerUid}
                  actorEmail={actorEmail}
                  actorName={actorName}
                  actorRole={effectiveRole}
                  school={school}
                  classrooms={uiClassrooms}
                  students={uiStudents}
                  subjects={subjects}
                  grades={grades}
                  remarks={remarks}
                  attendanceEvents={attendanceEvents}
                  periodLocks={periodLocks}
                  initialClass={proclamationTarget.classe}
                  initialTrimester={proclamationTarget.trimester}
                />
              )}

              {activeTab === 'messages' && canAccessTab(effectiveRole, 'messages') && (
                <MessagingView
                  ownerUid={ownerUid}
                  actorUid={activeSessionUser.uid}
                  actorEmail={actorEmail}
                  actorName={actorName}
                  actualRole={actualRole}
                  effectiveRole={effectiveRole}
                  heldRoles={heldSchoolRoles}
                  school={school}
                  students={scopedStudents}
                  memberships={memberships}
                  messages={messages}
                />
              )}

              {activeTab === 'notifications' && canAccessTab(effectiveRole, 'notifications') && (
                <NotificationsCenterView
                  ownerUid={ownerUid}
                  actorEmail={actorEmail}
                  actorName={actorName}
                  effectiveRole={effectiveRole}
                  heldRoles={heldSchoolRoles}
                  school={school}
                  classrooms={uiClassrooms}
                  students={scopedStudents}
                  memberships={memberships}
                  notifications={visibleNotifications}
                />
              )}

              {activeTab === 'roles' && canAccessTab(effectiveRole, 'roles') && (
                <RoleManagementView
                  uid={ownerUid}
                  schoolId={school.id}
                  canAssignLeadership={canManageLeadershipForRole(effectiveRole)}
                  canAssignSecretaire={canManageSecretaireForRole(effectiveRole)}
                  classrooms={uiClassrooms}
                  students={uiStudents}
                  subjects={subjects}
                  memberships={memberships}
                  schoolMemberEmails={school.memberEmails ?? []}
                />
              )}

              {activeTab === 'archives' && canAccessTab(effectiveRole, 'archives') && (
                <ArchivesView
                  schoolName={school.schoolName}
                  archives={archives}
                  onBack={() => handleNavigate('hub')}
                />
              )}

              {activeTab === 'audit' && canAccessTab(effectiveRole, 'audit') && (
                <AuditLogsView school={school} auditLogs={auditLogs} />
              )}

              {activeTab === 'settings' && canAccessTab(effectiveRole, 'settings') && (
                <SchoolSetupForm
                  key={`${school.id}_${school.theme || 'violet'}_${serverMode}`}
                  isEdit
                  isOwner={canManageYearLifecycleForRole(effectiveRole) && school.ownerId === activeSessionUser.uid}
                  effectiveRole={effectiveRole}
                  ownerUid={ownerUid}
                  defaultAdminName={school.adminName}
                  defaultDirectorEmail={actorEmail}
                  schoolSnapshot={school}
                  initialValues={{
                    schoolName: school.schoolName,
                    adminName: school.adminName,
                    academicYear: school.academicYear,
                    endOfYearDate: school.endOfYearDate ?? '',
                    motto: school.motto,
                    phone: school.phone,
                    email: school.email,
                    address: school.address,
                    city: school.city,
                    registrationCode: school.registrationCode,
                    theme: activeSchoolTheme,
                    showFacultativeOnBulletin: school.showFacultativeOnBulletin ?? true,
                    serverMode: school.serverMode,
                    localServerLabel: school.localServerLabel,
                    localServerUrl: school.localServerUrl,
                  }}
                  onExportBackup={handleExportLocalBackup}
                  onOpenYearTransition={() => setYearModalOpen(true)}
                  onOpenArchives={() => handleNavigate('archives')}
                  onLocalModeActivated={() => handleSwitchRuntimeMode()}
                  onDeleteSchool={async () => {
                    if (school.ownerId !== activeSessionUser.uid) {
                      throw new Error('Seul le Proviseur propriétaire peut supprimer cet établissement.');
                    }
                    await deleteSchoolCascade(ownerUid, school.id, school.schoolName);
                    setActiveWorkspaceKey(null);
                    setActiveTab('hub');
                  }}
                  onCancel={() => handleNavigate('hub')}
                  onSubmit={async (values) => {
                    await saveSchoolProfile(ownerUid, values, false, school.id);
                    if (values.theme) {
                      savePreviewTheme(values.theme);
                      applySchoolThemeToDocument(values.theme);
                    }
                    handleNavigate('hub');
                  }}
                />
              )}
            </Suspense>
          </SpatialViewStage>
        </main>
      </div>

      {canManageYearLifecycleForRole(effectiveRole) && yearModalOpen && (
        <Suspense fallback={null}>
          <AcademicYearModal
            open={yearModalOpen}
            uid={ownerUid}
            actorEmail={actorEmail}
            actorName={actorName}
            school={school}
            classrooms={uiClassrooms}
            students={uiStudents}
            subjects={subjects}
            grades={grades}
            onClose={() => setYearModalOpen(false)}
            onSuccess={(summaryText) => {
              clearTimetableOfflineSnapshotForSchool(activeSessionUser.uid, school.id);
              if (cleanActorEmail) {
                updateLocalTimetableNotificationState(school.id, cleanActorEmail, {
                  type: 'clearSchool',
                });
              }
              setTimetableSlots([]);
              setLocalTimetableNotifs([]);
              setOfflineSavedAtIso(null);
              setYearModalOpen(false);
              setYearSuccessBanner(summaryText);
              handleNavigate('archives');
            }}
          />
        </Suspense>
      )}

      {tutorialOpen && (
        <Suspense fallback={null}>
          <TutorialModal
            open={tutorialOpen}
            effectiveRole={effectiveRole}
            schoolName={school.schoolName}
            userKey={`${activeSessionUser.uid}_${school.id}`}
            onClose={() => setTutorialOpen(false)}
            onNavigate={handleNavigate}
            isFirstVisitPrompt={tutorialFirstVisit}
            onDismissAutoOpen={() => {
              try {
                localStorage.setItem(`schoolaria_tut_seen_${activeSessionUser.uid}`, '1');
              } catch {
                // Ignore storage error
              }
              setTutorialFirstVisit(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  const desktopAuthNonce = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (hashParams.get('desktopAuth') === '1') {
      return hashParams.get('nonce') || '';
    }
    const queryParams = new URLSearchParams(window.location.search);
    if (queryParams.get('desktopAuth') === '1') {
      return queryParams.get('nonce') || '';
    }
    return null;
  }, []);

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        {desktopAuthNonce ? (
          <div className="relative min-h-screen">
            <FloatingAcademicBackdrop />
            <DesktopBrowserAuthBridge nonce={desktopAuthNonce} />
          </div>
        ) : (
          <AppShell />
        )}
      </MotionConfig>
    </ErrorBoundary>
  );
}
