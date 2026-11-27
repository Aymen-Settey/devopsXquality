import { useEffect, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { fetchUavInspectionTrees, type UavTreeRecord } from '../../services/apiService';

interface CrownOverlayProps {
  inspectionId: string;
  userId: string;
  /** Called once trees are loaded so the parent can fit the map / show counts. */
  onLoaded?: (trees: UavTreeRecord[]) => void;
}

const STATUS_COLORS: Record<string, string> = {
  healthy: '#16a34a',
  watch: '#eab308',
  anomaly: '#ef4444',
  unknown: '#94a3b8',
};

/**
 * Renders per-tree crown polygons on the parent <MapContainer>.
 * Polygons are colored by health status and clickable to show a popup
 * with confidence, NDVI (if available), and disease label.
 */
export const CrownOverlay = ({ inspectionId, userId, onLoaded }: CrownOverlayProps) => {
  const map = useMap();
  const [trees, setTrees] = useState<UavTreeRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    fetchUavInspectionTrees(inspectionId, userId)
      .then((res) => {
        if (cancelled) return;
        setTrees(res.trees);
        onLoaded?.(res.trees);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load tree crowns:', err);
        setError(err?.message || 'Failed to load crowns');
      });
    return () => {
      cancelled = true;
    };
  }, [inspectionId, userId]);

  useEffect(() => {
    if (trees.length === 0) return;

    const layers: L.Polygon[] = [];
    const allLatLngs: L.LatLngExpression[] = [];

    for (const tree of trees) {
      const ring = tree.geo_polygon;
      if (!Array.isArray(ring) || ring.length < 3) continue;
      const latlngs = ring
        .map((pt) => (Array.isArray(pt) && pt.length >= 2 ? ([pt[1], pt[0]] as L.LatLngTuple) : null))
        .filter((v): v is L.LatLngTuple => v !== null);
      if (latlngs.length < 3) continue;

      const color = STATUS_COLORS[tree.status] ?? STATUS_COLORS.unknown;
      const poly = L.polygon(latlngs, {
        color,
        fillColor: color,
        fillOpacity: 0.45,
        weight: 1.2,
      });
      const ndviLine = tree.ndvi != null ? `<div>NDVI: <b>${tree.ndvi.toFixed(3)}</b></div>` : '';
      const diseaseLine = tree.diseaseLabel ? `<div>Label: <b>${tree.diseaseLabel}</b></div>` : '';
      poly.bindPopup(
        `<div style="font-size:12px;min-width:140px">
           <div style="font-weight:700;text-transform:capitalize;color:${color}">${tree.status}</div>
           <div>Confidence: <b>${(tree.confidence * 100).toFixed(0)}%</b></div>
           ${ndviLine}
           ${diseaseLine}
           <div style="color:#94a3b8;margin-top:2px">${tree.score_method}</div>
         </div>`,
      );
      poly.addTo(map);
      layers.push(poly);
      latlngs.forEach((ll) => allLatLngs.push(ll));
    }

    if (allLatLngs.length > 0) {
      try {
        map.fitBounds(L.latLngBounds(allLatLngs), { padding: [30, 30], maxZoom: 19 });
      } catch (e) {
        // ignore bounds errors
      }
    }

    return () => {
      layers.forEach((layer) => map.removeLayer(layer));
    };
  }, [trees, map]);

  if (error) {
    return null;
  }
  return null;
};
