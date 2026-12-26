import { useState } from 'react';
import { toast } from 'sonner';
import { auth } from '../../firebaseConfig';
import { createTreatmentLog, updateTreatmentStep, uploadStepPhoto } from '../../services/apiService';
import { getFieldErrors, stepCompletionSchema, treatmentLogSchema } from '../../utils/schemas';
import { EMPTY_STEP, toFormData, today, type LogForm, type OpenStep, type StepForm } from '../../utils/treatments';
import type { TreatmentStore } from './useTreatments';

// Ces états sont gardés par la page : une saisie reste là quand on change d'onglet.

/** Nouveau traitement du journal. */
export function useLogForm({ groves, load }: TreatmentStore) {
  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState<LogForm>(() => ({
    date: today(), groveId: '', treatmentType: 'spray', product: '', quantity: '', disease: '', notes: '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const change = (changes: Partial<LogForm>) => setForm((prev) => ({ ...prev, ...changes }));

  const submit = async () => {
    const user = auth.currentUser;
    if (!user) return;

    const result = treatmentLogSchema.safeParse(form);
    setErrors(getFieldErrors(result));
    if (!result.success) return;

    const grove = groves.find((g) => g.id === form.groveId);
    if (!grove) { toast.warning('Please select a grove.'); return; }

    setSubmitting(true);
    try {
      const { date, treatmentType, product, quantity, disease, notes } = form;
      await createTreatmentLog(toFormData(
        { userId: user.uid, groveId: grove.id, groveName: grove.name, date, treatmentType, product, quantity },
        { targetDisease: disease, notes },
      ));
      toast.success('Treatment saved.');
      setVisible(false);
      change({ product: '', quantity: '', disease: '', notes: '' });
      await load();
    } catch (e) {
      console.error(e);
      toast.error('Failed to create treatment log.');
    } finally {
      setSubmitting(false);
    }
  };
  return { visible, setVisible, form, change, errors, submitting, submit };
}

/** Écrit dans le journal le traitement appliqué par une étape. */
async function logStep(userId: string, { step, plan }: OpenStep, form: StepForm) {
  await createTreatmentLog(toFormData({
    userId,
    groveId: plan.groveId,
    groveName: plan.groveName,
    date: today(),
    treatmentType: 'other',
    product: form.product || step.title,
    quantity: form.quantity,
    planId: plan.id,
    stepId: step.id,
  }, { targetDisease: plan.diseaseName, notes: form.notes }));
}

/** Fenêtre « Complete Step ». */
export function useStepCompletion({ patchStep, refreshLogs }: TreatmentStore) {
  const [target, setTarget] = useState<OpenStep | null>(null);
  const [form, setForm] = useState<StepForm>(EMPTY_STEP);
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const reset = (next: OpenStep | null) => {
    setTarget(next);
    setForm({ ...EMPTY_STEP, product: next?.step.title || '' });
    setPhoto(null);
  };
  const choosePhoto = (file: File | null) => setPhoto(file && { file, preview: URL.createObjectURL(file) });

  const save = async (opened: OpenStep) => {
    const { step, plan } = opened;
    const photoUrl = photo ? (await uploadStepPhoto(plan.id, step.id, photo.file)).photoUrl || '' : '';
    const done = { ...form, completed: true, completedAt: new Date().toISOString(), photoUrl };
    await updateTreatmentStep(plan.id, step.id, done);

    const user = auth.currentUser;
    if (user) await logStep(user.uid, opened, form);
    patchStep(plan.id, step.id, done);
    reset(null);
    toast.success('Step completed.');
    if (user) await refreshLogs(user.uid);
  };

  const submit = async () => {
    if (!target) return;
    const result = stepCompletionSchema.safeParse(form);
    setErrors(getFieldErrors(result));
    if (!result.success) return;

    setBusy(true);
    try {
      await save(target);
    } catch (e) {
      console.error('Failed to complete step:', e);
      toast.error('Failed to complete step.');
    } finally {
      setBusy(false);
    }
  };
  return { target, open: reset, close: () => reset(null), form, setForm, photo, choosePhoto, errors, busy, submit };
}

/** Fenêtre de détail d'une étape déjà faite. */
export function useStepDetail({ act, patchPlan, patchStep }: TreatmentStore) {
  const [target, setTarget] = useState<OpenStep | null>(null);
  const [form, setForm] = useState<StepForm>(EMPTY_STEP);
  const [saving, setSaving] = useState(false);
  const close = () => setTarget(null);

  const open = (opened: OpenStep) => {
    const { notes, product, quantity } = opened.step;
    setForm({ notes: notes || '', product: product || '', quantity: quantity || '' });
    setTarget(opened);
  };

  const save = async ({ plan, step }: OpenStep) => {
    setSaving(true);
    await act(() => updateTreatmentStep(plan.id, step.id, form), () => { patchStep(plan.id, step.id, form); close(); }, 'Failed to save.');
    setSaving(false);
  };

  const undo = async ({ plan, step }: OpenStep) => {
    if (!window.confirm('Mark this step as incomplete? This will revert its completion status.')) return;
    await act(() => updateTreatmentStep(plan.id, step.id, { completed: false }), () => {
      patchPlan(plan.id, () => ({ status: 'active' }));
      patchStep(plan.id, step.id, { completed: false, completedAt: undefined });
      close();
    }, 'Failed to undo.');
  };
  return { target, open, close, form, setForm, saving, save, undo };
}
