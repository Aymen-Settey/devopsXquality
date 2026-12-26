import React, { useMemo, useState } from 'react';
import { Plane } from 'lucide-react';
import { InspectionDetails } from '../components/uav/InspectionDetails';
import { InspectionList } from '../components/uav/InspectionList';
import { SuggestedInspections } from '../components/uav/SuggestedInspections';
import { useInspections } from '../components/uav/useInspections';
import { useArtifactUpload, useFlightPlan, useOrthomosaic, useSummaryForm, useTreeAnalysis } from '../components/uav/useMissionTools';

export const UAVInspections: React.FC = () => {
  const store = useInspections();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(
    () => store.inspections.find((item) => item.id === selectedId) ?? null,
    [store.inspections, selectedId]
  );
  const tools = {
    summary: useSummaryForm(selected, store),
    flight: useFlightPlan(store),
    ortho: useOrthomosaic(store),
    analysis: useTreeAnalysis(store),
    upload: useArtifactUpload(store),
  };

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div>
        <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white flex items-center gap-3">
          <Plane className="w-7 h-7 text-olive-600 dark:text-olive-400" />
          UAV Inspections
        </h2>
        <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-1">
          Plan and manage drone inspection flights for flagged groves
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SuggestedInspections alerts={store.alerts} loading={store.loading} onCreate={store.createFromAlert} />
        <InspectionList
          inspections={store.inspections}
          loading={store.loading}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        {selected && (
          <InspectionDetails inspection={selected} store={store} tools={tools} onClose={() => setSelectedId(null)} />
        )}
      </div>
    </div>
  );
};
