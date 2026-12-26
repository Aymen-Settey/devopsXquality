import { useState } from 'react';
import { auth } from '../../firebaseConfig';
import { fetchNdviMap, fetchNdviTimeseries, fetchOperationJob, startOperationJob } from '../../services/apiService';
import type { GroveParcel, OperationJob, OperationJobAction, VIDataPoint } from '../../types';
import { describeHealth, readHealth } from '../../utils/satellite';

export type GroveActionType = 'sync' | 'health' | 'refresh';

interface GroveActionFeedback {
  type: 'success' | 'error' | 'info';
  message: string;
  action: GroveActionType;
  groveId: string;
}

interface GroveAction {
  job: OperationJobAction;
  creating: string;
  failure: string;
  /** Applique le résultat de la tâche et renvoie le message de succès. */
  apply: (groveId: string, result: Record<string, any>) => Promise<string>;
}

interface NdviOverlay {
  url: string;
  bounds: [[number, number], [number, number]];
}

const JOB_POLL_INTERVAL_MS = 1500;
const JOB_POLL_MAX_ATTEMPTS = 120;
const DAY_MS = 86400000;

const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Interroge l'API jusqu'à la fin de la tâche ; onProgress reçoit chaque message intermédiaire. */
async function waitForJob(jobId: string, userId: string, onProgress: (message: string) => void): Promise<OperationJob> {
  for (let attempt = 0; attempt < JOB_POLL_MAX_ATTEMPTS; attempt += 1) {
    const job = await fetchOperationJob(jobId, userId);
    if (job.status === 'completed') return job;
    if (job.status === 'failed') throw new Error(job.errorMessage || 'Operation job failed.');

    const shortId = job.id.slice(0, 8);
    onProgress(job.status === 'queued'
      ? `Job queued (#${shortId}). Waiting to start...`
      : `Job running (#${shortId}). Processing...`);
    await wait(JOB_POLL_INTERVAL_MS);
  }
  throw new Error('Operation timed out. Please retry.');
}

/** Données satellite de la parcelle choisie : tâches lancées sur le serveur, courbe et calque NDVI. */
export function useSatelliteData(updateGrove: (groveId: string, updates: Partial<GroveParcel>) => void) {
  const [viData, setViData] = useState<VIDataPoint[]>([]);
  const [running, setRunning] = useState<GroveActionType | null>(null);
  const [feedback, setFeedback] = useState<GroveActionFeedback | null>(null);
  const [overlay, setOverlay] = useState<NdviOverlay | null>(null);
  const [overlayDate, setOverlayDate] = useState('');
  const [loadingOverlay, setLoadingOverlay] = useState(false);

  /** Six derniers mois de mesures. */
  const loadTimeseries = async (groveId: string) => {
    const now = Date.now();
    const data = await fetchNdviTimeseries(groveId, isoDay(now - 180 * DAY_MS), isoDay(now));
    setViData(data);
    return data;
  };
  const applyHealth = (groveId: string, raw: unknown, updates: Partial<GroveParcel> = {}) => {
    const health = readHealth(raw);
    updateGrove(groveId, {
      ...updates,
      healthStatus: health.healthStatus as GroveParcel['healthStatus'],
      lastNdvi: health.lastNdvi ?? undefined,
    });
    return describeHealth(health);
  };

  const actions: Record<GroveActionType, GroveAction> = {
    sync: {
      job: 'sync_satellite',
      creating: 'Creating sync job...',
      failure: 'Failed to sync satellite data.',
      apply: async (groveId, result) => {
        const data = await loadTimeseries(groveId);
        updateGrove(groveId, { lastSatelliteCheck: new Date() });
        return `Satellite data synced (${Number(result.synced ?? data.length)} points loaded).`;
      },
    },
    health: {
      job: 'compute_health',
      creating: 'Creating health job...',
      failure: 'Failed to compute grove health.',
      apply: async (groveId, result) => `Health updated: ${applyHealth(groveId, result)}.`,
    },
    refresh: {
      job: 'sync_and_compute',
      creating: 'Creating refresh job...',
      failure: 'Failed to refresh grove status.',
      apply: async (groveId, result) => {
        const data = await loadTimeseries(groveId);
        const health = applyHealth(groveId, result.health, { lastSatelliteCheck: new Date() });
        return `Refresh complete (${Number(result.sync?.synced ?? data.length)} points): ${health}.`;
      },
    },
  };

  const run = async (action: GroveActionType, groveId: string) => {
    const user = auth.currentUser;
    if (!user) return;

    const { job, creating, failure, apply } = actions[action];
    const notify = (type: GroveActionFeedback['type'], message: string) => setFeedback({ type, message, action, groveId });
    setRunning(action);
    notify('info', creating);
    try {
      const started = await startOperationJob(user.uid, job, groveId);
      notify('info', `Job queued (#${started.id.slice(0, 8)}). Waiting to start...`);
      const completed = await waitForJob(started.id, user.uid, (message) => notify('info', message));
      notify('success', await apply(groveId, completed.result ?? {}));
    } catch (err) {
      console.error(failure, err);
      notify('error', err instanceof Error ? err.message : failure);
    } finally {
      setRunning(null);
    }
  };

  const loadOverlay = async (groveId: string) => {
    if (!overlayDate) return;
    setLoadingOverlay(true);
    try {
      const result = await fetchNdviMap(groveId, overlayDate);
      setOverlay({ url: `data:image/png;base64,${result.imageBase64}`, bounds: result.bounds });
    } catch (err) {
      console.error('Failed to load NDVI overlay:', err);
    } finally {
      setLoadingOverlay(false);
    }
  };

  /** Une autre parcelle est choisie : les données affichées ne la concernent plus. */
  const clear = () => {
    setViData([]);
    setOverlay(null);
    setOverlayDate('');
    setFeedback(null);
  };

  return {
    viData, running, feedback, run, clear,
    overlay, removeOverlay: () => setOverlay(null), overlayDate, setOverlayDate, loadingOverlay, loadOverlay,
  };
}

export type SatelliteData = ReturnType<typeof useSatelliteData>;
