import { useEffect, useState } from 'react';
import { addDoc, arrayUnion, collection, doc, getDocs, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { auth } from '../../firebaseConfig';
import { db } from '../../firestoreDb';
import {
  filesToArtifacts,
  normalizeInspection,
  type AlertItem,
  type InspectionPlan,
  type InspectionResultsSummary,
  type InspectionStatus,
  type ProcessingStatus,
} from '../../utils/uav';

async function readInspections(userId: string): Promise<InspectionPlan[]> {
  const snap = await getDocs(query(
    collection(db, 'uav_inspections'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc')
  ));
  return snap.docs.map((d) => normalizeInspection(d.id, d.data()));
}

/** Alertes non lues : elles servent à proposer des inspections. */
async function readAlerts(userId: string): Promise<AlertItem[]> {
  const snap = await getDocs(query(
    collection(db, 'alerts'),
    where('userId', '==', userId),
    where('read', '==', false)
  ));
  return snap.docs.map((d) => {
    const { groveName, groveId, severity, message } = d.data();
    return { id: d.id, groveName, groveId, severity, message };
  });
}

/** Inspections et alertes de l'utilisateur connecté, avec leurs enregistrements dans Firestore. */
export function useInspections() {
  const [inspections, setInspections] = useState<InspectionPlan[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    const fetchData = async () => {
      setLoading(true);
      try {
        setInspections(await readInspections(user.uid));
        setAlerts(await readAlerts(user.uid));
      } catch (err) {
        console.error('Failed to load UAV data:', err);
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, []);

  /** Modifie l'inspection affichée, sans écrire dans Firestore. */
  const patch = (inspectionId: string, changes: (item: InspectionPlan) => Partial<InspectionPlan>) => {
    setInspections((prev) => prev.map((item) => (item.id === inspectionId ? { ...item, ...changes(item) } : item)));
  };

  const save = (inspectionId: string, fields: object) =>
    updateDoc(doc(db, 'uav_inspections', inspectionId), { ...fields, updatedAt: serverTimestamp() });

  /** Écrit les champs, puis les affiche. En cas d'échec, l'affichage ne change pas. */
  const saveAndPatch = async (inspectionId: string, fields: Partial<InspectionPlan>, errorLabel: string) => {
    setBusyId(inspectionId);
    try {
      await save(inspectionId, fields);
      patch(inspectionId, () => fields);
    } catch (err) {
      console.error(errorLabel, err);
    } finally {
      setBusyId(null);
    }
  };

  const setStatus = (inspection: InspectionPlan, status: InspectionStatus) =>
    saveAndPatch(inspection.id, { status }, 'Failed to update inspection status:');

  const setProcessing = (inspection: InspectionPlan, processingStatus: ProcessingStatus) =>
    saveAndPatch(inspection.id, { processingStatus }, 'Failed to update processing status:');

  const saveSummary = (inspection: InspectionPlan, resultsSummary: InspectionResultsSummary) =>
    saveAndPatch(inspection.id, { resultsSummary, processingStatus: 'reviewed' }, 'Failed to save mission summary:');

  const createFromAlert = async (alert: AlertItem) => {
    const user = auth.currentUser;
    if (!user) return;

    const plan = {
      groveId: alert.groveId,
      groveName: alert.groveName,
      status: 'planned' as const,
      triggerAlertId: alert.id,
      notes: `Auto-generated from ${alert.severity} alert: ${alert.message}`,
      processingStatus: 'not_uploaded' as const,
      artifacts: [],
      resultsSummary: null,
    };
    try {
      const docRef = await addDoc(collection(db, 'uav_inspections'), {
        ...plan,
        userId: user.uid,
        plannedDate: serverTimestamp(),
        createdAt: serverTimestamp(),
        results: null,
      });
      setInspections((prev) => [{ ...plan, id: docRef.id, plannedDate: new Date().toLocaleDateString() }, ...prev]);
    } catch (err) {
      console.error('Failed to create inspection:', err);
    }
  };

  /** Une mission déjà relue le reste à l'écran après l'ajout de fichiers. */
  const registerFiles = async (inspection: InspectionPlan, files: File[]) => {
    const added = filesToArtifacts(files);
    await save(inspection.id, { artifacts: arrayUnion(...added), processingStatus: 'uploaded' });
    patch(inspection.id, (item) => ({
      processingStatus: item.processingStatus === 'reviewed' ? 'reviewed' : 'uploaded',
      artifacts: [...item.artifacts, ...added],
    }));
  };

  return { inspections, alerts, loading, busyId, patch, setStatus, setProcessing, saveSummary, createFromAlert, registerFiles };
}

export type InspectionStore = ReturnType<typeof useInspections>;
