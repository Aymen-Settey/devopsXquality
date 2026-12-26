import type { TreatmentLog, TreatmentPlan, TreatmentStep, TreatmentType } from '../types';

/** Aujourd'hui à minuit : une étape prévue aujourd'hui n'est pas en retard. */
export function startOfToday() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
}

export const sortSteps = (steps: TreatmentStep[]) => [...steps].sort((a, b) => a.order - b.order);

/** Première étape à faire avant celle-ci (les étapes se font dans l'ordre). */
export const blockingStep = (step: TreatmentStep, steps: TreatmentStep[]) =>
  sortSteps(steps).find((s) => s.order < step.order && !s.completed);

export function planProgress(steps: TreatmentStep[]) {
  const completed = steps.filter((s) => s.completed).length;
  const total = steps.length;
  return { completed, total, percent: total > 0 ? Math.round((completed / total) * 100) : 0 };
}

export function treatmentStats(plans: TreatmentPlan[]) {
  const today = startOfToday();
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const active = plans.filter((p) => p.status === 'active');
  return {
    active: active.length,
    overdue: active.flatMap((p) => p.steps).filter((s) => !s.completed && new Date(s.dueDate) < today).length,
    completedThisWeek: plans.flatMap((p) => p.steps)
      .filter((s) => s.completed && s.completedAt && new Date(s.completedAt) >= weekAgo).length,
  };
}

/** Texte et couleur de l'échéance d'une étape. */
export function dueBadge({ dueDate, completed }: TreatmentStep) {
  if (completed) return { label: 'Done', color: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' };
  const today = startOfToday();
  const due = new Date(dueDate);
  if (due < today) return { label: 'Overdue', color: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400' };
  if (due.toDateString() === today.toDateString()) {
    return { label: 'Due today', color: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400' };
  }
  return { label: due.toLocaleDateString(), color: 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300' };
}

/** Au-delà de 50 m du point d'analyse, le traitement est signalé comme éloigné. */
export const isFarFromScan = (distance: number) => distance > 50;

export interface LogFilter { grove: string; type: string }

export const filterLogs = (logs: TreatmentLog[], { grove, type }: LogFilter) =>
  logs.filter((l) => (!grove || l.groveId === grove) && (!type || l.treatmentType === type));

/** Nouveau traitement, tel que saisi. */
export interface LogForm {
  date: string;
  groveId: string;
  treatmentType: TreatmentType;
  product: string;
  quantity: string;
  disease: string;
  notes: string;
}

export const today = () => new Date().toISOString().slice(0, 10);

/** Champs envoyés à l'API. Les champs facultatifs vides ne partent pas. */
export function toFormData(fields: Record<string, string>, optional: Record<string, string>) {
  const fd = new FormData();
  Object.entries(fields).forEach(([name, value]) => fd.append(name, value));
  Object.entries(optional).filter(([, value]) => value).forEach(([name, value]) => fd.append(name, value));
  return fd;
}

/** Notes, produit et quantité saisis pour une étape. */
export interface StepForm { notes: string; product: string; quantity: string }
export const EMPTY_STEP: StepForm = { notes: '', product: '', quantity: '' };

/** Étape ouverte dans une fenêtre, avec son plan. */
export interface OpenStep { step: TreatmentStep; plan: TreatmentPlan }
