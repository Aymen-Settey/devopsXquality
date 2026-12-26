import {
  AITreatmentStep,
  DiseasePrediction,
  VIDataPoint,
  Alert,
  OperationJob,
  OperationJobAction,
  OperationHistoryItem,
  OperationMetrics,
  OperationSchedule,
  UserRoleProfile,
  UserRoleUpdateResult,
  UserRoleValue,
} from '../types';
import { auth } from '../firebaseConfig';

const API_BASE_URL = 'http://localhost:8000';

async function getAuthHeaders(existing?: HeadersInit): Promise<HeadersInit> {
  const headers = new Headers(existing ?? {});
  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    } catch (error) {
      console.warn('Unable to attach auth token to API request:', error);
    }
  }
  return headers;
}

async function fetchWithAuth(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = await getAuthHeaders(init.headers);
  return fetch(input, { ...init, headers });
}

/**
 * Sends an image to the custom FastAPI backend for disease analysis.
 * @param imageFile - The file object from the input.
 * @param userId - The current user's ID for logging.
 */
export async function analyzeImageWithAI(
  imageFile: File,
  userId: string,
  location?: { lat: number; lng: number; groveId?: string } | null,
): Promise<DiseasePrediction> {
  const formData = new FormData();
  formData.append('file', imageFile);
  formData.append('userId', userId);
  if (location) {
    formData.append('latitude', String(location.lat));
    formData.append('longitude', String(location.lng));
    if (location.groveId) {
      formData.append('groveId', location.groveId);
    }
  }

  try {
    const response = await fetchWithAuth(`${API_BASE_URL}/analyze`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || 'Analysis failed');
    }

    const data = await response.json();
    
    // Ensure the response matches our DiseasePrediction interface
    return {
      analysisId: data.analysisId,
      diseaseName: data.diseaseName,
      confidence: data.confidence,
      severity: data.severity,
      description: data.description,
      imageUrl: data.imageUrl // Optional in type, useful for frontend
    };
  } catch (error) {
    console.error('API Error:', error);
    throw error;
  }
}

/**
 * Delete an analysis and cascade-delete related alerts and treatment plans.
 */
export async function deleteAnalysis(
  analysisId: string,
  userId: string,
): Promise<{ success: boolean; deletedAlerts: number; deletedPlans: number }> {
  const res = await fetchWithAuth(
    `${API_BASE_URL}/analysis/${analysisId}?userId=${userId}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to delete analysis');
  }
  return res.json();
}

/**
 * Fetch NDVI/NDRE/EVI/NDMI time series for a grove.
 */
export async function fetchNdviTimeseries(
  groveId: string,
  startDate: string,
  endDate: string
): Promise<VIDataPoint[]> {
  const res = await fetchWithAuth(
    `${API_BASE_URL}/groves/${groveId}/ndvi-timeseries?start_date=${startDate}&end_date=${endDate}`
  );
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch NDVI timeseries');
  }
  const data = await res.json();
  return data.timeseries;
}

/**
 * Fetch NDVI color-mapped image for a grove on a specific date.
 */
export async function fetchNdviMap(
  groveId: string,
  date: string
): Promise<{ imageBase64: string; bounds: [[number, number], [number, number]] }> {
  const res = await fetchWithAuth(`${API_BASE_URL}/groves/${groveId}/ndvi-map?date=${date}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch NDVI map');
  }
  return res.json();
}

/**
 * Trigger a full 6-month satellite data sync for a grove.
 */
export async function syncGroveTimeseries(
  groveId: string
): Promise<{ synced: number; dateRange: { start: string; end: string } }> {
  const res = await fetchWithAuth(`${API_BASE_URL}/groves/${groveId}/sync-satellite`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to sync satellite data');
  }
  return res.json();
}

/**
 * Get health status for a single grove.
 */
export async function fetchGroveHealth(groveId: string): Promise<{
  healthStatus: string;
  lastNdvi: number | null;
  baselineNdvi: number | null;
  deviation: number;
  message: string;
}> {
  const res = await fetchWithAuth(`${API_BASE_URL}/groves/${groveId}/health`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch grove health');
  }
  return res.json();
}

/**
 * Run anomaly detection on all groves for a user.
 */
export async function checkAlerts(userId: string): Promise<{
  checked: number;
  newAlerts: number;
  alerts: Alert[];
}> {
  const formData = new FormData();
  formData.append('userId', userId);
  const res = await fetchWithAuth(`${API_BASE_URL}/alerts/check`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to check alerts');
  }
  return res.json();
}

/**
 * Fetch all alerts for a user.
 */
