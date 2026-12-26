import React from 'react';
import { Activity, Calendar, Loader2, Satellite, Trees, X } from 'lucide-react';
import type { GroveParcel } from '../../types';
import { formatDateTime, groveCenter, healthDisplay } from '../../utils/satellite';
import { VITimeSeriesChart } from '../charts/VITimeSeriesChart';
import { WeatherWidget } from '../WeatherWidget';
import type { GroveActionType, SatelliteData } from './useSatelliteData';

interface DataProps {
  groveId: string;
  data: SatelliteData;
}

const ACTIONS: Array<{
  action: GroveActionType;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  busyLabel: string;
  color: string;
}> = [
  { action: 'sync', icon: Satellite, label: 'Sync Last 6 Months', busyLabel: 'Syncing satellite data...', color: 'bg-olive-600 hover:bg-olive-700' },
  { action: 'health', icon: Trees, label: 'Compute Health', busyLabel: 'Computing health...', color: 'bg-blue-600 hover:bg-blue-700' },
  { action: 'refresh', icon: Activity, label: 'Sync + Compute Health', busyLabel: 'Sync + compute running...', color: 'bg-emerald-600 hover:bg-emerald-700' },
];

const FEEDBACK_CLASSES = {
  success: 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300',
  error: 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300',
  info: 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300',
};

function ActionButtons({ groveId, data }: DataProps) {
  return (
    <>
      {ACTIONS.map(({ action, icon, label, busyLabel, color }) => {
        const busy = data.running === action;
        const Icon = busy ? Loader2 : icon;
        return (
          <button
            key={action}
            onClick={() => void data.run(action, groveId)}
            disabled={data.running !== null}
            className={`w-full flex items-center justify-center gap-2 px-3 py-2 ${color} disabled:bg-slate-400 text-white rounded-lg text-xs font-semibold transition-colors`}
          >
            <Icon className={`w-3.5 h-3.5${busy ? ' animate-spin' : ''}`} />
            {busy ? busyLabel : label}
          </button>
        );
      })}
    </>
  );
}

function GroveStatus({ grove }: { grove: GroveParcel }) {
  const { label, color } = healthDisplay(grove.healthStatus);
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/40 p-2.5 space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500 dark:text-slate-400">Health status</span>
        <span className={`font-bold uppercase ${color}`}>
          {label}
        </span>
      </div>
      {grove.lastNdvi != null && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400">Latest NDVI</span>
          <span className="font-mono text-slate-700 dark:text-slate-200">{grove.lastNdvi.toFixed(3)}</span>
        </div>
      )}
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500 dark:text-slate-400">Last sync</span>
        <span className="text-slate-700 dark:text-slate-200">{formatDateTime(grove.lastSatelliteCheck)}</span>
      </div>
    </div>
  );
}

function ActionFeedback({ groveId, data }: DataProps) {
  const { feedback } = data;
  if (feedback?.groveId !== groveId) return null;
  return (
    <div className={`rounded-lg border px-2.5 py-2 text-xs ${FEEDBACK_CLASSES[feedback.type]}`}>
      <div className="flex items-center justify-between gap-2">
        <span>{feedback.message}</span>
        {feedback.type === 'error' && (
          <button
            onClick={() => void data.run(feedback.action, groveId)}
            className="px-2 py-1 rounded bg-white/80 dark:bg-slate-800/80 border border-current/30 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

function OverlayPicker({ groveId, data }: DataProps) {
  return (
    <div>
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1.5">
        NDVI Map Overlay
      </p>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="date"
            value={data.overlayDate}
            onChange={(e) => data.setOverlayDate(e.target.value)}
            className="w-full pl-8 pr-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-olive-500"
          />
        </div>
        <button
          onClick={() => void data.loadOverlay(groveId)}
          disabled={!data.overlayDate || data.loadingOverlay}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white rounded-lg text-xs font-medium transition-colors"
        >
          {data.loadingOverlay ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Load'}
        </button>
      </div>
      {data.overlay && (
        <button
          onClick={data.removeOverlay}
          className="mt-1.5 text-xs text-red-500 hover:underline"
        >
          Remove overlay
        </button>
      )}
    </div>
  );
}

/** Courbe et calque NDVI, ou l'invitation à synchroniser s'il n'y a pas encore de mesures. */
function VegetationData({ groveId, data }: DataProps) {
  if (data.viData.length === 0) {
    const syncing = data.running === 'sync' || data.running === 'refresh';
    return syncing ? null : (
      <p className="text-xs text-slate-400 text-center py-2">
        Click "Sync Last 6 Months" to fetch satellite data
      </p>
    );
  }
  return (
    <>
      <div>
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-2">
          Vegetation Index Trends
        </p>
        <VITimeSeriesChart data={data.viData} />
      </div>
      <OverlayPicker groveId={groveId} data={data} />
    </>
  );
}

export function GroveDetails({ groveId, grove, data, onClose }: DataProps & { grove: GroveParcel | undefined; onClose: () => void }) {
  return (
    <div className="absolute bottom-4 left-4 z-[1000] w-80 bg-white/95 dark:bg-slate-800/95 backdrop-blur rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="p-3 border-b border-slate-200 dark:border-slate-700">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
            <Satellite className="w-4 h-4 text-olive-600" />
            {grove?.name ?? 'Grove'}
          </h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-3 space-y-3">
        <ActionButtons groveId={groveId} data={data} />
        {grove && <GroveStatus grove={grove} />}
        <ActionFeedback groveId={groveId} data={data} />
        <VegetationData groveId={groveId} data={data} />
        {grove && <WeatherWidget {...groveCenter(grove)} groveName={grove.name} />}
      </div>
    </div>
  );
}
