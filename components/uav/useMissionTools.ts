import { useEffect, useRef, useState } from 'react';
import { auth } from '../../firebaseConfig';
import { analyzeUavInspection, generateUavFlightPlan, uploadUavOrthomosaic, type UavAnalysisSummary } from '../../services/apiService';
import { DEFAULT_FLIGHT, flightOptions, parseSummary, summaryToForm, type InspectionPlan } from '../../utils/uav';
import type { InspectionStore } from './useInspections';

// Ces états sont gardés par la page : une saisie ou une erreur reste là quand on ferme puis rouvre une mission.

/** Opération lancée sur une inspection : laquelle est en cours, et la dernière erreur. */
function useOperation(errorLabel: string) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (inspectionId: string, operation: () => Promise<void>) => {
    setBusyId(inspectionId);
    setError(null);
    try {
      await operation();
    } catch (err: any) {
      console.error(`${errorLabel}:`, err);
      setError(err?.message || errorLabel);
    } finally {
      setBusyId(null);
    }
  };
  return { busyId, error, setError, run };
}

/** Fichiers choisis dans un champ, à vider après l'envoi. */
function useFileInput() {
  const [files, setFiles] = useState<File[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reset = () => {
    setFiles([]);
    if (inputRef.current) inputRef.current.value = '';
  };
  return { files, setFiles, inputRef, reset };
}

/** Champs du résumé, remplis avec celui de l'inspection choisie. */
export function useSummaryForm(selected: InspectionPlan | null, { saveSummary }: InspectionStore) {
  const [form, setForm] = useState(() => summaryToForm(null));
  useEffect(() => setForm(summaryToForm(selected?.resultsSummary)), [selected]);

  const submit = async (inspection: InspectionPlan) => {
    const summary = parseSummary(form);
    if (summary) await saveSummary(inspection, summary);
  };
  return { form, setForm, submit };
}

export function useFlightPlan({ patch }: InspectionStore) {
  const [form, setForm] = useState(DEFAULT_FLIGHT);
  const { busyId, error, run } = useOperation('Failed to generate flight plan');

  const generate = (inspection: InspectionPlan) => run(inspection.id, async () => {
    const { plan } = await generateUavFlightPlan(inspection.groveId, inspection.id, flightOptions(form));
    patch(inspection.id, () => ({ flightPlan: plan }));
  });
  return { form, setForm, busyId, error, generate };
}

export function useOrthomosaic({ patch }: InspectionStore) {
  const { files, setFiles, inputRef, reset } = useFileInput();
  const { busyId, error, setError, run } = useOperation('Failed to upload orthomosaic');
  const file = files[0] ?? null;

  const upload = async (inspection: InspectionPlan) => {
    const user = auth.currentUser;
    if (!user || !file) {
      setError('Select a GeoTIFF file first.');
      return;
    }
    await run(inspection.id, async () => {
      const { artifact } = await uploadUavOrthomosaic(inspection.id, file, user.uid);
      const { id, fileName, mimeType, size, uploadedAt, url } = artifact;
      patch(inspection.id, (item) => ({
        processingStatus: 'uploaded',
        artifacts: [...item.artifacts, { id, fileName, mimeType, size, uploadedAt, url, source: 'auto', status: 'uploaded' }],
      }));
      reset();
    });
  };
  return { file, setFiles, inputRef, busyId, error, upload };
}

export function useTreeAnalysis({ patch }: InspectionStore) {
  const [result, setResult] = useState<UavAnalysisSummary | null>(null);
  const { busyId, error, run } = useOperation('Failed to analyze inspection');

  const analyze = async (inspection: InspectionPlan) => {
    const user = auth.currentUser;
    if (!user) return;
    setResult(null);
    await run(inspection.id, async () => {
      const { summary } = await analyzeUavInspection(inspection.id, user.uid);
      const { treesAnalyzed, anomalyTrees, healthyTrees, avgConfidence, generatedAt } = summary;
      setResult(summary);
      patch(inspection.id, () => ({
        processingStatus: 'reviewed',
        resultsSummary: { treesAnalyzed, anomalyTrees, healthyTrees, avgConfidence, generatedAt },
      }));
    });
  };
  return { result, busyId, error, analyze };
}

export function useArtifactUpload({ registerFiles }: InspectionStore) {
  const { files, setFiles, inputRef, reset } = useFileInput();
  const [busy, setBusy] = useState(false);

  const register = async (inspection: InspectionPlan) => {
    setBusy(true);
    try {
      await registerFiles(inspection, files);
      reset();
    } catch (err) {
      console.error('Failed to register UAV artifacts:', err);
    } finally {
      setBusy(false);
    }
  };
  return { files, setFiles, inputRef, busy, register };
}
