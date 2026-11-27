import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  AlertTriangle,
  Bell,
  Bug,
  CheckCircle2,
  Clock3,
  Droplets,
  Info,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Satellite,
  Save,
  Shield,
  Snowflake,
  Sun,
  Thermometer,
  Trash2,
  User as UserIcon,
  Wind,
  Play,
} from 'lucide-react';
import { User, updateProfile } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import {
  createOperationSchedule,
  deleteOperationSchedule,
  fetchOperationHistory,
  fetchOperationJobs,
  fetchOperationMetrics,
  fetchOperationSchedules,
  fetchUserRoleProfile,
  retryOperationJob,
  runDueOperationSchedules,
  runOperationScheduleNow,
  updateOperationSchedule,
  updateUserRole,
} from '../services/apiService';
import type {
  OperationHistoryItem,
  OperationJob,
  OperationJobAction,
  OperationMetrics,
  OperationSchedule,
  UserRoleProfile,
  UserRoleValue,
} from '../types';

type AlertTypeKey =
  | 'vi_decline'
  | 'disease_detection'
  | 'weather_frost'
  | 'weather_heat'
  | 'weather_fungal'
  | 'weather_storm';

type SeverityThreshold = 'watch' | 'anomaly';

interface NotificationPrefs {
  pushEnabled: boolean;
  severityThreshold: SeverityThreshold;
  enabledTypes: Record<AlertTypeKey, boolean>;
  quietHoursStart: number | null;
  quietHoursEnd: number | null;
  mutedGroves: string[];
}

interface SettingsProps {
  user: User;
  isDarkMode: boolean;
  toggleTheme: () => void;
  onLogout: () => void;
}

const DEFAULT_PREFERENCES: NotificationPrefs = {
  pushEnabled: true,
  severityThreshold: 'watch',
  enabledTypes: {
    vi_decline: true,
    disease_detection: true,
    weather_frost: true,
    weather_heat: true,
    weather_fungal: true,
    weather_storm: true,
  },
  quietHoursStart: null,
  quietHoursEnd: null,
  mutedGroves: [],
};

const OPERATION_LABELS: Record<string, string> = {
  'sync-satellite': 'Satellite Sync',
  'grove-health': 'Grove Health Check',
  'alerts-check': 'All-Grove Alert Check',
  'alerts-read': 'Alert Marked Read',
  'role-update': 'Role Updated',
  sync_satellite: 'Satellite Sync',
  compute_health: 'Grove Health Check',
  sync_and_compute: 'Sync + Compute Health',
  check_alerts: 'All-Grove Alert Check',
};

const SCHEDULE_ACTION_OPTIONS: Array<{ value: OperationJobAction; label: string }> = [
  { value: 'check_alerts', label: 'All-Grove Alert Check' },
  { value: 'sync_and_compute', label: 'Sync + Compute Health' },
  { value: 'sync_satellite', label: 'Satellite Sync' },
  { value: 'compute_health', label: 'Grove Health Check' },
];

function extractRoleLabels(userData: Record<string, unknown> | null | undefined): string[] {
  if (!userData) return [];

  const roleLabels = new Set<string>();
  const roleField = userData.role;
  const rolesField = userData.roles;
  const isAdmin = userData.isAdmin === true;

  if (typeof roleField === 'string' && roleField.trim()) {
    roleLabels.add(roleField.trim());
  }
  if (Array.isArray(rolesField)) {
    rolesField.forEach((value) => {
      if (typeof value === 'string' && value.trim()) {
        roleLabels.add(value.trim());
      }
    });
  }
  if (isAdmin) {
    roleLabels.add('admin');
  }

  return Array.from(roleLabels);
}

function normalizeRole(value: string): UserRoleValue {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'admin') return 'admin';
  if (normalized === 'operator') return 'operator';
  return 'user';
}

const ALERT_TYPES: Array<{
  key: AlertTypeKey;
  label: string;
  description: string;
  colorClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: 'vi_decline',
    label: 'Satellite Anomalies',
    description: 'Vegetation index decline or sudden canopy stress.',
    colorClass: 'text-blue-500',
    icon: Satellite,
  },
  {
    key: 'disease_detection',
    label: 'Disease Detection',
    description: 'AI-confirmed disease findings from leaf analysis.',
    colorClass: 'text-red-500',
    icon: Bug,
  },
  {
    key: 'weather_frost',
    label: 'Frost Warnings',
    description: 'Freezing temperatures that may damage trees.',
    colorClass: 'text-cyan-500',
    icon: Snowflake,
  },
  {
    key: 'weather_heat',
    label: 'Heat Stress',
    description: 'High temperature events impacting orchard health.',
    colorClass: 'text-orange-500',
    icon: Thermometer,
  },
  {
    key: 'weather_fungal',
    label: 'Fungal Risk',
    description: 'Humidity-driven conditions favorable for fungi.',
    colorClass: 'text-amber-500',
    icon: Droplets,
  },
  {
    key: 'weather_storm',
    label: 'Storm Alerts',
    description: 'Strong wind events and weather disturbances.',
    colorClass: 'text-slate-500',
    icon: Wind,
  },
];

