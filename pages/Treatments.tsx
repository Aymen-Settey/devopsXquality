import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Calendar, CheckCircle, Clock, Plus, Droplets, Scissors, TreePine,
  Sprout, Bug, ChevronDown, ChevronUp, Loader2, MapPin, Trash2, X, Archive,
} from 'lucide-react';
import { toast } from 'sonner';
import { auth } from '../firebaseConfig';
import { db } from '../firestoreDb';
import { collection, query, where, getDocs, doc as docRef, getDoc } from 'firebase/firestore';
import {
  fetchTreatmentPlans, updateTreatmentStep, createTreatmentLog, fetchTreatmentLogs, uploadStepPhoto, deleteTreatmentPlan, deleteTreatmentStep, completeTreatmentPlan, archiveTreatmentPlan, unarchiveTreatmentPlan,
} from '../services/apiService';
import type { TreatmentPlan, TreatmentLog, TreatmentStep, TreatmentType, GroveParcel } from '../types';
import { treatmentLogSchema, stepCompletionSchema, getFieldErrors } from '../utils/schemas';

const TREATMENT_TYPES: { value: TreatmentType; label: string; icon: React.ReactNode }[] = [
  { value: 'spray', label: 'Spray', icon: <Droplets className="w-4 h-4" /> },
  { value: 'fertilizer', label: 'Fertilizer', icon: <Sprout className="w-4 h-4" /> },
  { value: 'pruning', label: 'Pruning', icon: <Scissors className="w-4 h-4" /> },
  { value: 'irrigation', label: 'Irrigation', icon: <Droplets className="w-4 h-4" /> },
  { value: 'biological', label: 'Biological', icon: <Bug className="w-4 h-4" /> },
  { value: 'other', label: 'Other', icon: <TreePine className="w-4 h-4" /> },
];

function treatmentIcon(type: TreatmentType) {
  return TREATMENT_TYPES.find(t => t.value === type)?.icon ?? <TreePine className="w-4 h-4" />;
}

function dueBadge(dueDate: string, completed: boolean) {
  if (completed) return 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400';
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const due = new Date(dueDate);
  due.setHours(0, 0, 0, 0);
  const diff = due.getTime() - now.getTime();
  if (diff < 0) return 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400';
  if (diff === 0) return 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400';
  return 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300';
}