export async function fetchAlerts(userId: string): Promise<Alert[]> {
  const res = await fetchWithAuth(`${API_BASE_URL}/alerts?userId=${userId}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch alerts');
  }
  const data = await res.json();
  return data.alerts;
}

/**
 * Mark an alert as read.
 */
export async function markAlertRead(alertId: string): Promise<void> {
  // L'identifiant devient un morceau d'adresse : « .. » ou « / » appellerait une autre route.
  if (!/^[\w-]+$/.test(alertId)) throw new Error('Invalid alert id');
  await fetchWithAuth(`${API_BASE_URL}/alerts/${encodeURIComponent(alertId)}/read`, { method: 'PUT' });
}

/**
 * Fetch weather data for a location.
 */
export async function fetchWeather(lat: number, lon: number): Promise<{
  current: {
    temp: number;
    feelsLike: number;
    humidity: number;
    windSpeed: number;
    description: string;
    icon: string;
  };
  forecast: Array<{
    date: string;
    tempMin: number;
    tempMax: number;
    humidity: number;
    description: string;
    icon: string;
    rain: number;
  }>;
}> {
  const res = await fetchWithAuth(`${API_BASE_URL}/weather?lat=${lat}&lon=${lon}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch weather');
  }
  return res.json();
}

/**
 * Get Gemini AI-powered smart recommendations for a diagnosis.
 */
export async function getSmartRecommendation(
  diseaseName: string,
  confidence: number,
  severity: string,
  lat?: number,
  lon?: number,
): Promise<string> {
  const formData = new FormData();
  formData.append('diseaseName', diseaseName);
  formData.append('confidence', String(confidence));
  formData.append('severity', severity);
  if (lat != null) formData.append('lat', String(lat));
  if (lon != null) formData.append('lon', String(lon));

  const data = await requestSmartRecommendation(formData);
  return data.recommendation;
}

export interface SmartRecommendation {
  recommendation: string;
  source: string;
  steps?: AITreatmentStep[];
  context?: unknown;
}

/**
 * Same endpoint, full answer: advice, its source and the AI-generated treatment steps.
 */
export async function requestSmartRecommendation(formData: FormData): Promise<SmartRecommendation> {
  const res = await fetchWithAuth(`${API_BASE_URL}/smart-recommendation`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to get smart recommendation');
  }
  return res.json();
}

export async function generateAITreatmentPlan(
  userId: string, groveId: string, diseaseName: string,
  confidence: number, severity: string,
  latitude?: number, longitude?: number,
) {
  const fd = new FormData();
  fd.append('userId', userId);
  fd.append('groveId', groveId);
  fd.append('diseaseName', diseaseName);
  fd.append('confidence', String(confidence));
  fd.append('severity', severity);
  if (latitude != null) fd.append('latitude', String(latitude));
  if (longitude != null) fd.append('longitude', String(longitude));
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/ai-generate`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error('Failed to generate AI treatment plan');
  return res.json();
}

export async function confirmTreatmentPlan(
  userId: string, groveId: string, diseaseName: string,
  analysisId: string | undefined,
  latitude: number | undefined, longitude: number | undefined,
  steps: Array<{ title: string; description: string; dayOffset: number }>,
) {
  const fd = new FormData();
  fd.append('userId', userId);
  fd.append('groveId', groveId);
  fd.append('diseaseName', diseaseName);
  if (analysisId) fd.append('analysisId', analysisId);
  if (latitude != null) fd.append('latitude', String(latitude));
  if (longitude != null) fd.append('longitude', String(longitude));
  fd.append('steps_json', JSON.stringify(steps));
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/confirm`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error('Failed to confirm treatment plan');
  return res.json();
}

export async function fetchTreatmentPlans(userId: string) {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans?userId=${userId}`);
  if (!res.ok) throw new Error('Failed to fetch treatment plans');
  return res.json();
}

export async function updateTreatmentStep(planId: string, stepId: string, updates: Record<string, any>) {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/${planId}/steps/${stepId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update step');
  return res.json();
}

export async function deleteTreatmentPlan(planId: string): Promise<void> {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/${planId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete treatment plan');
}

export async function completeTreatmentPlan(planId: string): Promise<void> {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/${planId}/complete`, { method: 'PUT' });
  if (!res.ok) throw new Error('Failed to complete treatment plan');
}

export async function archiveTreatmentPlan(planId: string): Promise<void> {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/${planId}/archive`, { method: 'PUT' });
  if (!res.ok) throw new Error('Failed to archive treatment plan');
}

export async function unarchiveTreatmentPlan(planId: string): Promise<void> {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/${planId}/unarchive`, { method: 'PUT' });
  if (!res.ok) throw new Error('Failed to unarchive treatment plan');
}

