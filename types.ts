export enum NavigationPage {
  DASHBOARD = 'DASHBOARD',
  ANALYSIS = 'ANALYSIS',
  SATELLITE = 'SATELLITE',
  HISTORY = 'HISTORY',
  SETTINGS = 'SETTINGS'
}

export interface DiseasePrediction {
  analysisId?: string;
  diseaseName: string;
  confidence: number;
  severity: 'Low' | 'Medium' | 'High' | 'None';
  description: string;
  imageUrl?: string;
}

export interface AnalysisRecord {
  id: string;
  date: string;
  imageUrl: string;
  prediction: DiseasePrediction;
  location?: {
    lat: number;
    lng: number;
  };
}

export interface SensorData {
  id: string;
  location: string;
  soilMoisture: number;
  temperature: number;
  humidity: number;
  status: 'Normal' | 'Warning' | 'Critical';
}

export interface WeatherData {
  temp: number;
  condition: string;
  humidity: number;
  windSpeed: number;
}

export interface VIStats {
  mean: number;
  min: number;
  max: number;
}

export interface VIDataPoint {
  date: string;
  ndvi: VIStats;
  ndre: VIStats;
  evi: VIStats;
  ndmi: VIStats;
  cloudCoverage: number;
}

export interface GroveParcel {
  id: string;
  userId: string;
  name: string;
  geometry: {
    type: 'Polygon';
    coordinates: any;
  };
  areaHectares: number;
  createdAt: any;
  healthStatus?: 'healthy' | 'watch' | 'anomaly' | 'unknown';
  lastNdvi?: number;
  lastSatelliteCheck?: any;
}

export type AlertType = 'vi_decline' | 'disease_detection' | 'weather_frost' | 'weather_heat' | 'weather_fungal' | 'weather_storm';

export interface Alert {
  id: string;
  userId: string;
  groveId: string;
  groveName: string;
  type?: AlertType;
  severity: 'watch' | 'anomaly';
  message: string;
  ndviCurrent: number | null;
  ndviBaseline: number | null;
  deviation: number;
  date: string;
  read: boolean;
  metadata?: Record<string, any>;
}

export interface OperationHistoryItem {
  id: string;
  action: string;
  userId: string;
  status: string;
  metadata?: Record<string, any>;
  date: string;
}

export type OperationJobAction = 'sync_satellite' | 'compute_health' | 'sync_and_compute' | 'check_alerts';
export type OperationJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface OperationJob {
  id: string;
  userId: string;
  action: OperationJobAction;
  status: OperationJobStatus;
  payload?: Record<string, any>;
  result?: Record<string, any> | null;
  errorMessage?: string | null;
  createdAt?: string;
  startedAt?: string | null;
  completedAt?: string | null;
  retryOf?: string | null;
  rootJobId?: string | null;
  attempt?: number;
  maxAttempts?: number;
  autoRetryEnabled?: boolean;
  willRetry?: boolean;
  retryJobId?: string | null;
  nextRetryAt?: string | null;
  retryScheduledAt?: string | null;
  retryBackoffSeconds?: number | null;
  retryScheduleError?: string | null;
  deadLetteredAt?: string | null;
  deadLetterReason?: string | null;
  deadLetterId?: string | null;
}

export interface OperationSchedule {
  id: string;
  userId: string;
  action: OperationJobAction;
  payload?: Record<string, any>;
  enabled: boolean;
  intervalHours: number;
  nextRunAt?: string | null;
  lastRunAt?: string | null;
  lastJobId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface OperationMetricsByAction {
  total: number;
  completed: number;
  failed: number;
  running: number;
  queued: number;
  deadLettered: number;
}

export interface OperationFailureSample {
  id: string;
  action: string;
  errorMessage?: string | null;
  createdAt?: string;
}

export interface OperationMetrics {
  days: number;
  total: number;
  completed: number;
  failed: number;
  running: number;
  queued: number;
  deadLettered: number;
  successRate: number;
  averageDurationSeconds?: number | null;
  byAction: Record<string, OperationMetricsByAction>;
  recentFailures: OperationFailureSample[];
}

export type UserRoleValue = 'user' | 'operator' | 'admin';

export interface UserRoleProfile {
  userId: string;
  role: string;
  roles: string[];
  isAdmin: boolean;
}

export interface UserRoleUpdateResult extends UserRoleProfile {
  success: boolean;
  claimsSynced: boolean;
  claimsError?: string | null;
}

export type TreatmentType = 'spray' | 'fertilizer' | 'pruning' | 'irrigation' | 'biological' | 'other';

export interface TreatmentStep {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  completed: boolean;
  completedAt?: string;
  order: number;
  notes?: string;
  photoUrl?: string;
  product?: string;
  quantity?: string;
  completionLocation?: { lat: number; lng: number };
  distanceFromScan?: number;
}

export interface AITreatmentStep {
  title: string;
  description: string;
  dayOffset: number;
  priority: 'high' | 'medium' | 'low';
}

export interface TreatmentPlan {
  id: string;
  userId: string;
  groveId: string;
  groveName: string;
  diseaseName: string;
  analysisId?: string;
  status: 'active' | 'completed' | 'archived';
  createdAt: string;
  steps: TreatmentStep[];
  scanLocation?: { lat: number; lng: number };
}

export interface TreatmentLog {
  id: string;
  userId: string;
  groveId: string;
  groveName: string;
  date: string;
  treatmentType: TreatmentType;
  product: string;
  quantity: string;
  targetDisease?: string;
  weatherConditions?: { temp: number; humidity: number; wind: number };
  notes?: string;
  photoUrl?: string;
  createdAt: string;
  planId?: string;
  stepId?: string;
}

export type TimelineEventType = 'detection' | 'ndvi' | 'treatment' | 'alert' | 'plan_step';

export interface TimelineEvent {
  type: TimelineEventType;
  date: string;
  title: string;
  description: string;
  metadata?: Record<string, any>;
}