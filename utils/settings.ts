import type { OperationJob, OperationJobAction, UserRoleValue } from '../types';

// Règles de la page Settings, sans interface (PA-31) : elles se testent sans navigateur.

export type AlertTypeKey =
  | 'vi_decline'
  | 'disease_detection'
  | 'weather_frost'
  | 'weather_heat'
  | 'weather_fungal'
  | 'weather_storm';

export type SeverityThreshold = 'watch' | 'anomaly';
export type QuietHourKey = 'quietHoursStart' | 'quietHoursEnd';

export interface NotificationPrefs {
  pushEnabled: boolean;
  severityThreshold: SeverityThreshold;
  enabledTypes: Record<AlertTypeKey, boolean>;
  quietHoursStart: number | null;
  quietHoursEnd: number | null;
  mutedGroves: string[];
}

export const DEFAULT_PREFERENCES: NotificationPrefs = {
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

export const OPERATION_LABELS: Record<string, string> = {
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

export const SCHEDULE_ACTION_OPTIONS: Array<{ value: OperationJobAction; label: string }> = [
  { value: 'check_alerts', label: 'All-Grove Alert Check' },
  { value: 'sync_and_compute', label: 'Sync + Compute Health' },
  { value: 'sync_satellite', label: 'Satellite Sync' },
  { value: 'compute_health', label: 'Grove Health Check' },
];

export function extractRoleLabels(userData: Record<string, unknown> | null | undefined): string[] {
  if (!userData) return [];

  const roleLabels = new Set<string>();
  const rolesField = Array.isArray(userData.roles) ? userData.roles : [];
  for (const value of [userData.role, ...rolesField]) {
    if (typeof value === 'string' && value.trim()) {
      roleLabels.add(value.trim());
    }
  }
  if (userData.isAdmin === true) {
    roleLabels.add('admin');
  }
  return Array.from(roleLabels);
}

export function normalizeRole(value: string): UserRoleValue {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'admin') return 'admin';
  if (normalized === 'operator') return 'operator';
  return 'user';
}

export function mergePreferences(raw: unknown): NotificationPrefs {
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

/** Valeur d'une liste d'heures : vide = « Off ». Éteindre une borne éteint aussi l'autre. */
export function withQuietHour(current: NotificationPrefs, key: QuietHourKey, value: string): NotificationPrefs {
  if (value === '') {
    return { ...current, quietHoursStart: null, quietHoursEnd: null };
  }
  return { ...current, [key]: Number(value) };
}

export function formatOperationDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
}

export function isValidInterval(hours: number): boolean {
  return Number.isInteger(hours) && hours >= 1 && hours <= 168;
}

const plural = (count: number) => (count === 1 ? '' : 's');

export function describeDueRun(result: { processed: number; createdJobs: unknown[]; skipped?: unknown[]; failures: unknown[] }): string {
  const skipped = result.skipped?.length ?? 0;
  const failed = result.failures.length;
  const parts = [
    `Processed ${result.processed} due schedule${plural(result.processed)} and queued ${result.createdJobs.length} job${plural(result.createdJobs.length)}.`,
  ];
  if (skipped > 0) parts.push(`${skipped} schedule${plural(skipped)} skipped.`);
  if (failed > 0) parts.push(`${failed} schedule${plural(failed)} failed.`);
  return parts.join(' ');
}

const QUEUED_CLASS = 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300';
const JOB_STATUS_CLASSES: Record<string, string> = {
  completed: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
  failed: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
  running: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
};

/** Couleurs du badge d'une tâche ; une tâche abandonnée passe avant son statut. */
export function jobStatusClass(job: Pick<OperationJob, 'status' | 'deadLetteredAt'>): string {
  if (job.deadLetteredAt) return 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200';
  return JOB_STATUS_CLASSES[job.status] ?? QUEUED_CLASS;
}
