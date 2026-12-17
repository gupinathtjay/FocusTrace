import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  Network,
  RefreshCw,
  Shield,
  User,
  X,
} from 'lucide-react';
import { InterventionModal } from './components/intervention/InterventionModal';
import { MobileNav } from './components/layout/MobileNav';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { SectionSkeleton } from './components/common/States';
import {
  AOStarPlannerPage,
  AStarOptimizerPage,
  DisciplineScorePage,
  ProductivityAssistantPage,
  ReportsAnalyticsPage,
} from './pages/AIAndAnalyticsPages';
import {
  ActivityMonitoringPage,
  ApplicationUsagePage,
  DailyRoutinePage,
  WebsiteUsagePage,
} from './pages/ActivityAndUsagePages';
import {
  AdminPanelPage,
  ConnectedDevicesPage,
  NotificationsInterventionsPage,
  SettingsPage,
} from './pages/ControlAndAdminPages';
import { DashboardPage } from './pages/DashboardPage';
import { InterventionAnalyticsPage } from './pages/InterventionAnalyticsPage';
import { StudyPlannerPage, TaskManagerPage } from './pages/TasksAndPlannerPages';
import {
  apiRequest,
  flushOfflineMutations,
  getPendingOfflineQueueCount,
  setAuthToken,
} from './services/api';
import {
  applyEmailActionOobCode,
  completeResetPasswordWithCode,
  firebaseAuth,
  logFirebaseAuthDiagnostics,
  reloadFirebaseVerificationStatus,
  resolveGoogleRedirectSignIn,
  sendFirebasePasswordReset,
  sendFirebaseVerificationEmail,
  signInWithEmailPassword,
  signInWithGoogleRedirectFallback,
  signInWithGoogleSmart,
  signOutFirebase,
  signUpWithEmailPassword,
  verifyResetPasswordCode,
} from './services/firebase';
import {
  deleteTaskFromFirestore,
  subscribeToVerifiedUserTasks,
  syncScheduleSnapshotToFirestore,
  syncTaskToFirestore,
  syncUserProfileToFirestore,
  syncUserSettingsToFirestore,
} from './services/firestoreSync';
import {
  classifyGoogleSignInFailure,
  validateStrongPassword,
  type AuthUiFeedback,
} from './utils/authHelpers';
import { computeSessionElapsedSec, computeSessionRemainingSec } from './utils/taskScheduling';
import {
  connectFocusTraceSocket,
  disconnectFocusTraceSocket,
  emitNavigationContext,
} from './services/socket';
import type {
  AOStarResultPayload,
  AStarResultPayload,
  ApplicationItem,
  DailyRoutineItem,
  DeviceRecord,
  DisciplineResult,
  FocusSessionItem,
  FocusTraceUser,
  InterventionPayload,
  NavSection,
  TaskItem,
  TaskMetrics,
  UserInterventionSettings,
  UserSettings,
  WebsiteCategorySlug,
  WebsiteDashboardPayload,
  WebsiteLimitItem,
} from './types/focustrace';

