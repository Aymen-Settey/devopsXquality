import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { OperationJob } from '../../types';
import { formatOperationDate, jobStatusClass, OPERATION_LABELS } from '../../utils/settings';
import { BusyIcon } from './ui';

function JobNotices({ job }: { job: OperationJob }) {
  const isDeadLettered = Boolean(job.deadLetteredAt);
  const isRetryScheduled = Boolean(job.willRetry && job.nextRetryAt);
  return (
    <>
      {job.errorMessage && (
        <p className="text-xs text-red-600 dark:text-red-300">{job.errorMessage}</p>
      )}

      {job.retryScheduleError && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          Retry scheduling issue: {job.retryScheduleError}
        </p>
      )}

      {isRetryScheduled && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          Auto-retry scheduled for {formatOperationDate(job.nextRetryAt ?? '')}
          {job.retryBackoffSeconds != null ? ` (in ~${job.retryBackoffSeconds}s)` : ''}.
        </p>
      )}

      {isDeadLettered && (
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Dead-lettered at {formatOperationDate(job.deadLetteredAt ?? '')}
          {job.deadLetterReason ? ` (${job.deadLetterReason})` : ''}.
        </p>
      )}
    </>
  );
}

export function JobCard({ job, retrying, onRetry }: { job: OperationJob; retrying: boolean; onRetry: () => void }) {
  const isDeadLettered = Boolean(job.deadLetteredAt);
  return (
    <div
      className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {OPERATION_LABELS[job.action] ?? job.action}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Job #{job.id.slice(0, 8)} • {formatOperationDate(job.createdAt ?? '')}</p>
          {typeof job.attempt === 'number' && typeof job.maxAttempts === 'number' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Attempt {job.attempt}/{job.maxAttempts}</p>
          )}
        </div>
        <span className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${jobStatusClass(job)}`}>
          {isDeadLettered ? 'dead-lettered' : job.status}
        </span>
      </div>

      <JobNotices job={job} />

      {job.status === 'failed' && !job.willRetry && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2"
          >
            <BusyIcon busy={retrying} icon={RefreshCw} />
            {isDeadLettered ? 'Retry Dead-letter Job' : 'Retry Job'}
          </button>
        </div>
      )}
    </div>
  );
}
