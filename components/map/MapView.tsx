import React, { useEffect } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLngTuple } from 'leaflet';

interface MapViewProps {
  center?: LatLngTuple;
  zoom?: number;
  children?: React.ReactNode;
  fitBounds?: LatLngTuple[];
}

function FitBounds({ bounds }: { bounds: LatLngTuple[] }) {
  const map = useMap();
  useEffect(() => {
    if (bounds.length >= 2) {
      const leafletBounds = L.latLngBounds(bounds);
      map.fitBounds(leafletBounds, { padding: [40, 40], maxZoom: 14 });
    }
  }, [bounds.length]);
  return null;
}

const DEFAULT_CENTER: LatLngTuple = [34.8, 9.5]; // Tunisia
const DEFAULT_ZOOM = 7;

export const MapView: React.FC<MapViewProps> = ({
  center = DEFAULT_CENTER,
  zoom = DEFAULT_ZOOM,
  children,
  fitBounds,
}) => {
  return (
    <MapContainer
      center={center}
      zoom={zoom}
      className="w-full h-full rounded-2xl z-0"
      scrollWheelZoom={true}
    >
      <TileLayer
        attribution='&copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        maxZoom={19}
      />
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
        maxZoom={19}
      />
      {fitBounds && fitBounds.length >= 2 && <FitBounds bounds={fitBounds} />}
      {children}
    </MapContainer>
  );
};
