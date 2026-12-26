import React from 'react';
import { Calendar, CheckCircle, Clock, type LucideIcon } from 'lucide-react';
import { treatmentStats } from '../../utils/treatments';
import { PlanCard } from './PlanCard';
import type { TreatmentPlan, TreatmentStep } from '../../types';
import type { TreatmentStore } from './useTreatments';

interface CounterProps { icon: LucideIcon; label: string; value: number; background: string; color: string }

function Counter({ icon: Icon, label, value, background, color }: CounterProps) {
  return (
    <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-100 dark:border-slate-700 flex items-center gap-3">
      <div className={`p-2 ${background} rounded-lg`}>
        <Icon className={`w-5 h-5 ${color}`} />
      </div>
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
        <p className="text-xl font-bold text-slate-800 dark:text-white">{value}</p>
      </div>
    </div>
  );
}

interface PlansTabProps {
  store: TreatmentStore;
  onOpenStep: (plan: TreatmentPlan, step: TreatmentStep) => void;
}

export function PlansTab({ store, onOpenStep }: PlansTabProps) {
  const stats = treatmentStats(store.plans);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Counter icon={Calendar} label="Active Plans" value={stats.active} background="bg-olive-100 dark:bg-olive-900/30" color="text-olive-600 dark:text-olive-400" />
        <Counter icon={Clock} label="Overdue Steps" value={stats.overdue} background="bg-red-100 dark:bg-red-900/30" color="text-red-600 dark:text-red-400" />
        <Counter icon={CheckCircle} label="Completed This Week" value={stats.completedThisWeek} background="bg-green-100 dark:bg-green-900/30" color="text-green-600 dark:text-green-400" />
      </div>

      {store.plans.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center">
          <Calendar className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-slate-500 dark:text-slate-400 font-medium">No treatment plans yet</p>
          <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">
            Start a plan from the AI Diagnosis page after detecting a disease.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {store.plans.map((plan) => <PlanCard key={plan.id} plan={plan} store={store} onOpenStep={onOpenStep} />)}
        </div>
      )}
    </div>
  );
}
