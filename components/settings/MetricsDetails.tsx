import React from 'react';
import { BarChart3 } from 'lucide-react';
import type { OperationMetrics } from '../../types';
import { formatOperationDate, OPERATION_LABELS } from '../../utils/settings';

interface Props {
  metrics: OperationMetrics;
}

function MetricTiles({ metrics }: Props) {
  const tiles = [
    { label: 'Total Jobs', color: 'text-slate-900 dark:text-white', value: metrics.total },
    { label: 'Completed', color: 'text-emerald-600 dark:text-emerald-300', value: metrics.completed },
    { label: 'Failed', color: 'text-red-600 dark:text-red-300', value: metrics.failed },
    { label: 'Success Rate', color: 'text-slate-900 dark:text-white', value: `${metrics.successRate.toFixed(1)}%` },
    { label: 'Avg Duration', color: 'text-slate-900 dark:text-white', value: metrics.averageDurationSeconds != null ? `${metrics.averageDurationSeconds.toFixed(1)}s` : 'N/A' },
    { label: 'Active', color: 'text-blue-600 dark:text-blue-300', value: metrics.running + metrics.queued },
    { label: 'Dead-lettered', color: 'text-slate-700 dark:text-slate-200', value: metrics.deadLettered },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-2">
      {tiles.map(({ label, color, value }) => (
        <div key={label} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
          <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">{label}</p>
          <p className={`text-xl font-bold ${color} mt-1`}>{value}</p>
        </div>
      ))}
    </div>
  );
}

function ActionBreakdown({ metrics }: Props) {
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-4 h-4 text-slate-500 dark:text-slate-300" />
        <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Breakdown by Action</p>
      </div>
      {Object.keys(metrics.byAction).length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">No action-level metrics in this time window.</p>
      ) : (
        <div className="space-y-2">
          {Object.entries(metrics.byAction).map(([action, entry]) => (
            <div
              key={action}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {OPERATION_LABELS[action] ?? action}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total {entry.total} • Completed {entry.completed} • Failed {entry.failed} • Running {entry.running} • Queued {entry.queued} • Dead-lettered {entry.deadLettered}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RecentFailures({ metrics }: Props) {
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
      <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Recent Failures</p>
      {metrics.recentFailures.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">No failed jobs in this period.</p>
      ) : (
        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {metrics.recentFailures.map((failure) => (
            <div
              key={failure.id}
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-2"
            >
              <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                {OPERATION_LABELS[failure.action] ?? failure.action}
              </p>
              <p className="text-xs text-red-700/90 dark:text-red-200/90 mt-1">
                {failure.errorMessage || 'Unknown failure error.'}
              </p>
              <p className="text-[11px] text-red-700/80 dark:text-red-200/80 mt-1">
                {failure.createdAt ? formatOperationDate(failure.createdAt) : 'Unknown time'}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function MetricsDetails({ metrics }: Props) {
  return (
    <div className="space-y-3">
      <MetricTiles metrics={metrics} />
      <ActionBreakdown metrics={metrics} />
      <RecentFailures metrics={metrics} />
    </div>
  );
}