export async function deleteTreatmentStep(planId: string, stepId: string): Promise<void> {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/${planId}/steps/${stepId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete step');
}

export async function createTreatmentLog(data: FormData) {
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-logs`, { method: 'POST', body: data });
  if (!res.ok) throw new Error('Failed to create treatment log');
  return res.json();
}

export async function fetchTreatmentLogs(userId: string, groveId?: string) {
  let url = `${API_BASE_URL}/treatment-logs?userId=${userId}`;
  if (groveId) url += `&groveId=${groveId}`;
  const res = await fetchWithAuth(url);
  if (!res.ok) throw new Error('Failed to fetch treatment logs');
  return res.json();
}

export async function fetchGroveTimeline(groveId: string, limit = 50) {
  const res = await fetchWithAuth(`${API_BASE_URL}/groves/${groveId}/timeline?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch timeline');
  return res.json();
}

export async function uploadStepPhoto(planId: string, stepId: string, file: File): Promise<{ photoUrl: string }> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetchWithAuth(`${API_BASE_URL}/treatment-plans/${planId}/steps/${stepId}/upload-photo`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error('Failed to upload photo');
  return res.json();
}

export async function fetchOperationHistory(userId: string, limit = 20): Promise<{
  operations: OperationHistoryItem[];
  count: number;
}> {
  const params = new URLSearchParams({ userId, limit: String(limit) });
  const res = await fetchWithAuth(`${API_BASE_URL}/operations/history?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch operation history');
  }
  return res.json();
}

export async function fetchUserRoleProfile(targetUserId: string): Promise<UserRoleProfile> {
  const params = new URLSearchParams({ targetUserId });
  const res = await fetchWithAuth(`${API_BASE_URL}/users/role?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch user role');
  }
  return res.json();
}

export async function updateUserRole(targetUserId: string, role: UserRoleValue): Promise<UserRoleUpdateResult> {
  const res = await fetchWithAuth(`${API_BASE_URL}/users/role`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetUserId, role }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to update user role');
  }
  return res.json();
}

export async function startOperationJob(
  userId: string,
  action: OperationJobAction,
  groveId?: string,
): Promise<OperationJob> {
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, action, groveId }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to start operation job');
  }
  return res.json();
}

export async function fetchOperationJob(jobId: string, userId: string): Promise<OperationJob> {
  const params = new URLSearchParams({ userId });
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/${jobId}?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch operation job');
  }
  return res.json();
}

export async function fetchOperationJobs(userId: string, limit = 20): Promise<{ jobs: OperationJob[]; count: number }> {
  const params = new URLSearchParams({ userId, limit: String(limit) });
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch operation jobs');
  }
  return res.json();
}

export async function retryOperationJob(jobId: string, userId: string): Promise<OperationJob> {
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/${jobId}/retry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to retry operation job');
  }
  return res.json();
}

export async function fetchOperationSchedules(userId: string, limit = 20): Promise<{ schedules: OperationSchedule[]; count: number }> {
  const params = new URLSearchParams({ userId, limit: String(limit) });
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/schedules?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch operation schedules');
  }
  return res.json();
}

export async function createOperationSchedule(
  userId: string,
  action: OperationJobAction,
  intervalHours: number,
  groveId?: string,
  enabled = true,
): Promise<OperationSchedule> {
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/schedules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, action, intervalHours, groveId, enabled }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to create schedule');
  }
  return res.json();
}

export async function updateOperationSchedule(
  scheduleId: string,
  userId: string,
  updates: { intervalHours?: number; enabled?: boolean },
): Promise<OperationSchedule> {
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/schedules/${scheduleId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, ...updates }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to update schedule');
  }
  return res.json();
}

export async function deleteOperationSchedule(scheduleId: string, userId: string): Promise<{ success: boolean; scheduleId: string }> {
  const params = new URLSearchParams({ userId });
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/schedules/${scheduleId}?${params.toString()}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to delete schedule');
  }
  return res.json();
}

// ── UAV Inspections ──────────────────────────────────────────────────

export interface FlightPlanWaypoint {
  index: number;
  lat: number;
  lng: number;
  altitudeM: number;
}

export interface FlightPlan {
  version: number;
  groveId?: string;
  areaHa: number;
  altitudeM: number;
  gsdCm: number;
  sideOverlapPct: number;
  frontOverlapPct: number;
  headingDeg: number;
  swathSpacingM: number;
  triggerSpacingM: number;
  lineSpacingM: number;
  totalLengthM: number;
  estimatedDurationMin: number;
  droneSpeedMps: number;
  waypointCount: number;
  waypoints: FlightPlanWaypoint[];
  generatedAt?: string;
}

export interface FlightPlanOptions {
  altitudeM?: number;
  gsdCm?: number;
  imageWidthPx?: number;
  sideOverlapPct?: number;
  frontOverlapPct?: number;
  droneSpeedMps?: number;
  headingDeg?: number;
}