function ToggleSwitch({
  enabled,
  onToggle,
  disabled = false,
}: {
  enabled: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={enabled}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${enabled ? 'bg-olive-600' : 'bg-slate-300 dark:bg-slate-600'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'
          }`}
      />
    </button>
  );
}

function mergePreferences(raw: unknown): NotificationPrefs {
  const data = typeof raw === 'object' && raw !== null ? (raw as Partial<NotificationPrefs>) : {};
  return {
    ...DEFAULT_PREFERENCES,
    ...data,
    enabledTypes: {
      ...DEFAULT_PREFERENCES.enabledTypes,
      ...(data.enabledTypes ?? {}),
    },
    quietHoursStart: typeof data.quietHoursStart === 'number' ? data.quietHoursStart : null,
    quietHoursEnd: typeof data.quietHoursEnd === 'number' ? data.quietHoursEnd : null,
    mutedGroves: Array.isArray(data.mutedGroves) ? data.mutedGroves : [],
  };
}

function statusTone(status: 'idle' | 'saved' | 'error' | 'saving') {
  if (status === 'saved') {
    return {
      icon: CheckCircle2,
      className: 'text-green-600 dark:text-green-400',
      label: 'Preferences saved',
    };
  }
  if (status === 'error') {
    return {
      icon: AlertTriangle,
      className: 'text-red-600 dark:text-red-400',
      label: 'Could not save preferences',
    };
  }
  if (status === 'saving') {
    return {
      icon: Loader2,
      className: 'text-olive-600 dark:text-olive-400 animate-spin',
      label: 'Saving changes...',
    };
  }
  return {
    icon: Save,
    className: 'text-slate-500 dark:text-slate-400',
    label: 'Autosave is enabled',
  };
}

export const Settings: React.FC<SettingsProps> = ({ user, isDarkMode, toggleTheme, onLogout }) => {
  const [preferences, setPreferences] = useState<NotificationPrefs>(DEFAULT_PREFERENCES);
  const [loadingPrefs, setLoadingPrefs] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle');
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [cacheMessage, setCacheMessage] = useState<string | null>(null);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [operations, setOperations] = useState<OperationHistoryItem[]>([]);
  const [operationsLoading, setOperationsLoading] = useState(true);
  const [operationsRefreshing, setOperationsRefreshing] = useState(false);
  const [operationsError, setOperationsError] = useState<string | null>(null);
  const [operationJobs, setOperationJobs] = useState<OperationJob[]>([]);
  const [operationJobsLoading, setOperationJobsLoading] = useState(true);
  const [operationJobsRefreshing, setOperationJobsRefreshing] = useState(false);
  const [operationJobsError, setOperationJobsError] = useState<string | null>(null);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  const [operationSchedules, setOperationSchedules] = useState<OperationSchedule[]>([]);
  const [operationSchedulesLoading, setOperationSchedulesLoading] = useState(true);
  const [operationSchedulesRefreshing, setOperationSchedulesRefreshing] = useState(false);
  const [operationSchedulesError, setOperationSchedulesError] = useState<string | null>(null);
  const [creatingSchedule, setCreatingSchedule] = useState(false);
  const [runningScheduleId, setRunningScheduleId] = useState<string | null>(null);
  const [deletingScheduleId, setDeletingScheduleId] = useState<string | null>(null);
  const [updatingScheduleId, setUpdatingScheduleId] = useState<string | null>(null);
  const [scheduleMessage, setScheduleMessage] = useState<string | null>(null);
  const [scheduleAction, setScheduleAction] = useState<OperationJobAction>('check_alerts');
  const [scheduleIntervalHours, setScheduleIntervalHours] = useState<number>(24);
  const [scheduleGroveId, setScheduleGroveId] = useState('');
  const [scheduleIntervalInputs, setScheduleIntervalInputs] = useState<Record<string, string>>({});
  const [runningDueSchedules, setRunningDueSchedules] = useState(false);

  const [operationMetrics, setOperationMetrics] = useState<OperationMetrics | null>(null);
  const [operationMetricsLoading, setOperationMetricsLoading] = useState(true);
  const [operationMetricsRefreshing, setOperationMetricsRefreshing] = useState(false);
  const [operationMetricsError, setOperationMetricsError] = useState<string | null>(null);
  const [operationMetricsDays, setOperationMetricsDays] = useState<number>(7);

  const [roleTargetUserId, setRoleTargetUserId] = useState('');
  const [roleLookupLoading, setRoleLookupLoading] = useState(false);
  const [roleLookupError, setRoleLookupError] = useState<string | null>(null);
  const [roleLookupResult, setRoleLookupResult] = useState<UserRoleProfile | null>(null);
  const [roleUpdateValue, setRoleUpdateValue] = useState<UserRoleValue>('user');
  const [roleUpdateSaving, setRoleUpdateSaving] = useState(false);
  const [roleUpdateMessage, setRoleUpdateMessage] = useState<string | null>(null);

  const hourOptions = useMemo(
    () => Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${String(h).padStart(2, '0')}:00` })),
    [],
  );

  const persistenceStatus = statusTone(savingPrefs ? 'saving' : saveState);
  const PersistenceIcon = persistenceStatus.icon;
  const isCurrentUserAdmin = userRoles.some((role) => role.trim().toLowerCase() === 'admin');
  const canManageOperations = userRoles.some((role) => {
    const normalized = role.trim().toLowerCase();
    return normalized === 'admin' || normalized === 'operator';
  });

  useEffect(() => {
    setDisplayName(user.displayName ?? '');
  }, [user.displayName]);

  useEffect(() => {
    let mounted = true;

    const loadPreferences = async () => {
      setLoadingPrefs(true);
      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const userData = snap.exists() ? snap.data() : null;
        const loaded = snap.exists() ? mergePreferences(userData?.notificationPrefs) : DEFAULT_PREFERENCES;
        let claimRoles: string[] = [];
        try {
          const tokenResult = await user.getIdTokenResult();
          claimRoles = extractRoleLabels(tokenResult.claims as unknown as Record<string, unknown>);
        } catch (error) {
          console.warn('Unable to read token claims for role display:', error);
        }
        const docRoles = extractRoleLabels(userData as Record<string, unknown> | null);
        const roles = Array.from(new Set([...docRoles, ...claimRoles]));
        if (mounted) {
          setPreferences(loaded);
          setUserRoles(roles);
          setSaveState('idle');
        }
      } catch (error) {
        console.error('Failed to load notification preferences:', error);
        if (mounted) {
          setSaveState('error');
        }
      } finally {
        if (mounted) {
          setLoadingPrefs(false);
        }
      }
    };

    void loadPreferences();
    return () => {
      mounted = false;
    };
  }, [user.uid]);

  const loadOperationHistory = async (options?: { silent?: boolean }) => {
    if (options?.silent) {
      setOperationsRefreshing(true);
    } else {
      setOperationsLoading(true);
    }
    setOperationsError(null);

    try {
      const result = await fetchOperationHistory(user.uid, 12);
      setOperations(result.operations ?? []);
    } catch (error) {
      console.error('Failed to load operation history:', error);
      setOperationsError('Unable to load operation activity right now.');
    } finally {
      if (options?.silent) {
        setOperationsRefreshing(false);
      } else {
        setOperationsLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadOperationHistory();
  }, [user.uid]);

  const loadOperationJobs = async (options?: { silent?: boolean }) => {
    if (options?.silent) {
      setOperationJobsRefreshing(true);
    } else {
      setOperationJobsLoading(true);
    }
    setOperationJobsError(null);

    try {
      const result = await fetchOperationJobs(user.uid, 12);
      setOperationJobs(result.jobs ?? []);
    } catch (error) {
      console.error('Failed to load operation jobs:', error);
      setOperationJobsError('Unable to load operation jobs right now.');
    } finally {
      if (options?.silent) {
        setOperationJobsRefreshing(false);
      } else {
        setOperationJobsLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadOperationJobs();
  }, [user.uid]);

  const loadOperationSchedules = async (options?: { silent?: boolean }) => {
    if (!canManageOperations) {
      setOperationSchedules([]);
      setScheduleIntervalInputs({});
      setOperationSchedulesLoading(false);
      setOperationSchedulesRefreshing(false);
      setOperationSchedulesError(null);
      return;
    }

    if (options?.silent) {
      setOperationSchedulesRefreshing(true);
    } else {
      setOperationSchedulesLoading(true);
    }
    setOperationSchedulesError(null);

    try {
      const result = await fetchOperationSchedules(user.uid, 20);
      const schedules = result.schedules ?? [];
      setOperationSchedules(schedules);
      setScheduleIntervalInputs((previous) => {
        const next: Record<string, string> = {};
        schedules.forEach((schedule) => {
          next[schedule.id] = previous[schedule.id] ?? String(schedule.intervalHours ?? 24);
        });
        return next;
      });
    } catch (error) {
      console.error('Failed to load operation schedules:', error);
      setOperationSchedulesError('Unable to load operation schedules right now.');
    } finally {
      if (options?.silent) {
        setOperationSchedulesRefreshing(false);
      } else {
        setOperationSchedulesLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadOperationSchedules();
  }, [user.uid, canManageOperations]);

  const loadOperationMetrics = async (options?: { silent?: boolean }) => {
    if (options?.silent) {
      setOperationMetricsRefreshing(true);
    } else {
      setOperationMetricsLoading(true);
    }
    setOperationMetricsError(null);

    try {
      const result = await fetchOperationMetrics(user.uid, operationMetricsDays);
      setOperationMetrics(result);
    } catch (error) {
      console.error('Failed to load operation metrics:', error);
      setOperationMetricsError('Unable to load operation metrics right now.');
    } finally {
      if (options?.silent) {
        setOperationMetricsRefreshing(false);
      } else {
        setOperationMetricsLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadOperationMetrics();
  }, [user.uid, operationMetricsDays]);

  const persistPreferences = async (nextPrefs: NotificationPrefs) => {
    setPreferences(nextPrefs);
    setSavingPrefs(true);
    setSaveState('idle');

    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          notificationPrefs: nextPrefs,
          notificationPrefsUpdatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setSaveState('saved');
    } catch (error) {
      console.error('Failed to save notification preferences:', error);
      setSaveState('error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const updatePrefs = (updater: (current: NotificationPrefs) => NotificationPrefs) => {
    const next = updater(preferences);
    void persistPreferences(next);
  };

  const updateQuietHour = (key: 'quietHoursStart' | 'quietHoursEnd', value: string) => {
    const parsed = value === '' ? null : Number(value);
    updatePrefs((current) => {
      const next: NotificationPrefs = { ...current, [key]: parsed };
      if (next.quietHoursStart === null || next.quietHoursEnd === null) {
        if (key === 'quietHoursStart' && parsed === null) {
          next.quietHoursEnd = null;
        }
        if (key === 'quietHoursEnd' && parsed === null) {
          next.quietHoursStart = null;
        }
      }
      return next;
    });
  };

  const handleSaveProfile = async () => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      setProfileMessage('Display name cannot be empty.');
      return;
    }

    setProfileSaving(true);
    setProfileMessage(null);

    try {
      await updateProfile(user, { displayName: trimmed });
      await setDoc(
        doc(db, 'users', user.uid),
        { displayName: trimmed, profileUpdatedAt: serverTimestamp() },
        { merge: true },
      );
      setProfileMessage('Profile updated successfully.');
    } catch (error) {
      console.error('Failed to update profile:', error);
      setProfileMessage('Failed to update profile. Please try again.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleClearCache = () => {
    const confirmed = window.confirm('Clear local OliveGuard cache on this browser?');
    if (!confirmed) {
      return;
    }

    let removed = 0;
    for (const key of Object.keys(localStorage)) {
      if (key === 'theme' || key.startsWith('oliveguard:')) {
        localStorage.removeItem(key);
        removed += 1;
      }
    }
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('oliveguard:')) {
        sessionStorage.removeItem(key);
        removed += 1;
      }
    }

    if (removed > 0) {
      setCacheMessage(`Cleared ${removed} local cache item${removed === 1 ? '' : 's'}.`);
    } else {
      setCacheMessage('No removable local cache items were found.');
    }
  };

  const formatOperationDate = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return 'Unknown time';
    }
    return date.toLocaleString();
  };

  const handleRetryJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    setOperationJobsError(null);
    try {
      await retryOperationJob(jobId, user.uid);
      await Promise.all([
        loadOperationJobs({ silent: true }),
        loadOperationHistory({ silent: true }),
      ]);
    } catch (error) {
      console.error('Failed to retry operation job:', error);
      setOperationJobsError(error instanceof Error ? error.message : 'Failed to retry operation job.');
    } finally {
      setRetryingJobId(null);
    }
  };

  const handleCreateSchedule = async () => {
    const intervalHours = Number(scheduleIntervalHours);
    const requiresGrove = scheduleAction !== 'check_alerts';
    const groveId = scheduleGroveId.trim();

    if (!Number.isInteger(intervalHours) || intervalHours < 1 || intervalHours > 168) {
      setOperationSchedulesError('Interval must be between 1 and 168 hours.');
      return;
    }

    if (requiresGrove && !groveId) {
      setOperationSchedulesError('Grove ID is required for grove-specific schedule actions.');
      return;
    }

    setCreatingSchedule(true);
    setScheduleMessage(null);
    setOperationSchedulesError(null);

    try {
      await createOperationSchedule(
        user.uid,
        scheduleAction,
        intervalHours,
        requiresGrove ? groveId : undefined,
        true,
      );
      setScheduleMessage('Automation schedule created.');
      if (!requiresGrove) {
        setScheduleGroveId('');
      }

      await Promise.all([
        loadOperationSchedules({ silent: true }),
        loadOperationJobs({ silent: true }),
        loadOperationMetrics({ silent: true }),
      ]);
    } catch (error) {
      console.error('Failed to create operation schedule:', error);
      setOperationSchedulesError(error instanceof Error ? error.message : 'Failed to create operation schedule.');
    } finally {
      setCreatingSchedule(false);
    }
  };

  const handleToggleScheduleEnabled = async (schedule: OperationSchedule) => {
    setUpdatingScheduleId(schedule.id);
    setScheduleMessage(null);
    setOperationSchedulesError(null);

    try {
      await updateOperationSchedule(schedule.id, user.uid, {
        enabled: !schedule.enabled,
      });
      setScheduleMessage(schedule.enabled ? 'Schedule paused.' : 'Schedule enabled.');
      await loadOperationSchedules({ silent: true });
    } catch (error) {
      console.error('Failed to toggle schedule:', error);
      setOperationSchedulesError(error instanceof Error ? error.message : 'Failed to update schedule state.');
    } finally {
      setUpdatingScheduleId(null);
    }
  };

  const handleUpdateScheduleInterval = async (schedule: OperationSchedule) => {
    const intervalRaw = scheduleIntervalInputs[schedule.id] ?? String(schedule.intervalHours ?? 24);
    const interval = Number(intervalRaw);

    if (!Number.isInteger(interval) || interval < 1 || interval > 168) {
      setOperationSchedulesError('Interval must be between 1 and 168 hours.');
      return;
    }

    setUpdatingScheduleId(schedule.id);
    setScheduleMessage(null);
    setOperationSchedulesError(null);

    try {
      await updateOperationSchedule(schedule.id, user.uid, {
        intervalHours: interval,
      });
      setScheduleMessage(`Schedule interval updated to ${interval}h.`);
      await loadOperationSchedules({ silent: true });
    } catch (error) {
      console.error('Failed to update schedule interval:', error);
      setOperationSchedulesError(error instanceof Error ? error.message : 'Failed to update schedule interval.');
    } finally {
      setUpdatingScheduleId(null);
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    const confirmed = window.confirm('Delete this automation schedule?');
    if (!confirmed) {
      return;
    }

    setDeletingScheduleId(scheduleId);
    setScheduleMessage(null);
    setOperationSchedulesError(null);

    try {
      await deleteOperationSchedule(scheduleId, user.uid);
      setScheduleMessage('Schedule deleted.');
      await loadOperationSchedules({ silent: true });
    } catch (error) {
      console.error('Failed to delete schedule:', error);
      setOperationSchedulesError(error instanceof Error ? error.message : 'Failed to delete schedule.');
    } finally {
      setDeletingScheduleId(null);
    }
  };

  const handleRunScheduleNow = async (scheduleId: string) => {
    setRunningScheduleId(scheduleId);
    setScheduleMessage(null);
    setOperationSchedulesError(null);

    try {
      const result = await runOperationScheduleNow(scheduleId, user.uid);
      setScheduleMessage(`Schedule run queued as job #${result.job.id.slice(0, 8)}.`);
      await Promise.all([
        loadOperationSchedules({ silent: true }),
        loadOperationJobs({ silent: true }),
        loadOperationHistory({ silent: true }),
        loadOperationMetrics({ silent: true }),
      ]);
    } catch (error) {
      console.error('Failed to run schedule:', error);
      setOperationSchedulesError(error instanceof Error ? error.message : 'Failed to run schedule.');
    } finally {
      setRunningScheduleId(null);
    }
  };

  const handleRunDueSchedules = async () => {
    setRunningDueSchedules(true);
    setScheduleMessage(null);
    setOperationSchedulesError(null);

    try {
      const result = await runDueOperationSchedules(user.uid, 10);
      const successText = `Processed ${result.processed} due schedule${result.processed === 1 ? '' : 's'} and queued ${result.createdJobs.length} job${result.createdJobs.length === 1 ? '' : 's'}.`;
      const skippedCount = result.skipped?.length ?? 0;
      const skippedText = skippedCount > 0
        ? ` ${skippedCount} schedule${skippedCount === 1 ? '' : 's'} skipped.`
        : '';
      const failureText = result.failures.length > 0
        ? ` ${result.failures.length} schedule${result.failures.length === 1 ? '' : 's'} failed.`
        : '';
      setScheduleMessage(`${successText}${skippedText}${failureText}`.trim());

      await Promise.all([
        loadOperationSchedules({ silent: true }),
        loadOperationJobs({ silent: true }),
        loadOperationHistory({ silent: true }),
        loadOperationMetrics({ silent: true }),
      ]);
    } catch (error) {
      console.error('Failed to run due schedules:', error);
      setOperationSchedulesError(error instanceof Error ? error.message : 'Failed to run due schedules.');
    } finally {
      setRunningDueSchedules(false);
    }
  };

  const handleLookupRole = async () => {
    const target = roleTargetUserId.trim();
    if (!target) {
      setRoleLookupError('Please enter a target user ID.');
      return;
    }

    setRoleLookupLoading(true);
    setRoleLookupError(null);
    setRoleUpdateMessage(null);
    try {
      const profile = await fetchUserRoleProfile(target);
      setRoleLookupResult(profile);
      setRoleUpdateValue(normalizeRole(profile.role));
    } catch (error) {
      console.error('Role lookup failed:', error);
      setRoleLookupResult(null);
      setRoleLookupError(error instanceof Error ? error.message : 'Role lookup failed.');
    } finally {
      setRoleLookupLoading(false);
    }
  };

  const handleUpdateRole = async () => {
    const target = roleLookupResult?.userId || roleTargetUserId.trim();
    if (!target) {
      setRoleLookupError('Please enter a target user ID before updating.');
      return;
    }

    setRoleUpdateSaving(true);
    setRoleUpdateMessage(null);
    setRoleLookupError(null);
    try {
      const result = await updateUserRole(target, roleUpdateValue);
      setRoleLookupResult(result);
      if (target === user.uid) {
        setUserRoles(result.roles);
      }

      if (result.claimsSynced) {
        setRoleUpdateMessage(`Role updated to ${result.role}.`);
      } else {
        setRoleUpdateMessage(`Role updated to ${result.role}, but claim sync warning: ${result.claimsError ?? 'unknown error'}.`);
      }

      void loadOperationHistory({ silent: true });
    } catch (error) {
      console.error('Role update failed:', error);
      setRoleUpdateMessage(error instanceof Error ? error.message : 'Role update failed.');
    } finally {
      setRoleUpdateSaving(false);
    }
  };

  if (loadingPrefs) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-olive-600" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6 md:space-y-8 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">System Settings</h2>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Manage your profile, visual preferences, and notification controls.
          </p>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <PersistenceIcon className={`w-4 h-4 ${persistenceStatus.className}`} />
          <span className="text-slate-600 dark:text-slate-300">{persistenceStatus.label}</span>
        </div>
      </div>

      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="h-14 w-14 rounded-xl bg-olive-100 dark:bg-olive-900/40 flex items-center justify-center flex-shrink-0">
              <UserIcon className="w-7 h-7 text-olive-700 dark:text-olive-300" />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-semibold text-slate-900 dark:text-white truncate">
                {displayName.trim() || user.displayName || 'OliveGuard User'}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
            <label className="block">
              <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">
                Display Name
              </span>
              <input
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
              />
            </label>
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={profileSaving}
              className="h-10 px-4 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {profileSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save profile
            </button>
          </div>
        </div>

        {profileMessage && (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{profileMessage}</p>
        )}
      </section>

      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
        <div className="flex items-center gap-2">
          {isDarkMode ? <Moon className="w-5 h-5 text-slate-600 dark:text-slate-300" /> : <Sun className="w-5 h-5 text-amber-500" />}
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Appearance</h3>
        </div>

        <div className="flex items-center justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Dark Mode</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Use a low-glare interface for evening field sessions.</p>
          </div>
          <ToggleSwitch enabled={isDarkMode} onToggle={toggleTheme} />
        </div>
      </section>

      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Bell className="w-5 h-5 text-slate-600 dark:text-slate-300" />
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Notifications</h3>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Push Notifications</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Enable disease and environmental alerts.</p>
            </div>
            <ToggleSwitch
              enabled={preferences.pushEnabled}
              onToggle={() => updatePrefs((current) => ({ ...current, pushEnabled: !current.pushEnabled }))}
            />
          </div>

          <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Minimum Severity</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Reduce noise by receiving critical alerts only.</p>
              </div>
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => updatePrefs((current) => ({ ...current, severityThreshold: 'watch' }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${preferences.severityThreshold === 'watch'
                    ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                    }`}
                >
                  All alerts
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs((current) => ({ ...current, severityThreshold: 'anomaly' }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${preferences.severityThreshold === 'anomaly'
                    ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                    }`}
                >
                  Critical only
                </button>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              <Clock3 className="w-4 h-4 text-slate-500" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Quiet Hours</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Start</span>
                <select
                  value={preferences.quietHoursStart ?? ''}
                  disabled={!preferences.pushEnabled}
                  onChange={(event) => updateQuietHour('quietHoursStart', event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500 disabled:opacity-60"
                >
                  <option value="">Off</option>
                  {hourOptions.map((option) => (
                    <option key={`start-${option.value}`} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">End</span>
                <select
                  value={preferences.quietHoursEnd ?? ''}
                  disabled={!preferences.pushEnabled}
                  onChange={(event) => updateQuietHour('quietHoursEnd', event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500 disabled:opacity-60"
                >
                  <option value="">Off</option>
                  {hourOptions.map((option) => (
                    <option key={`end-${option.value}`} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Set both start and end times to pause notifications during rest windows.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-slate-600 dark:text-slate-300" />
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Alert Types</h3>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {ALERT_TYPES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.key}
                className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center flex-shrink-0">
                    <Icon className={`w-4 h-4 ${item.colorClass}`} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.label}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.description}</p>
                  </div>
                </div>
                <ToggleSwitch
                  enabled={preferences.enabledTypes[item.key]}
                  disabled={!preferences.pushEnabled}
                  onToggle={() =>
                    updatePrefs((current) => ({
                      ...current,
                      enabledTypes: {
                        ...current.enabledTypes,
                        [item.key]: !current.enabledTypes[item.key],
                      },
                    }))
                  }
                />
              </div>
            );
          })}
        </div>
      </section>

      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Trash2 className="w-5 h-5 text-slate-600 dark:text-slate-300" />
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Data</h3>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Clear Local Cache</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Remove browser-only OliveGuard settings and temporary data.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearCache}
            className="h-10 px-4 rounded-lg border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 text-sm font-medium"
          >
            Clear cache
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Session</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign out from this browser and return to authentication.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>

        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Operations Activity</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Recent backend actions (sync, health checks, and alert workflows).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadOperationHistory({ silent: true })}
              disabled={operationsRefreshing}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${operationsRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {operationsLoading ? (
            <div className="py-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading operation activity...
            </div>
          ) : operationsError ? (
            <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3 text-xs text-red-700 dark:text-red-300">
              {operationsError}
            </div>
          ) : operations.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No operation history available yet.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {operations.map((entry) => {
                const isSuccess = entry.status === 'success';
                return (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {OPERATION_LABELS[entry.action] ?? entry.action}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{formatOperationDate(entry.date)}</p>
                    </div>
                    <span
                      className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${isSuccess
                        ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
                        : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                        }`}
                    >
                      {entry.status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Live Operation Jobs</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Queue and execution status for long-running orchard operations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadOperationJobs({ silent: true })}
              disabled={operationJobsRefreshing}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${operationJobsRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {operationJobsLoading ? (
            <div className="py-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading operation jobs...
            </div>
          ) : operationJobsError ? (
            <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3 text-xs text-red-700 dark:text-red-300">
              {operationJobsError}
            </div>
          ) : operationJobs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No operation jobs available yet.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {operationJobs.map((job) => {
                const isDeadLettered = Boolean(job.deadLetteredAt);
                const isRetryScheduled = Boolean(job.willRetry && job.nextRetryAt);
                const statusClass =
                  isDeadLettered
                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    : job.status === 'completed'
                    ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
                    : job.status === 'failed'
                      ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                      : job.status === 'running'
                        ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                        : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300';

                return (
                  <div
                    key={job.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {OPERATION_LABELS[job.action] ?? job.action}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Job #{job.id.slice(0, 8)} • {formatOperationDate(job.createdAt ?? '')}</p>
                        {typeof job.attempt === 'number' && typeof job.maxAttempts === 'number' && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">Attempt {job.attempt}/{job.maxAttempts}</p>
                        )}
                      </div>
                      <span className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${statusClass}`}>
                        {isDeadLettered ? 'dead-lettered' : job.status}
                      </span>
                    </div>

                    {job.errorMessage && (
                      <p className="text-xs text-red-600 dark:text-red-300">{job.errorMessage}</p>
                    )}

                    {job.retryScheduleError && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        Retry scheduling issue: {job.retryScheduleError}
                      </p>
                    )}

                    {isRetryScheduled && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        Auto-retry scheduled for {formatOperationDate(job.nextRetryAt ?? '')}
                        {job.retryBackoffSeconds != null ? ` (in ~${job.retryBackoffSeconds}s)` : ''}.
                      </p>
                    )}

                    {isDeadLettered && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Dead-lettered at {formatOperationDate(job.deadLetteredAt ?? '')}
                        {job.deadLetterReason ? ` (${job.deadLetterReason})` : ''}.
                      </p>
                    )}

                    {job.status === 'failed' && !job.willRetry && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => void handleRetryJob(job.id)}
                          disabled={retryingJobId === job.id}
                          className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2"
                        >
                          {retryingJobId === job.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                          {isDeadLettered ? 'Retry Dead-letter Job' : 'Retry Job'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {canManageOperations && (
          <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Operation Automation</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create recurring jobs and trigger due schedules without terminal access.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadOperationSchedules({ silent: true })}
                  disabled={operationSchedulesRefreshing}
                  className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${operationSchedulesRefreshing ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunDueSchedules()}
                  disabled={runningDueSchedules}
                  className="h-9 px-3 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-xs font-medium inline-flex items-center gap-2 disabled:opacity-70"
                >
                  {runningDueSchedules ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  Run due now
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_140px_1fr_auto] gap-2 items-end">
              <label className="block">
                <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Action</span>
                <select
                  value={scheduleAction}
                  onChange={(event) => setScheduleAction(event.target.value as OperationJobAction)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
                >
                  {SCHEDULE_ACTION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Interval (h)</span>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={scheduleIntervalHours}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setScheduleIntervalHours(Number.isNaN(next) ? 1 : next);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
                />
              </label>

              <label className="block">
                <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Grove ID (optional)</span>
                <input
                  type="text"
                  value={scheduleGroveId}
                  onChange={(event) => setScheduleGroveId(event.target.value)}
                  disabled={scheduleAction === 'check_alerts'}
                  placeholder={scheduleAction === 'check_alerts' ? 'Not required for alerts checks' : 'Required for grove-scoped actions'}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500 disabled:opacity-60"
                />
              </label>

              <button
                type="button"
                onClick={() => void handleCreateSchedule()}
                disabled={creatingSchedule}
                className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {creatingSchedule ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock3 className="w-4 h-4" />}
                Add schedule
              </button>
            </div>

            {scheduleMessage && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                {scheduleMessage}
              </div>
            )}

            {operationSchedulesError && (
              <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3 text-xs text-red-700 dark:text-red-300">
                {operationSchedulesError}
              </div>
            )}

            {operationSchedulesLoading ? (
              <div className="py-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading automation schedules...
              </div>
            ) : operationSchedules.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No schedules created yet.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {operationSchedules.map((schedule) => {
                  const isUpdating = updatingScheduleId === schedule.id;
                  const isDeleting = deletingScheduleId === schedule.id;
                  const isRunning = runningScheduleId === schedule.id;
                  const isBusy = isUpdating || isDeleting || isRunning;
                  const groveScope = typeof schedule.payload?.groveId === 'string' && schedule.payload.groveId
                    ? schedule.payload.groveId
                    : 'All groves';

                  return (
                    <div
                      key={schedule.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {OPERATION_LABELS[schedule.action] ?? schedule.action}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Every {schedule.intervalHours}h • Scope: {groveScope}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Next run: {schedule.nextRunAt ? formatOperationDate(schedule.nextRunAt) : 'Paused'}
                          </p>
                          {schedule.lastRunAt && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Last run: {formatOperationDate(schedule.lastRunAt)}
                            </p>
                          )}
                        </div>
                        <span className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${schedule.enabled
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                          }`}>
                          {schedule.enabled ? 'enabled' : 'paused'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-[140px_auto_auto_auto_auto] gap-2 items-end">
                        <label className="block">
                          <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Interval (h)</span>
                          <input
                            type="number"
                            min={1}
                            max={168}
                            value={scheduleIntervalInputs[schedule.id] ?? String(schedule.intervalHours ?? 24)}
                            onChange={(event) => {
                              const value = event.target.value;
                              setScheduleIntervalInputs((previous) => ({
                                ...previous,
                                [schedule.id]: value,
                              }));
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => void handleUpdateScheduleInterval(schedule)}
                          disabled={isBusy}
                          className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          Save interval
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleScheduleEnabled(schedule)}
                          disabled={isBusy}
                          className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock3 className="w-3.5 h-3.5" />}
                          {schedule.enabled ? 'Pause' : 'Enable'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleRunScheduleNow(schedule.id)}
                          disabled={isBusy}
                          className="h-10 px-3 rounded-lg border border-olive-300 dark:border-olive-700 text-olive-700 dark:text-olive-300 hover:bg-olive-50 dark:hover:bg-olive-900/20 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                          Run now
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteSchedule(schedule.id)}
                          disabled={isBusy}
                          className="h-10 px-3 rounded-lg border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Operations Observability</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reliability and throughput metrics for operation jobs.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={operationMetricsDays}
                onChange={(event) => setOperationMetricsDays(Number(event.target.value))}
                className="h-9 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
              >
                <option value={7}>Last 7 days</option>
                <option value={14}>Last 14 days</option>
                <option value={30}>Last 30 days</option>
              </select>
              <button
                type="button"
                onClick={() => void loadOperationMetrics({ silent: true })}
                disabled={operationMetricsRefreshing}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${operationMetricsRefreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {operationMetricsLoading ? (
            <div className="py-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading operation metrics...
            </div>
          ) : operationMetricsError ? (
            <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3 text-xs text-red-700 dark:text-red-300">
              {operationMetricsError}
            </div>
          ) : !operationMetrics ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No operation metrics available yet.</p>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-2">
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Total Jobs</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">{operationMetrics.total}</p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Completed</p>
                  <p className="text-xl font-bold text-emerald-600 dark:text-emerald-300 mt-1">{operationMetrics.completed}</p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Failed</p>
                  <p className="text-xl font-bold text-red-600 dark:text-red-300 mt-1">{operationMetrics.failed}</p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Success Rate</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">{operationMetrics.successRate.toFixed(1)}%</p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Avg Duration</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                    {operationMetrics.averageDurationSeconds != null ? `${operationMetrics.averageDurationSeconds.toFixed(1)}s` : 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Active</p>
                  <p className="text-xl font-bold text-blue-600 dark:text-blue-300 mt-1">
                    {operationMetrics.running + operationMetrics.queued}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Dead-lettered</p>
                  <p className="text-xl font-bold text-slate-700 dark:text-slate-200 mt-1">{operationMetrics.deadLettered}</p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                  <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Breakdown by Action</p>
                </div>
                {Object.keys(operationMetrics.byAction).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No action-level metrics in this time window.</p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(operationMetrics.byAction).map(([action, entry]) => (
                      <div
                        key={action}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {OPERATION_LABELS[action] ?? action}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Total {entry.total} • Completed {entry.completed} • Failed {entry.failed} • Running {entry.running} • Queued {entry.queued} • Dead-lettered {entry.deadLettered}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Recent Failures</p>
                {operationMetrics.recentFailures.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No failed jobs in this period.</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {operationMetrics.recentFailures.map((failure) => (
                      <div
                        key={failure.id}
                        className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-2"
                      >
                        <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                          {OPERATION_LABELS[failure.action] ?? failure.action}
                        </p>
                        <p className="text-xs text-red-700/90 dark:text-red-200/90 mt-1">
                          {failure.errorMessage || 'Unknown failure error.'}
                        </p>
                        <p className="text-[11px] text-red-700/80 dark:text-red-200/80 mt-1">
                          {failure.createdAt ? formatOperationDate(failure.createdAt) : 'Unknown time'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {isCurrentUserAdmin && (
          <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Role Management (Admin)</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Lookup a user by UID and assign access roles.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
              <input
                type="text"
                value={roleTargetUserId}
                onChange={(event) => setRoleTargetUserId(event.target.value)}
                placeholder="Target user UID"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
              />
              <button
                type="button"
                onClick={() => void handleLookupRole()}
                disabled={roleLookupLoading}
                className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center justify-center gap-2"
              >
                {roleLookupLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                Lookup
              </button>
            </div>

            {roleLookupError && (
              <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3 text-xs text-red-700 dark:text-red-300">
                {roleLookupError}
              </div>
            )}

            {roleLookupResult && (
              <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Target User</p>
                    <p className="text-sm text-slate-800 dark:text-slate-100 break-all">{roleLookupResult.userId}</p>
                  </div>
                  <span className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${roleLookupResult.isAdmin
                    ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                    }`}>
                    Current: {roleLookupResult.role}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
                  <label className="block">
                    <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Assign Role</span>
                    <select
                      value={roleUpdateValue}
                      onChange={(event) => setRoleUpdateValue(normalizeRole(event.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
                    >
                      <option value="user">user</option>
                      <option value="operator">operator</option>
                      <option value="admin">admin</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleUpdateRole()}
                    disabled={roleUpdateSaving}
                    className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70"
                  >
                    {roleUpdateSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                    Apply Role
                  </button>
                </div>

                {roleUpdateMessage && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">{roleUpdateMessage}</p>
                )}
              </div>
            )}
          </div>
        )}

        {cacheMessage && (
          <p className="text-sm text-slate-600 dark:text-slate-300">{cacheMessage}</p>
        )}
      </section>

      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Info className="w-5 h-5 text-slate-600 dark:text-slate-300" />
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">About</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">API Server</p>
            <p className="text-slate-800 dark:text-slate-100 mt-1 break-all">
              {import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">App Version</p>
            <p className="text-slate-800 dark:text-slate-100 mt-1">{import.meta.env.VITE_APP_VERSION ?? '1.0.0'}</p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">Access Role</p>
            <p className="text-slate-800 dark:text-slate-100 mt-1">
              {userRoles.length > 0 ? userRoles.join(', ') : 'user'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 md:col-span-2">
            <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">Connected Account</p>
            <p className="text-slate-800 dark:text-slate-100 mt-1 break-all">{user.email}</p>
          </div>
        </div>
      </section>
    </div>
  );
};
