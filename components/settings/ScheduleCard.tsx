import React from 'react';
import { Clock3, Play, Save, Trash2 } from 'lucide-react';
import type { OperationSchedule } from '../../types';
import { formatOperationDate, OPERATION_LABELS } from '../../utils/settings';
import type { Schedules } from './useSchedules';
import { BusyIcon } from './ui';

interface Props {
  schedule: OperationSchedule;
  schedules: Schedules;
}

function ScheduleActions({ schedule, schedules }: Props) {
  const isUpdating = schedules.updatingId === schedule.id;
  const isDeleting = schedules.deletingId === schedule.id;
  const isRunning = schedules.runningId === schedule.id;
  const isBusy = isUpdating || isDeleting || isRunning;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[140px_auto_auto_auto_auto] gap-2 items-end">
      <label className="block">
        <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Interval (h)</span>
        <input
          type="number"
          min={1}
          max={168}
          value={schedules.intervalOf(schedule)}
          onChange={(event) => schedules.setInterval(schedule.id, event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
        />
      </label>

      <button
        type="button"
        onClick={() => void schedules.saveInterval(schedule)}
        disabled={isBusy}
        className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
      >
        <BusyIcon busy={isUpdating} icon={Save} />
        Save interval
      </button>

      <button
        type="button"
        onClick={() => void schedules.toggleEnabled(schedule)}
        disabled={isBusy}
        className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
      >
        <BusyIcon busy={isUpdating} icon={Clock3} />
        {schedule.enabled ? 'Pause' : 'Enable'}
      </button>

      <button
        type="button"
        onClick={() => void schedules.runNow(schedule.id)}
        disabled={isBusy}
        className="h-10 px-3 rounded-lg border border-olive-300 dark:border-olive-700 text-olive-700 dark:text-olive-300 hover:bg-olive-50 dark:hover:bg-olive-900/20 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
      >
        <BusyIcon busy={isRunning} icon={Play} />
        Run now
      </button>

      <button
        type="button"
        onClick={() => void schedules.remove(schedule.id)}
        disabled={isBusy}
        className="h-10 px-3 rounded-lg border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
      >
        <BusyIcon busy={isDeleting} icon={Trash2} />
        Delete
      </button>
    </div>
  );
}

export function ScheduleCard({ schedule, schedules }: Props) {
  const groveScope = typeof schedule.payload?.groveId === 'string' && schedule.payload.groveId
    ? schedule.payload.groveId
    : 'All groves';

  return (
    <div
      className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {OPERATION_LABELS[schedule.action] ?? schedule.action}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Every {schedule.intervalHours}h • Scope: {groveScope}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Next run: {schedule.nextRunAt ? formatOperationDate(schedule.nextRunAt) : 'Paused'}
          </p>
          {schedule.lastRunAt && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Last run: {formatOperationDate(schedule.lastRunAt)}
            </p>
          )}
        </div>
        <span className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${schedule.enabled
          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
          : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
          }`}>
          {schedule.enabled ? 'enabled' : 'paused'}
        </span>
      </div>

      <ScheduleActions schedule={schedule} schedules={schedules} />
    </div>
  );
}
