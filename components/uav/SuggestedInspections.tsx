import React from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import type { AlertItem } from '../../utils/uav';

interface SuggestedInspectionsProps {
  alerts: AlertItem[];
  loading: boolean;
  onCreate: (alert: AlertItem) => Promise<void>;
}

/** Inspections proposées à partir des alertes non lues. */
export function SuggestedInspections({ alerts, loading, onCreate }: SuggestedInspectionsProps) {
  return (
    <div className="lg:col-span-1 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
        <h3 className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-yellow-500" />
          Suggested Inspections
        </h3>
      </div>
      <div className="p-4 space-y-3 max-h-96 overflow-y-auto">
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-4">Loading...</p>
        ) : alerts.length === 0 ? (
          <div className="text-center py-6">
            <AlertTriangle className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm text-slate-400">No active alerts</p>
            <p className="text-xs text-slate-400 mt-1">Sync satellite data and run health checks to generate alerts</p>
          </div>
        ) : (
          alerts.map((alert) => (
            <div
              key={alert.id}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/30"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-slate-800 dark:text-white">{alert.groveName}</span>
                <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                  alert.severity === 'anomaly'
                    ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                    : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                }`}>
                  {alert.severity}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-2">{alert.message}</p>
              <button
                onClick={() => void onCreate(alert)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-olive-600 hover:bg-olive-700 text-white rounded-lg text-xs font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Inspection Plan
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