export default function App() {
  const [user, setUser] = useState<FocusTraceUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signInPending, setSignInPending] = useState<
    'google' | 'redirect' | 'email' | 'preview' | 'verify_check' | 'verify_resend' | null
  >(null);
  const [authFeedback, setAuthFeedback] = useState<AuthUiFeedback | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [unverifiedFirebaseUser, setUnverifiedFirebaseUser] = useState<FirebaseUser | null>(null);
  const [verifyResendCooldown, setVerifyResendCooldown] = useState(0);
  const [resetOobCode, setResetOobCode] = useState<string | null>(null);
  const [resetAccountEmail, setResetAccountEmail] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [syncStatus, setSyncStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [syncLatencyMs, setSyncLatencyMs] = useState<number | null>(null);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);

  // Core domain state
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [serverDateKey, setServerDateKey] = useState<string | null>(null);
  const [focusPreselectTaskId, setFocusPreselectTaskId] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<TaskMetrics | null>(null);
  const [discipline, setDiscipline] = useState<DisciplineResult | null>(null);
  const [disciplineWeeklyAvg, setDisciplineWeeklyAvg] = useState(0);
  const [disciplineMonthlyAvg, setDisciplineMonthlyAvg] = useState(0);
  const [disciplineHistory, setDisciplineHistory] = useState<Array<{ dateKey: string; disciplineScore: number }>>([]);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [websites, setWebsites] = useState<
    Array<{ domain: string; categorySlug: string; totalSec: number; visits: number; isDistracting: boolean }>
  >([]);
  const [websiteDashboard, setWebsiteDashboard] = useState<WebsiteDashboardPayload | null>(null);
  const [websiteRange, setWebsiteRange] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('daily');
  const [customWebStart, setCustomWebStart] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [customWebEnd, setCustomWebEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [activityLogs, setActivityLogs] = useState<
    Array<{
      id: string;
      sourceType: string;
      appOrDomain: string;
      categorySlug: string;
      durationSec: number;
      launchCount: number;
      sourceOrigin: string;
      startedAt: string;
      device?: { name: string; deviceType: string } | null;
    }>
  >([]);
  const [activitySummary, setActivitySummary] = useState<{
    totalMinutes: number;
    productiveMinutes: number;
    distractionMinutes: number;
    communicationMinutes: number;
    utilityMinutes: number;
    hasDemoRecords: boolean;
  } | null>(null);
  const [dailySeries, setDailySeries] = useState<
    Array<{ dateKey: string; productiveMin: number; distractionMin: number; totalMin: number }>
  >([]);
  const [routines, setRoutines] = useState<DailyRoutineItem[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [latestAstar, setLatestAstar] = useState<AStarResultPayload | null>(null);
  const [latestAostar, setLatestAostar] = useState<AOStarResultPayload | null>(null);
  const [focusSessions, setFocusSessions] = useState<FocusSessionItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Intervention overlay & focus timer
  const [activeIntervention, setActiveIntervention] = useState<InterventionPayload | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [analyticsRefreshSignal, setAnalyticsRefreshSignal] = useState(0);

  const webDeviceIdRef = useRef<string | undefined>(undefined);
  const isPreviewSessionRef = useRef(false);
  const syncedFirebaseUidRef = useRef<string | null>(null);
  const sessionSyncInFlightRef = useRef<Promise<void> | null>(null);
  const loadInFlightRef = useRef<Promise<void> | null>(null);
  const socketRefreshTimerRef = useRef<number | null>(null);

  const fetchWebsitesDashboard = useCallback(
    async (
      nextRange: 'daily' | 'weekly' | 'monthly' | 'custom' = websiteRange,
      start = customWebStart,
      end = customWebEnd
    ) => {
      const qs =
        nextRange === 'custom'
          ? `range=custom&start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`
          : `range=${nextRange}`;
      const res = await apiRequest<{
        websites: typeof websites;
        dashboard?: WebsiteDashboardPayload;
      }>(`/api/websites?${qs}`);
      setWebsites(res.websites);
      if (res.dashboard) setWebsiteDashboard(res.dashboard);
    },
    [websiteRange, customWebStart, customWebEnd]
  );

  const loadWorkspaceData = useCallback(async () => {
    if (loadInFlightRef.current) {
      return loadInFlightRef.current;
    }
    const run = (async () => {
      setLoadingWorkspace(true);
      try {
        const webQs =
          websiteRange === 'custom'
            ? `range=custom&start=${encodeURIComponent(customWebStart)}&end=${encodeURIComponent(customWebEnd)}`
            : `range=${websiteRange}`;
        const [
          tasksRes,
          discRes,
          appsRes,
          sitesRes,
          actRes,
          routRes,
          devRes,
          astarRes,
          aostarRes,
          focusRes,
          notifRes,
        ] = await Promise.all([
          apiRequest<{ tasks: TaskItem[]; metrics: TaskMetrics; dateKey?: string }>('/api/tasks'),
          apiRequest<{
            today: DisciplineResult;
            weeklyAverage: number;
            monthlyAverage: number;
            history: Array<{ dateKey: string; disciplineScore: number }>;
          }>('/api/discipline'),
          apiRequest<{ applications: ApplicationItem[] }>('/api/applications'),
          apiRequest<{ websites: typeof websites; dashboard?: WebsiteDashboardPayload }>(`/api/websites?${webQs}`),
          apiRequest<{
            logs: typeof activityLogs;
            summary: typeof activitySummary;
            dailySeries: typeof dailySeries;
          }>('/api/activity?days=7'),
          apiRequest<{ routines: DailyRoutineItem[] }>('/api/routines'),
          apiRequest<{ devices: DeviceRecord[] }>('/api/devices'),
          apiRequest<{ latest: AStarResultPayload | null }>('/api/astar/latest'),
          apiRequest<{ latest: AOStarResultPayload | null }>('/api/aostar/latest'),
          apiRequest<{ sessions: FocusSessionItem[] }>('/api/focus-sessions'),
          apiRequest<{ notifications: Array<{ read: boolean }> }>('/api/notifications'),
        ]);

        setTasks(tasksRes.tasks);
        setMetrics(tasksRes.metrics);
        if (tasksRes.dateKey) setServerDateKey(tasksRes.dateKey);
        setDiscipline(discRes.today);
        setDisciplineWeeklyAvg(discRes.weeklyAverage);
        setDisciplineMonthlyAvg(discRes.monthlyAverage);
        setDisciplineHistory(discRes.history);
        setApplications(appsRes.applications);
        setWebsites(sitesRes.websites);
        if (sitesRes.dashboard) setWebsiteDashboard(sitesRes.dashboard);
        setActivityLogs(actRes.logs);
        setActivitySummary(actRes.summary);
        setDailySeries(actRes.dailySeries);
        setRoutines(routRes.routines);
        setDevices(devRes.devices);
        setLatestAstar(astarRes.latest);
        setLatestAostar(aostarRes.latest);
        setFocusSessions(focusRes.sessions);
        setUnreadNotifications(notifRes.notifications.filter((n) => !n.read).length);
        setAnalyticsRefreshSignal((n) => n + 1);
      } finally {
        setLoadingWorkspace(false);
        loadInFlightRef.current = null;
      }
    })();
    loadInFlightRef.current = run;
    return run;
  }, [websiteRange, customWebStart, customWebEnd]);

  const scheduleSocketRefresh = useCallback(() => {
    if (socketRefreshTimerRef.current !== null) {
      window.clearTimeout(socketRefreshTimerRef.current);
    }
    socketRefreshTimerRef.current = window.setTimeout(() => {
      socketRefreshTimerRef.current = null;
      loadWorkspaceData().catch(() => {});
    }, 300);
  }, [loadWorkspaceData]);

  const establishSocketAndWorkspace = useCallback(
    async (token: string, authedUser: FocusTraceUser) => {
      setAuthToken(token);
      setUser(authedUser);

      // Register or update current web browser endpoint
      let devId = webDeviceIdRef.current;
      try {
        const reg = await apiRequest<{ device: DeviceRecord }>('/api/devices/register', {
          method: 'POST',
          body: {
            name: 'Web Productivity Console',
            deviceType: 'WEB',
            os: navigator.platform || 'Web Browser',
            browserOrVersion: navigator.userAgent.slice(0, 60),
          },
        });
        devId = reg.device.id;
        webDeviceIdRef.current = devId;
      } catch {
        // Ignore if registration delayed
      }

      connectFocusTraceSocket(
        token,
        devId,
        (status, latency) => {
          setSyncStatus(status);
          if (latency !== undefined) setSyncLatencyMs(latency);
        },
        (eventName, payload) => {
          if (eventName === 'intervention:triggered' && payload && typeof payload === 'object') {
            setActiveIntervention(payload as InterventionPayload);
          }
          if (eventName === 'schedule:updated' && payload && typeof payload === 'object') {
            if ('astar' in payload) {
              const nextAstar = (payload as { astar?: AStarResultPayload }).astar;
              if (nextAstar) setLatestAstar(nextAstar);
            }
            if ('aostar' in payload) {
              const nextAostar = (payload as { aostar?: AOStarResultPayload }).aostar;
              if (nextAostar) setLatestAostar(nextAostar);
            }
          }
          if (eventName === 'analytics:updated') {
            setAnalyticsRefreshSignal((n) => n + 1);
          }
          if (
            [
              'task:created',
              'task:updated',
              'task:completed',
              'task:deleted',
              'activity:updated',
              'routine:updated',
              'focus:updated',
              'device:disconnected',
              'schedule:updated',
              'settings:updated',
              'notification:created',
            ].includes(eventName)
          ) {
            scheduleSocketRefresh();
          }
        }
      );

      await loadWorkspaceData();
    },
    [loadWorkspaceData, scheduleSocketRefresh]
  );

  const syncFirebaseSession = useCallback(
    async (fbUser: FirebaseUser, tokenOverride?: string, displayNameOverride?: string) => {
      if (!fbUser.emailVerified) {
        setUnverifiedFirebaseUser(fbUser);
        setUser(null);
        setAuthToken(null);
        return;
      }

      if (syncedFirebaseUidRef.current === fbUser.uid) {
        return;
      }
      if (sessionSyncInFlightRef.current) {
        return sessionSyncInFlightRef.current;
      }

      const task = (async () => {
        const token = tokenOverride ?? (await fbUser.getIdToken());
        const resolvedName = displayNameOverride || fbUser.displayName || undefined;
        const res = await apiRequest<{ user: FocusTraceUser }>('/api/auth/session', {
          method: 'POST',
          tokenOverride: token,
          ...(resolvedName ? { body: { displayName: resolvedName } } : {}),
        });
        setUnverifiedFirebaseUser(null);
        syncedFirebaseUidRef.current = fbUser.uid;
        await establishSocketAndWorkspace(token, res.user);

        // Mirror verified profile and settings to user-isolated Firestore subcollections
        if (res.user.email) {
          syncUserProfileToFirestore({
            displayName: res.user.profile?.displayName || resolvedName || res.user.email.split('@')[0],
            email: res.user.email,
            careerGoal: res.user.profile?.careerGoal,
            dailyStudyGoalM: res.user.profile?.dailyStudyGoalM,
            dailyWorkGoalM: res.user.profile?.dailyWorkGoalM,
            socialLimitM: res.user.profile?.socialLimitM,
            targetSleepH: res.user.profile?.targetSleepH,
          }).catch(() => {});
        }
        if (res.user.settings) {
          syncUserSettingsToFirestore({
            timezone: res.user.settings.timezone,
            language: res.user.settings.language,
            monitoringPaused: res.user.settings.monitoringPaused,
            consentGranted: res.user.settings.consentGranted,
            sleepWindowStart: res.user.settings.sleepWindowStart,
            wakeWindowTarget: res.user.settings.wakeWindowTarget,
            strictnessLevel: res.user.interventionSettings?.strictnessLevel || 2,
          }).catch(() => {});
        }
      })();

      sessionSyncInFlightRef.current = task;
      try {
        await task;
      } finally {
        sessionSyncInFlightRef.current = null;
      }
    },
    [establishSocketAndWorkspace]
  );

  // Start preview session (used by ?autostart=1 or Preview buttons)
  const handlePreviewSignIn = useCallback(
    async (mode: 'scholar' | 'admin' = 'scholar') => {
      setSignInPending('preview');
      setAuthFeedback(null);
      try {
        isPreviewSessionRef.current = true;
        syncedFirebaseUidRef.current = null;
        const res = await apiRequest<{ token: string; user: FocusTraceUser }>(
          '/api/auth/preview-session',
          {
            method: 'POST',
            body: { mode, seedSample: true },
          }
        );
        await establishSocketAndWorkspace(res.token, res.user);
      } catch (err) {
        setAuthFeedback({
          tone: 'warning',
          title: 'Preview sign-in paused',
          message: err instanceof Error ? err.message : 'Unable to start preview session right now.',
        });
      } finally {
        setSignInPending(null);
        setAuthLoading(false);
      }
    },
    [establishSocketAndWorkspace]
  );

  // Verification resend cooldown countdown
  useEffect(() => {
    if (verifyResendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setVerifyResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [verifyResendCooldown]);

  // Real-time Firestore task sync for verified Firebase accounts
  useEffect(() => {
    const fbUser = firebaseAuth.currentUser;
    if (!user || isPreviewSessionRef.current || !fbUser || !fbUser.emailVerified) {
      return;
    }
    const unsubscribe = subscribeToVerifiedUserTasks(fbUser.uid, () => {
      scheduleSocketRefresh();
    });
    return () => unsubscribe();
  }, [user?.id, scheduleSocketRefresh]);

  // Initial Firebase Auth redirect resolution, email action links & listener
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      handlePreviewSignIn('scholar');
      return;
    }

    const mode = params.get('mode');
    const oobCode = params.get('oobCode');

    let cancelled = false;
    let unsubscribe: () => void = () => {};

    (async () => {
      if (mode === 'verifyEmail' && oobCode) {
        const res = await applyEmailActionOobCode(oobCode);
        if (!cancelled) {
          setAuthFeedback(res.feedback);
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } else if (mode === 'resetPassword' && oobCode) {
        const verifiedReset = await verifyResetPasswordCode(oobCode);
        if (!cancelled) {
          if (verifiedReset.valid) {
            setResetOobCode(oobCode);
            setResetAccountEmail(verifiedReset.email || null);
            setAuthMode('reset');
            setAuthFeedback({
              tone: 'info',
              title: 'Create a new password',
              message: verifiedReset.email
                ? `Set a new strong password for ${verifiedReset.email}.`
                : 'Set a new strong password for your FocusTrace account.',
            });
          } else if (verifiedReset.feedback) {
            setAuthFeedback(verifiedReset.feedback);
          }
        }
      }

      const redirectResult = await resolveGoogleRedirectSignIn();
      if (cancelled) return;

      if (redirectResult.status === 'signed_in') {
        try {
          await syncFirebaseSession(redirectResult.user, redirectResult.idToken);
        } catch (err) {
          setAuthFeedback({
            tone: 'warning',
            title: 'Session verification failed',
            message: err instanceof Error ? err.message : 'Could not verify your Google session with FocusTrace.',
          });
        } finally {
          if (!cancelled) setAuthLoading(false);
        }
      } else if (redirectResult.status === 'redirect_cancelled' || redirectResult.status === 'error') {
        setAuthFeedback(redirectResult.feedback);
      }

      unsubscribe = onAuthStateChanged(firebaseAuth, async (fbUser) => {
        if (cancelled || isPreviewSessionRef.current) return;
        if (fbUser) {
          try {
            await syncFirebaseSession(fbUser);
          } catch (err) {
            setAuthFeedback({
              tone: 'warning',
              title: 'Session verification issue',
              message: err instanceof Error ? err.message : 'Could not establish FocusTrace session.',
            });
          }
        } else {
          setUnverifiedFirebaseUser(null);
        }
        if (!cancelled) {
          setAuthLoading(false);
        }
      });
    })();

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [handlePreviewSignIn, syncFirebaseSession]);

  // Online/offline listener for automatic background sync
  useEffect(() => {
    const onOnline = async () => {
      const flushed = await flushOfflineMutations();
      setOfflineQueueCount(getPendingOfflineQueueCount());
      if (flushed > 0) {
        await loadWorkspaceData();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [loadWorkspaceData]);

  // Active Focus Session Timer tick
  const activeSession =
    focusSessions.find((s) => s.status === 'RUNNING' || s.status === 'PAUSED') ?? null;

  useEffect(() => {
    if (!activeSession) {
      setRemainingSec(0);
      return;
    }
    setRemainingSec(computeSessionRemainingSec(activeSession, Date.now()));

    if (activeSession.status !== 'RUNNING') return;
    const timer = window.setInterval(() => {
      setRemainingSec(computeSessionRemainingSec(activeSession, Date.now()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    activeSession?.id,
    activeSession?.status,
    activeSession?.startedAt,
    activeSession?.actualDurationSec,
    activeSession?.plannedDurationMin,
  ]);

  const handleGoogleSignIn = async () => {
    if (signInPending) return;
    setAuthFeedback(null);
    setSignInPending('google');
    let redirectWatchdog: number | null = null;

    try {
      isPreviewSessionRef.current = false;
      const result = await signInWithGoogleSmart();

      if (result.status === 'signed_in') {
        await syncFirebaseSession(result.user, result.idToken);
        setSignInPending(null);
        return;
      }

      if (result.status === 'redirecting') {
        setAuthFeedback(result.feedback);
        setSignInPending('redirect');
        // Guarantee button never stays stuck if an iframe blocks redirect navigation
        redirectWatchdog = window.setTimeout(() => {
          setSignInPending((cur) => (cur === 'redirect' ? null : cur));
        }, 4000);
        return;
      }

      setAuthFeedback(result.feedback);
      setSignInPending(null);
    } catch (err) {
      logFirebaseAuthDiagnostics(
        'ui_signin_unexpected_error',
        { rawMessage: err instanceof Error ? err.message : String(err) },
        'warn'
      );
      const classified = classifyGoogleSignInFailure(err, {
        elapsedMs: 0,
        hostname: window.location.hostname,
        authDomain: firebaseAuth.config.authDomain || undefined,
        isEmbeddedIframe: window.self !== window.top,
        redirectAlreadyAttempted: false,
      });
      setAuthFeedback(classified.feedback);
      setSignInPending(null);
    } finally {
      if (redirectWatchdog === null) {
        setSignInPending((cur) => (cur === 'redirect' ? cur : null));
      }
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    if (signInPending) return;
    setAuthFeedback(null);
    setSignInPending('redirect');
    const watchdog = window.setTimeout(() => {
      setSignInPending((cur) => (cur === 'redirect' ? null : cur));
    }, 4000);

    try {
      isPreviewSessionRef.current = false;
      const result = await signInWithGoogleRedirectFallback();
      setAuthFeedback(result.feedback);
      if (result.status === 'error') {
        window.clearTimeout(watchdog);
        setSignInPending(null);
      }
    } catch (err) {
      window.clearTimeout(watchdog);
      const classified = classifyGoogleSignInFailure(err, {
        elapsedMs: 0,
        hostname: window.location.hostname,
        authDomain: firebaseAuth.config.authDomain || undefined,
        isEmbeddedIframe: window.self !== window.top,
        redirectAlreadyAttempted: true,
      });
      setAuthFeedback(classified.feedback);
      setSignInPending(null);
    }
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signInPending) return;

    // Handling password-reset action link (?mode=resetPassword&oobCode=...)
    if (authMode === 'reset' && resetOobCode) {
      const strength = validateStrongPassword(authPassword);
      if (!strength.valid) {
        setAuthFeedback({
          tone: 'warning',
          title: 'Password policy not met',
          message: `Missing: ${strength.errors.join(', ')}.`,
        });
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthFeedback({
          tone: 'warning',
          title: 'Passwords do not match',
          message: 'Ensure both password fields match exactly.',
        });
        return;
      }
      setSignInPending('email');
      try {
        const res = await completeResetPasswordWithCode(resetOobCode, authPassword);
        setAuthFeedback(res.feedback);
        if (res.ok) {
          setResetOobCode(null);
          setResetAccountEmail(null);
          setAuthMode('signin');
          setAuthPassword('');
          setAuthConfirmPassword('');
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } finally {
        setSignInPending(null);
      }
      return;
    }

    const cleanEmail = authEmail.trim();
    if (!cleanEmail) {
      setAuthFeedback({
        tone: 'warning',
        title: 'Email address required',
        message: 'Enter your email address to continue.',
      });
      return;
    }

    if (authMode === 'signup') {
      if (!authDisplayName.trim()) {
        setAuthFeedback({
          tone: 'warning',
          title: 'Full name required',
          message: 'Enter your full name to personalize your FocusTrace profile.',
        });
        return;
      }
      const strength = validateStrongPassword(authPassword);
      if (!strength.valid) {
        setAuthFeedback({
          tone: 'warning',
          title: 'Stronger password required',
          message: `Password requirements remaining: ${strength.errors.join(', ')}.`,
        });
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthFeedback({
          tone: 'warning',
          title: 'Passwords do not match',
          message: 'Password and Confirm Password must match before registering.',
        });
        return;
      }
    } else if (authMode === 'signin' && authPassword.length < 1) {
      setAuthFeedback({
        tone: 'warning',
        title: 'Password required',
        message: 'Enter your account password to sign in.',
      });
      return;
    }

    setAuthFeedback(null);
    setSignInPending('email');
    try {
      isPreviewSessionRef.current = false;

      if (authMode === 'reset') {
        const res = await sendFirebasePasswordReset(cleanEmail);
        setAuthFeedback(res.feedback);
        return;
      }

      const res =
        authMode === 'signup'
          ? await signUpWithEmailPassword(cleanEmail, authPassword, authDisplayName)
          : await signInWithEmailPassword(cleanEmail, authPassword);

      if (res.status === 'signed_in') {
        await syncFirebaseSession(res.user, res.idToken, res.displayName);
      } else if (res.status === 'verification_required') {
        setUnverifiedFirebaseUser(res.user);
        if (authMode === 'signup') {
          setVerifyResendCooldown(60);
        }
        setAuthFeedback({
          tone: 'info',
          title: res.verificationSent ? 'Verify your email to continue' : 'Email verification required',
          message: `A verification link has been sent to ${res.user.email || cleanEmail}. Verify your email before accessing your workspace.`,
          suggestion: 'Click the link in your inbox, then press Check verification status below.',
        });
      } else if (res.status === 'error') {
        setAuthFeedback(res.feedback);
      }
    } catch (err) {
      setAuthFeedback({
        tone: 'warning',
        title: 'Authentication did not complete',
        message: err instanceof Error ? err.message : 'Unable to authenticate with Firebase right now.',
      });
    } finally {
      setSignInPending(null);
    }
  };

  const handleCheckVerificationStatus = async () => {
    if (!unverifiedFirebaseUser || signInPending) return;
    setSignInPending('verify_check');
    try {
      const status = await reloadFirebaseVerificationStatus(unverifiedFirebaseUser);
      if (status.emailVerified && status.idToken) {
        setAuthFeedback(null);
        await syncFirebaseSession(unverifiedFirebaseUser, status.idToken);
      } else {
        setAuthFeedback({
          tone: 'warning',
          title: 'Not verified yet',
          message: 'Your email still appears unverified. Click the verification link in your inbox (check spam if needed), then check again.',
        });
      }
    } catch (err) {
      setAuthFeedback({
        tone: 'warning',
        title: 'Could not refresh status',
        message: err instanceof Error ? err.message : 'Unable to check verification status.',
      });
    } finally {
      setSignInPending(null);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedFirebaseUser || signInPending || verifyResendCooldown > 0) return;
    setSignInPending('verify_resend');
    try {
      const res = await sendFirebaseVerificationEmail(unverifiedFirebaseUser);
      setAuthFeedback(res.feedback);
      if (res.status === 'sent') {
        setVerifyResendCooldown(60);
      }
    } finally {
      setSignInPending(null);
    }
  };

  const handleSignOut = async () => {
    disconnectFocusTraceSocket();
    setAuthToken(null);
    isPreviewSessionRef.current = false;
    syncedFirebaseUidRef.current = null;
    setUnverifiedFirebaseUser(null);
    await signOutFirebase().catch(() => {});
    setUser(null);
    setAuthFeedback(null);
    setSignInPending(null);
    setActiveIntervention(null);
  };

  const handleNavigate = (tab: NavSection) => {
    setActiveTab(tab);
    emitNavigationContext(tab);
  };

  // Domain action handlers
  const handleCreateTask = async (payload: {
    title: string;
    description?: string;
    category: TaskItem['category'];
    taskNature: TaskItem['taskNature'];
    priority: TaskItem['priority'];
    estimatedMinutes: number;
    deadline?: string | null;
    scheduledDate?: string;
    preferredStartTime?: string | null;
    preferredEndTime?: string | null;
  }) => {
    const res = await apiRequest<{ task?: TaskItem }>('/api/tasks', { method: 'POST', body: payload });
    setOfflineQueueCount(getPendingOfflineQueueCount());
    if (res?.task) {
      syncTaskToFirestore(res.task).catch(() => {});
    }
    await loadWorkspaceData();
  };

  const handleToggleTask = async (task: TaskItem) => {
    const nextStatus = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    const res = await apiRequest<{ task?: TaskItem }>(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      body: { status: nextStatus },
    });
    if (res?.task) {
      syncTaskToFirestore(res.task).catch(() => {});
    }
    await loadWorkspaceData();
  };

  const handleUpdateTask = async (id: string, patch: Partial<TaskItem>) => {
    const res = await apiRequest<{ task?: TaskItem }>(`/api/tasks/${id}`, { method: 'PATCH', body: patch });
    if (res?.task) {
      syncTaskToFirestore(res.task).catch(() => {});
    }
    await loadWorkspaceData();
  };

  const handleDeleteTask = async (id: string) => {
    await apiRequest(`/api/tasks/${id}`, { method: 'DELETE' });
    deleteTaskFromFirestore(id).catch(() => {});
    await loadWorkspaceData();
  };

  const handleTriggerAttempt = async (appName: string, overrideHour24?: number) => {
    setStatusBanner(null);
    const res = await apiRequest<InterventionPayload>('/api/interventions/attempt', {
      method: 'POST',
      body: {
        appName,
        sourcePlatform: 'WEB',
        overrideHour24,
        forceDistinctAttempt: true,
      },
    });

    if (res.intervene) {
      setActiveIntervention(res);
    } else {
      setStatusBanner(
        res.reason === 'ALL_MANDATORY_TASKS_COMPLETED'
          ? `All mandatory tasks are complete — access to ${appName} allowed with no unfinished-task warning.`
          : `Access to ${appName} permitted (${res.reason || 'ok'}).`
      );
    }
  };

  const handleInterventionResponse = async (
    interventionId: string,
    action: 'COMPLETE_TASK' | 'START_FOCUS' | 'VIEW_TASKS' | 'SNOOZE' | 'DISMISS' | 'CONTINUE' | 'TEMP_BLOCK',
    extra?: { snoozeMinutes?: number; blockMinutes?: number }
  ) => {
    await apiRequest(`/api/interventions/${interventionId}/respond`, {
      method: 'POST',
      body: { actionTaken: action, ...extra },
    });
    await loadWorkspaceData();
  };

  const handleStartFocus = async (
    taskId: string | null,
    title: string,
    durationMin: number,
    interventionId?: string
  ) => {
    await apiRequest('/api/focus-sessions', {
      method: 'POST',
      body: { taskId, title, plannedDurationMin: durationMin, interventionId },
    });
    await loadWorkspaceData();
    setActiveTab('study');
  };

  const handlePauseResumeFocus = async (session: FocusSessionItem) => {
    await apiRequest(`/api/focus-sessions/${session.id}`, {
      method: 'PATCH',
      body: { status: session.status === 'PAUSED' ? 'RUNNING' : 'PAUSED' },
    });
    await loadWorkspaceData();
  };

  const handleCompleteFocus = async (session: FocusSessionItem, completeLinkedTask: boolean) => {
    const elapsedSec = Math.max(60, computeSessionElapsedSec(session, Date.now()));
    await apiRequest(`/api/focus-sessions/${session.id}`, {
      method: 'PATCH',
      body: {
        status: 'COMPLETED',
        actualDurationSec: elapsedSec,
        completeLinkedTask,
      },
    });
    await loadWorkspaceData();
  };

  const handleRunAStar = async (params?: { currentTimeMin?: number; sleepStartMin?: number }) => {
    const res = await apiRequest<{ result: AStarResultPayload }>('/api/astar/optimize', {
      method: 'POST',
      body: params ?? {},
    });
    setLatestAstar(res.result);
    setLatestAostar((prev) => (prev ? { ...prev, outdated: true } : prev));
    syncScheduleSnapshotToFirestore({
      algorithm: 'A_STAR',
      dateKey: serverDateKey || new Date().toISOString().slice(0, 10),
      summary: res.result.explanation,
      feasible: res.result.feasible,
      outdated: false,
    }).catch(() => {});
  };

  const handleRunAOStar = async (strictnessLevel?: number) => {
    const res = await apiRequest<{ result: AOStarResultPayload }>('/api/aostar/plan', {
      method: 'POST',
      body: strictnessLevel ? { strictnessLevel } : {},
    });
    setLatestAostar(res.result);
    syncScheduleSnapshotToFirestore({
      algorithm: 'AO_STAR',
      dateKey: serverDateKey || new Date().toISOString().slice(0, 10),
      summary: `${res.result.chosenStrategy}: ${res.result.explanation}`,
      feasible: res.result.solved,
      outdated: false,
    }).catch(() => {});
  };

  const handleSaveSettings = async (patch: Partial<UserSettings & UserInterventionSettings>) => {
    const res = await apiRequest<{
      settings: UserSettings;
      interventionSettings: UserInterventionSettings;
    }>('/api/settings', { method: 'PATCH', body: patch });
    setUser((prev) =>
      prev
        ? {
            ...prev,
            settings: res.settings,
            interventionSettings: res.interventionSettings,
          }
        : null
    );
  };

  // --- AUTH LANDING VIEW ---
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#080B12] flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <SectionSkeleton rows={3} />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-[#080B12] text-[#F9FAFB] flex flex-col justify-between px-6 py-10">
        <div className="mx-auto w-full max-w-5xl">
          <div className="flex items-center justify-between border-b border-slate-800/90 pb-5">
            <span className="font-display text-xl font-bold tracking-tight text-white">FocusTrace</span>
            <span className="font-mono text-xs text-[#9CA3AF]">Cross-Device Productivity System</span>
          </div>

          <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-6 space-y-5">
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white text-balance leading-[1.12]">
                Protect your priorities before distraction takes over.
              </h1>
              <p className="text-base text-[#9CA3AF] leading-relaxed max-w-xl">
                FocusTrace unifies your Windows PC, Android device, and browser under your personal account—combining real-time task synchronization, deterministic Discipline Scoring, Python A* schedule optimization, and AO* strategy interventions.
              </p>

              {/* Firebase Auth Card: Verification Gate OR Google + Strong Email/Password */}
              <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-5">
                {unverifiedFirebaseUser ? (
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="rounded-lg bg-blue-500/15 p-2.5 text-[#3B82F6]">
                        <MailCheck className="h-5 w-5" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-base font-semibold text-white">Verify Your Email Address</h2>
                        <p className="text-xs text-[#D1D5DB] leading-relaxed">
                          FocusTrace protects your personal productivity records with email verification. We sent a confirmation link to{' '}
                          <span className="font-mono text-white">{unverifiedFirebaseUser.email}</span>.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="button"
                        onClick={handleCheckVerificationStatus}
                        disabled={signInPending !== null}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                      >
                        {signInPending === 'verify_check' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RefreshCw className="h-4 w-4" />
                        )}
                        <span>I&apos;ve Verified — Continue</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleResendVerification}
                        disabled={signInPending !== null || verifyResendCooldown > 0}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#080B12] px-4 py-2.5 text-xs font-medium text-white hover:border-[#3B82F6] disabled:opacity-50"
                      >
                        {signInPending === 'verify_resend' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>
                          {verifyResendCooldown > 0
                            ? `Resend (${verifyResendCooldown}s)`
                            : 'Resend Email'}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="text-xs text-[#9CA3AF] hover:text-white underline underline-offset-4"
                    >
                      Sign out and use another email or Google account
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={signInPending !== null}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      {signInPending === 'google' || signInPending === 'redirect' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : null}
                      <span>
                        {signInPending === 'redirect'
                          ? 'Redirecting to Google…'
                          : signInPending === 'google'
                          ? 'Signing in with Google…'
                          : 'Sign in with Google'}
                      </span>
                      {signInPending === 'google' || signInPending === 'redirect' ? null : (
                        <ArrowRight className="h-4 w-4" />
                      )}
                    </button>

                    <div className="flex items-center gap-3 text-xs text-[#6B7280]">
                      <span className="h-px flex-1 bg-slate-800" />
                      <span>or continue with email</span>
                      <span className="h-px flex-1 bg-slate-800" />
                    </div>

                    {/* Email/Password Mode Switcher */}
                    <div className="flex items-center gap-1 rounded-lg bg-[#080B12] p-1 border border-slate-800/80">
                      {(
                        [
                          { id: 'signin', label: 'Sign In' },
                          { id: 'signup', label: 'Create Account' },
                          { id: 'reset', label: resetOobCode ? 'Set Password' : 'Reset Password' },
                        ] as const
                      ).map((modeTab) => (
                        <button
                          key={modeTab.id}
                          type="button"
                          onClick={() => {
                            setAuthMode(modeTab.id);
                            setAuthFeedback(null);
                          }}
                          className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            authMode === modeTab.id
                              ? 'bg-slate-800 text-white'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          {modeTab.label}
                        </button>
                      ))}
                    </div>

                    <form onSubmit={handleEmailAuthSubmit} className="space-y-3" noValidate>
                      {authMode === 'signup' && (
                        <div>
                          <label htmlFor="auth-name" className="block text-xs text-[#9CA3AF] mb-1">
                            Full Name
                          </label>
                          <div className="relative">
                            <User className="h-4 w-4 text-[#6B7280] absolute left-3 top-2.5" />
                            <input
                              id="auth-name"
                              type="text"
                              required
                              value={authDisplayName}
                              onChange={(e) => setAuthDisplayName(e.target.value)}
                              placeholder="e.g., Nadia Rahman"
                              className="w-full rounded-lg border border-slate-700 bg-[#080B12] pl-9 pr-3 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      {!(authMode === 'reset' && resetOobCode) && (
                        <div>
                          <label htmlFor="auth-email" className="block text-xs text-[#9CA3AF] mb-1">
                            Email Address
                          </label>
                          <div className="relative">
                            <Mail className="h-4 w-4 text-[#6B7280] absolute left-3 top-2.5" />
                            <input
                              id="auth-email"
                              type="email"
                              required
                              autoComplete="email"
                              value={authEmail}
                              onChange={(e) => setAuthEmail(e.target.value)}
                              placeholder="you@example.com"
                              className="w-full rounded-lg border border-slate-700 bg-[#080B12] pl-9 pr-3 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      {authMode === 'reset' && resetOobCode && resetAccountEmail && (
                        <div className="rounded-lg border border-slate-800 bg-[#080B12] px-3 py-2 text-xs text-[#9CA3AF] flex items-center gap-2">
                          <KeyRound className="h-3.5 w-3.5 text-[#3B82F6]" />
                          <span>Resetting password for <strong className="text-white">{resetAccountEmail}</strong></span>
                        </div>
                      )}

                      {(authMode !== 'reset' || Boolean(resetOobCode)) && (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label htmlFor="auth-password" className="block text-xs text-[#9CA3AF]">
                              {resetOobCode ? 'New Password' : 'Password'}
                            </label>
                            {authMode === 'signin' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAuthMode('reset');
                                  setAuthFeedback(null);
                                }}
                                className="text-[11px] text-[#60A5FA] hover:text-blue-300"
                              >
                                Forgot password?
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <Lock className="h-4 w-4 text-[#6B7280] absolute left-3 top-2.5" />
                            <input
                              id="auth-password"
                              type={showPassword ? 'text' : 'password'}
                              required
                              autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                              value={authPassword}
                              onChange={(e) => setAuthPassword(e.target.value)}
                              placeholder={
                                authMode === 'signin'
                                  ? 'Enter your password'
                                  : '12+ chars, upper, lower, number, symbol'
                              }
                              className="w-full rounded-lg border border-slate-700 bg-[#080B12] pl-9 pr-10 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-2.5 top-2 p-0.5 text-[#9CA3AF] hover:text-white"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                      )}

                      {(authMode === 'signup' || (authMode === 'reset' && Boolean(resetOobCode))) && (
                        <>
                          <div>
                            <label htmlFor="auth-confirm-password" className="block text-xs text-[#9CA3AF] mb-1">
                              Confirm Password
                            </label>
                            <div className="relative">
                              <Lock className="h-4 w-4 text-[#6B7280] absolute left-3 top-2.5" />
                              <input
                                id="auth-confirm-password"
                                type={showConfirmPassword ? 'text' : 'password'}
                                required
                                autoComplete="new-password"
                                value={authConfirmPassword}
                                onChange={(e) => setAuthConfirmPassword(e.target.value)}
                                placeholder="Re-enter strong password"
                                className="w-full rounded-lg border border-slate-700 bg-[#080B12] pl-9 pr-10 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowConfirmPassword((v) => !v)}
                                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                                className="absolute right-2.5 top-2 p-0.5 text-[#9CA3AF] hover:text-white"
                              >
                                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                              </button>
                            </div>
                          </div>

                          {/* Password Strength Meter & Checklist */}
                          {(() => {
                            const strength = validateStrongPassword(authPassword);
                            const barPct = (strength.score / 5) * 100;
                            const barColor =
                              strength.score <= 2
                                ? 'bg-rose-500'
                                : strength.score <= 4
                                ? 'bg-amber-400'
                                : 'bg-emerald-500';
                            const policyItems = [
                              { key: 'minLength', label: '12+ chars', met: strength.checks.minLength },
                              { key: 'uppercase', label: 'Uppercase', met: strength.checks.uppercase },
                              { key: 'lowercase', label: 'Lowercase', met: strength.checks.lowercase },
                              { key: 'number', label: 'Number', met: strength.checks.number },
                              { key: 'special', label: 'Special symbol', met: strength.checks.special },
                            ];
                            return (
                              <div className="rounded-lg border border-slate-800 bg-[#080B12] p-3 space-y-2">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-[#9CA3AF]">Password Strength</span>
                                  <span
                                    className={`font-semibold ${
                                      strength.valid
                                        ? 'text-emerald-400'
                                        : strength.score >= 3
                                        ? 'text-amber-300'
                                        : 'text-rose-400'
                                    }`}
                                  >
                                    {authPassword ? strength.label : 'Required'}
                                  </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full transition-all ${barColor}`}
                                    style={{ width: `${barPct}%` }}
                                  />
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-0.5">
                                  {policyItems.map((item) => (
                                    <span
                                      key={item.key}
                                      className={`inline-flex items-center gap-1 text-[11px] ${
                                        item.met ? 'text-emerald-400' : 'text-[#6B7280]'
                                      }`}
                                    >
                                      <Check className="h-3 w-3 shrink-0" />
                                      <span>{item.label}</span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      )}

                      <button
                        type="submit"
                        disabled={signInPending !== null}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#080B12] px-4 py-2.5 text-sm font-medium text-white hover:border-[#3B82F6] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                      >
                        {signInPending === 'email' && <Loader2 className="h-4 w-4 animate-spin" />}
                        <span>
                          {authMode === 'signup'
                            ? signInPending === 'email'
                              ? 'Creating Verified Account…'
                              : 'Create Account & Send Verification'
                            : authMode === 'reset'
                            ? resetOobCode
                              ? signInPending === 'email'
                                ? 'Updating Password…'
                                : 'Save New Password'
                              : signInPending === 'email'
                              ? 'Sending Reset Link…'
                              : 'Send Password Reset Email'
                            : signInPending === 'email'
                            ? 'Signing In…'
                            : 'Sign in with Email'}
                        </span>
                      </button>
                    </form>
                  </>
                )}

                {authFeedback && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`rounded-xl border px-4 py-3.5 text-sm ${
                      authFeedback.tone === 'warning'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
                        : 'border-slate-700/90 bg-[#080B12] text-[#E5E7EB]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        {authFeedback.tone === 'warning' ? (
                          <AlertCircle className="h-4 w-4 text-[#F59E0B] mt-0.5 shrink-0" />
                        ) : (
                          <Info className="h-4 w-4 text-[#3B82F6] mt-0.5 shrink-0" />
                        )}
                        <div className="space-y-1">
                          <p className="font-medium text-white">{authFeedback.title}</p>
                          <p className="text-xs text-[#D1D5DB] leading-relaxed">{authFeedback.message}</p>
                          {authFeedback.suggestion && (
                            <p className="text-xs text-[#9CA3AF] leading-relaxed">{authFeedback.suggestion}</p>
                          )}
                          {authFeedback.showRedirectOption && (
                            <div className="pt-1.5">
                              <button
                                type="button"
                                onClick={handleGoogleRedirectSignIn}
                                disabled={signInPending !== null}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-[#111827] px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:border-blue-500/60 hover:text-white disabled:opacity-50"
                              >
                                <span>Use full-page redirect sign-in</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAuthFeedback(null)}
                        aria-label="Dismiss sign-in notice"
                        className="rounded-md p-1 text-[#9CA3AF] hover:bg-slate-800 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-4">
              <h2 className="text-sm font-semibold text-white">Core Architecture</h2>
              <ul className="space-y-3 text-sm text-[#D1D5DB]">
                <li className="flex items-start gap-3">
                  <Cpu className="h-4 w-4 text-[#3B82F6] mt-1 shrink-0" />
                  <span>Python A* Search optimizes daily task order with priority weights, time windows, and sleep cutoffs.</span>
                </li>
                <li className="flex items-start gap-3">
                  <Network className="h-4 w-4 text-[#8B5CF6] mt-1 shrink-0" />
                  <span>Python AO* AND-OR planner synthesizes multi-strategy intervention plans across 10 discipline categories.</span>
                </li>
                <li className="flex items-start gap-3">
                  <Shield className="h-4 w-4 text-[#10B981] mt-1 shrink-0" />
                  <span>Verified Firebase Authentication &amp; Firestore rules isolate each user&apos;s data cleanly.</span>
                </li>
                <li className="flex items-start gap-3">
                  <Laptop className="h-4 w-4 text-[#F59E0B] mt-1 shrink-0" />
                  <span>Android companion, Chromium Extension, and Web Console synchronize tasks, limits, and timers.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <footer className="mx-auto w-full max-w-5xl border-t border-slate-800/80 pt-6 text-xs text-[#6B7280] flex flex-wrap justify-between gap-2">
          <span>FocusTrace Ecosystem · Firebase Auth + SQLite/Prisma + Socket.IO + Python A*/AO*</span>
          <span>Windows Agent · Android UsageStats · Chromium Extension</span>
        </footer>
      </main>
    );
  }

  // --- MAIN AUTHENTICATED WORKSPACE ---
  return (
    <div className="flex min-h-screen bg-[#080B12] text-[#F9FAFB]">
      <Sidebar
        active={activeTab}
        onSelect={handleNavigate}
        isAdmin={user.role === 'ADMIN'}
        unreadNotifications={unreadNotifications}
      />

      <MobileNav
        open={mobileMenuOpen}
        active={activeTab}
        isAdmin={user.role === 'ADMIN'}
        onSelect={handleNavigate}
        onClose={() => setMobileMenuOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0">
        <TopBar
          user={user}
          activeSection={activeTab}
          syncStatus={syncStatus}
          syncLatencyMs={syncLatencyMs}
          offlineQueueCount={offlineQueueCount}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onTriggerQuickGuard={() => handleTriggerAttempt('Facebook')}
          onSignOut={handleSignOut}
        />

        {statusBanner && (
          <div className="mx-4 sm:mx-6 mt-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#10B981] shrink-0" />
              <span>{statusBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-emerald-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loadingWorkspace && tasks.length === 0 ? (
            <SectionSkeleton rows={6} />
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardPage
                  user={user}
                  discipline={discipline}
                  tasks={tasks}
                  metrics={metrics}
                  applications={applications}
                  websites={websites}
                  routines={routines}
                  devices={devices}
                  dailySeries={dailySeries}
                  activitySummary={activitySummary}
                  latestAstar={latestAstar}
                  latestAostar={latestAostar}
                  syncStatus={syncStatus}
                  onNavigate={handleNavigate}
                  onToggleTaskComplete={handleToggleTask}
                  onRunAStar={() => handleRunAStar()}
                  onRunAOStar={() => handleRunAOStar()}
                  onStartFocus={(taskId, title, min) => handleStartFocus(taskId, title, min)}
                />
              )}

              {activeTab === 'tasks' && (
                <TaskManagerPage
                  tasks={tasks}
                  metrics={metrics}
                  serverDateKey={serverDateKey}
                  onCreateTask={handleCreateTask}
                  onToggleTask={handleToggleTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                  onFocusTask={(task) => {
                    setFocusPreselectTaskId(task.id);
                    handleNavigate('study');
                  }}
                />
              )}

              {activeTab === 'study' && (
                <StudyPlannerPage
                  tasks={tasks}
                  sessions={focusSessions}
                  activeSession={activeSession}
                  remainingSec={remainingSec}
                  preselectedTaskId={focusPreselectTaskId}
                  onStartFocus={(taskId, title, min) => handleStartFocus(taskId, title, min)}
                  onPauseResumeFocus={handlePauseResumeFocus}
                  onCompleteFocus={handleCompleteFocus}
                />
              )}

              {activeTab === 'activity' && (
                <ActivityMonitoringPage
                  logs={activityLogs}
                  summary={activitySummary}
                  dailySeries={dailySeries}
                  monitoringPaused={Boolean(user.settings?.monitoringPaused)}
                  onLogActivity={async (payload) => {
                    await apiRequest('/api/activity', { method: 'POST', body: payload });
                    await loadWorkspaceData();
                  }}
                  onToggleMonitoring={() =>
                    handleSaveSettings({ monitoringPaused: !user.settings?.monitoringPaused })
                  }
                  onClearActivity={async (mode) => {
                    await apiRequest(`/api/activity?mode=${mode}`, { method: 'DELETE' });
                    await loadWorkspaceData();
                  }}
                  onLoadSampleData={async () => {
                    await apiRequest('/api/activity/sample-seed', { method: 'POST' });
                    await loadWorkspaceData();
                  }}
                />
              )}

              {activeTab === 'applications' && (
                <ApplicationUsagePage
                  applications={applications}
                  onAddApp={async (payload) => {
                    await apiRequest('/api/applications', { method: 'POST', body: payload });
                    await loadWorkspaceData();
                  }}
                  onUpdateApp={async (id, patch) => {
                    await apiRequest(`/api/applications/${id}`, { method: 'PATCH', body: patch });
                    await loadWorkspaceData();
                  }}
                  onDeleteApp={async (id) => {
                    await apiRequest(`/api/applications/${id}`, { method: 'DELETE' });
                    await loadWorkspaceData();
                  }}
                />
              )}

              {activeTab === 'websites' && (
                <WebsiteUsagePage
                  websites={websites}
                  dashboard={websiteDashboard}
                  range={websiteRange}
                  customStart={customWebStart}
                  customEnd={customWebEnd}
                  onChangeRange={async (nextRange, start, end) => {
                    const s = start || customWebStart;
                    const e = end || customWebEnd;
                    setWebsiteRange(nextRange);
                    setCustomWebStart(s);
                    setCustomWebEnd(e);
                    await fetchWebsitesDashboard(nextRange, s, e);
                  }}
                  onChangeCategory={async (domain: string, categorySlug: WebsiteCategorySlug) => {
                    await apiRequest('/api/websites/category', {
                      method: 'PATCH',
                      body: { domain, categorySlug },
                    });
                    await loadWorkspaceData();
                  }}
                  onSaveLimit={async (payload) => {
                    await apiRequest('/api/website-limits', {
                      method: 'POST',
                      body: payload,
                    });
                    await loadWorkspaceData();
                  }}
                  onToggleLimit={async (limit: WebsiteLimitItem, patch) => {
                    await apiRequest(`/api/website-limits/${limit.id}`, {
                      method: 'PATCH',
                      body: patch,
                    });
                    await loadWorkspaceData();
                  }}
                  onDeleteLimit={async (id: string) => {
                    await apiRequest(`/api/website-limits/${id}`, { method: 'DELETE' });
                    await loadWorkspaceData();
                  }}
                  onLogManualVisit={async (domain: string, minutes: number) => {
                    await apiRequest('/api/websites/sync', {
                      method: 'POST',
                      body: {
                        visits: [
                          {
                            domain,
                            durationSec: minutes * 60,
                            visitCount: 1,
                            trackingSource: 'WEB_MANUAL',
                            confidence: 'MEASURED',
                          },
                        ],
                      },
                    });
                    await loadWorkspaceData();
                  }}
                  onTriggerAttempt={(domain) => handleTriggerAttempt(domain)}
                />
              )}

              {activeTab === 'routine' && (
                <DailyRoutinePage
                  routines={routines}
                  onSaveRoutine={async (payload) => {
                    await apiRequest('/api/routines', { method: 'POST', body: payload });
                    await loadWorkspaceData();
                  }}
                />
              )}

              {activeTab === 'astar' && (
                <AStarOptimizerPage
                  result={latestAstar}
                  sleepWindowStart={user.settings?.sleepWindowStart}
                  onRunAStar={handleRunAStar}
                />
              )}

              {activeTab === 'aostar' && (
                <AOStarPlannerPage
                  result={latestAostar}
                  tasks={tasks}
                  defaultStrictness={user.interventionSettings?.strictnessLevel ?? 2}
                  onRunAOStar={handleRunAOStar}
                />
              )}

              {activeTab === 'assistant' && (
                <ProductivityAssistantPage discipline={discipline} />
              )}

              {activeTab === 'discipline' && (
                <DisciplineScorePage
                  today={discipline}
                  weeklyAverage={disciplineWeeklyAvg}
                  monthlyAverage={disciplineMonthlyAvg}
                  history={disciplineHistory}
                />
              )}

              {activeTab === 'effectiveness' && (
                <InterventionAnalyticsPage refreshSignal={analyticsRefreshSignal} />
              )}

              {activeTab === 'reports' && <ReportsAnalyticsPage />}

              {activeTab === 'notifications' && (
                <NotificationsInterventionsPage
                  strictnessLevel={user.interventionSettings?.strictnessLevel || 2}
                  onTriggerAttempt={handleTriggerAttempt}
                  onChangeStrictness={(level) => handleSaveSettings({ strictnessLevel: level })}
                />
              )}

              {activeTab === 'devices' && (
                <ConnectedDevicesPage
                  devices={devices}
                  onRegisterDevice={async (payload) => {
                    await apiRequest('/api/devices/register', { method: 'POST', body: payload });
                    await loadWorkspaceData();
                  }}
                  onRenameDevice={async (id, name) => {
                    await apiRequest(`/api/devices/${id}`, { method: 'PATCH', body: { name } });
                    await loadWorkspaceData();
                  }}
                  onRemoveDevice={async (id) => {
                    await apiRequest(`/api/devices/${id}`, { method: 'DELETE' });
                    await loadWorkspaceData();
                  }}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsPage
                  user={user}
                  onSaveSettings={handleSaveSettings}
                  onSaveProfile={async (patch) => {
                    const res = await apiRequest<{ profile: FocusTraceUser['profile'] }>(
                      '/api/users/me/profile',
                      { method: 'PATCH', body: patch }
                    );
                    setUser((prev) => (prev ? { ...prev, profile: res.profile } : null));
                  }}
                />
              )}

              {activeTab === 'admin' && <AdminPanelPage />}
            </>
          )}
        </main>
      </div>

      <InterventionModal
        data={activeIntervention}
        onClose={() => setActiveIntervention(null)}
        onAction={handleInterventionResponse}
        onStartFocus={(taskId, title, dur, intId) => handleStartFocus(taskId, title, dur, intId)}
        onViewPendingTasks={() => handleNavigate('tasks')}
      />
    </div>
  );
}
