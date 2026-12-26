import React, { useState } from 'react';
import { Clock3 } from 'lucide-react';
import type { OperationJobAction } from '../../types';
import { SCHEDULE_ACTION_OPTIONS } from '../../utils/settings';
import type { Schedules } from './useSchedules';
import { BusyIcon } from './ui';

export function ScheduleForm({ schedules }: { schedules: Schedules }) {
  const [action, setAction] = useState<OperationJobAction>('check_alerts');
  const [intervalHours, setIntervalHours] = useState<number>(24);
  const [groveId, setGroveId] = useState('');

  const submit = () => {
    void schedules.create(action, intervalHours, groveId.trim(), () => {
      if (action === 'check_alerts') setGroveId('');
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_140px_1fr_auto] gap-2 items-end">
      <label className="block">
        <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Action</span>
        <select
          value={action}
          onChange={(event) => setAction(event.target.value as OperationJobAction)}
          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
        >
          {SCHEDULE_ACTION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Interval (h)</span>
        <input
          type="number"
          min={1}
          max={168}
          value={intervalHours}
          onChange={(event) => {
            const next = Number(event.target.value);
            setIntervalHours(Number.isNaN(next) ? 1 : next);
          }}
          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
        />
      </label>

      <label className="block">
        <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Grove ID (optional)</span>
        <input
          type="text"
          value={groveId}
          onChange={(event) => setGroveId(event.target.value)}
          disabled={action === 'check_alerts'}
          placeholder={action === 'check_alerts' ? 'Not required for alerts checks' : 'Required for grove-scoped actions'}
          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500 disabled:opacity-60"
        />
      </label>

      <button
        type="button"
        onClick={submit}
        disabled={schedules.creating}
        className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70"
      >
        <BusyIcon busy={schedules.creating} icon={Clock3} className="w-4 h-4" />
        Add schedule
      </button>
    </div>
  );
}
