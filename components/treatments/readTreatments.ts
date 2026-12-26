import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firestoreDb';
import { fetchTreatmentLogs, fetchTreatmentPlans } from '../../services/apiService';
import type { GroveParcel, TreatmentLog, TreatmentPlan } from '../../types';

/** Une requête Firestore « in » accepte 30 valeurs au plus. */
const MAX_IN = 30;

const samePlan = (plan: TreatmentPlan, scan: { groveId?: string; diseaseName?: string }) =>
  plan.groveId === scan.groveId && plan.diseaseName === scan.diseaseName;

export async function readLogs(userId: string): Promise<TreatmentLog[]> {
  const data = await fetchTreatmentLogs(userId);
  return data.logs ?? data ?? [];
}

/** Retrouve l'analyse des anciens plans, enregistrés sans son identifiant. */
async function linkAnalyses(plans: TreatmentPlan[], userId: string) {
  const unlinked = plans.filter((p) => !p.analysisId && p.groveId);
  const groveIds = [...new Set(unlinked.map((p) => p.groveId))];
  for (let i = 0; i < groveIds.length; i += MAX_IN) {
    const snap = await getDocs(query(
      collection(db, 'analysis_history'),
      where('groveId', 'in', groveIds.slice(i, i + MAX_IN)),
      where('userId', '==', userId),
    ));
    snap.docs.forEach((d) => {
      const match = plans.find((p) => !p.analysisId && samePlan(p, d.data()));
      if (match) match.analysisId = d.id;
    });
  }
}

export async function readTreatments(userId: string) {
  const [plansData, logs, grovesSnap] = await Promise.all([
    fetchTreatmentPlans(userId),
    readLogs(userId),
    getDocs(query(collection(db, 'groves'), where('userId', '==', userId))),
  ]);
  const plans: TreatmentPlan[] = plansData.plans ?? plansData ?? [];
  await linkAnalyses(plans, userId);
  return { plans, logs, groves: grovesSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as GroveParcel[] };
}

/** Plan lié à une analyse : par son identifiant, sinon par la parcelle et la maladie. */
export async function findPlanOfScan(plans: TreatmentPlan[], scanId: string): Promise<TreatmentPlan | undefined> {
  const linked = plans.find((p) => p.analysisId === scanId);
  if (linked) return linked;
  try {
    const scan = await getDoc(doc(db, 'analysis_history', scanId));
    return scan.exists() ? plans.find((p) => samePlan(p, scan.data())) : undefined;
  } catch (e) {
    console.error('Failed to fetch scan for plan matching:', e);
    return undefined;
  }
}
