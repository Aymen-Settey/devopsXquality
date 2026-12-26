import React from 'react';
import { Archive, CheckCircle, ChevronDown, ChevronUp, MapPin, Trash2 } from 'lucide-react';
import type { TreatmentPlan, TreatmentStep } from '../../types';
import { blockingStep, planProgress, sortSteps } from '../../utils/treatments';
import { StepRow } from './StepRow';
import type { TreatmentStore } from './useTreatments';

const PLAN_STATUS = {
  active: { label: 'Active', color: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' },
  completed: { label: 'Completed', color: 'bg-olive-100 dark:bg-olive-900/30 text-olive-700 dark:text-olive-400' },
  archived: { label: 'Archived', color: 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400' },
};

function ScanLocation({ location, analysisId }: { location: { lat: number; lng: number }; analysisId?: string }) {
  return (
    <div className="flex items-center gap-1 mt-1 text-xs text-slate-400 dark:text-slate-500">
      <MapPin className="w-3 h-3" />
      <span>Tree at {location.lat.toFixed(5)}, {location.lng.toFixed(5)}</span>
      <a href={analysisId ? `/history/${analysisId}` : '/satellite'} className="ml-2 text-olive-600 dark:text-olive-400 hover:underline">View on Map</a>
    </div>
  );
}

function PlanHeader({ plan, expanded, onToggle }: { plan: TreatmentPlan; expanded: boolean; onToggle: () => void }) {
  const progress = planProgress(plan.steps);
  const status = PLAN_STATUS[plan.status] ?? PLAN_STATUS.archived;
  return (
    <button
      onClick={onToggle}
      className="w-full p-4 md:p-5 flex items-center justify-between text-left"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h4 className="font-semibold text-slate-800 dark:text-white truncate">
            {plan.groveName}
          </h4>
          <span className="text-xs px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 font-medium">
            {plan.diseaseName}
          </span>
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium ${status.color}`}
          >
            {status.label}
          </span>
        </div>
        {plan.scanLocation && <ScanLocation location={plan.scanLocation} analysisId={plan.analysisId} />}
        <div className="mt-2 flex items-center gap-3">
          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden max-w-xs">
            <div
              className="h-full bg-olive-500 rounded-full transition-all"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
            {progress.completed}/{progress.total} steps
          </span>
        </div>
      </div>
      {expanded ? (
        <ChevronUp className="w-5 h-5 text-slate-400 flex-shrink-0 ml-3" />
      ) : (
        <ChevronDown className="w-5 h-5 text-slate-400 flex-shrink-0 ml-3" />
      )}
    </button>
  );
}

function PlanActions({ plan, store }: { plan: TreatmentPlan; store: TreatmentStore }) {
  return (
    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700 flex items-center gap-4">
      {plan.status === 'completed' && (
        <button
          onClick={() => void store.archive(plan)}
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-olive-600 dark:text-slate-400 dark:hover:text-olive-400 transition-colors"
        >
          <Archive className="w-3.5 h-3.5" />
          Archive (hide from map)
        </button>
      )}
      {plan.status === 'archived' && (
        <button
          onClick={() => void store.unarchive(plan)}
          className="flex items-center gap-1.5 text-xs text-olive-600 hover:text-olive-700 dark:text-olive-400 dark:hover:text-olive-300 transition-colors"
        >
          <Archive className="w-3.5 h-3.5" />
          Unarchive (show on map)
        </button>
      )}
      <button
        onClick={() => void store.remove(plan)}
        className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600 dark:text-red-400 dark:hover:text-red-300 transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Delete this plan
      </button>
    </div>
  );
}

interface PlanCardProps {
  plan: TreatmentPlan;
  store: TreatmentStore;
  onOpenStep: (plan: TreatmentPlan, step: TreatmentStep) => void;
}

function PlanSteps({ plan, store, onOpenStep }: PlanCardProps) {
  const allDone = plan.steps.length > 0 && plan.steps.every((s) => s.completed);
  return (
    <div className="px-4 md:px-5 pb-5 border-t border-slate-100 dark:border-slate-700 pt-4">
      <div className="relative pl-6">
        {/* Vertical timeline line */}
        <div className="absolute left-2 top-0 bottom-0 w-0.5 bg-slate-200 dark:bg-slate-700" />

        <div className="space-y-4">
          {sortSteps(plan.steps).map((step) => (
            <StepRow
              key={step.id}
              step={step}
              locked={!step.completed && blockingStep(step, plan.steps) !== undefined}
              onOpen={() => onOpenStep(plan, step)}
              onDelete={() => void store.removeStep(plan.id, step)}
            />
          ))}
        </div>
      </div>

      {plan.status === 'active' && allDone && (
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700">
          <button
            onClick={() => void store.complete(plan)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-olive-600 hover:bg-olive-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            <CheckCircle className="w-4 h-4" />
            Complete Treatment
          </button>
        </div>
      )}
      <PlanActions plan={plan} store={store} />
    </div>
  );
}

export function PlanCard({ plan, store, onOpenStep }: PlanCardProps) {
  const expanded = store.expandedId === plan.id;
  return (
    <div
      id={`plan-${plan.id}`}
      className={`bg-white dark:bg-slate-800 rounded-xl border overflow-hidden transition-colors ${
        store.highlightedId === plan.id
          ? 'border-olive-500 ring-2 ring-olive-200 dark:ring-olive-800'
          : 'border-slate-200 dark:border-slate-700'
      }`}
    >
      <PlanHeader plan={plan} expanded={expanded} onToggle={() => store.setExpandedId(expanded ? null : plan.id)} />
      {expanded && <PlanSteps plan={plan} store={store} onOpenStep={onOpenStep} />}
    </div>
  );
}