/**
 * Generate a serpentine UAV flight plan for a grove polygon.
 * If `inspectionId` is provided, the plan is also persisted into the
 * matching `uav_inspections` document under `flightPlan`.
 */
export async function generateUavFlightPlan(
  groveId: string,
  inspectionId?: string,
  options: FlightPlanOptions = {},
): Promise<{ plan: FlightPlan; inspectionId: string | null }> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${API_BASE_URL}/uav/flight-plan`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ groveId, inspectionId, ...options }),
  });
  if (!res.ok) {
    let detail = 'Failed to generate flight plan';
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json();
}

export interface UavOrthomosaicArtifact {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  source: 'manual' | 'auto';
  status: 'uploaded' | 'processing' | 'reviewed';
  uploadedAt: string;
  url?: string;
  kind?: string;
  orthomosaic?: {
    filePath: string;
    width: number;
    height: number;
    bandCount: number;
    crs: string | null;
    boundsLngLat: number[];
    gsdCm: number | null;
    isMultispectral: boolean;
    warnings: string[];
  };
}

export interface UavAnalysisSummary {
  treesAnalyzed: number;
  healthyTrees: number;
  anomalyTrees: number;
  watchTrees?: number;
  avgConfidence: number;
  generatedAt: string;
  pipeline?: string;
}

export interface UavTreeRecord {
  id: string;
  status: 'healthy' | 'watch' | 'anomaly' | 'unknown';
  confidence: number;
  score_method: 'ndvi' | 'rgb_classifier';
  ndvi?: number | null;
  diseaseLabel?: string | null;
  geo_polygon?: number[][] | null;
  center_lng?: number | null;
  center_lat?: number | null;
  area_m2?: number | null;
  generatedAt?: string;
}

/**
 * Upload a GeoTIFF orthomosaic for an existing inspection.
 * The server streams the file to disk, validates with rasterio, and
 * generates a Cloudinary preview that is attached as an artifact.
 */
export async function uploadUavOrthomosaic(
  inspectionId: string,
  file: File,
  userId: string,
): Promise<{ inspectionId: string; artifact: UavOrthomosaicArtifact }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('userId', userId);
  const res = await fetchWithAuth(
    `${API_BASE_URL}/uav/${inspectionId}/upload-orthomosaic`,
    { method: 'POST', body: formData },
  );
  if (!res.ok) {
    let detail = 'Failed to upload orthomosaic';
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json();
}

/**
 * Run tree-crown segmentation + per-tree health classification on the
 * latest orthomosaic for an inspection. Updates the parent inspection's
 * `resultsSummary` and writes per-tree docs into the `trees` subcollection.
 */
export async function analyzeUavInspection(
  inspectionId: string,
  userId: string,
): Promise<{ inspectionId: string; treeCount: number; summary: UavAnalysisSummary }> {
  const formData = new FormData();
  formData.append('userId', userId);
  const res = await fetchWithAuth(
    `${API_BASE_URL}/uav/${inspectionId}/analyze`,
    { method: 'POST', body: formData },
  );
  if (!res.ok) {
    let detail = 'Failed to analyze inspection';
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json();
}

export async function fetchUavInspectionTrees(
  inspectionId: string,
  userId: string,
): Promise<{ inspectionId: string; trees: UavTreeRecord[]; count: number }> {
  const params = new URLSearchParams({ userId });
  const res = await fetchWithAuth(
    `${API_BASE_URL}/uav/${inspectionId}/trees?${params.toString()}`,
  );
  if (!res.ok) {
    let detail = 'Failed to fetch tree analysis';
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json();
}

export async function runOperationScheduleNow(scheduleId: string, userId: string): Promise<{ job: OperationJob; schedule: OperationSchedule }> {
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/schedules/${scheduleId}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to run schedule');
  }
  return res.json();
}

export async function runDueOperationSchedules(
  userId: string,
  maxSchedules = 10,
  trigger: 'manual' | 'scheduler' = 'manual',
): Promise<{
  processed: number;
  createdJobs: Array<{ scheduleId: string; jobId: string; action: string }>;
  failures: Array<{ scheduleId: string; action: string; error: string }>;
  skipped?: Array<{ scheduleId: string; reason: string }>;
}> {
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/schedules/run-due`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, maxSchedules, trigger }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to run due schedules');
  }
  return res.json();
}

export async function fetchOperationMetrics(userId: string, days = 7): Promise<OperationMetrics> {
  const params = new URLSearchParams({ userId, days: String(days) });
  const res = await fetchWithAuth(`${API_BASE_URL}/jobs/operations/metrics?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || 'Failed to fetch operation metrics');
  }
  return res.json();
}
