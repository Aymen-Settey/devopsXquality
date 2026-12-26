import type { GroveParcel, TreatmentPlan } from '../types';
import { geoJsonToLatLng, getCoordinateRing } from './geo';

// Règles de la page Satellite, sans interface (PA-31) : elles se testent sans carte ni navigateur.

export interface AnalysisItem {
  id: string;
  diseaseName: string;
  confidence: number;
  imageUrl?: string;
  timestamp?: any;
  location?: { lat: number; lng: number };
  groveId?: string;
}

export interface MarkerState {
  visible: boolean;
  status: 'none' | 'active' | 'completed';
}

export function formatDateTime(value: any): string {
  if (!value) return 'Never';
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

/** Analyse visée par un plan : son identifiant, sinon la première de la même parcelle et de la même maladie. */
function resolveAnalysisId(plan: TreatmentPlan, analyses: AnalysisItem[]): string | undefined {
  if (plan.analysisId || !plan.groveId) return plan.analysisId || undefined;
  return analyses.find((a) => a.groveId === plan.groveId && a.diseaseName === plan.diseaseName)?.id;
}

function nextMarkerState(plan: TreatmentPlan, current: MarkerState | undefined): MarkerState {
  // Un plan archivé ne masque l'analyse que si aucun autre plan ne la concerne.
  if (plan.status === 'archived') return current ?? { visible: false, status: 'none' };
  const completed = plan.status === 'completed' || current?.status === 'completed';
  return { visible: true, status: completed ? 'completed' : 'active' };
}

/** Pour chaque analyse concernée par un plan : visible ou non sur la carte, et état de son traitement. */
export function computeMarkerStates(plans: TreatmentPlan[], analyses: AnalysisItem[]): Map<string, MarkerState> {
  const states = new Map<string, MarkerState>();
  for (const plan of plans) {
    const id = resolveAnalysisId(plan, analyses);
    if (id) states.set(id, nextMarkerState(plan, states.get(id)));
  }
  return states;
}

export interface GroveHealth {
  healthStatus: string;
  lastNdvi: number | null;
}

export function readHealth(raw: unknown): GroveHealth {
  const health = (raw ?? {}) as Record<string, unknown>;
  return {
    healthStatus: String(health.healthStatus ?? 'unknown'),
    lastNdvi: typeof health.lastNdvi === 'number' ? health.lastNdvi : null,
  };
}

/** « Healthy (NDVI 0.700) », ou « Unknown » sans mesure. */
export function describeHealth({ healthStatus, lastNdvi }: GroveHealth): string {
  const status = `${healthStatus.charAt(0).toUpperCase()}${healthStatus.slice(1)}`;
  return lastNdvi == null ? status : `${status} (NDVI ${lastNdvi.toFixed(3)})`;
}

const HEALTH_DISPLAY: Record<string, { label: string; color: string }> = {
  healthy: { label: 'Healthy', color: 'text-green-700 dark:text-green-400' },
  watch: { label: 'Watch', color: 'text-yellow-700 dark:text-yellow-400' },
  anomaly: { label: 'Anomaly', color: 'text-red-700 dark:text-red-400' },
  unknown: { label: 'No data', color: 'text-slate-500 dark:text-slate-400' },
};

export function healthDisplay(status: string | undefined) {
  return HEALTH_DISPLAY[status ?? 'unknown'] ?? HEALTH_DISPLAY.unknown;
}

/** Centre d'une parcelle (moyenne des sommets), pour la météo. */
export function groveCenter(grove: GroveParcel): { lat: number; lng: number } {
  const points = geoJsonToLatLng(getCoordinateRing(grove.geometry));
  const mean = (axis: 0 | 1) => points.reduce((sum, point) => sum + point[axis], 0) / points.length;
  return { lat: mean(0), lng: mean(1) };
}
