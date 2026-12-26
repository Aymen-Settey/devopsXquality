import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { GroveDetails } from '../components/satellite/GroveDetails';
import { GroveMap, GroveSummary } from '../components/satellite/GroveMap';
import { GroveSidebar } from '../components/satellite/GroveSidebar';
import { useGroveDrawing } from '../components/satellite/useGroveDrawing';
import { useGroves } from '../components/satellite/useGroves';
import { useSatelliteData } from '../components/satellite/useSatelliteData';

export const SatelliteMap: React.FC = () => {
  const { groves, analyses, treatmentPlans, loading, saveGrove, deleteGrove, updateGrove } = useGroves();
  const drawing = useGroveDrawing(saveGrove);
  const data = useSatelliteData(updateGrove);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Un second clic sur la parcelle choisie ferme son panneau.
  const selectGrove = (groveId: string) => {
    setSelectedId(groveId === selectedId ? null : groveId);
    data.clear();
  };
  const removeGrove = async (groveId: string) => {
    if (await deleteGrove(groveId)) {
      if (selectedId === groveId) setSelectedId(null);
    }
  };

  return (
    <div className="p-4 md:p-8 h-[calc(100vh-64px)] lg:h-screen flex flex-col space-y-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">
            Satellite & Grove Management
          </h2>
          <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-1">
            Register olive groves and monitor their health from satellite imagery
          </p>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex gap-4 min-h-0">
        <GroveSidebar
          drawing={drawing}
          groves={groves}
          loading={loading}
          selectedId={selectedId}
          onSelect={selectGrove}
          onDelete={(groveId) => void removeGrove(groveId)}
          showLegend={analyses.length > 0}
        />

        <div className="flex-1 rounded-2xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-700 relative">
          <GroveMap
            groves={groves}
            analyses={analyses}
            treatmentPlans={treatmentPlans}
            selectedId={selectedId}
            onSelect={selectGrove}
            drawing={drawing}
            overlay={data.overlay}
          />

          {selectedId && (
            <GroveDetails
              groveId={selectedId}
              grove={groves.find((g) => g.id === selectedId)}
              data={data}
              onClose={() => selectGrove(selectedId)}
            />
          )}

          <button
            onClick={drawing.start}
            className="lg:hidden absolute bottom-4 right-4 z-[1000] flex items-center gap-2 px-4 py-3 bg-olive-600 hover:bg-olive-700 text-white rounded-xl shadow-lg text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Grove
          </button>

          <GroveSummary groves={groves} />
        </div>
      </div>
    </div>
  );
};
