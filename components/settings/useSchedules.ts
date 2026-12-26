import { useEffect, useState } from 'react';
import {
  createOperationSchedule, deleteOperationSchedule, fetchOperationSchedules,
  runDueOperationSchedules, runOperationScheduleNow, updateOperationSchedule,
} from '../../services/apiService';
import type { OperationJobAction, OperationSchedule } from '../../types';
import { describeDueRun, isValidInterval } from '../../utils/settings';
import { useRemoteData, type Operations, type ReloadOptions } from './useOperations';

const INVALID_INTERVAL = 'Interval must be between 1 and 168 hours.';
const SILENT = { silent: true };

/** Planifications automatiques : réservées aux rôles admin et operator (canManage). */
export function useSchedules(uid: string, canManage: boolean, operations: Operations) {
  const [message, setMessage] = useState<string | null>(null);
  const [intervalInputs, setIntervalInputs] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [runningDue, setRunningDue] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const list = useRemoteData<OperationSchedule[]>([], 'schedules', async () => {
    const schedules = (await fetchOperationSchedules(uid, 20)).schedules ?? [];
    // Une valeur déjà saisie mais pas encore enregistrée est gardée.
    setIntervalInputs((previous) => Object.fromEntries(
      schedules.map((schedule) => [schedule.id, previous[schedule.id] ?? String(schedule.intervalHours ?? 24)]),
    ));
    return schedules;
  });

  const reload = async (options?: ReloadOptions) => {
    if (!canManage) {
      list.reset();
      setIntervalInputs({});
      return;
    }
    await list.reload(options);
  };

  useEffect(() => {
    void reload();
  }, [uid, canManage]);

  /** Une action sur les planifications : bouton occupé, message de succès ou d'erreur. */
  const perform = async (setBusy: (busy: boolean) => void, failure: string, action: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    list.setError(null);
    try {
      await action();
    } catch (error) {
      console.error(failure, error);
      list.setError(error instanceof Error ? error.message : failure);
    } finally {
      setBusy(false);
    }
  };
  const busyWith = (setId: (id: string | null) => void, id: string) => (busy: boolean) => setId(busy ? id : null);

  const reloadAll = () => Promise.all([
    reload(SILENT), operations.jobs.reload(SILENT), operations.history.reload(SILENT), operations.metrics.reload(SILENT),
  ]);

  /** Renvoie sans rien créer si un champ est invalide ; onCreated est appelé après la création. */
  const create = async (action: OperationJobAction, hours: number, groveId: string, onCreated: () => void) => {
    const requiresGrove = action !== 'check_alerts';
    if (!isValidInterval(hours)) {
      list.setError(INVALID_INTERVAL);
      return;
    }
    if (requiresGrove && !groveId) {
      list.setError('Grove ID is required for grove-specific schedule actions.');
      return;
    }
    await perform(setCreating, 'Failed to create operation schedule.', async () => {
      await createOperationSchedule(uid, action, hours, requiresGrove ? groveId : undefined, true);
      setMessage('Automation schedule created.');
      onCreated();
      await Promise.all([reload(SILENT), operations.jobs.reload(SILENT), operations.metrics.reload(SILENT)]);
    });
  };

  const toggleEnabled = (schedule: OperationSchedule) =>
    perform(busyWith(setUpdatingId, schedule.id), 'Failed to update schedule state.', async () => {
      await updateOperationSchedule(schedule.id, uid, { enabled: !schedule.enabled });
      setMessage(schedule.enabled ? 'Schedule paused.' : 'Schedule enabled.');
      await reload(SILENT);
    });

  const intervalOf = (schedule: OperationSchedule) => intervalInputs[schedule.id] ?? String(schedule.intervalHours ?? 24);
  const setInterval = (id: string, value: string) => setIntervalInputs((previous) => ({ ...previous, [id]: value }));

  const saveInterval = async (schedule: OperationSchedule) => {
    const interval = Number(intervalOf(schedule));
    if (!isValidInterval(interval)) {
      list.setError(INVALID_INTERVAL);
      return;
    }
    await perform(busyWith(setUpdatingId, schedule.id), 'Failed to update schedule interval.', async () => {
      await updateOperationSchedule(schedule.id, uid, { intervalHours: interval });
      setMessage(`Schedule interval updated to ${interval}h.`);
      await reload(SILENT);
    });
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this automation schedule?')) return;
    await perform(busyWith(setDeletingId, id), 'Failed to delete schedule.', async () => {
      await deleteOperationSchedule(id, uid);
      setMessage('Schedule deleted.');
      await reload(SILENT);
    });
  };

  const runNow = (id: string) =>
    perform(busyWith(setRunningId, id), 'Failed to run schedule.', async () => {
      const result = await runOperationScheduleNow(id, uid);
      setMessage(`Schedule run queued as job #${result.job.id.slice(0, 8)}.`);
      await reloadAll();
    });

  const runDue = () =>
    perform(setRunningDue, 'Failed to run due schedules.', async () => {
      setMessage(describeDueRun(await runDueOperationSchedules(uid, 10)));
      await reloadAll();
    });

  return {
    list, reload, message, creating, runningDue, runningId, deletingId, updatingId,
    create, toggleEnabled, intervalOf, setInterval, saveInterval, remove, runNow, runDue,
  };
}

export type Schedules = ReturnType<typeof useSchedules>;
