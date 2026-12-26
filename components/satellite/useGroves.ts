import { useEffect, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, getDocs, orderBy, query, serverTimestamp, where } from 'firebase/firestore';
import type { LatLngTuple } from 'leaflet';
import { auth } from '../../firebaseConfig';
import { db } from '../../firestoreDb';
import { fetchTreatmentPlans } from '../../services/apiService';
import type { GroveParcel, TreatmentPlan } from '../../types';
import { computeAreaHectares, latLngToGeoJson } from '../../utils/geo';
import type { AnalysisItem } from '../../utils/satellite';

/** Parcelles, analyses et plans de traitement de l'utilisateur connecté. */
export function useGroves() {
  const [groves, setGroves] = useState<GroveParcel[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisItem[]>([]);
  const [treatmentPlans, setTreatmentPlans] = useState<TreatmentPlan[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch groves and analyses in parallel, don't block the map
  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    // Fetch groves first (fast, small collection)
    const grovesQuery = query(
      collection(db, 'groves'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    getDocs(grovesQuery)
      .then((snap) => {
        setGroves(snap.docs.map((d) => ({ id: d.id, ...d.data() } as GroveParcel)));
        setLoading(false);
      })
      .catch((err) => { console.error('Groves fetch error:', err); setLoading(false); });

    // Fetch analyses in background (don't block map render)
    const analysesQuery = query(
      collection(db, 'analysis_history'),
      where('userId', '==', user.uid),
      orderBy('timestamp', 'desc')
    );
    getDocs(analysesQuery)
      .then((snap) => {
        setAnalyses(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as AnalysisItem))
            .filter((a) => a.location?.lat && a.location?.lng)
        );
      })
      .catch((err) => console.error('Analyses fetch error:', err));

    // Fetch treatment plans for marker coloring & archive filtering
    fetchTreatmentPlans(user.uid)
      .then((data) => setTreatmentPlans(data.plans ?? data ?? []))
      .catch((err) => console.error('Treatment plans fetch error:', err));
  }, []);

  /** Enregistre une parcelle dessinée. Renvoie false si rien n'a été enregistré. */
  const saveGrove = async (name: string, vertices: LatLngTuple[]): Promise<boolean> => {
    const user = auth.currentUser;
    if (!user) return false;

    const geoCoords = latLngToGeoJson(vertices);
    const groveData = {
      userId: user.uid,
      name,
      geometry: {
        type: 'Polygon' as const,
        // Store as {lng, lat} objects — Firestore rejects nested arrays
        coordinates: geoCoords.map(([lng, lat]) => ({ lng, lat })),
      },
      areaHectares: Math.round(computeAreaHectares(geoCoords) * 10) / 10,
      createdAt: serverTimestamp(),
    };

    try {
      const docRef = await addDoc(collection(db, 'groves'), groveData);
      setGroves((prev) => [{ id: docRef.id, ...groveData } as GroveParcel, ...prev]);
      return true;
    } catch (err) {
      console.error('Failed to save grove:', err);
      return false;
    }
  };

  /** Renvoie false si la suppression a échoué. */
  const deleteGrove = async (groveId: string): Promise<boolean> => {
    try {
      await deleteDoc(doc(db, 'groves', groveId));
      setGroves((prev) => prev.filter((g) => g.id !== groveId));
      return true;
    } catch (err) {
      console.error('Failed to delete grove:', err);
      return false;
    }
  };

  const updateGrove = (groveId: string, updates: Partial<GroveParcel>) => {
    setGroves((prev) => prev.map((g) => (g.id === groveId ? { ...g, ...updates } : g)));
  };

  return { groves, analyses, treatmentPlans, loading, saveGrove, deleteGrove, updateGrove };
}
