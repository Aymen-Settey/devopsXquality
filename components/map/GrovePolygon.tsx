import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { GroveParcel } from '../../types';
import { geoJsonToLatLng, getCoordinateRing } from '../../utils/geo';

interface GrovePolygonProps {
  grove: GroveParcel;
  selected: boolean;
  onClick: (id: string) => void;
}

const HEALTH_COLORS: Record<string, string> = {
  healthy: '#4d8558',
  watch: '#eab308',
  anomaly: '#ef4444',
  unknown: '#94a3b8',
};

/**
 * Uses Leaflet API directly (not react-leaflet <Polygon>) to avoid
 * re-render flickering. The polygon is created once and updated imperatively.
 */
export const GrovePolygon = ({ grove, selected, onClick }: GrovePolygonProps) => {
  const map = useMap();
  const polygonRef = useRef<L.Polygon | null>(null);

  const healthColor = HEALTH_COLORS[grove.healthStatus ?? 'unknown'] ?? HEALTH_COLORS.unknown;
  const color = selected ? '#3b82f6' : healthColor;

  // Create polygon once, update style on changes
  useEffect(() => {
    const ring = getCoordinateRing(grove.geometry);
    const positions = geoJsonToLatLng(ring);
    if (positions.length < 3) return;

    // Create polygon
    const polygon = L.polygon(positions, {
      color,
      fillColor: color,
      fillOpacity: selected ? 0.4 : 0.25,
      weight: selected ? 4 : 3,
      dashArray: selected ? undefined : '6 4',
    });

    polygon.on('click', () => onClick(grove.id));

    // Popup
    const statusLabel = grove.healthStatus
      ? grove.healthStatus.charAt(0).toUpperCase() + grove.healthStatus.slice(1)
      : 'No data';

    polygon.bindPopup(`
      <div style="font-size:13px">
        <p style="font-weight:700;color:#1e293b;margin:0 0 4px">${grove.name}</p>
        <p style="color:#64748b;margin:0 0 4px">${grove.areaHectares.toFixed(1)} ha</p>
        <div style="display:flex;align-items:center;gap:6px">
          <span style="width:8px;height:8px;border-radius:50%;background:${healthColor};display:inline-block"></span>
          <span style="font-size:12px;color:#475569">${statusLabel}</span>
          ${grove.lastNdvi != null ? `<span style="font-size:11px;color:#94a3b8;margin-left:4px">NDVI ${grove.lastNdvi.toFixed(3)}</span>` : ''}
        </div>
      </div>
    `, { maxWidth: 200 });

    polygon.addTo(map);
    polygonRef.current = polygon;

    return () => {
      map.removeLayer(polygon);
      polygonRef.current = null;
    };
  }, [grove.id]); // Only recreate when grove ID changes

  // Update style when selected/health changes (without recreating)
  useEffect(() => {
    if (!polygonRef.current) return;
    polygonRef.current.setStyle({
      color,
      fillColor: color,
      fillOpacity: selected ? 0.4 : 0.25,
      weight: selected ? 4 : 3,
      dashArray: selected ? undefined : '6 4',
    });
  }, [color, selected]);

  return null; // No JSX — everything is imperative Leaflet API
};
