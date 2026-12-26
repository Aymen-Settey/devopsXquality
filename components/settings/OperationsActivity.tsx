import React from 'react';
import { formatOperationDate, OPERATION_LABELS } from '../../utils/settings';
import type { Operations } from './useOperations';
import { RefreshButton, RemoteContent } from './ui';

export function OperationsActivity({ history }: Pick<Operations, 'history'>) {
  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Operations Activity</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Recent backend actions (sync, health checks, and alert workflows).
          </p>
        </div>
        <RefreshButton refreshing={history.refreshing} onRefresh={() => void history.reload({ silent: true })} />
      </div>

      <RemoteContent
        loading={history.loading}
        loadingText="Loading operation activity..."
        error={history.error}
        empty={history.data.length === 0}
        emptyText="No operation history available yet."
      >
        {() => (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {history.data.map((entry) => {
              const isSuccess = entry.status === 'success';
              return (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {OPERATION_LABELS[entry.action] ?? entry.action}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{formatOperationDate(entry.date)}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${isSuccess
                      ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
                      : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                      }`}
                  >
                    {entry.status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </RemoteContent>
    </div>
  );
}
