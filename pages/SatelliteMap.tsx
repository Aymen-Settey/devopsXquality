import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trees, Trash2, MapPin, X, MousePointer, Satellite, Loader2, Calendar, Activity } from 'lucide-react';
import { collection, query, where, orderBy, getDocs, addDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { ImageOverlay, useMap } from 'react-leaflet';
import L from 'leaflet';
import { auth } from '../firebaseConfig';
import { db } from '../firestoreDb';
import type { GroveParcel, TreatmentPlan, VIDataPoint } from '../types';
import type { LatLngTuple } from 'leaflet';
import { MapView } from '../components/map/MapView';
import { DrawPolygon } from '../components/map/DrawPolygon';
import { GrovePolygon } from '../components/map/GrovePolygon';
import { AnalysisMarker } from '../components/map/AnalysisMarker';
import { SearchLocation } from '../components/map/SearchLocation';
import { VITimeSeriesChart } from '../components/charts/VITimeSeriesChart';
import { latLngToGeoJson, computeAreaHectares, getCoordinateRing, geoJsonToLatLng } from '../utils/geo';
import { WeatherWidget } from '../components/WeatherWidget';
import { fetchNdviTimeseries, fetchNdviMap, fetchTreatmentPlans, fetchOperationJob, startOperationJob } from '../services/apiService';
import { groveNameSchema, getFieldErrors } from '../utils/schemas';

type GroveActionType = 'sync' | 'health' | 'refresh';

interface GroveActionFeedback {
  type: 'success' | 'error' | 'info';
  message: string;
  action?: GroveActionType;
  groveId: string;
}

const JOB_POLL_INTERVAL_MS = 1500;
const JOB_POLL_MAX_ATTEMPTS = 120;

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function formatDateTime(value: any): string {
  if (!value) return 'Never';
  const date = value?.toDate ? value.toDate() : value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString();
}

function FlyToGrove({ groveId, groves }: { groveId: string | null; groves: GroveParcel[] }) {
  const map = useMap();
  const lastGroveRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!groveId || groveId === lastGroveRef.current) return;
    lastGroveRef.current = groveId;
    const grove = groves.find((g) => g.id === groveId);
    if (!grove) return;
    const ring = getCoordinateRing(grove.geometry);
    const latLngs = geoJsonToLatLng(ring);
    if (latLngs.length >= 2) {
      const bounds = L.latLngBounds(latLngs).pad(0.5);
      map.fitBounds(bounds, { maxZoom: 17, animate: false });
    }
  }, [groveId]);
  return null;
}

interface AnalysisItem {
  id: string;
  diseaseName: string;
  confidence: number;
  imageUrl?: string;
  timestamp?: any;
  location?: { lat: number; lng: number };
  groveId?: string;
}

