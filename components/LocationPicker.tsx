import React, { useState, useEffect } from 'react';
import { MapPin, Trees, X, ChevronRight } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Polygon, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { auth } from '../firebaseConfig';
import { db } from '../firestoreDb';
import type { GroveParcel } from '../types';
import { getCoordinateRing, geoJsonToLatLng } from '../utils/geo';
import type { LatLngTuple } from 'leaflet';

interface LocationPickerProps {
  onLocationSelect: (location: { lat: number; lng: number; groveId?: string } | null) => void;
  selectedLocation: { lat: number; lng: number; groveId?: string } | null;
}

const treePinIcon = L.divIcon({
  className: '',
  iconSize: [32, 40],
  iconAnchor: [16, 40],
  html: `<div style="display:flex;flex-direction:column;align-items:center;">
    <svg width="32" height="40" viewBox="0 0 32 40" fill="none">
      <path d="M16 0C7.16 0 0 7.16 0 16c0 12 16 24 16 24s16-12 16-24C32 7.16 24.84 0 16 0z" fill="#4d8558"/>
      <circle cx="16" cy="14" r="6" fill="white" opacity="0.9"/>
      <circle cx="16" cy="14" r="3" fill="#4d8558"/>
    </svg>
  </div>`,
});

function ClickToPin({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  useMapEvents({ click(e) { onSelect(e.latlng.lat, e.latlng.lng); } });
  return null;
}

function FitToGrove({ bounds }: { bounds: LatLngTuple[] }) {
  const map = useMap();
  const fitted = React.useRef(false);
  useEffect(() => {
    if (bounds.length >= 2 && !fitted.current) {
      fitted.current = true;
      map.flyToBounds(L.latLngBounds(bounds).pad(0.3), { maxZoom: 17, duration: 0.8 });
    }
  }, [bounds.length]);
  return null;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({ onLocationSelect, selectedLocation }) => {
  const [groves, setGroves] = useState<GroveParcel[]>([]);
  const [selectedGrove, setSelectedGrove] = useState<GroveParcel | null>(null);
  const [pinLocation, setPinLocation] = useState<LatLngTuple | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;
    getDocs(query(collection(db, 'groves'), where('userId', '==', user.uid)))
      .then((snap) => setGroves(snap.docs.map((d) => ({ id: d.id, ...d.data() } as GroveParcel))));
  }, []);

  const handleGroveClick = (grove: GroveParcel) => {
    setSelectedGrove(grove);
    setPinLocation(null);
    onLocationSelect(null); // Reset until pin is placed
  };

  const handlePinPlace = (lat: number, lng: number) => {
    const pin: LatLngTuple = [lat, lng];
    setPinLocation(pin);
    onLocationSelect({ lat, lng, groveId: selectedGrove?.id });
  };

  const handleClear = () => {
    setSelectedGrove(null);
    setPinLocation(null);
    onLocationSelect(null);
  };

  // Compute grove polygon positions for display
  const grovePositions = selectedGrove
    ? geoJsonToLatLng(getCoordinateRing(selectedGrove.geometry))
    : [];

  // Already have a location selected — show summary
  if (selectedLocation && selectedGrove) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">Tree Location</p>
          <button onClick={handleClear} className="text-xs text-red-500 hover:underline flex items-center gap-1">
            <X className="w-3 h-3" /> Change
          </button>
        </div>
        <div className="bg-olive-50 dark:bg-olive-900/20 rounded-lg border border-olive-200 dark:border-olive-800 overflow-hidden">
          <div className="px-3 py-2 flex items-center gap-2">
            <Trees className="w-4 h-4 text-olive-600 flex-shrink-0" />
            <span className="text-sm font-medium text-olive-700 dark:text-olive-300">{selectedGrove.name}</span>
            <span className="text-xs text-olive-500">{selectedGrove.areaHectares} ha</span>
          </div>
          <div className="px-3 py-1.5 bg-olive-100/50 dark:bg-olive-900/30 flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-olive-600 flex-shrink-0" />
            <span className="text-xs font-mono text-olive-700 dark:text-olive-300">
              {selectedLocation.lat.toFixed(5)}, {selectedLocation.lng.toFixed(5)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">
        {!selectedGrove ? 'Step 1: Select Grove' : 'Step 2: Pin the Tree'}
      </p>

      {/* Step 1: Grove list */}
      {!selectedGrove && (
        <>
          {groves.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">No groves registered. Create one in the Satellite page first.</p>
          ) : (
            <div className="border border-slate-200 dark:border-slate-600 rounded-lg overflow-hidden bg-white dark:bg-slate-700 max-h-36 overflow-y-auto">
              {groves.map((g) => (
                <button
                  key={g.id}
                  onClick={() => handleGroveClick(g)}
                  className="w-full text-left px-3 py-2.5 text-sm hover:bg-olive-50 dark:hover:bg-olive-900/30 border-b border-slate-100 dark:border-slate-600 last:border-0 flex items-center justify-between transition-colors group"
                >
                  <div className="flex items-center gap-2">
                    <Trees className="w-4 h-4 text-olive-500" />
                    <span className="font-medium text-slate-700 dark:text-slate-200">{g.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-slate-400">{g.areaHectares} ha</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-olive-500 transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* Step 2: Map zoomed on grove — tap to pin tree */}
      {selectedGrove && !selectedLocation && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trees className="w-3.5 h-3.5 text-olive-500" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{selectedGrove.name}</span>
            </div>
            <button onClick={handleClear} className="text-xs text-slate-400 hover:text-red-500 transition-colors">
              Change grove
            </button>
          </div>

          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600 relative" style={{ height: 220 }}>
            <MapContainer
              center={grovePositions.length > 0 ? grovePositions[0] : [34.8, 9.5]}
              zoom={15}
              className="w-full h-full z-0"
              scrollWheelZoom={true}
            >
              <TileLayer
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
              <TileLayer
                url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />

              {/* Fly to grove bounds */}
              {grovePositions.length >= 2 && <FitToGrove bounds={grovePositions} />}

              {/* Grove polygon outline */}
              <Polygon
                positions={grovePositions}
                pathOptions={{ color: '#4d8558', fillColor: '#4d8558', fillOpacity: 0.15, weight: 3, dashArray: '6 4' }}
              />

              {/* Click to place pin */}
              <ClickToPin onSelect={handlePinPlace} />

              {/* Tree pin */}
              {pinLocation && <Marker position={pinLocation} icon={treePinIcon} />}
            </MapContainer>

            {/* Instruction overlay */}
            {!pinLocation && (
              <div className="absolute bottom-3 left-3 right-3 bg-white/90 dark:bg-slate-800/90 backdrop-blur rounded-lg px-3 py-2 text-center shadow-sm pointer-events-none">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  <MapPin className="w-3 h-3 inline mr-1 text-olive-500" />
                  Tap on the map to pin the exact tree location
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
