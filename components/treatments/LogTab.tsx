import React from 'react';
import { Droplets, Plus } from 'lucide-react';
import type { TreatmentLog } from '../../types';
import { filterLogs, type LogFilter } from '../../utils/treatments';
import { LogFormCard } from './LogFormCard';
import { TREATMENT_TYPES, treatmentIcon } from './treatmentTypes';
import type { useLogForm } from './useTreatmentForms';
import type { TreatmentStore } from './useTreatments';

function LogRow({ log }: { log: TreatmentLog }) {
  return (
    <div className="px-5 py-3">
      {/* Desktop row */}
      <div className="hidden md:grid grid-cols-7 gap-4 items-center text-sm">
        <span className="text-slate-700 dark:text-slate-200 font-medium">
          {new Date(log.date).toLocaleDateString()}
        </span>
        <span className="text-slate-600 dark:text-slate-300 truncate">{log.groveName}</span>
        <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          {treatmentIcon(log.treatmentType)}
          <span className="capitalize">{log.treatmentType}</span>
        </span>
        <span className="text-slate-600 dark:text-slate-300 truncate">{log.product}</span>
        <span className="text-slate-600 dark:text-slate-300">{log.quantity}</span>
        <span className="text-slate-500 dark:text-slate-400 text-xs">
          {log.weatherConditions
            ? `${log.weatherConditions.temp}°C ${log.weatherConditions.humidity}% ${log.weatherConditions.wind}m/s`
            : '—'}
        </span>
        <span className="text-slate-500 dark:text-slate-400 text-xs truncate">
          {log.notes || '—'}
        </span>
      </div>

      {/* Mobile card */}
      <div className="md:hidden space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-800 dark:text-white">
            {new Date(log.date).toLocaleDateString()} - {log.groveName}
          </span>
          <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 capitalize">
            {treatmentIcon(log.treatmentType)} {log.treatmentType}
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {log.product} ({log.quantity})
        </p>
        {log.notes && (
          <p className="text-xs text-slate-400 dark:text-slate-500">{log.notes}</p>
        )}
      </div>
    </div>
  );
}

function LogTable({ logs }: { logs: TreatmentLog[] }) {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      {/* Desktop table header */}
      <div className="hidden md:grid grid-cols-7 gap-4 px-5 py-3 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-700 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
        <span>Date</span>
        <span>Grove</span>
        <span>Type</span>
        <span>Product</span>
        <span>Quantity</span>
        <span>Weather</span>
        <span>Notes</span>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-700">
        {logs.map((log) => <LogRow key={log.id} log={log} />)}
      </div>
    </div>
  );
}

interface LogTabProps {
  store: TreatmentStore;
  log: ReturnType<typeof useLogForm>;
  filter: LogFilter;
  onFilter: (filter: LogFilter) => void;
}

export function LogTab({ store, log, filter, onFilter }: LogTabProps) {
  const logs = filterLogs(store.logs, filter);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={filter.grove}
          onChange={e => onFilter({ ...filter, grove: e.target.value })}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200"
        >
          <option value="">All Groves</option>
          {store.groves.map(g => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
        <select
          value={filter.type}
          onChange={e => onFilter({ ...filter, type: e.target.value })}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200"
        >
          <option value="">All Types</option>
          {TREATMENT_TYPES.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <button
          onClick={() => log.setVisible(!log.visible)}
          className="ml-auto flex items-center gap-2 px-4 py-2 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Log
        </button>
      </div>

      {log.visible && <LogFormCard groves={store.groves} log={log} />}

      {logs.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center">
          <Droplets className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-slate-500 dark:text-slate-400 font-medium">No treatment logs yet</p>
          <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">
            Click "Add Log" to record your first field treatment.
          </p>
        </div>
      ) : (
        <LogTable logs={logs} />
      )}
    </div>
  );
}
