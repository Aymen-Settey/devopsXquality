import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Clock,
  FileText,
  Loader2,
  MapPin,
  Plane,
  Plus,
  Route,
  Upload,
  X,
} from 'lucide-react';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth } from '../firebaseConfig';
import { db } from '../firestoreDb';
import { generateUavFlightPlan, uploadUavOrthomosaic, analyzeUavInspection, type FlightPlan, type FlightPlanOptions, type UavAnalysisSummary } from '../services/apiService';
import { Sparkles, ImagePlus } from 'lucide-react';
import { MapView } from '../components/map/MapView';
import { CrownOverlay } from '../components/map/CrownOverlay';

type InspectionStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';
type ProcessingStatus = 'not_uploaded' | 'uploaded' | 'processing' | 'reviewed';

interface InspectionArtifact {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  source: 'manual' | 'auto';
  status: 'uploaded' | 'processing' | 'reviewed';
  uploadedAt: string;
  url?: string;
}

interface InspectionResultsSummary {
  treesAnalyzed: number;
  anomalyTrees: number;
  healthyTrees: number;
  avgConfidence?: number;
  generatedAt?: string;
}

interface InspectionPlan {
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

interface AlertItem {
  id: string;
  groveName: string;
  groveId: string;
  severity: string;
  message: string;
}

const STATUS_CONFIG: Record<string, { bg: string; text: string; label: string }> = {
  planned: { bg: 'bg-blue-50 dark:bg-blue-900/20', text: 'text-blue-700 dark:text-blue-400', label: 'Planned' },
  in_progress: { bg: 'bg-yellow-50 dark:bg-yellow-900/20', text: 'text-yellow-700 dark:text-yellow-400', label: 'In Progress' },
  completed: { bg: 'bg-green-50 dark:bg-green-900/20', text: 'text-green-700 dark:text-green-400', label: 'Completed' },
  cancelled: { bg: 'bg-slate-50 dark:bg-slate-700/30', text: 'text-slate-500 dark:text-slate-400', label: 'Cancelled' },
};

const PROCESSING_CONFIG: Record<string, { bg: string; text: string; label: string }> = {
  not_uploaded: { bg: 'bg-slate-50 dark:bg-slate-700/30', text: 'text-slate-500 dark:text-slate-400', label: 'No Upload' },
  uploaded: { bg: 'bg-indigo-50 dark:bg-indigo-900/20', text: 'text-indigo-700 dark:text-indigo-400', label: 'Uploaded' },
  processing: { bg: 'bg-amber-50 dark:bg-amber-900/20', text: 'text-amber-700 dark:text-amber-400', label: 'Processing' },
  reviewed: { bg: 'bg-emerald-50 dark:bg-emerald-900/20', text: 'text-emerald-700 dark:text-emerald-400', label: 'Reviewed' },
};

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const size = bytes / Math.pow(1024, exp);
  return `${size.toFixed(size >= 10 || exp === 0 ? 0 : 1)} ${units[exp]}`;
}

function toDateLabel(value: any): string {
  const fromTimestamp = value?.toDate?.();
  if (fromTimestamp instanceof Date && !Number.isNaN(fromTimestamp.getTime())) {
    return fromTimestamp.toLocaleDateString();
  }

  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString();
    }
  }
  return 'TBD';
}