export const SatelliteMap: React.FC = () => {
  const [groves, setGroves] = useState<GroveParcel[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisItem[]>([]);
  const [selectedGrove, setSelectedGrove] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [pendingVertices, setPendingVertices] = useState<LatLngTuple[] | null>(null);
  const [groveName, setGroveName] = useState('');
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [treatmentPlans, setTreatmentPlans] = useState<TreatmentPlan[]>([]);

  // Satellite data state
  const [viData, setViData] = useState<VIDataPoint[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [computingHealth, setComputingHealth] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<GroveActionFeedback | null>(null);
  const [ndviOverlay, setNdviOverlay] = useState<{ url: string; bounds: [[number, number], [number, number]] } | null>(null);
  const [overlayDate, setOverlayDate] = useState('');
  const [loadingOverlay, setLoadingOverlay] = useState(false);

  // Fetch groves and analyses in parallel, don't block the map
  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    // Fetch groves first (fast, small collection)
    const grovesQuery = query(
      collection(db, 'groves'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    getDocs(grovesQuery)
      .then((snap) => {
        setGroves(snap.docs.map((d) => ({ id: d.id, ...d.data() } as GroveParcel)));
        setLoading(false);
      })
      .catch((err) => { console.error('Groves fetch error:', err); setLoading(false); });

    // Fetch analyses in background (don't block map render)
    const analysesQuery = query(
      collection(db, 'analysis_history'),
      where('userId', '==', user.uid),
      orderBy('timestamp', 'desc')
    );
    getDocs(analysesQuery)
      .then((snap) => {
        setAnalyses(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as AnalysisItem))
            .filter((a) => a.location?.lat && a.location?.lng)
        );
      })
      .catch((err) => console.error('Analyses fetch error:', err));

    // Fetch treatment plans for marker coloring & archive filtering
    fetchTreatmentPlans(user.uid)
      .then((data) => setTreatmentPlans(data.plans ?? data ?? []))
      .catch((err) => console.error('Treatment plans fetch error:', err));
  }, []);

  // For each analysisId, determine visibility and treatment status
  const markerState = useMemo(() => {
    const map = new Map<string, { visible: boolean; status: 'none' | 'active' | 'completed' }>();
    for (const plan of treatmentPlans) {
      // Resolve analysisId: use it directly, or fall back to matching by groveId + diseaseName
      let aId = plan.analysisId;
      if (!aId && plan.groveId) {
        const match = analyses.find((a: AnalysisItem) => a.groveId === plan.groveId && a.diseaseName === plan.diseaseName);
        if (match) aId = match.id;
      }
      if (!aId) continue;

      const current = map.get(aId);
      if (plan.status === 'archived') {
        // Only mark hidden if no non-archived plan exists yet
        if (!current) map.set(aId, { visible: false, status: 'none' });
      } else {
        const bestStatus = (plan.status === 'completed' || current?.status === 'completed') ? 'completed' : 'active';
        map.set(aId, { visible: true, status: bestStatus as 'active' | 'completed' });
      }
    }
    return map;
  }, [treatmentPlans, analyses]);

  const handleDrawComplete = (vertices: LatLngTuple[]) => {
    setPendingVertices(vertices);
    setDrawing(false);
  };

  const handleSaveGrove = async () => {
    const user = auth.currentUser;
    if (!user || !pendingVertices) return;

    const result = groveNameSchema.safeParse({ name: groveName });
    if (!result.success) { setErrors(getFieldErrors(result)); return; }
    setErrors({});

    const geoCoords = latLngToGeoJson(pendingVertices);
    const area = computeAreaHectares(geoCoords);

    // Store as {lng, lat} objects — Firestore rejects nested arrays
    const coordsForFirestore = geoCoords.map(([lng, lat]) => ({ lng, lat }));

    const groveData = {
      userId: user.uid,
      name: groveName.trim(),
      geometry: {
        type: 'Polygon' as const,
        coordinates: coordsForFirestore,
      },
      areaHectares: Math.round(area * 10) / 10,
      createdAt: serverTimestamp(),
    };

    try {
      const docRef = await addDoc(collection(db, 'groves'), groveData);
      setGroves((prev) => [{ id: docRef.id, ...groveData } as GroveParcel, ...prev]);
      setPendingVertices(null);
      setGroveName('');
      setErrors({});
    } catch (err) {
      console.error('Failed to save grove:', err);
    }
  };

  const handleDeleteGrove = async (groveId: string) => {
    try {
      await deleteDoc(doc(db, 'groves', groveId));
      setGroves((prev) => prev.filter((g) => g.id !== groveId));
      if (selectedGrove === groveId) setSelectedGrove(null);
    } catch (err) {
      console.error('Failed to delete grove:', err);
    }
  };

  const handleCancelDraw = () => {
    setDrawing(false);
    setPendingVertices(null);
    setGroveName('');
  };

  const updateGroveState = (groveId: string, updates: Partial<GroveParcel>) => {
    setGroves((prev) => prev.map((g) => (g.id === groveId ? { ...g, ...updates } : g)));
  };

  const fetchLatestTimeseries = async (groveId: string) => {
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
    return fetchNdviTimeseries(groveId, start, end);
  };

  const waitForOperationJobCompletion = async (
    jobId: string,
    userId: string,
    groveId: string,
    action: GroveActionType,
  ) => {
    for (let attempt = 0; attempt < JOB_POLL_MAX_ATTEMPTS; attempt += 1) {
      const job = await fetchOperationJob(jobId, userId);

      if (job.status === 'completed') {
        return job;
      }

      if (job.status === 'failed') {
        throw new Error(job.errorMessage || 'Operation job failed.');
      }

      setActionFeedback({
        type: 'info',
        action,
        groveId,
        message: job.status === 'queued'
          ? `Job queued (#${job.id.slice(0, 8)}). Waiting to start...`
          : `Job running (#${job.id.slice(0, 8)}). Processing...`,
      });

      await wait(JOB_POLL_INTERVAL_MS);
    }

    throw new Error('Operation timed out. Please retry.');
  };

  // Satellite data handlers
  const handleSyncSatellite = async (groveId: string) => {
    const user = auth.currentUser;
    if (!user) return;

    setSyncing(true);
    setActionFeedback({ type: 'info', message: 'Creating sync job...', action: 'sync', groveId });
    try {
      const startedJob = await startOperationJob(user.uid, 'sync_satellite', groveId);
      setActionFeedback({
        type: 'info',
        message: `Job queued (#${startedJob.id.slice(0, 8)}). Waiting to start...`,
        action: 'sync',
        groveId,
      });

      const completedJob = await waitForOperationJobCompletion(startedJob.id, user.uid, groveId, 'sync');
      const result = (completedJob.result ?? {}) as Record<string, unknown>;
      const data = await fetchLatestTimeseries(groveId);
      setViData(data);
      updateGroveState(groveId, { lastSatelliteCheck: new Date() });
      setActionFeedback({
        type: 'success',
        message: `Satellite data synced (${Number(result.synced ?? data.length)} points loaded).`,
        action: 'sync',
        groveId,
      });
    } catch (err) {
      console.error('Failed to sync satellite data:', err);
      setActionFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to sync satellite data.',
        action: 'sync',
        groveId,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleComputeHealth = async (groveId: string) => {
    const user = auth.currentUser;
    if (!user) return;

    setComputingHealth(true);
    setActionFeedback({ type: 'info', message: 'Creating health job...', action: 'health', groveId });
    try {
      const startedJob = await startOperationJob(user.uid, 'compute_health', groveId);
      setActionFeedback({
        type: 'info',
        message: `Job queued (#${startedJob.id.slice(0, 8)}). Waiting to start...`,
        action: 'health',
        groveId,
      });

      const completedJob = await waitForOperationJobCompletion(startedJob.id, user.uid, groveId, 'health');
      const health = (completedJob.result ?? {}) as Record<string, unknown>;

      const healthStatus = String(health.healthStatus ?? 'unknown');
      const lastNdvi = typeof health.lastNdvi === 'number' ? health.lastNdvi : null;

      updateGroveState(groveId, {
        healthStatus: healthStatus as GroveParcel['healthStatus'],
        lastNdvi: lastNdvi ?? undefined,
      });
      const prettyStatus = `${healthStatus.charAt(0).toUpperCase()}${healthStatus.slice(1)}`;
      setActionFeedback({
        type: 'success',
        message: `Health updated: ${prettyStatus}${lastNdvi != null ? ` (NDVI ${lastNdvi.toFixed(3)})` : ''}.`,
        action: 'health',
        groveId,
      });
    } catch (err) {
      console.error('Failed to compute grove health:', err);
      setActionFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to compute grove health.',
        action: 'health',
        groveId,
      });
    } finally {
      setComputingHealth(false);
    }
  };

  const handleSyncAndCompute = async (groveId: string) => {
    const user = auth.currentUser;
    if (!user) return;

    setRefreshingStatus(true);
    setActionFeedback({ type: 'info', message: 'Creating refresh job...', action: 'refresh', groveId });
    try {
      const startedJob = await startOperationJob(user.uid, 'sync_and_compute', groveId);
      setActionFeedback({
        type: 'info',
        message: `Job queued (#${startedJob.id.slice(0, 8)}). Waiting to start...`,
        action: 'refresh',
        groveId,
      });

      const completedJob = await waitForOperationJobCompletion(startedJob.id, user.uid, groveId, 'refresh');
      const result = (completedJob.result ?? {}) as Record<string, unknown>;
      const syncResult = (result.sync ?? {}) as Record<string, unknown>;
      const health = (result.health ?? {}) as Record<string, unknown>;

      const data = await fetchLatestTimeseries(groveId);
      setViData(data);

      const healthStatus = String(health.healthStatus ?? 'unknown');
      const lastNdvi = typeof health.lastNdvi === 'number' ? health.lastNdvi : null;
      updateGroveState(groveId, {
        lastSatelliteCheck: new Date(),
        healthStatus: healthStatus as GroveParcel['healthStatus'],
        lastNdvi: lastNdvi ?? undefined,
      });
      const prettyStatus = `${healthStatus.charAt(0).toUpperCase()}${healthStatus.slice(1)}`;
      const syncedPoints = Number(syncResult.synced ?? data.length);
      setActionFeedback({
        type: 'success',
        message: `Refresh complete (${syncedPoints} points): ${prettyStatus}${lastNdvi != null ? ` (NDVI ${lastNdvi.toFixed(3)})` : ''}.`,
        action: 'refresh',
        groveId,
      });
    } catch (err) {
      console.error('Failed to refresh grove status:', err);
      setActionFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to refresh grove status.',
        action: 'refresh',
        groveId,
      });
    } finally {
      setRefreshingStatus(false);
    }
  };

  const handleLoadOverlay = async (groveId: string, date: string) => {
    if (!date) return;
    setLoadingOverlay(true);
    try {
      const result = await fetchNdviMap(groveId, date);
      setNdviOverlay({
        url: `data:image/png;base64,${result.imageBase64}`,
        bounds: result.bounds,
      });
    } catch (err) {
      console.error('Failed to load NDVI overlay:', err);
    } finally {
      setLoadingOverlay(false);
    }
  };

  // Clear satellite data when grove selection changes
  const handleSelectGrove = (groveId: string) => {
    const newId = groveId === selectedGrove ? null : groveId;
    setSelectedGrove(newId);
    setViData([]);
    setNdviOverlay(null);
    setOverlayDate('');
    setActionFeedback(null);
  };

  return (
    <div className="p-4 md:p-8 h-[calc(100vh-64px)] lg:h-screen flex flex-col space-y-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">
            Satellite & Grove Management
          </h2>
          <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-1">
            Register olive groves and monitor their health from satellite imagery
          </p>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex gap-4 min-h-0">
        {/* Sidebar — Grove list */}
        <div className="w-72 flex-shrink-0 bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden hidden lg:flex">
          <div className="p-4 border-b border-slate-200 dark:border-slate-700">
            <button
              onClick={() => { setDrawing(true); setPendingVertices(null); setGroveName(''); }}
              disabled={drawing}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-olive-600 hover:bg-olive-700 disabled:bg-slate-400 text-white rounded-xl text-sm font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Register New Grove
            </button>
          </div>

          {/* Drawing instructions / save form */}
          {drawing && !pendingVertices && (
            <div className="p-4 bg-blue-50 dark:bg-blue-900/30 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-start gap-2">
                <MousePointer className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-sm font-medium text-blue-800 dark:text-blue-300">Drawing mode active</p>
                  <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                    Click on the map to place vertices. Double-click to finish the polygon (minimum 3 points).
                  </p>
                </div>
              </div>
              <button
                onClick={handleCancelDraw}
                className="mt-2 text-xs text-red-600 dark:text-red-400 hover:underline"
              >
                Cancel
              </button>
            </div>
          )}

          {pendingVertices && (
            <div className="p-4 bg-green-50 dark:bg-green-900/30 border-b border-slate-200 dark:border-slate-700 space-y-3">
              <p className="text-sm font-medium text-green-800 dark:text-green-300">
                Grove drawn ({pendingVertices.length} points)
              </p>
              <input
                type="text"
                value={groveName}
                onChange={(e) => setGroveName(e.target.value)}
                placeholder="Enter grove name..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-olive-500"
              />
              {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
              <div className="flex gap-2">
                <button
                  onClick={handleSaveGrove}
                  disabled={!groveName.trim()}
                  className="flex-1 px-3 py-2 bg-olive-600 hover:bg-olive-700 disabled:bg-slate-400 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  Save
                </button>
                <button
                  onClick={handleCancelDraw}
                  className="px-3 py-2 bg-slate-200 dark:bg-slate-600 hover:bg-slate-300 dark:hover:bg-slate-500 text-slate-700 dark:text-slate-200 rounded-lg text-sm font-medium transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Grove list */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-4 text-center text-slate-400 text-sm">Loading groves...</div>
            ) : groves.length === 0 ? (
              <div className="p-6 text-center">
                <Trees className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-400 dark:text-slate-500">No groves registered yet</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                  Click "Register New Grove" to start
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-700">
                {groves.map((grove) => (
                  <div
                    key={grove.id}
                    onClick={() => handleSelectGrove(grove.id)}
                    className={`p-3 cursor-pointer transition-colors ${
                      selectedGrove === grove.id
                        ? 'bg-olive-50 dark:bg-olive-900/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <Trees className="w-4 h-4 text-olive-600 dark:text-olive-400 flex-shrink-0" />
                        <span className="text-sm font-medium text-slate-800 dark:text-white truncate">
                          {grove.name}
                        </span>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteGrove(grove.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-500 transition-colors flex-shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 ml-6">
                      {grove.areaHectares} ha
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Analysis pins legend */}
          {analyses.length > 0 && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-700 space-y-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">
                Map Pins
              </p>
              <div className="flex gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-green-600 rounded-full"></span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Healthy</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-red-500 rounded-full"></span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Disease</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-green-600 rounded-full border-2 border-green-300"></span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Treated</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Map */}
        <div className="flex-1 rounded-2xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-700 relative">
          <MapView fitBounds={
            groves.length > 0
              ? groves.flatMap((g) => geoJsonToLatLng(getCoordinateRing(g.geometry)))
              : undefined
          }>
            <SearchLocation />
            <FlyToGrove groveId={selectedGrove} groves={groves} />
            <DrawPolygon active={drawing} onComplete={handleDrawComplete} />

            {groves.map((grove) => (
              <GrovePolygon
                key={grove.id}
                grove={grove}
                selected={selectedGrove === grove.id}
                onClick={handleSelectGrove}
              />
            ))}

            {analyses
              .filter((a: AnalysisItem) => {
                if (!a.location) return false;
                const state = markerState.get(a.id);
                return !state || state.visible;
              })
              .map((a: AnalysisItem) => (
                <AnalysisMarker
                  key={a.id}
                  position={[a.location!.lat, a.location!.lng]}
                  diseaseName={a.diseaseName}
                  confidence={a.confidence}
                  imageUrl={a.imageUrl}
                  timestamp={a.timestamp?.toDate?.()?.toLocaleDateString()}
                  scanId={a.id}
                  treatmentStatus={markerState.get(a.id)?.status ?? 'none'}
                />
              ))}
            {ndviOverlay && (
              <ImageOverlay url={ndviOverlay.url} bounds={ndviOverlay.bounds} opacity={0.7} />
            )}
          </MapView>

          {/* Grove Detail Panel — satellite data */}
          {selectedGrove && (
            <div className="absolute bottom-4 left-4 z-[1000] w-80 bg-white/95 dark:bg-slate-800/95 backdrop-blur rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              <div className="p-3 border-b border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                    <Satellite className="w-4 h-4 text-olive-600" />
                    {groves.find((g) => g.id === selectedGrove)?.name ?? 'Grove'}
                  </h3>
                  <button
                    onClick={() => handleSelectGrove(selectedGrove)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-3 space-y-3">
                {/* Actions */}
                <button
                  onClick={() => handleSyncSatellite(selectedGrove)}
                  disabled={syncing || computingHealth || refreshingStatus}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-olive-600 hover:bg-olive-700 disabled:bg-slate-400 text-white rounded-lg text-xs font-semibold transition-colors"
                >
                  {syncing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Syncing satellite data...
                    </>
                  ) : (
                    <>
                      <Satellite className="w-3.5 h-3.5" />
                      Sync Last 6 Months
                    </>
                  )}
                </button>

                <button
                  onClick={() => handleComputeHealth(selectedGrove)}
                  disabled={syncing || computingHealth || refreshingStatus}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white rounded-lg text-xs font-semibold transition-colors"
                >
                  {computingHealth ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Computing health...
                    </>
                  ) : (
                    <>
                      <Trees className="w-3.5 h-3.5" />
                      Compute Health
                    </>
                  )}
                </button>

                <button
                  onClick={() => handleSyncAndCompute(selectedGrove)}
                  disabled={syncing || computingHealth || refreshingStatus}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white rounded-lg text-xs font-semibold transition-colors"
                >
                  {refreshingStatus ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sync + compute running...
                    </>
                  ) : (
                    <>
                      <Activity className="w-3.5 h-3.5" />
                      Sync + Compute Health
                    </>
                  )}
                </button>

                {(() => {
                  const grove = groves.find((g) => g.id === selectedGrove);
                  if (!grove) return null;
                  const status = grove.healthStatus ?? 'unknown';
                  const labels: Record<string, string> = {
                    healthy: 'Healthy',
                    watch: 'Watch',
                    anomaly: 'Anomaly',
                    unknown: 'No data',
                  };
                  const colors: Record<string, string> = {
                    healthy: 'text-green-700 dark:text-green-400',
                    watch: 'text-yellow-700 dark:text-yellow-400',
                    anomaly: 'text-red-700 dark:text-red-400',
                    unknown: 'text-slate-500 dark:text-slate-400',
                  };

                  return (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/40 p-2.5 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">Health status</span>
                        <span className={`font-bold uppercase ${colors[status] ?? colors.unknown}`}>
                          {labels[status] ?? labels.unknown}
                        </span>
                      </div>
                      {grove.lastNdvi != null && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 dark:text-slate-400">Latest NDVI</span>
                          <span className="font-mono text-slate-700 dark:text-slate-200">{grove.lastNdvi.toFixed(3)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">Last sync</span>
                        <span className="text-slate-700 dark:text-slate-200">{formatDateTime(grove.lastSatelliteCheck)}</span>
                      </div>
                    </div>
                  );
                })()}

                {actionFeedback && actionFeedback.groveId === selectedGrove && (
                  <div
                    className={`rounded-lg border px-2.5 py-2 text-xs ${
                      actionFeedback.type === 'success'
                        ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
                        : actionFeedback.type === 'error'
                          ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                          : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{actionFeedback.message}</span>
                      {actionFeedback.type === 'error' && actionFeedback.action && (
                        <button
                          onClick={() => {
                            if (actionFeedback.action === 'sync') {
                              void handleSyncSatellite(selectedGrove);
                            } else if (actionFeedback.action === 'health') {
                              void handleComputeHealth(selectedGrove);
                            } else {
                              void handleSyncAndCompute(selectedGrove);
                            }
                          }}
                          className="px-2 py-1 rounded bg-white/80 dark:bg-slate-800/80 border border-current/30 hover:bg-white dark:hover:bg-slate-800 transition-colors"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* VI Chart */}
                {viData.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-2">
                      Vegetation Index Trends
                    </p>
                    <VITimeSeriesChart data={viData} />
                  </div>
                )}

                {/* NDVI Map Overlay date picker */}
                {viData.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">
                      NDVI Map Overlay
                    </p>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="date"
                          value={overlayDate}
                          onChange={(e) => setOverlayDate(e.target.value)}
                          className="w-full pl-8 pr-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-olive-500"
                        />
                      </div>
                      <button
                        onClick={() => handleLoadOverlay(selectedGrove, overlayDate)}
                        disabled={!overlayDate || loadingOverlay}
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white rounded-lg text-xs font-medium transition-colors"
                      >
                        {loadingOverlay ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Load'}
                      </button>
                    </div>
                    {ndviOverlay && (
                      <button
                        onClick={() => setNdviOverlay(null)}
                        className="mt-1.5 text-xs text-red-500 hover:underline"
                      >
                        Remove overlay
                      </button>
                    )}
                  </div>
                )}

                {viData.length === 0 && !syncing && !refreshingStatus && (
                  <p className="text-xs text-slate-400 text-center py-2">
                    Click "Sync Last 6 Months" to fetch satellite data
                  </p>
                )}

                {/* Weather */}
                {(() => {
                  const grove = groves.find((g) => g.id === selectedGrove);
                  if (!grove) return null;
                  const raw = grove.geometry.coordinates;
                  const ring = Array.isArray(raw[0]) && Array.isArray(raw[0][0]) ? raw[0] : raw;
                  const lat = ring.reduce((s: number, c: any) => s + (Array.isArray(c) ? c[1] : c.lat), 0) / ring.length;
                  const lng = ring.reduce((s: number, c: any) => s + (Array.isArray(c) ? c[0] : c.lng), 0) / ring.length;
                  return <WeatherWidget lat={lat} lng={lng} groveName={grove.name} />;
                })()}
              </div>
            </div>
          )}

          {/* Mobile grove button */}
          <button
            onClick={() => { setDrawing(true); setPendingVertices(null); setGroveName(''); }}
            className="lg:hidden absolute bottom-4 right-4 z-[1000] flex items-center gap-2 px-4 py-3 bg-olive-600 hover:bg-olive-700 text-white rounded-xl shadow-lg text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Grove
          </button>

          {/* Info overlay */}
          <div className="absolute top-4 right-4 z-[1000] bg-white/90 dark:bg-slate-800/90 backdrop-blur rounded-xl p-3 shadow-lg border border-white/20 dark:border-slate-700">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Trees className="w-4 h-4 text-olive-600 dark:text-olive-400" />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-bold">Groves</p>
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">{groves.length} registered</p>
                </div>
              </div>
              <div className="h-px bg-slate-200 dark:bg-slate-700"></div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-olive-600 dark:text-olive-400" />
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-bold">Total Area</p>
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">
                    {groves.reduce((sum, g) => sum + g.areaHectares, 0).toFixed(1)} ha
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
