import React from 'react';
import { Play } from 'lucide-react';
import { ScheduleCard } from './ScheduleCard';
import { ScheduleForm } from './ScheduleForm';
import type { Schedules } from './useSchedules';
import { BusyIcon, ErrorBox, RefreshButton, RemoteContent } from './ui';

export function ScheduleAutomation({ schedules }: { schedules: Schedules }) {
  const { list } = schedules;
  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Operation Automation</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create recurring jobs and trigger due schedules without terminal access.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton refreshing={list.refreshing} onRefresh={() => void schedules.reload({ silent: true })} />
          <button
            type="button"
            onClick={() => void schedules.runDue()}
            disabled={schedules.runningDue}
            className="h-9 px-3 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-xs font-medium inline-flex items-center gap-2 disabled:opacity-70"
          >
            <BusyIcon busy={schedules.runningDue} icon={Play} />
            Run due now
          </button>
        </div>
      </div>

      <ScheduleForm schedules={schedules} />

      {schedules.message && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          {schedules.message}
        </div>
      )}

      {list.error && <ErrorBox>{list.error}</ErrorBox>}

      <RemoteContent
        loading={list.loading}
        loadingText="Loading automation schedules..."
        empty={list.data.length === 0}
        emptyText="No schedules created yet."
      >
        {() => (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {list.data.map((schedule) => <ScheduleCard key={schedule.id} schedule={schedule} schedules={schedules} />)}
          </div>
        )}
      </RemoteContent>
    </div>
  );
}