function normalizeInspectionDoc(docSnap: any): InspectionPlan {
  const data = docSnap.data();
  const rawArtifacts = Array.isArray(data.artifacts) ? data.artifacts : [];

  const artifacts: InspectionArtifact[] = rawArtifacts.map((item: any, idx: number) => ({
    id: typeof item.id === 'string' ? item.id : `${docSnap.id}-artifact-${idx}`,
    fileName: typeof item.fileName === 'string' ? item.fileName : 'artifact',
    mimeType: typeof item.mimeType === 'string' ? item.mimeType : 'application/octet-stream',
    size: typeof item.size === 'number' ? item.size : 0,
    source: item.source === 'auto' ? 'auto' : 'manual',
    status: item.status === 'processing' || item.status === 'reviewed' ? item.status : 'uploaded',
    uploadedAt: typeof item.uploadedAt === 'string' ? item.uploadedAt : new Date().toISOString(),
    url: typeof item.url === 'string' ? item.url : undefined,
  }));

  const summary = data.resultsSummary && typeof data.resultsSummary === 'object'
    ? {
        treesAnalyzed: Number(data.resultsSummary.treesAnalyzed ?? 0),
        anomalyTrees: Number(data.resultsSummary.anomalyTrees ?? 0),
        healthyTrees: Number(data.resultsSummary.healthyTrees ?? 0),
        avgConfidence: data.resultsSummary.avgConfidence != null
          ? Number(data.resultsSummary.avgConfidence)
          : undefined,
        generatedAt: typeof data.resultsSummary.generatedAt === 'string'
          ? data.resultsSummary.generatedAt
          : undefined,
      }
    : null;

  let processingStatus: ProcessingStatus | undefined = data.processingStatus;
  if (!processingStatus) {
    processingStatus = summary
      ? 'reviewed'
      : artifacts.length > 0
        ? 'uploaded'
        : 'not_uploaded';
  }

  return {
    id: docSnap.id,
    groveName: data.groveName ?? 'Unknown Grove',
    groveId: data.groveId ?? '',
    status: STATUS_CONFIG[data.status] ? data.status : 'planned',
    processingStatus,
    plannedDate: toDateLabel(data.plannedDate),
    notes: data.notes ?? '',
    triggerAlertId: data.triggerAlertId,
    artifacts,
    resultsSummary: summary,
    flightPlan: (data.flightPlan && typeof data.flightPlan === 'object') ? (data.flightPlan as FlightPlan) : null,
  };
}