export const Treatments: React.FC = () => {
  const [searchParams] = useSearchParams();
  const targetScanId = searchParams.get('scanId');
  const autoExpandedRef = useRef(false);

  const [tab, setTab] = useState<'plans' | 'log'>('plans');
  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [logs, setLogs] = useState<TreatmentLog[]>([]);
  const [groves, setGroves] = useState<GroveParcel[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedPlan, setExpandedPlan] = useState<string | null>(null);
  const [highlightedPlanId, setHighlightedPlanId] = useState<string | null>(null);

  // Log tab state
  const [showForm, setShowForm] = useState(false);
  const [filterGrove, setFilterGrove] = useState('');
  const [filterType, setFilterType] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [formGrove, setFormGrove] = useState('');
  const [formType, setFormType] = useState<TreatmentType>('spray');
  const [formProduct, setFormProduct] = useState('');
  const [formQuantity, setFormQuantity] = useState('');
  const [formDisease, setFormDisease] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Step completion modal state
  const [completionModal, setCompletionModal] = useState<{ planId: string; step: TreatmentStep; plan: TreatmentPlan } | null>(null);
  const [completionNotes, setCompletionNotes] = useState('');
  const [completionPhoto, setCompletionPhoto] = useState<File | null>(null);
  const [completionPhotoPreview, setCompletionPhotoPreview] = useState('');
  const [completionProduct, setCompletionProduct] = useState('');
  const [completionQuantity, setCompletionQuantity] = useState('');

  // Completed step detail modal state
  const [detailModal, setDetailModal] = useState<{ planId: string; step: TreatmentStep; plan: TreatmentPlan } | null>(null);
  const [detailNotes, setDetailNotes] = useState('');
  const [detailProduct, setDetailProduct] = useState('');
  const [detailQuantity, setDetailQuantity] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [completionErrors, setCompletionErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    void loadData();
  }, []);

  const loadData = async () => {
    const user = auth.currentUser;
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [plansData, logsData, grovesSnap] = await Promise.all([
        fetchTreatmentPlans(user.uid),
        fetchTreatmentLogs(user.uid),
        getDocs(query(collection(db, 'groves'), where('userId', '==', user.uid))),
      ]);
      const loadedPlans: TreatmentPlan[] = plansData.plans ?? plansData ?? [];

      // Resolve analysisId for plans that don't have one
      const plansNeedingId = loadedPlans.filter(p => !p.analysisId && p.groveId);
      if (plansNeedingId.length > 0) {
        const groveIds = [...new Set(plansNeedingId.map(p => p.groveId))];
        // Firestore 'in' queries support up to 30 items
        for (let i = 0; i < groveIds.length; i += 30) {
          const batch = groveIds.slice(i, i + 30);
          const snap = await getDocs(query(
            collection(db, 'analysis_history'),
            where('groveId', 'in', batch),
            where('userId', '==', user.uid),
          ));
          snap.docs.forEach(d => {
            const data = d.data();
            const match = loadedPlans.find(p =>
              !p.analysisId && p.groveId === data.groveId && p.diseaseName === data.diseaseName
            );
            if (match) match.analysisId = d.id;
          });
        }
      }

      setPlans(loadedPlans);
      setLogs(logsData.logs ?? logsData ?? []);
      setGroves(grovesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as GroveParcel[]);

      // Auto-expand plan linked to the scanId from URL
      if (targetScanId && !autoExpandedRef.current) {
        autoExpandedRef.current = true;

        // Try matching by analysisId first, then fetch the scan to match by groveId+disease
        let matchingPlan = loadedPlans.find((p: TreatmentPlan) => p.analysisId === targetScanId);

        if (!matchingPlan) {
          // Fallback: fetch the scan record and match by groveId + diseaseName
          try {
            const scanDoc = await getDoc(docRef(db, 'analysis_history', targetScanId));
            if (scanDoc.exists()) {
              const scan = scanDoc.data();
              matchingPlan = loadedPlans.find((p: TreatmentPlan) =>
                p.groveId === scan.groveId && p.diseaseName === scan.diseaseName
              );
            }
          } catch (e) {
            console.error('Failed to fetch scan for plan matching:', e);
          }
        }

        if (matchingPlan) {
          setExpandedPlan(matchingPlan.id);
          setHighlightedPlanId(matchingPlan.id);
          setTimeout(() => {
            document.getElementById(`plan-${matchingPlan!.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 300);
        }
      }
    } catch (e) {
      console.error('Failed to load treatment data:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleStepClick = (plan: TreatmentPlan, step: TreatmentStep) => {
    if (step.completed) {
      // Open detail modal for completed steps
      setDetailNotes(step.notes || '');
      setDetailProduct(step.product || '');
      setDetailQuantity(step.quantity || '');
      setDetailModal({ planId: plan.id, step, plan });
    } else {
      // Sequential enforcement: check all previous steps are done
      const sortedSteps = [...plan.steps].sort((a, b) => a.order - b.order);
      const prevIncomplete = sortedSteps.find(s => s.order < step.order && !s.completed);
      if (prevIncomplete) {
        toast.warning(`Complete "${prevIncomplete.title}" first before this step.`);
        return;
      }
      setCompletionNotes('');
      setCompletionPhoto(null);
      setCompletionPhotoPreview('');
      setCompletionProduct(step.title || '');
      setCompletionQuantity('');
      setCompletionModal({ planId: plan.id, step, plan });
    }
  };

  const handleDeleteStep = async (planId: string, stepId: string, stepTitle: string) => {
    if (!window.confirm(`Delete step "${stepTitle}"? This cannot be undone.`)) return;
    try {
      await deleteTreatmentStep(planId, stepId);
      setPlans(prev => prev.map(p => p.id === planId
        ? { ...p, steps: p.steps.filter(s => s.id !== stepId).map((s, i) => ({ ...s, order: i })) }
        : p
      ));
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete step.');
    }
  };

  const handleUndoStep = async (planId: string, stepId: string) => {
    try {
      await updateTreatmentStep(planId, stepId, { completed: false, completedAt: null, notes: null, photoUrl: null });
      setPlans(prev =>
        prev.map(p =>
          p.id === planId
            ? {
                ...p,
                steps: p.steps.map(s =>
                  s.id === stepId ? { ...s, completed: false, completedAt: undefined, notes: undefined, photoUrl: undefined } : s,
                ),
              }
            : p,
        ),
      );
    } catch (e) {
      console.error('Failed to undo step:', e);
      toast.error('Failed to update step.');
    }
  };

  const handleCompleteStep = async () => {
    if (!completionModal) return;
    const { planId, step, plan } = completionModal;

    const result = stepCompletionSchema.safeParse({ notes: completionNotes, product: completionProduct, quantity: completionQuantity });
    if (!result.success) { setCompletionErrors(getFieldErrors(result)); return; }
    setCompletionErrors({});

    setCompleting(true);
    try {
      let photoUrl: string | undefined;
      if (completionPhoto) {
        const uploadResult = await uploadStepPhoto(planId, step.id, completionPhoto);
        photoUrl = uploadResult.photoUrl;
      }
      await updateTreatmentStep(planId, step.id, {
        completed: true,
        completedAt: new Date().toISOString(),
        notes: completionNotes,
        photoUrl: photoUrl || '',
        product: completionProduct,
        quantity: completionQuantity,
      });

      // Auto-create a treatment log linked to this plan/step
      const user = auth.currentUser;
      if (user) {
        const fd = new FormData();
        fd.append('userId', user.uid);
        fd.append('groveId', plan.groveId);
        fd.append('groveName', plan.groveName);
        fd.append('date', new Date().toISOString().slice(0, 10));
        fd.append('treatmentType', 'other');
        fd.append('product', completionProduct || step.title);
        fd.append('quantity', completionQuantity || '');
        if (plan.diseaseName) fd.append('targetDisease', plan.diseaseName);
        if (completionNotes) fd.append('notes', completionNotes);
        fd.append('planId', planId);
        fd.append('stepId', step.id);
        await createTreatmentLog(fd);
      }

      // Update local state
      setPlans(prev =>
        prev.map(p =>
          p.id === planId
            ? {
                ...p,
                steps: p.steps.map(s =>
                  s.id === step.id
                    ? { ...s, completed: true, completedAt: new Date().toISOString(), notes: completionNotes || '', photoUrl: photoUrl || '', product: completionProduct || '', quantity: completionQuantity || '' }
                    : s,
                ),
              }
            : p,
        ),
      );

      // Reset modal
      setCompletionModal(null);
      setCompletionNotes('');
      setCompletionPhoto(null);
      setCompletionPhotoPreview('');
      setCompletionProduct('');
      setCompletionQuantity('');
      setCompletionErrors({});
      toast.success('Step completed.');

      // Refresh logs
      if (user) {
        const logsData = await fetchTreatmentLogs(user.uid);
        setLogs(logsData.logs ?? logsData ?? []);
      }
    } catch (e) {
      console.error('Failed to complete step:', e);
      toast.error('Failed to complete step.');
    } finally {
      setCompleting(false);
    }
  };

  const handleLogSubmit = async () => {
    const user = auth.currentUser;
    if (!user) return;

    const result = treatmentLogSchema.safeParse({ groveId: formGrove, treatmentType: formType, product: formProduct, quantity: formQuantity, notes: formNotes });
    if (!result.success) { setErrors(getFieldErrors(result)); return; }
    setErrors({});

    const grove = groves.find(g => g.id === formGrove);
    if (!grove) { toast.warning('Please select a grove.'); return; }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('userId', user.uid);
      fd.append('groveId', grove.id);
      fd.append('groveName', grove.name);
      fd.append('date', formDate);
      fd.append('treatmentType', formType);
      fd.append('product', formProduct);
      fd.append('quantity', formQuantity);
      if (formDisease) fd.append('targetDisease', formDisease);
      if (formNotes) fd.append('notes', formNotes);
      await createTreatmentLog(fd);
      toast.success('Treatment saved.');
      setShowForm(false);
      setFormProduct('');
      setFormQuantity('');
      setFormDisease('');
      setFormNotes('');
      setErrors({});
      await loadData();
    } catch (e) {
      console.error(e);
      toast.error('Failed to create treatment log.');
    } finally {
      setSubmitting(false);
    }
  };

  // Derived stats
  const activePlans = plans.filter(p => p.status === 'active');
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const overdueSteps = activePlans.reduce(
    (acc, p) => acc + p.steps.filter(s => !s.completed && new Date(s.dueDate) < now).length,
    0,
  );
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const completedThisWeek = plans.reduce(
    (acc, p) => acc + p.steps.filter(s => s.completed && s.completedAt && new Date(s.completedAt) >= weekAgo).length,
    0,
  );

  // Filtered logs
  const filteredLogs = logs.filter(l => {
    if (filterGrove && l.groveId !== filterGrove) return false;
    if (filterType && l.treatmentType !== filterType) return false;
    return true;
  });

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-olive-600" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 animate-fade-in max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">Treatment Plans</h2>
        <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-1">
          Manage treatment plans and log field activities.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          onClick={() => setTab('plans')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            tab === 'plans'
              ? 'bg-olive-600 text-white shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
          }`}
        >
          Plans
        </button>
        <button
          onClick={() => setTab('log')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            tab === 'log'
              ? 'bg-olive-600 text-white shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
          }`}
        >
          Treatment Log
        </button>
      </div>

      {/* ─── Plans Tab ─── */}
      {tab === 'plans' && (
        <div className="space-y-6">
          {/* Summary row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-100 dark:border-slate-700 flex items-center gap-3">
              <div className="p-2 bg-olive-100 dark:bg-olive-900/30 rounded-lg">
                <Calendar className="w-5 h-5 text-olive-600 dark:text-olive-400" />
              </div>
              <div>
                <p className="text-sm text-slate-500 dark:text-slate-400">Active Plans</p>
                <p className="text-xl font-bold text-slate-800 dark:text-white">{activePlans.length}</p>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-100 dark:border-slate-700 flex items-center gap-3">
              <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-lg">
                <Clock className="w-5 h-5 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <p className="text-sm text-slate-500 dark:text-slate-400">Overdue Steps</p>
                <p className="text-xl font-bold text-slate-800 dark:text-white">{overdueSteps}</p>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-100 dark:border-slate-700 flex items-center gap-3">
              <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg">
                <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-sm text-slate-500 dark:text-slate-400">Completed This Week</p>
                <p className="text-xl font-bold text-slate-800 dark:text-white">{completedThisWeek}</p>
              </div>
            </div>
          </div>

          {/* Plan cards */}
          {plans.length === 0 ? (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center">
              <Calendar className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <p className="text-slate-500 dark:text-slate-400 font-medium">No treatment plans yet</p>
              <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">
                Start a plan from the AI Diagnosis page after detecting a disease.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {plans.map(plan => {
                const completedCount = plan.steps.filter(s => s.completed).length;
                const totalSteps = plan.steps.length;
                const pct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;
                const isExpanded = expandedPlan === plan.id;

                return (
                  <div
                    key={plan.id}
                    id={`plan-${plan.id}`}
                    className={`bg-white dark:bg-slate-800 rounded-xl border overflow-hidden transition-colors ${
                      highlightedPlanId === plan.id
                        ? 'border-olive-500 ring-2 ring-olive-200 dark:ring-olive-800'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <button
                      onClick={() => setExpandedPlan(isExpanded ? null : plan.id)}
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
                            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              plan.status === 'active'
                                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                                : plan.status === 'completed'
                                ? 'bg-olive-100 dark:bg-olive-900/30 text-olive-700 dark:text-olive-400'
                                : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {plan.status === 'active' ? 'Active' : plan.status === 'completed' ? 'Completed' : 'Archived'}
                          </span>
                        </div>
                        {plan.scanLocation && (
                          <div className="flex items-center gap-1 mt-1 text-xs text-slate-400 dark:text-slate-500">
                            <MapPin className="w-3 h-3" />
                            <span>Tree at {plan.scanLocation.lat.toFixed(5)}, {plan.scanLocation.lng.toFixed(5)}</span>
                            <a href={plan.analysisId ? `/history/${plan.analysisId}` : '/satellite'} className="ml-2 text-olive-600 dark:text-olive-400 hover:underline">View on Map</a>
                          </div>
                        )}
                        <div className="mt-2 flex items-center gap-3">
                          <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden max-w-xs">
                            <div
                              className="h-full bg-olive-500 rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                            {completedCount}/{totalSteps} steps
                          </span>
                        </div>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-slate-400 flex-shrink-0 ml-3" />
                      ) : (
                        <ChevronDown className="w-5 h-5 text-slate-400 flex-shrink-0 ml-3" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="px-4 md:px-5 pb-5 border-t border-slate-100 dark:border-slate-700 pt-4">
                        <div className="relative pl-6">
                          {/* Vertical timeline line */}
                          <div className="absolute left-2 top-0 bottom-0 w-0.5 bg-slate-200 dark:bg-slate-700" />

                          <div className="space-y-4">
                            {(() => {
                              const sortedSteps = [...plan.steps].sort((a, b) => a.order - b.order);
                              return sortedSteps.map((step) => {
                                const isLocked = !step.completed && sortedSteps.some(s => s.order < step.order && !s.completed);
                                return (
                                <div key={step.id} className={`relative flex items-start gap-3 ${isLocked ? 'opacity-40' : ''}`}>
                                  {/* Timeline dot / checkbox */}
                                  <button
                                    onClick={() => handleStepClick(plan, step)}
                                    disabled={isLocked}
                                    title={isLocked ? 'Complete previous steps first' : ''}
                                    className={`absolute -left-6 top-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                                      step.completed
                                        ? 'bg-green-500 border-green-500 text-white'
                                        : isLocked
                                        ? 'bg-slate-100 dark:bg-slate-700 border-slate-200 dark:border-slate-600 cursor-not-allowed'
                                        : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 hover:border-olive-500 cursor-pointer'
                                    }`}
                                  >
                                    {step.completed && <CheckCircle className="w-3 h-3" />}
                                  </button>

                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span
                                        className={`text-sm font-medium ${
                                          step.completed
                                            ? 'line-through text-slate-400 dark:text-slate-500'
                                            : 'text-slate-800 dark:text-white'
                                        }`}
                                      >
                                        {step.title}
                                      </span>
                                      <span
                                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${dueBadge(step.dueDate, step.completed)}`}
                                      >
                                        {step.completed
                                          ? 'Done'
                                          : new Date(step.dueDate) < now
                                          ? 'Overdue'
                                          : new Date(step.dueDate).toDateString() === now.toDateString()
                                          ? 'Due today'
                                          : new Date(step.dueDate).toLocaleDateString()}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                      {step.description}
                                    </p>
                                    {/* Show completion details */}
                                    {step.completed && (step.product || step.quantity) && (
                                      <div className="flex items-center gap-3 mt-1.5 text-xs">
                                        {step.product && (
                                          <span className="bg-olive-50 dark:bg-olive-900/20 text-olive-700 dark:text-olive-400 px-2 py-0.5 rounded font-medium">
                                            {step.product}
                                          </span>
                                        )}
                                        {step.quantity && (
                                          <span className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded font-medium">
                                            {step.quantity}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {step.completed && step.notes && (
                                      <p className="text-xs text-slate-400 dark:text-slate-500 italic mt-1">
                                        {step.notes}
                                      </p>
                                    )}
                                    {step.completed && step.photoUrl && (
                                      <img
                                        src={step.photoUrl}
                                        alt="Step photo"
                                        className="mt-1.5 w-16 h-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                                      />
                                    )}
                                    {step.completed && step.distanceFromScan != null && (
                                      <p className={`text-xs mt-1 ${
                                        step.distanceFromScan <= 50
                                          ? 'text-green-600 dark:text-green-400'
                                          : 'text-orange-600 dark:text-orange-400'
                                      }`}>
                                        Applied {step.distanceFromScan}m from scan point
                                        {step.distanceFromScan > 50 && ' (far from target)'}
                                      </p>
                                    )}
                                  </div>

                                  {/* Delete step X button */}
                                  <button
                                    onClick={(e) => { e.stopPropagation(); void handleDeleteStep(plan.id, step.id, step.title); }}
                                    className="flex-shrink-0 mt-0.5 p-1 rounded text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                    title="Delete this step"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                );
                              });
                            })()}
                          </div>
                        </div>

                        {/* Complete treatment button */}
                        {plan.status === 'active' && completedCount === totalSteps && totalSteps > 0 && (
                          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700">
                            <button
                              onClick={async () => {
                                try {
                                  await completeTreatmentPlan(plan.id);
                                  setPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'completed' as const } : p));
                                } catch (err) {
                                  console.error(err);
                                  toast.error('Failed to complete treatment plan.');
                                }
                              }}
                              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-olive-600 hover:bg-olive-700 text-white rounded-lg text-sm font-medium transition-colors"
                            >
                              <CheckCircle className="w-4 h-4" />
                              Complete Treatment
                            </button>
                          </div>
                        )}

                        {/* Plan actions */}
                        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700 flex items-center gap-4">
                          {plan.status === 'completed' && (
                            <button
                              onClick={async () => {
                                try {
                                  await archiveTreatmentPlan(plan.id);
                                  setPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'archived' as const } : p));
                                } catch (err) {
                                  console.error(err);
                                  toast.error('Failed to archive plan.');
                                }
                              }}
                              className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-olive-600 dark:text-slate-400 dark:hover:text-olive-400 transition-colors"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              Archive (hide from map)
                            </button>
                          )}
                          {plan.status === 'archived' && (
                            <button
                              onClick={async () => {
                                try {
                                  await unarchiveTreatmentPlan(plan.id);
                                  setPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'completed' as const } : p));
                                } catch (err) {
                                  console.error(err);
                                  toast.error('Failed to unarchive plan.');
                                }
                              }}
                              className="flex items-center gap-1.5 text-xs text-olive-600 hover:text-olive-700 dark:text-olive-400 dark:hover:text-olive-300 transition-colors"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              Unarchive (show on map)
                            </button>
                          )}
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Delete treatment plan for "${plan.diseaseName}" at ${plan.groveName}? This cannot be undone.`)) return;
                              try {
                                await deleteTreatmentPlan(plan.id);
                                setPlans((prev) => prev.filter((p) => p.id !== plan.id));
                              } catch (err) {
                                console.error(err);
                                toast.error('Failed to delete plan.');
                              }
                            }}
                            className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600 dark:text-red-400 dark:hover:text-red-300 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete this plan
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── Treatment Log Tab ─── */}
      {tab === 'log' && (
        <div className="space-y-6">
          {/* Filter row + Add button */}
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={filterGrove}
              onChange={e => setFilterGrove(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200"
            >
              <option value="">All Groves</option>
              {groves.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <select
              value={filterType}
              onChange={e => setFilterType(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200"
            >
              <option value="">All Types</option>
              {TREATMENT_TYPES.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
            <button
              onClick={() => setShowForm(!showForm)}
              className="ml-auto flex items-center gap-2 px-4 py-2 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-sm font-medium transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Log
            </button>
          </div>

          {/* Add Log Form */}
          {showForm && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
              <h4 className="font-semibold text-slate-800 dark:text-white">New Treatment Log</h4>
              <p className="text-xs text-slate-600 dark:text-slate-400">Fields marked with * are required.</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="log-date" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Date</label>
                  <input
                    id="log-date"
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="log-grove" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Grove <span aria-hidden="true" className="text-red-600 dark:text-red-400">*</span></label>
                  <select
                    id="log-grove" aria-required="true"
                    value={formGrove}
                    onChange={e => setFormGrove(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white"
                  >
                    <option value="">Select grove...</option>
                    {groves.map(g => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                  {errors.groveId && <p className="text-xs text-red-500 mt-1">{errors.groveId}</p>}
                </div>
              </div>

              <div>
                <p id="log-type-label" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Treatment Type <span aria-hidden="true" className="text-red-600 dark:text-red-400">*</span></p>
                <div role="group" aria-labelledby="log-type-label" className="flex flex-wrap gap-2">
                  {TREATMENT_TYPES.map(t => (
                    <button
                      key={t.value}
                      onClick={() => setFormType(t.value)}
                      aria-pressed={formType === t.value}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        formType === t.value
                          ? 'bg-olive-600 text-white border-olive-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-olive-400'
                      }`}
                    >
                      {t.icon}
                      {t.label}
                    </button>
                  ))}
                </div>
                {errors.treatmentType && <p className="text-xs text-red-500 mt-1">{errors.treatmentType}</p>}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="log-product" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Product <span aria-hidden="true" className="text-red-600 dark:text-red-400">*</span></label>
                  <input
                    id="log-product" aria-required="true"
                    type="text"
                    value={formProduct}
                    onChange={e => setFormProduct(e.target.value)}
                    placeholder="e.g. Copper sulfate"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white placeholder:text-slate-400"
                  />
                  {errors.product && <p className="text-xs text-red-500 mt-1">{errors.product}</p>}
                </div>
                <div>
                  <label htmlFor="log-quantity" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Quantity (optional)</label>
                  <input
                    id="log-quantity"
                    type="text"
                    value={formQuantity}
                    onChange={e => setFormQuantity(e.target.value)}
                    placeholder="e.g. 2L per hectare"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white placeholder:text-slate-400"
                  />
                  {errors.quantity && <p className="text-xs text-red-500 mt-1">{errors.quantity}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="log-disease" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Target Disease (optional)</label>
                <input
                  id="log-disease"
                  type="text"
                  value={formDisease}
                  onChange={e => setFormDisease(e.target.value)}
                  placeholder="e.g. Peacock Spot"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white placeholder:text-slate-400"
                />
              </div>

              <div>
                <label htmlFor="log-notes" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Notes (optional)</label>
                <textarea
                  id="log-notes"
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={3}
                  placeholder="Any additional observations..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white placeholder:text-slate-400 resize-none"
                />
                {errors.notes && <p className="text-xs text-red-500 mt-1">{errors.notes}</p>}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleLogSubmit}
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-olive-600 hover:bg-olive-700 disabled:bg-olive-400 text-white transition-colors flex items-center gap-2"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  {submitting ? 'Saving...' : 'Save Log'}
                </button>
              </div>
            </div>
          )}

          {/* Log entries */}
          {filteredLogs.length === 0 ? (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center">
              <Droplets className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <p className="text-slate-500 dark:text-slate-400 font-medium">No treatment logs yet</p>
              <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">
                Click "Add Log" to record your first field treatment.
              </p>
            </div>
          ) : (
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
                {filteredLogs.map(log => (
                  <div key={log.id} className="px-5 py-3">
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
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Step Completion Modal ─── */}
      {completionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
              <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Complete Step</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{completionModal.step.title}</p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                Due: {new Date(completionModal.step.dueDate).toLocaleDateString()} | Grove: {completionModal.plan.groveName}
              </p>
            </div>

            {/* Body */}
            <div className="p-4 space-y-4 max-h-96 overflow-y-auto">
              {/* Notes */}
              <div>
                <label htmlFor="step-notes" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Notes (optional)</label>
                <textarea
                  id="step-notes"
                  value={completionNotes}
                  onChange={e => setCompletionNotes(e.target.value)}
                  placeholder="How did it go? Any issues?"
                  rows={3}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white placeholder:text-slate-400 resize-none"
                />
                {completionErrors.notes && <p className="text-xs text-red-500 mt-1">{completionErrors.notes}</p>}
              </div>

              {/* Photo */}
              <div>
                <label htmlFor="step-photo" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Photo proof (recommended)</label>
                <input
                  id="step-photo"
                  type="file"
                  accept="image/*"
                  onChange={e => {
                    const file = e.target.files?.[0] ?? null;
                    setCompletionPhoto(file);
                    if (file) {
                      const url = URL.createObjectURL(file);
                      setCompletionPhotoPreview(url);
                    } else {
                      setCompletionPhotoPreview('');
                    }
                  }}
                  className="w-full text-sm text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-olive-50 file:text-olive-700 dark:file:bg-olive-900/30 dark:file:text-olive-400 hover:file:bg-olive-100 dark:hover:file:bg-olive-900/50"
                />
                {completionPhotoPreview && (
                  <img
                    src={completionPhotoPreview}
                    alt="Preview"
                    className="mt-2 w-full max-h-40 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                  />
                )}
              </div>

              {/* Product & Quantity */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="step-product" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Product used</label>
                  <input
                    id="step-product"
                    type="text"
                    placeholder="Product used"
                    value={completionProduct}
                    onChange={e => setCompletionProduct(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white placeholder:text-slate-400"
                  />
                  {completionErrors.product && <p className="text-xs text-red-500 mt-1">{completionErrors.product}</p>}
                </div>
                <div>
                  <label htmlFor="step-quantity" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Quantity</label>
                  <input
                    id="step-quantity"
                    type="text"
                    placeholder="Quantity"
                    value={completionQuantity}
                    onChange={e => setCompletionQuantity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white placeholder:text-slate-400"
                  />
                  {completionErrors.quantity && <p className="text-xs text-red-500 mt-1">{completionErrors.quantity}</p>}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-700 flex gap-2">
              <button
                onClick={() => {
                  setCompletionModal(null);
                  setCompletionNotes('');
                  setCompletionPhoto(null);
                  setCompletionPhotoPreview('');
                  setCompletionProduct('');
                  setCompletionQuantity('');
                }}
                className="flex-1 px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleCompleteStep}
                disabled={completing}
                className="flex-1 px-4 py-2 rounded-lg text-sm font-medium bg-olive-600 hover:bg-olive-700 disabled:bg-olive-400 text-white transition-colors flex items-center justify-center gap-2"
              >
                {completing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                {completing ? 'Completing...' : 'Mark as Done'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Completed Step Detail Modal */}
      {detailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-800 dark:text-white">{detailModal.step.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{detailModal.plan.groveName} &middot; {detailModal.plan.diseaseName}</p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 font-semibold">
                  Completed {detailModal.step.completedAt ? new Date(detailModal.step.completedAt).toLocaleDateString() : ''}
                </span>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
              {/* Description */}
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Description</p>
                <p className="text-sm text-slate-600 dark:text-slate-300">{detailModal.step.description}</p>
              </div>

              {/* Photo */}
              {detailModal.step.photoUrl && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Photo Proof</p>
                  <img src={detailModal.step.photoUrl} alt="Step proof" className="w-full h-40 object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                </div>
              )}

              {/* Distance from scan */}
              {detailModal.step.distanceFromScan != null && (
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">Distance from scan:</p>
                  <span className={`text-sm font-bold ${detailModal.step.distanceFromScan <= 50 ? 'text-green-600' : 'text-orange-500'}`}>
                    {detailModal.step.distanceFromScan}m {detailModal.step.distanceFromScan > 50 ? '(far)' : ''}
                  </span>
                </div>
              )}

              {/* Completion location */}
              {detailModal.step.completionLocation && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Applied at</p>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                    {detailModal.step.completionLocation.lat.toFixed(5)}, {detailModal.step.completionLocation.lng.toFixed(5)}
                  </p>
                </div>
              )}

              {/* Product & Quantity */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Product</p>
                  <input
                    value={detailProduct}
                    onChange={(e) => setDetailProduct(e.target.value)}
                    className="w-full text-sm border border-slate-200 dark:border-slate-600 rounded-lg p-2 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-olive-500"
                    placeholder="Product used"
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Quantity</p>
                  <input
                    value={detailQuantity}
                    onChange={(e) => setDetailQuantity(e.target.value)}
                    className="w-full text-sm border border-slate-200 dark:border-slate-600 rounded-lg p-2 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-olive-500"
                    placeholder="e.g. 50L"
                  />
                </div>
              </div>

              {/* Editable Notes */}
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Notes</p>
                <textarea
                  value={detailNotes}
                  onChange={(e) => setDetailNotes(e.target.value)}
                  rows={3}
                  className="w-full text-sm border border-slate-200 dark:border-slate-600 rounded-lg p-2.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-olive-500 resize-none"
                  placeholder="Add or update notes..."
                />
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-700 space-y-2">
              <div className="flex gap-2">
                <button
                  onClick={() => setDetailModal(null)}
                  className="flex-1 py-2.5 rounded-lg border border-slate-200 dark:border-slate-600 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Close
                </button>
                <button
                  onClick={async () => {
                    setSavingDetail(true);
                    try {
                      await updateTreatmentStep(detailModal.planId, detailModal.step.id, { notes: detailNotes, product: detailProduct, quantity: detailQuantity });
                      setPlans(prev => prev.map(p => p.id === detailModal.planId
                        ? { ...p, steps: p.steps.map(s => s.id === detailModal.step.id ? { ...s, notes: detailNotes, product: detailProduct, quantity: detailQuantity } : s) }
                        : p
                      ));
                      setDetailModal(null);
                    } catch (err) {
                      console.error(err);
                      toast.error('Failed to save.');
                    } finally {
                      setSavingDetail(false);
                    }
                  }}
                  disabled={savingDetail}
                  className="flex-1 py-2.5 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-sm font-semibold disabled:bg-slate-300 transition-colors"
                >
                  {savingDetail ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
              <button
                onClick={async () => {
                  if (!window.confirm('Mark this step as incomplete? This will revert its completion status.')) return;
                  try {
                    await updateTreatmentStep(detailModal.planId, detailModal.step.id, { completed: false });
                    setPlans(prev => prev.map(p => {
                      if (p.id !== detailModal.planId) return p;
                      return {
                        ...p,
                        status: 'active' as const,
                        steps: p.steps.map(s => s.id === detailModal.step.id
                          ? { ...s, completed: false, completedAt: undefined }
                          : s
                        ),
                      };
                    }));
                    setDetailModal(null);
                  } catch (err) {
                    console.error(err);
                    toast.error('Failed to undo.');
                  }
                }}
                className="w-full py-2 rounded-lg border border-red-200 dark:border-red-800 text-sm font-medium text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
              >
                Mark as Incomplete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
