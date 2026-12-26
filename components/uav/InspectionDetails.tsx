import React from 'react';
import { Calendar, X } from 'lucide-react';
import { auth } from '../../firebaseConfig';
import { PROCESSING_CONFIG, STATUS_CONFIG, type InspectionPlan } from '../../utils/uav';
import { ArtifactList, CrownMap, OrthomosaicSection, UploadSection } from './MissionFiles';
import { FlightPlanSection, ResultsSection, StatusSection, TreeAnalysisSection } from './MissionSections';
import type { InspectionStore } from './useInspections';
import type { useArtifactUpload, useFlightPlan, useOrthomosaic, useSummaryForm, useTreeAnalysis } from './useMissionTools';

export interface MissionTools {
  summary: ReturnType<typeof useSummaryForm>;
  flight: ReturnType<typeof useFlightPlan>;
  ortho: ReturnType<typeof useOrthomosaic>;
  analysis: ReturnType<typeof useTreeAnalysis>;
  upload: ReturnType<typeof useArtifactUpload>;
}

interface InspectionDetailsProps {
  inspection: InspectionPlan;
  store: InspectionStore;
  tools: MissionTools;
  onClose: () => void;
}

const hasAnalyzedTrees = ({ processingStatus, resultsSummary }: InspectionPlan) =>
  processingStatus === 'reviewed' || (resultsSummary?.treesAnalyzed ?? 0) > 0;

export function InspectionDetails({ inspection, store, tools, onClose }: InspectionDetailsProps) {
  const busy = store.busyId === inspection.id;
  const user = auth.currentUser;
  return (
    <div className="lg:col-span-1 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden animate-in slide-in-from-right-4 fade-in duration-200">
      <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-800/95 backdrop-blur border-b border-slate-200 dark:border-slate-700 p-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">{inspection.groveName}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
            <Calendar className="w-3 h-3" />
            {inspection.plannedDate}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
        >
          <X className="w-4 h-4 text-slate-400" />
        </button>
      </div>

      <div className="p-4 space-y-4 max-h-[calc(100vh-16rem)] overflow-y-auto">
        <StatusSection
          title="Lifecycle"
          config={STATUS_CONFIG}
          current={inspection.status}
          busy={busy}
          onChange={(status) => void store.setStatus(inspection, status)}
        />
        <StatusSection
          title="Processing"
          config={PROCESSING_CONFIG}
          current={inspection.processingStatus}
          busy={busy}
          onChange={(status) => void store.setProcessing(inspection, status)}
        />
        <ResultsSection inspection={inspection} summary={tools.summary} busy={busy} />
        <FlightPlanSection inspection={inspection} flight={tools.flight} />
        <OrthomosaicSection inspection={inspection} ortho={tools.ortho} />
        <TreeAnalysisSection inspection={inspection} analysis={tools.analysis} />
        {hasAnalyzedTrees(inspection) && user && <CrownMap inspectionId={inspection.id} userId={user.uid} />}
        <ArtifactList artifacts={inspection.artifacts} />
        <UploadSection inspection={inspection} upload={tools.upload} />
        {inspection.notes && (
          <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1">Notes</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{inspection.notes}</p>
          </section>
        )}
      </div>
    </div>
  );
}
