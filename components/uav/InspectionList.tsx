import React from 'react';
import { Calendar, MapPin, Plane } from 'lucide-react';
import { PROCESSING_CONFIG, STATUS_CONFIG, type InspectionPlan } from '../../utils/uav';

function SummaryPreview({ summary }: { summary: InspectionPlan['resultsSummary'] }) {
  return (
    <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3 bg-white/50 dark:bg-slate-900/20">
      <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold mb-1">
        Results Summary
      </p>
      {summary ? (
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div>
            <p className="text-slate-400 dark:text-slate-500">Trees</p>
            <p className="font-bold text-slate-800 dark:text-slate-100">{summary.treesAnalyzed}</p>
          </div>
          <div>
            <p className="text-slate-400 dark:text-slate-500">Anomalies</p>
            <p className="font-bold text-red-600 dark:text-red-400">{summary.anomalyTrees}</p>
          </div>
          <div>
            <p className="text-slate-400 dark:text-slate-500">Healthy</p>
            <p className="font-bold text-green-600 dark:text-green-400">{summary.healthyTrees}</p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-400">No summary saved yet.</p>
      )}
    </div>
  );
}

interface InspectionCardProps {
  insp: InspectionPlan;
  selected: boolean;
  compact: boolean;
  onClick: () => void;
}

function InspectionCard({ insp, selected, compact, onClick }: InspectionCardProps) {
  const cfg = STATUS_CONFIG[insp.status];
  const processingCfg = PROCESSING_CONFIG[insp.processingStatus] ?? PROCESSING_CONFIG.not_uploaded;
  return (
    <button
      onClick={onClick}
      className={`w-full text-left p-4 rounded-lg border transition-all duration-200 ${
        selected
          ? 'border-olive-500 dark:border-olive-500 bg-olive-50/50 dark:bg-olive-900/10 ring-1 ring-olive-500/30'
          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/30'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-olive-600 dark:text-olive-400" />
          <span className="text-sm font-semibold text-slate-800 dark:text-white">
            {insp.groveName}
          </span>
        </div>
        <span className={`text-xs font-bold uppercase px-2 py-0.5 rounded ${cfg.text} ${cfg.bg}`}>
          {cfg.label}
        </span>
      </div>
      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5" />
          {insp.plannedDate}
        </span>
        <span className={`font-semibold px-1.5 py-0.5 rounded ${processingCfg.text} ${processingCfg.bg}`}>
          {processingCfg.label}
        </span>
        <span className="text-slate-400 dark:text-slate-500">
          {insp.artifacts.length} artifact{insp.artifacts.length === 1 ? '' : 's'}
        </span>
      </div>
      {!compact && (
        <>
          {insp.notes && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
              {insp.notes}
            </p>
          )}
          <SummaryPreview summary={insp.resultsSummary} />
        </>
      )}
    </button>
  );
}

interface InspectionListProps {
  inspections: InspectionPlan[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

/** Liste des missions. Elle devient plus étroite et plus courte quand un détail est ouvert. */
export function InspectionList({ inspections, loading, selectedId, onSelect }: InspectionListProps) {
  const compact = selectedId !== null;
  return (
    <div className={`${compact ? 'lg:col-span-1' : 'lg:col-span-2'} bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden transition-all duration-300`}>
      <div className="p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
        <h3 className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
          <Plane className="w-4 h-4 text-olive-600" />
          Inspection Plans
        </h3>
      </div>
      <div className="p-4 max-h-[calc(100vh-16rem)] overflow-y-auto">
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-4">Loading...</p>
        ) : inspections.length === 0 ? (
          <div className="text-center py-12">
            <Plane className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">No inspection plans yet</p>
            <p className="text-xs text-slate-400 mt-1">
              Create plans from alerts or when groves show declining health
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {inspections.map((insp) => (
              <InspectionCard
                key={insp.id}
                insp={insp}
                selected={selectedId === insp.id}
                compact={compact}
                onClick={() => onSelect(selectedId === insp.id ? null : insp.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
