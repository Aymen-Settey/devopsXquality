import React, { useState, useCallback } from 'react';
import { Polygon, useMapEvents, CircleMarker } from 'react-leaflet';
import type { LatLngTuple } from 'leaflet';

interface DrawPolygonProps {
  active: boolean;
  onComplete: (vertices: LatLngTuple[]) => void;
}

export const DrawPolygon: React.FC<DrawPolygonProps> = ({ active, onComplete }) => {
  const [vertices, setVertices] = useState<LatLngTuple[]>([]);

  useMapEvents({
    click(e) {
      if (!active) return;
      const newVertex: LatLngTuple = [e.latlng.lat, e.latlng.lng];
      setVertices((prev) => [...prev, newVertex]);
    },
    dblclick(e) {
      if (!active || vertices.length < 3) return;
      e.originalEvent.preventDefault();
      e.originalEvent.stopPropagation();
      onComplete(vertices);
      setVertices([]);
    },
  });

  if (!active || vertices.length === 0) return null;

  return (
    <>
      {vertices.map((v, i) => (
        <CircleMarker
          key={i}
          center={v}
          radius={5}
          pathOptions={{ color: '#4d8558', fillColor: '#4d8558', fillOpacity: 1 }}
        />
      ))}
      {vertices.length >= 2 && (
        <Polygon
          positions={vertices}
          pathOptions={{ color: '#4d8558', fillColor: '#4d8558', fillOpacity: 0.2, dashArray: '8 4' }}
        />
      )}
    </>
  );
};
