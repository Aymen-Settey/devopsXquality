import { useEffect, useState } from 'react';
import { fetchOperationHistory, fetchOperationJobs, fetchOperationMetrics, retryOperationJob } from '../../services/apiService';
import type { OperationHistoryItem, OperationJob, OperationMetrics } from '../../types';

export interface ReloadOptions {
  silent?: boolean;
}

/**
 * Données lues par l'API, avec leur état. Le premier chargement affiche « Loading… » ;
 * une relecture silencieuse garde l'ancienne liste à l'écran et anime seulement le bouton.
 */
export function useRemoteData<T>(initial: T, subject: string, load: () => Promise<T>) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = async (options?: ReloadOptions) => {
    const setBusy = options?.silent ? setRefreshing : setLoading;
    setBusy(true);
    setError(null);
    try {
      setData(await load());
    } catch (cause) {
      console.error(`Failed to load operation ${subject}:`, cause);
      setError(`Unable to load operation ${subject} right now.`);
    } finally {
      setBusy(false);
    }
  };

  /** Rien à charger (droits insuffisants) : état vide, sans appel à l'API. */
  const reset = () => {
    setData(initial);
    setLoading(false);
    setRefreshing(false);
    setError(null);
  };

  return { data, loading, refreshing, error, setError, reload, reset };
}

export type RemoteData<T> = ReturnType<typeof useRemoteData<T>>;

/** Historique, tâches et mesures des opérations de l'utilisateur. */
export function useOperations(uid: string) {
  const [days, setDays] = useState<number>(7);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  const history = useRemoteData<OperationHistoryItem[]>([], 'activity', async () =>
    (await fetchOperationHistory(uid, 12)).operations ?? []);
  const jobs = useRemoteData<OperationJob[]>([], 'jobs', async () =>
    (await fetchOperationJobs(uid, 12)).jobs ?? []);
  const metrics = useRemoteData<OperationMetrics | null>(null, 'metrics', () => fetchOperationMetrics(uid, days));

  useEffect(() => {
    void history.reload();
    void jobs.reload();
  }, [uid]);

  useEffect(() => {
    void metrics.reload();
  }, [uid, days]);

  const retryJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    jobs.setError(null);
    try {
      await retryOperationJob(jobId, uid);
      await Promise.all([jobs.reload({ silent: true }), history.reload({ silent: true })]);
    } catch (error) {
      console.error('Failed to retry operation job:', error);
      jobs.setError(error instanceof Error ? error.message : 'Failed to retry operation job.');
    } finally {
      setRetryingJobId(null);
    }
  };

  return { history, jobs, metrics, days, setDays, retryJob, retryingJobId };
}

export type Operations = ReturnType<typeof useOperations>;
