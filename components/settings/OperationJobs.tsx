import React from 'react';
import { JobCard } from './JobCard';
import type { Operations } from './useOperations';
import { RefreshButton, RemoteContent } from './ui';

export function OperationJobs({ jobs, retryJob, retryingJobId }: Pick<Operations, 'jobs' | 'retryJob' | 'retryingJobId'>) {
  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Live Operation Jobs</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Queue and execution status for long-running orchard operations.
          </p>
        </div>
        <RefreshButton refreshing={jobs.refreshing} onRefresh={() => void jobs.reload({ silent: true })} />
      </div>

      <RemoteContent
        loading={jobs.loading}
        loadingText="Loading operation jobs..."
        error={jobs.error}
        empty={jobs.data.length === 0}
        emptyText="No operation jobs available yet."
      >
        {() => (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {jobs.data.map((job) => (
                <JobCard key={job.id} job={job} retrying={retryingJobId === job.id} onRetry={() => void retryJob(job.id)} />
              ))}
          </div>
        )}
      </RemoteContent>
    </div>
  );
}