export const UAVInspections: React.FC = () => {
  const [inspections, setInspections] = useState<InspectionPlan[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(null);

  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState('');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadBusy, setUploadBusy] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [summaryTreesAnalyzed, setSummaryTreesAnalyzed] = useState('');
  const [summaryAnomalyTrees, setSummaryAnomalyTrees] = useState('');
  const [summaryHealthyTrees, setSummaryHealthyTrees] = useState('');
  const [summaryAvgConfidence, setSummaryAvgConfidence] = useState('');

  const [flightPlanBusyId, setFlightPlanBusyId] = useState<string | null>(null);
  const [flightPlanError, setFlightPlanError] = useState<string | null>(null);
  const [flightAltitude, setFlightAltitude] = useState('60');
  const [flightGsd, setFlightGsd] = useState('5');
  const [flightSideOverlap, setFlightSideOverlap] = useState('70');
  const [flightFrontOverlap, setFlightFrontOverlap] = useState('80');

  const [orthoFile, setOrthoFile] = useState<File | null>(null);
  const [orthoBusyId, setOrthoBusyId] = useState<string | null>(null);
  const [orthoError, setOrthoError] = useState<string | null>(null);
  const orthoInputRef = useRef<HTMLInputElement | null>(null);

  const [analyzeBusyId, setAnalyzeBusyId] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeResult, setAnalyzeResult] = useState<UavAnalysisSummary | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    const fetchData = async () => {
      setLoading(true);
      try {
        // Fetch inspection plans
        const inspQ = query(
          collection(db, 'uav_inspections'),
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc')
        );
        const inspSnap = await getDocs(inspQ);
        const mappedInspections = inspSnap.docs.map(normalizeInspectionDoc);
        setInspections(mappedInspections);
        if (!uploadTargetId && mappedInspections[0]) {
          setUploadTargetId(mappedInspections[0].id);
        }

        // Fetch unread alerts to suggest inspections
        const alertsQ = query(
          collection(db, 'alerts'),
          where('userId', '==', user.uid),
          where('read', '==', false)
        );
        const alertsSnap = await getDocs(alertsQ);
        setAlerts(
          alertsSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              groveName: data.groveName,
              groveId: data.groveId,
              severity: data.severity,
              message: data.message,
            };
          })
        );
      } catch (err) {
        console.error('Failed to load UAV data:', err);
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, []);

  const selectedInspection = useMemo(
    () => inspections.find((item) => item.id === selectedInspectionId) ?? null,
    [inspections, selectedInspectionId]
  );

  useEffect(() => {
    if (!selectedInspection) {
      setSummaryTreesAnalyzed('');
      setSummaryAnomalyTrees('');
      setSummaryHealthyTrees('');
      setSummaryAvgConfidence('');
      return;
    }

    const summary = selectedInspection.resultsSummary;
    setSummaryTreesAnalyzed(summary ? String(summary.treesAnalyzed) : '');
    setSummaryAnomalyTrees(summary ? String(summary.anomalyTrees) : '');
    setSummaryHealthyTrees(summary ? String(summary.healthyTrees) : '');
    setSummaryAvgConfidence(summary?.avgConfidence != null ? String(summary.avgConfidence) : '');
  }, [selectedInspection]);

  const updateInspectionLocally = (inspectionId: string, updater: (item: InspectionPlan) => InspectionPlan) => {
    setInspections((prev) => prev.map((item) => (item.id === inspectionId ? updater(item) : item)));
  };

  const handleUpdateStatus = async (inspection: InspectionPlan, nextStatus: InspectionStatus) => {
    if (inspection.status === nextStatus) return;
    setActionBusyId(inspection.id);
    try {
      await updateDoc(doc(db, 'uav_inspections', inspection.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      updateInspectionLocally(inspection.id, (item) => ({ ...item, status: nextStatus }));
    } catch (err) {
      console.error('Failed to update inspection status:', err);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleUpdateProcessing = async (inspection: InspectionPlan, nextStatus: ProcessingStatus) => {
    if (inspection.processingStatus === nextStatus) return;
    setActionBusyId(inspection.id);
    try {
      await updateDoc(doc(db, 'uav_inspections', inspection.id), {
        processingStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      updateInspectionLocally(inspection.id, (item) => ({ ...item, processingStatus: nextStatus }));
    } catch (err) {
      console.error('Failed to update processing status:', err);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveSummary = async () => {
    if (!selectedInspection) return;

    const treesAnalyzed = Number(summaryTreesAnalyzed || 0);
    const anomalyTrees = Number(summaryAnomalyTrees || 0);
    const healthyTrees = Number(summaryHealthyTrees || 0);
    const avgConfidence = summaryAvgConfidence ? Number(summaryAvgConfidence) : undefined;

    if (treesAnalyzed < 0 || anomalyTrees < 0 || healthyTrees < 0) return;
    if (anomalyTrees > treesAnalyzed || healthyTrees > treesAnalyzed) return;
    if (avgConfidence != null && (avgConfidence < 0 || avgConfidence > 100)) return;

    setActionBusyId(selectedInspection.id);
    try {
      const resultsSummary: InspectionResultsSummary = {
        treesAnalyzed,
        anomalyTrees,
        healthyTrees,
        avgConfidence,
        generatedAt: new Date().toISOString(),
      };

      await updateDoc(doc(db, 'uav_inspections', selectedInspection.id), {
        resultsSummary,
        processingStatus: 'reviewed',
        updatedAt: serverTimestamp(),
      });

      updateInspectionLocally(selectedInspection.id, (item) => ({
        ...item,
        processingStatus: 'reviewed',
        resultsSummary,
      }));
    } catch (err) {
      console.error('Failed to save mission summary:', err);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCreateFromAlert = async (alert: AlertItem) => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      const planData = {
        userId: user.uid,
        groveId: alert.groveId,
        groveName: alert.groveName,
        status: 'planned',
        triggerAlertId: alert.id,
        plannedDate: serverTimestamp(),
        notes: `Auto-generated from ${alert.severity} alert: ${alert.message}`,
        createdAt: serverTimestamp(),
        processingStatus: 'not_uploaded',
        artifacts: [],
        resultsSummary: null,
        results: null,
      };
      const docRef = await addDoc(collection(db, 'uav_inspections'), planData);
      setInspections((prev) => [
        {
          id: docRef.id,
          groveName: alert.groveName,
          groveId: alert.groveId,
          status: 'planned',
          processingStatus: 'not_uploaded',
          plannedDate: new Date().toLocaleDateString(),
          notes: planData.notes,
          triggerAlertId: alert.id,
          artifacts: [],
          resultsSummary: null,
        },
        ...prev,
      ]);
      setUploadTargetId((prev) => prev || docRef.id);
    } catch (err) {
      console.error('Failed to create inspection:', err);
    }
  };

  const handleUploadArtifacts = async () => {
    const targetId = selectedInspectionId || uploadTargetId;
    if (!targetId || uploadFiles.length === 0) return;

    const targetInspection = inspections.find((item) => item.id === targetId);
    if (!targetInspection) return;

    setUploadBusy(true);

    try {
      const uploadedAt = new Date().toISOString();
      const payload: InspectionArtifact[] = uploadFiles.map((file, idx) => ({
        id: `local-${Date.now()}-${idx}`,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        source: 'manual',
        status: 'uploaded',
        uploadedAt,
      }));

      await updateDoc(doc(db, 'uav_inspections', targetId), {
        artifacts: arrayUnion(...payload),
        processingStatus: 'uploaded',
        updatedAt: serverTimestamp(),
      });

      updateInspectionLocally(targetId, (item) => ({
        ...item,
        processingStatus: item.processingStatus === 'reviewed' ? 'reviewed' : 'uploaded',
        artifacts: [...item.artifacts, ...payload],
      }));

      setUploadFiles([]);
      if (uploadInputRef.current) {
        uploadInputRef.current.value = '';
      }
    } catch (err) {
      console.error('Failed to register UAV artifacts:', err);
    } finally {
      setUploadBusy(false);
    }
  };

  const handleGenerateFlightPlan = async (inspection: InspectionPlan) => {
    if (!inspection.groveId) {
      setFlightPlanError('This inspection has no linked grove.');
      return;
    }
    setFlightPlanBusyId(inspection.id);
    setFlightPlanError(null);
    try {
      const options: FlightPlanOptions = {
        altitudeM: Number(flightAltitude) || undefined,
        gsdCm: Number(flightGsd) || undefined,
        sideOverlapPct: Number(flightSideOverlap),
        frontOverlapPct: Number(flightFrontOverlap),
      };
      // Drop NaN / undefined to let server defaults apply.
      const cleaned: FlightPlanOptions = Object.fromEntries(
        Object.entries(options).filter(([, v]) => typeof v === 'number' && !Number.isNaN(v))
      ) as FlightPlanOptions;

      const { plan } = await generateUavFlightPlan(inspection.groveId, inspection.id, cleaned);
      updateInspectionLocally(inspection.id, (item) => ({ ...item, flightPlan: plan }));
    } catch (err: any) {
      console.error('Failed to generate flight plan:', err);
      setFlightPlanError(err?.message || 'Failed to generate flight plan');
    } finally {
      setFlightPlanBusyId(null);
    }
  };

  const handleUploadOrthomosaic = async (inspection: InspectionPlan) => {
    const user = auth.currentUser;
    if (!user || !orthoFile) {
      setOrthoError('Select a GeoTIFF file first.');
      return;
    }
    setOrthoBusyId(inspection.id);
    setOrthoError(null);
    try {
      const { artifact } = await uploadUavOrthomosaic(inspection.id, orthoFile, user.uid);
      updateInspectionLocally(inspection.id, (item) => ({
        ...item,
        processingStatus: 'uploaded',
        artifacts: [
          ...item.artifacts,
          {
            id: artifact.id,
            fileName: artifact.fileName,
            mimeType: artifact.mimeType,
            size: artifact.size,
            source: 'auto',
            status: 'uploaded',
            uploadedAt: artifact.uploadedAt,
            url: artifact.url,
          },
        ],
      }));
      setOrthoFile(null);
      if (orthoInputRef.current) orthoInputRef.current.value = '';
    } catch (err: any) {
      console.error('Failed to upload orthomosaic:', err);
      setOrthoError(err?.message || 'Failed to upload orthomosaic');
    } finally {
      setOrthoBusyId(null);
    }
  };

  const handleAnalyzeInspection = async (inspection: InspectionPlan) => {
    const user = auth.currentUser;
    if (!user) return;
    setAnalyzeBusyId(inspection.id);
    setAnalyzeError(null);
    setAnalyzeResult(null);
    try {
      const res = await analyzeUavInspection(inspection.id, user.uid);
      setAnalyzeResult(res.summary);
      updateInspectionLocally(inspection.id, (item) => ({
        ...item,
        processingStatus: 'reviewed',
        resultsSummary: {
          treesAnalyzed: res.summary.treesAnalyzed,
          anomalyTrees: res.summary.anomalyTrees,
          healthyTrees: res.summary.healthyTrees,
          avgConfidence: res.summary.avgConfidence,
          generatedAt: res.summary.generatedAt,
        },
      }));
    } catch (err: any) {
      console.error('Failed to analyze inspection:', err);
      setAnalyzeError(err?.message || 'Failed to analyze inspection');
    } finally {
      setAnalyzeBusyId(null);
    }
  };

  return (
    <div className="p-4 md:p-8 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white flex items-center gap-3">
          <Plane className="w-7 h-7 text-olive-600 dark:text-olive-400" />
          UAV Inspections
        </h2>
        <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-1">
          Plan and manage drone inspection flights for flagged groves
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Suggested Inspections from Alerts */}
        <div className="lg:col-span-1 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
            <h3 className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-yellow-500" />
              Suggested Inspections
            </h3>
          </div>
          <div className="p-4 space-y-3 max-h-96 overflow-y-auto">
            {loading ? (
              <p className="text-sm text-slate-400 text-center py-4">Loading...</p>
            ) : alerts.length === 0 ? (
              <div className="text-center py-6">
                <AlertTriangle className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-400">No active alerts</p>
                <p className="text-xs text-slate-400 mt-1">Sync satellite data and run health checks to generate alerts</p>
              </div>
            ) : (
              alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/30"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium text-slate-800 dark:text-white">{alert.groveName}</span>
                    <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      alert.severity === 'anomaly'
                        ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                        : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                    }`}>
                      {alert.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-2">{alert.message}</p>
                  <button
                    onClick={() => handleCreateFromAlert(alert)}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-olive-600 hover:bg-olive-700 text-white rounded-lg text-xs font-medium transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Create Inspection Plan
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Inspection Plans List — shrinks when detail is open */}
        <div className={`${selectedInspection ? 'lg:col-span-1' : 'lg:col-span-2'} bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden transition-all duration-300`}>
          <div className="p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
            <h3 className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Plane className="w-4 h-4 text-olive-600" />
              Inspection Plans
            </h3>
          </div>
          <div className="p-4 max-h-[calc(100vh-16rem)] overflow-y-auto">
            {loading ? (
              <p className="text-sm text-slate-400 text-center py-4">Loading...</p>
            ) : inspections.length === 0 ? (
              <div className="text-center py-12">
                <Plane className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">No inspection plans yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  Create plans from alerts or when groves show declining health
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {inspections.map((insp) => {
                  const cfg = STATUS_CONFIG[insp.status] ?? STATUS_CONFIG.planned;
                  const processingCfg = PROCESSING_CONFIG[insp.processingStatus] ?? PROCESSING_CONFIG.not_uploaded;
                  const isSelected = selectedInspectionId === insp.id;
                  return (
                    <button
                      key={insp.id}
                      onClick={() => setSelectedInspectionId(isSelected ? null : insp.id)}
                      className={`w-full text-left p-4 rounded-lg border transition-all duration-200 ${
                        isSelected
                          ? 'border-olive-500 dark:border-olive-500 bg-olive-50/50 dark:bg-olive-900/10 ring-1 ring-olive-500/30'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/30'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-olive-600 dark:text-olive-400" />
                          <span className="text-sm font-semibold text-slate-800 dark:text-white">
                            {insp.groveName}
                          </span>
                        </div>
                        <span className={`text-xs font-bold uppercase px-2 py-0.5 rounded ${cfg.text} ${cfg.bg}`}>
                          {cfg.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {insp.plannedDate}
                        </span>
                        <span className={`font-semibold px-1.5 py-0.5 rounded ${processingCfg.text} ${processingCfg.bg}`}>
                          {processingCfg.label}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500">
                          {insp.artifacts.length} artifact{insp.artifacts.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      {insp.notes && !selectedInspection && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                          {insp.notes}
                        </p>
                      )}

                      {!selectedInspection && (
                        <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3 bg-white/50 dark:bg-slate-900/20">
                          <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold mb-1">
                            Results Summary
                          </p>
                          {insp.resultsSummary ? (
                            <div className="grid grid-cols-3 gap-2 text-xs">
                              <div>
                                <p className="text-slate-400 dark:text-slate-500">Trees</p>
                                <p className="font-bold text-slate-800 dark:text-slate-100">{insp.resultsSummary.treesAnalyzed}</p>
                              </div>
                              <div>
                                <p className="text-slate-400 dark:text-slate-500">Anomalies</p>
                                <p className="font-bold text-red-600 dark:text-red-400">{insp.resultsSummary.anomalyTrees}</p>
                              </div>
                              <div>
                                <p className="text-slate-400 dark:text-slate-500">Healthy</p>
                                <p className="font-bold text-green-600 dark:text-green-400">{insp.resultsSummary.healthyTrees}</p>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400">No summary saved yet.</p>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Inline Mission Detail Panel */}
        {selectedInspection && (
          <div className="lg:col-span-1 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden animate-in slide-in-from-right-4 fade-in duration-200">
            <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-800/95 backdrop-blur border-b border-slate-200 dark:border-slate-700 p-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedInspection.groveName}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                  <Calendar className="w-3 h-3" />
                  {selectedInspection.plannedDate}
                </p>
              </div>
              <button
                onClick={() => setSelectedInspectionId(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="p-4 space-y-4 max-h-[calc(100vh-16rem)] overflow-y-auto">
              {/* Mission Lifecycle */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">Lifecycle</p>
                  <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${STATUS_CONFIG[selectedInspection.status].text} ${STATUS_CONFIG[selectedInspection.status].bg}`}>
                    {STATUS_CONFIG[selectedInspection.status].label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['planned', 'in_progress', 'completed', 'cancelled'] as InspectionStatus[]).map((status) => (
                    <button
                      key={status}
                      onClick={() => handleUpdateStatus(selectedInspection, status)}
                      disabled={actionBusyId === selectedInspection.id || selectedInspection.status === status}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
                        selectedInspection.status === status
                          ? 'border-olive-500 bg-olive-50 dark:bg-olive-900/20 text-olive-700 dark:text-olive-400'
                          : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                      } disabled:opacity-40`}
                    >
                      {STATUS_CONFIG[status].label}
                    </button>
                  ))}
                </div>
              </section>

              {/* Processing Status */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">Processing</p>
                  <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${PROCESSING_CONFIG[selectedInspection.processingStatus].text} ${PROCESSING_CONFIG[selectedInspection.processingStatus].bg}`}>
                    {PROCESSING_CONFIG[selectedInspection.processingStatus].label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['not_uploaded', 'uploaded', 'processing', 'reviewed'] as ProcessingStatus[]).map((status) => (
                    <button
                      key={status}
                      onClick={() => handleUpdateProcessing(selectedInspection, status)}
                      disabled={actionBusyId === selectedInspection.id || selectedInspection.processingStatus === status}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
                        selectedInspection.processingStatus === status
                          ? 'border-olive-500 bg-olive-50 dark:bg-olive-900/20 text-olive-700 dark:text-olive-400'
                          : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                      } disabled:opacity-40`}
                    >
                      {PROCESSING_CONFIG[status].label}
                    </button>
                  ))}
                </div>
              </section>

              {/* Results Summary */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">Results</p>

                {selectedInspection.resultsSummary && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Trees</p>
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{selectedInspection.resultsSummary.treesAnalyzed}</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Anomalies</p>
                      <p className="text-sm font-bold text-red-600 dark:text-red-400">{selectedInspection.resultsSummary.anomalyTrees}</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Healthy</p>
                      <p className="text-sm font-bold text-green-600 dark:text-green-400">{selectedInspection.resultsSummary.healthyTrees}</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Confidence</p>
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        {selectedInspection.resultsSummary.avgConfidence != null
                          ? `${selectedInspection.resultsSummary.avgConfidence.toFixed(1)}%`
                          : 'N/A'}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Trees analyzed</span>
                    <input type="number" min={0} value={summaryTreesAnalyzed} onChange={(event) => setSummaryTreesAnalyzed(event.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Anomaly trees</span>
                    <input type="number" min={0} value={summaryAnomalyTrees} onChange={(event) => setSummaryAnomalyTrees(event.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Healthy trees</span>
                    <input type="number" min={0} value={summaryHealthyTrees} onChange={(event) => setSummaryHealthyTrees(event.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Avg confidence (%)</span>
                    <input type="number" min={0} max={100} step="0.1" value={summaryAvgConfidence} onChange={(event) => setSummaryAvgConfidence(event.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                </div>

                <button
                  onClick={handleSaveSummary}
                  disabled={actionBusyId === selectedInspection.id}
                  className="w-full py-1.5 rounded-md bg-olive-600 hover:bg-olive-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                >
                  Save Summary
                </button>
              </section>

              {/* Flight Plan */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Route className="w-3.5 h-3.5 text-olive-500" />
                    Flight Plan
                  </p>
                  {selectedInspection.flightPlan && (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-olive-50 dark:bg-olive-900/20 text-olive-700 dark:text-olive-400">
                      {selectedInspection.flightPlan.waypointCount} pts
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Altitude (m)</span>
                    <input type="number" min={10} max={400} value={flightAltitude} onChange={(e) => setFlightAltitude(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">GSD (cm/px)</span>
                    <input type="number" min={1} max={20} step="0.5" value={flightGsd} onChange={(e) => setFlightGsd(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Side overlap %</span>
                    <input type="number" min={0} max={95} value={flightSideOverlap} onChange={(e) => setFlightSideOverlap(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Front overlap %</span>
                    <input type="number" min={0} max={95} value={flightFrontOverlap} onChange={(e) => setFlightFrontOverlap(e.target.value)} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
                  </label>
                </div>

                {selectedInspection.flightPlan && (
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Area</p>
                      <p className="font-bold text-slate-800 dark:text-slate-100">{selectedInspection.flightPlan.areaHa.toFixed(2)} ha</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Path length</p>
                      <p className="font-bold text-slate-800 dark:text-slate-100">{(selectedInspection.flightPlan.totalLengthM / 1000).toFixed(2)} km</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Est. duration</p>
                      <p className="font-bold text-slate-800 dark:text-slate-100">{selectedInspection.flightPlan.estimatedDurationMin.toFixed(1)} min</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Line spacing</p>
                      <p className="font-bold text-slate-800 dark:text-slate-100">{selectedInspection.flightPlan.swathSpacingM.toFixed(1)} m</p>
                    </div>
                  </div>
                )}

                {flightPlanError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{flightPlanError}</p>
                )}

                <button
                  onClick={() => handleGenerateFlightPlan(selectedInspection)}
                  disabled={flightPlanBusyId === selectedInspection.id || !selectedInspection.groveId}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-olive-600 hover:bg-olive-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                >
                  {flightPlanBusyId === selectedInspection.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Route className="w-3.5 h-3.5" />
                  )}
                  {selectedInspection.flightPlan ? 'Regenerate Flight Plan' : 'Generate Flight Plan'}
                </button>
              </section>

              {/* Orthomosaic Upload (Phase 2) */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <ImagePlus className="w-3.5 h-3.5 text-olive-500" />
                  Orthomosaic
                </p>
                <input
                  ref={orthoInputRef}
                  type="file"
                  accept=".tif,.tiff,image/tiff"
                  onChange={(e) => setOrthoFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-medium file:bg-olive-50 file:text-olive-700 dark:file:bg-olive-900/30 dark:file:text-olive-400"
                />
                {orthoFile && (
                  <p className="text-[10px] text-slate-500">
                    {orthoFile.name} — {formatBytes(orthoFile.size)}
                  </p>
                )}
                {orthoError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{orthoError}</p>
                )}
                <button
                  onClick={() => handleUploadOrthomosaic(selectedInspection)}
                  disabled={!orthoFile || orthoBusyId === selectedInspection.id}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-olive-600 hover:bg-olive-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                >
                  {orthoBusyId === selectedInspection.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  Upload GeoTIFF
                </button>
                <p className="text-[10px] text-slate-400">
                  Accepts GeoTIFF up to 500 MB. RGB orthomosaics ≤ 20 cm GSD; multispectral (4+ bands)
                  unlocks NDVI-based per-tree scoring.
                </p>
              </section>

              {/* Run Analysis (Phases 3 + 4) */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-olive-500" />
                  Tree Analysis
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Segments individual tree crowns with DeepForest and scores each crown using
                  NDVI (multispectral) or the leaf-disease classifier (RGB).
                </p>
                {analyzeError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{analyzeError}</p>
                )}
                {analyzeResult && (
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Trees detected</p>
                      <p className="font-bold text-slate-800 dark:text-slate-100">{analyzeResult.treesAnalyzed}</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Healthy</p>
                      <p className="font-bold text-green-600 dark:text-green-400">{analyzeResult.healthyTrees}</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Anomalies</p>
                      <p className="font-bold text-red-600 dark:text-red-400">{analyzeResult.anomalyTrees}</p>
                    </div>
                    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
                      <p className="text-[10px] text-slate-400">Pipeline</p>
                      <p className="font-bold text-slate-800 dark:text-slate-100 text-[10px] uppercase">
                        {analyzeResult.pipeline ?? '—'}
                      </p>
                    </div>
                  </div>
                )}
                <button
                  onClick={() => handleAnalyzeInspection(selectedInspection)}
                  disabled={analyzeBusyId === selectedInspection.id || selectedInspection.processingStatus === 'not_uploaded'}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-olive-600 hover:bg-olive-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                >
                  {analyzeBusyId === selectedInspection.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Run Tree Analysis
                </button>
                {selectedInspection.processingStatus === 'not_uploaded' && (
                  <p className="text-[10px] text-slate-400">Upload an orthomosaic first.</p>
                )}
              </section>

              {/* Crown Map (Phase 5) */}
              {(selectedInspection.processingStatus === 'reviewed' ||
                (selectedInspection.resultsSummary?.treesAnalyzed ?? 0) > 0) &&
                auth.currentUser && (
                  <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-olive-500" />
                      Tree Crowns Map
                    </p>
                    <div className="h-64 w-full rounded-md overflow-hidden border border-slate-200 dark:border-slate-700">
                      <MapView zoom={17}>
                        <CrownOverlay
                          inspectionId={selectedInspection.id}
                          userId={auth.currentUser.uid}
                        />
                      </MapView>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[10px]">
                      <span className="flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm bg-green-600 inline-block" /> Healthy
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm bg-yellow-500 inline-block" /> Watch
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block" /> Anomaly
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 inline-block" /> Unknown
                      </span>
                    </div>
                  </section>
                )}

              {/* Artifacts */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2">
                  Artifacts ({selectedInspection.artifacts.length})
                </p>
                {selectedInspection.artifacts.length === 0 ? (
                  <p className="text-[11px] text-slate-400">No artifacts registered yet.</p>
                ) : (
                  <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                    {selectedInspection.artifacts.map((artifact) => (
                      <li key={artifact.id} className="text-xs rounded-md border border-slate-200 dark:border-slate-700 p-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-700 dark:text-slate-200 truncate text-[11px]">{artifact.fileName}</p>
                            <p className="text-[10px] text-slate-400">{formatBytes(artifact.size)}</p>
                          </div>
                          <span className={`text-[9px] px-1 py-0.5 rounded font-semibold uppercase ${PROCESSING_CONFIG[artifact.status === 'reviewed' ? 'reviewed' : artifact.status === 'processing' ? 'processing' : 'uploaded'].text} ${PROCESSING_CONFIG[artifact.status === 'reviewed' ? 'reviewed' : artifact.status === 'processing' ? 'processing' : 'uploaded'].bg}`}>
                            {artifact.status}
                          </span>
                        </div>
                        {artifact.url && (
                          <a href={artifact.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10px] text-olive-600 dark:text-olive-400 hover:underline">
                            <FileText className="w-3 h-3" /> Open
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Upload Artifacts */}
              <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-olive-500" />
                  Upload Files
                </p>
                <input
                  ref={uploadInputRef}
                  type="file"
                  multiple
                  onChange={(event) => setUploadFiles(event.target.files ? Array.from(event.target.files) : [])}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-medium file:bg-olive-50 file:text-olive-700 dark:file:bg-olive-900/30 dark:file:text-olive-400"
                />
                {uploadFiles.length > 0 && (
                  <ul className="space-y-0.5 max-h-20 overflow-y-auto">
                    {uploadFiles.map((file) => (
                      <li key={`${file.name}-${file.size}`} className="text-[10px] text-slate-500 flex justify-between gap-2">
                        <span className="truncate">{file.name}</span>
                        <span className="text-slate-400 flex-shrink-0">{formatBytes(file.size)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  onClick={handleUploadArtifacts}
                  disabled={uploadFiles.length === 0 || uploadBusy}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-olive-600 hover:bg-olive-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                >
                  {uploadBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Register Artifacts
                </button>
              </section>

              {/* Notes */}
              {selectedInspection.notes && (
                <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1">Notes</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{selectedInspection.notes}</p>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
