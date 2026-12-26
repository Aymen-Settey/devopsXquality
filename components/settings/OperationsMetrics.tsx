import React from 'react';
import { MetricsDetails } from './MetricsDetails';
import type { Operations } from './useOperations';
import { RefreshButton, RemoteContent } from './ui';

export function OperationsMetrics({ metrics, days, setDays }: Pick<Operations, 'metrics' | 'days' | 'setDays'>) {
  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Operations Observability</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Reliability and throughput metrics for operation jobs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="h-9 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
          </select>
          <RefreshButton refreshing={metrics.refreshing} onRefresh={() => void metrics.reload({ silent: true })} />
        </div>
      </div>

      <RemoteContent
        loading={metrics.loading}
        loadingText="Loading operation metrics..."
        error={metrics.error}
        empty={!metrics.data}
        emptyText="No operation metrics available yet."
      >
        {() => <MetricsDetails metrics={metrics.data!} />}
      </RemoteContent>
    </div>
  );
}
