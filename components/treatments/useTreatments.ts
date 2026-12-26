import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { auth } from '../../firebaseConfig';
import {
  archiveTreatmentPlan, completeTreatmentPlan, deleteTreatmentPlan, deleteTreatmentStep, unarchiveTreatmentPlan,
} from '../../services/apiService';
import type { GroveParcel, TreatmentLog, TreatmentPlan, TreatmentStep } from '../../types';
import { findPlanOfScan, readLogs, readTreatments } from './readTreatments';

/** Plans, journal et parcelles de l'utilisateur connecté, avec les actions sur les plans. */
export function useTreatments(targetScanId: string | null) {
  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [logs, setLogs] = useState<TreatmentLog[]>([]);
  const [groves, setGroves] = useState<GroveParcel[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const autoExpanded = useRef(false);

  /** Ouvre, une seule fois, le plan de l'analyse donnée dans l'adresse (?scanId=). */
  const expandTarget = async (loaded: TreatmentPlan[]) => {
    if (!targetScanId || autoExpanded.current) return;
    autoExpanded.current = true;
    const target = await findPlanOfScan(loaded, targetScanId);
    if (!target) return;
    setExpandedId(target.id);
    setHighlightedId(target.id);
    setTimeout(() => {
      document.getElementById(`plan-${target.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
  };

  const load = async () => {
    const user = auth.currentUser;
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const data = await readTreatments(user.uid);
      setPlans(data.plans);
      setLogs(data.logs);
      setGroves(data.groves);
      await expandTarget(data.plans);
    } catch (e) {
      console.error('Failed to load treatment data:', e);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const refreshLogs = async (userId: string) => setLogs(await readLogs(userId));

  const patchPlan = (planId: string, changes: (plan: TreatmentPlan) => Partial<TreatmentPlan>) =>
    setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, ...changes(p) } : p)));

  const patchStep = (planId: string, stepId: string, changes: Partial<TreatmentStep>) =>
    patchPlan(planId, (plan) => ({ steps: plan.steps.map((s) => (s.id === stepId ? { ...s, ...changes } : s)) }));

  /** Appelle l'API, puis met l'écran à jour. En cas d'échec, l'écran ne change pas. */
  const act = async (request: () => Promise<unknown>, update: () => void, errorMessage: string) => {
    try {
      await request();
      update();
    } catch (err) {
      console.error(err);
      toast.error(errorMessage);
    }
  };
  const setStatus = (planId: string, status: TreatmentPlan['status']) => () => patchPlan(planId, () => ({ status }));

  const complete = ({ id }: TreatmentPlan) =>
    act(() => completeTreatmentPlan(id), setStatus(id, 'completed'), 'Failed to complete treatment plan.');
  const archive = ({ id }: TreatmentPlan) =>
    act(() => archiveTreatmentPlan(id), setStatus(id, 'archived'), 'Failed to archive plan.');
  const unarchive = ({ id }: TreatmentPlan) =>
    act(() => unarchiveTreatmentPlan(id), setStatus(id, 'completed'), 'Failed to unarchive plan.');

  const remove = async (plan: TreatmentPlan) => {
    if (!window.confirm(`Delete treatment plan for "${plan.diseaseName}" at ${plan.groveName}? This cannot be undone.`)) return;
    await act(() => deleteTreatmentPlan(plan.id), () => setPlans((prev) => prev.filter((p) => p.id !== plan.id)), 'Failed to delete plan.');
  };

  const removeStep = async (planId: string, step: TreatmentStep) => {
    if (!window.confirm(`Delete step "${step.title}"? This cannot be undone.`)) return;
    const renumber = (plan: TreatmentPlan) => ({
      steps: plan.steps.filter((s) => s.id !== step.id).map((s, order) => ({ ...s, order })),
    });
    await act(() => deleteTreatmentStep(planId, step.id), () => patchPlan(planId, renumber), 'Failed to delete step.');
  };

  return {
    plans, logs, groves, loading, expandedId, setExpandedId, highlightedId,
    load, refreshLogs, patchPlan, patchStep, act, complete, archive, unarchive, remove, removeStep,
  };
}

export type TreatmentStore = ReturnType<typeof useTreatments>;
