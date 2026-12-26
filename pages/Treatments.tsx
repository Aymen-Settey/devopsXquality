import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { LogTab } from '../components/treatments/LogTab';
import { PlansTab } from '../components/treatments/PlansTab';
import { StepCompletionModal } from '../components/treatments/StepCompletionModal';
import { StepDetailModal } from '../components/treatments/StepDetailModal';
import { useLogForm, useStepCompletion, useStepDetail } from '../components/treatments/useTreatmentForms';
import { useTreatments } from '../components/treatments/useTreatments';
import type { TreatmentPlan, TreatmentStep } from '../types';
import { blockingStep } from '../utils/treatments';

const TABS = [{ id: 'plans', label: 'Plans' }, { id: 'log', label: 'Treatment Log' }] as const;

export const Treatments: React.FC = () => {
  const [searchParams] = useSearchParams();
  const store = useTreatments(searchParams.get('scanId'));
  const log = useLogForm(store);
  const completion = useStepCompletion(store);
  const detail = useStepDetail(store);
  const [tab, setTab] = useState<'plans' | 'log'>('plans');
  const [filter, setFilter] = useState({ grove: '', type: '' });

  const openStep = (plan: TreatmentPlan, step: TreatmentStep) => {
    if (step.completed) {
      detail.open({ step, plan });
      return;
    }
    const previous = blockingStep(step, plan.steps);
    if (previous) toast.warning(`Complete "${previous.title}" first before this step.`);
    else completion.open({ step, plan });
  };

  if (store.loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-olive-600" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 animate-fade-in max-w-7xl mx-auto">
      <div>
        <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">Treatment Plans</h2>
        <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-1">
          Manage treatment plans and log field activities.
        </p>
      </div>

      <div className="flex gap-2">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              tab === id
                ? 'bg-olive-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'plans'
        ? <PlansTab store={store} onOpenStep={openStep} />
        : <LogTab store={store} log={log} filter={filter} onFilter={setFilter} />}

      {completion.target && <StepCompletionModal {...completion.target} completion={completion} />}
      {detail.target && <StepDetailModal {...detail.target} detail={detail} />}
    </div>
  );
};
