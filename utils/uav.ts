import type { FlightPlan, FlightPlanOptions } from '../services/apiService';

export type InspectionStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';
export type ProcessingStatus = 'not_uploaded' | 'uploaded' | 'processing' | 'reviewed';

export interface InspectionArtifact {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  source: 'manual' | 'auto';
  status: 'uploaded' | 'processing' | 'reviewed';
  uploadedAt: string;
  url?: string;
}

export interface InspectionResultsSummary {
  treesAnalyzed: number;
  anomalyTrees: number;
  healthyTrees: number;
  avgConfidence?: number;
  generatedAt?: string;
}

export interface InspectionPlan {
  id: string;
  groveName: string;
  groveId: string;
  status: InspectionStatus;
  processingStatus: ProcessingStatus;
  plannedDate: string;
  notes: string;
  triggerAlertId?: string;
  artifacts: InspectionArtifact[];
  resultsSummary?: InspectionResultsSummary | null;
  flightPlan?: FlightPlan | null;
}

export interface AlertItem {
  id: string;
  groveName: string;
  groveId: string;
  severity: string;
  message: string;
}

export interface BadgeStyle { bg: string; text: string; label: string }

export const STATUS_CONFIG: Record<InspectionStatus, BadgeStyle> = {
  planned: { bg: 'bg-blue-50 dark:bg-blue-900/20', text: 'text-blue-700 dark:text-blue-400', label: 'Planned' },
  in_progress: { bg: 'bg-yellow-50 dark:bg-yellow-900/20', text: 'text-yellow-700 dark:text-yellow-400', label: 'In Progress' },
  completed: { bg: 'bg-green-50 dark:bg-green-900/20', text: 'text-green-700 dark:text-green-400', label: 'Completed' },
  cancelled: { bg: 'bg-slate-50 dark:bg-slate-700/30', text: 'text-slate-500 dark:text-slate-400', label: 'Cancelled' },
};

export const PROCESSING_CONFIG: Record<ProcessingStatus, BadgeStyle> = {
  not_uploaded: { bg: 'bg-slate-50 dark:bg-slate-700/30', text: 'text-slate-500 dark:text-slate-400', label: 'No Upload' },
  uploaded: { bg: 'bg-indigo-50 dark:bg-indigo-900/20', text: 'text-indigo-700 dark:text-indigo-400', label: 'Uploaded' },
  processing: { bg: 'bg-amber-50 dark:bg-amber-900/20', text: 'text-amber-700 dark:text-amber-400', label: 'Processing' },
  reviewed: { bg: 'bg-emerald-50 dark:bg-emerald-900/20', text: 'text-emerald-700 dark:text-emerald-400', label: 'Reviewed' },
};

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const size = bytes / Math.pow(1024, exp);
  return `${size.toFixed(size >= 10 || exp === 0 ? 0 : 1)} ${units[exp]}`;
}

function toDateLabel(value: any): string {
  const date = value?.toDate?.() ?? (typeof value === 'string' ? new Date(value) : null);
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : 'TBD';
}

const textOr = <T,>(value: unknown, fallback: T) => (typeof value === 'string' ? value : fallback);

function normalizeArtifact(item: any, fallbackId: string): InspectionArtifact {
  return {
    id: textOr(item.id, fallbackId),
    fileName: textOr(item.fileName, 'artifact'),
    mimeType: textOr(item.mimeType, 'application/octet-stream'),
    size: typeof item.size === 'number' ? item.size : 0,
    source: item.source === 'auto' ? 'auto' : 'manual',
    status: item.status === 'processing' || item.status === 'reviewed' ? item.status : 'uploaded',
    uploadedAt: textOr(item.uploadedAt, new Date().toISOString()),
    url: textOr(item.url, undefined),
  };
}

function normalizeSummary(summary: any): InspectionResultsSummary | null {
  if (!summary || typeof summary !== 'object') return null;
  return {
    treesAnalyzed: Number(summary.treesAnalyzed ?? 0),
    anomalyTrees: Number(summary.anomalyTrees ?? 0),
    healthyTrees: Number(summary.healthyTrees ?? 0),
    avgConfidence: summary.avgConfidence != null ? Number(summary.avgConfidence) : undefined,
    generatedAt: textOr(summary.generatedAt, undefined),
  };
}

