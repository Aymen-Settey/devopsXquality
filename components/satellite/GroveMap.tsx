import React, { useEffect, useMemo, useRef } from 'react';
import { MapPin, Trees } from 'lucide-react';
import L from 'leaflet';
import { ImageOverlay, useMap } from 'react-leaflet';
import type { GroveParcel, TreatmentPlan } from '../../types';
import { geoJsonToLatLng, getCoordinateRing } from '../../utils/geo';
import { computeMarkerStates, type AnalysisItem } from '../../utils/satellite';
import { AnalysisMarker } from '../map/AnalysisMarker';
import { DrawPolygon } from '../map/DrawPolygon';
import { GrovePolygon } from '../map/GrovePolygon';
import { MapView } from '../map/MapView';
import { SearchLocation } from '../map/SearchLocation';
import type { GroveDrawing } from './useGroveDrawing';
import type { SatelliteData } from './useSatelliteData';

function FlyToGrove({ groveId, groves }: { groveId: string | null; groves: GroveParcel[] }) {
  const map = useMap();
  const lastGroveRef = useRef<string | null>(null);
  useEffect(() => {
    if (!groveId || groveId === lastGroveRef.current) return;
    lastGroveRef.current = groveId;
    const grove = groves.find((g) => g.id === groveId);
    if (!grove) return;
    const ring = getCoordinateRing(grove.geometry);
    const latLngs = geoJsonToLatLng(ring);
    if (latLngs.length >= 2) {
      const bounds = L.latLngBounds(latLngs).pad(0.5);
      map.fitBounds(bounds, { maxZoom: 17, animate: false });
    }
  }, [groveId]);
  return null;
}

function AnalysisMarkers({ analyses, treatmentPlans }: { analyses: AnalysisItem[]; treatmentPlans: TreatmentPlan[] }) {
  const states = useMemo(() => computeMarkerStates(treatmentPlans, analyses), [treatmentPlans, analyses]);
  return (
    <>
      {analyses
        .filter((a) => states.get(a.id)?.visible ?? true)
        .map((a) => (
          <AnalysisMarker
            key={a.id}
            position={[a.location!.lat, a.location!.lng]}
            diseaseName={a.diseaseName}
            confidence={a.confidence}
            imageUrl={a.imageUrl}
            timestamp={a.timestamp?.toDate?.()?.toLocaleDateString()}
            scanId={a.id}
            treatmentStatus={states.get(a.id)?.status ?? 'none'}
          />
        ))}
    </>
  );
}

export function GroveMap({ groves, analyses, treatmentPlans, selectedId, onSelect, drawing, overlay }: {
  groves: GroveParcel[];
  analyses: AnalysisItem[];
  treatmentPlans: TreatmentPlan[];
  selectedId: string | null;
  onSelect: (groveId: string) => void;
  drawing: GroveDrawing;
  overlay: SatelliteData['overlay'];
}) {
  const allPoints = groves.flatMap((g) => geoJsonToLatLng(getCoordinateRing(g.geometry)));
  return (
    <MapView fitBounds={groves.length > 0 ? allPoints : undefined}>
      <SearchLocation />
      <FlyToGrove groveId={selectedId} groves={groves} />
      <DrawPolygon active={drawing.drawing} onComplete={drawing.complete} />
      {groves.map((grove) => (
        <GrovePolygon key={grove.id} grove={grove} selected={selectedId === grove.id} onClick={onSelect} />
      ))}
      <AnalysisMarkers analyses={analyses} treatmentPlans={treatmentPlans} />
      {overlay && <ImageOverlay url={overlay.url} bounds={overlay.bounds} opacity={0.7} />}
    </MapView>
  );
}

export function GroveSummary({ groves }: { groves: GroveParcel[] }) {
  return (
    <div className="absolute top-4 right-4 z-[1000] bg-white/90 dark:bg-slate-800/90 backdrop-blur rounded-xl p-3 shadow-lg border border-white/20 dark:border-slate-700">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Trees className="w-4 h-4 text-olive-600 dark:text-olive-400" />
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-bold">Groves</p>
            <p className="text-sm font-semibold text-slate-800 dark:text-white">{groves.length} registered</p>
          </div>
        </div>
        <div className="h-px bg-slate-200 dark:bg-slate-700"></div>
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-olive-600 dark:text-olive-400" />
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-bold">Total Area</p>
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              {groves.reduce((sum, g) => sum + g.areaHectares, 0).toFixed(1)} ha
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