/** État du traitement d'un ancien document qui ne l'enregistrait pas. */
function guessProcessingStatus(summary: InspectionResultsSummary | null, artifacts: InspectionArtifact[]): ProcessingStatus {
  if (summary) return 'reviewed';
  return artifacts.length > 0 ? 'uploaded' : 'not_uploaded';
}

/** Document Firestore, parfois incomplet, transformé en inspection affichable. */
export function normalizeInspection(id: string, data: any): InspectionPlan {
  const rawArtifacts: any[] = Array.isArray(data.artifacts) ? data.artifacts : [];
  const artifacts = rawArtifacts.map((item, idx) => normalizeArtifact(item, `${id}-artifact-${idx}`));
  const resultsSummary = normalizeSummary(data.resultsSummary);
  return {
    id,
    groveName: data.groveName ?? 'Unknown Grove',
    groveId: data.groveId ?? '',
    status: STATUS_CONFIG[data.status as InspectionStatus] ? data.status : 'planned',
    processingStatus: data.processingStatus || guessProcessingStatus(resultsSummary, artifacts),
    plannedDate: toDateLabel(data.plannedDate),
    notes: data.notes ?? '',
    triggerAlertId: data.triggerAlertId,
    artifacts,
    resultsSummary,
    flightPlan: data.flightPlan && typeof data.flightPlan === 'object' ? data.flightPlan : null,
  };
}

/** Champs du résumé, tels que saisis. */
export const EMPTY_SUMMARY = { treesAnalyzed: '', anomalyTrees: '', healthyTrees: '', avgConfidence: '' };
export type SummaryForm = typeof EMPTY_SUMMARY;

export function summaryToForm(summary: InspectionResultsSummary | null | undefined): SummaryForm {
  if (!summary) return EMPTY_SUMMARY;
  return {
    treesAnalyzed: String(summary.treesAnalyzed),
    anomalyTrees: String(summary.anomalyTrees),
    healthyTrees: String(summary.healthyTrees),
    avgConfidence: summary.avgConfidence != null ? String(summary.avgConfidence) : '',
  };
}

/** Résumé à enregistrer, ou null si les nombres saisis sont incohérents. */
export function parseSummary(form: SummaryForm): InspectionResultsSummary | null {
  const treesAnalyzed = Number(form.treesAnalyzed || 0);
  const anomalyTrees = Number(form.anomalyTrees || 0);
  const healthyTrees = Number(form.healthyTrees || 0);
  const avgConfidence = form.avgConfidence ? Number(form.avgConfidence) : undefined;

  const outOfRange = (value: number, max: number) => value < 0 || value > max;
  if (treesAnalyzed < 0 || outOfRange(anomalyTrees, treesAnalyzed) || outOfRange(healthyTrees, treesAnalyzed)) return null;
  if (avgConfidence != null && outOfRange(avgConfidence, 100)) return null;
  return { treesAnalyzed, anomalyTrees, healthyTrees, avgConfidence, generatedAt: new Date().toISOString() };
}

/** Réglages du vol, tels que saisis. */
export const DEFAULT_FLIGHT = { altitude: '60', gsd: '5', sideOverlap: '70', frontOverlap: '80' };
export type FlightForm = typeof DEFAULT_FLIGHT;

/** Réglages envoyés à l'API : sans les valeurs vides, pour lui laisser ses valeurs par défaut. */
export function flightOptions(form: FlightForm): FlightPlanOptions {
  const options: FlightPlanOptions = {
    altitudeM: Number(form.altitude) || undefined,
    gsdCm: Number(form.gsd) || undefined,
    sideOverlapPct: Number(form.sideOverlap),
    frontOverlapPct: Number(form.frontOverlap),
  };
  return Object.fromEntries(
    Object.entries(options).filter(([, v]) => typeof v === 'number' && !Number.isNaN(v))
  ) as FlightPlanOptions;
}

/** Fichiers choisis sur l'ordinateur, tels qu'ils sont enregistrés dans la mission. */
export function filesToArtifacts(files: File[]): InspectionArtifact[] {
  const uploadedAt = new Date().toISOString();
  return files.map((file, idx) => ({
    id: `local-${Date.now()}-${idx}`,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    source: 'manual',
    status: 'uploaded',
    uploadedAt,
  }));
}
