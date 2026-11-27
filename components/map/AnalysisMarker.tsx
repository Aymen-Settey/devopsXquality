import React from 'react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';

interface AnalysisMarkerProps {
  position: [number, number];
  diseaseName: string;
  confidence: number;
  imageUrl?: string;
  timestamp?: string;
  scanId?: string;
  treatmentStatus?: 'none' | 'active' | 'completed';
}

function createDiseaseIcon(diseaseName: string, treatmentStatus?: string) {
  const isHealthy = diseaseName === 'Healthy';
  const isTreated = treatmentStatus === 'completed';
  const showGreen = isHealthy || isTreated;
  const color = showGreen ? '#4d8558' : '#ef4444';
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
    html: `<div style="
      box-sizing:border-box;
      width:28px;height:28px;border-radius:50%;
      background:${color};border:2px solid #fff;
      box-shadow:0 2px 6px rgba(0,0,0,0.3);
      display:flex;align-items:center;justify-content:center;
    ">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        ${showGreen
          ? '<path d="M20 6L9 17l-5-5"/>'
          : '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'}
      </svg>
    </div>`,
  });
}

function isRealImage(url?: string): boolean {
  if (!url) return false;
  if (url.includes('placehold')) return false;
  return true;
}

export const AnalysisMarker: React.FC<AnalysisMarkerProps> = ({
  position,
  diseaseName,
  confidence,
  imageUrl,
  timestamp,
  scanId,
  treatmentStatus,
}) => {
  const isHealthy = diseaseName === 'Healthy';
  const showGreen = isHealthy || treatmentStatus === 'completed';

  return (
    <Marker position={position} icon={createDiseaseIcon(diseaseName, treatmentStatus)}>
      <Popup maxWidth={220} minWidth={190}>
        <div style={{ width: '100%', overflow: 'hidden' }}>
          {isRealImage(imageUrl) && (
            <img
              src={imageUrl}
              alt="Leaf"
              style={{ width: '100%', height: 96, objectFit: 'cover', borderRadius: 6, marginBottom: 8, display: 'block' }}
            />
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <span style={{
              width: 10, height: 10, borderRadius: '50%',
              backgroundColor: showGreen ? '#4d8558' : '#ef4444',
              display: 'inline-block', flexShrink: 0,
            }} />
            <strong style={{ color: '#1e293b', fontSize: 13 }}>{diseaseName}</strong>
          </div>
          <p style={{ color: '#64748b', fontSize: 12, margin: 0 }}>
            {(confidence * 100).toFixed(1)}% confidence
          </p>
          {timestamp && (
            <p style={{ color: '#94a3b8', fontSize: 11, margin: '4px 0 0' }}>{timestamp}</p>
          )}

          {/* Action links */}
          <div style={{ display: 'flex', gap: 6, marginTop: 8, borderTop: '1px solid #e2e8f0', paddingTop: 8 }}>
            {scanId && (
              <a
                href={`/history/${scanId}`}
                style={{
                  flex: 1, textAlign: 'center', fontSize: 11, fontWeight: 600,
                  color: '#4d8558', textDecoration: 'none',
                  padding: '4px 0', borderRadius: 6,
                  border: '1px solid #c5dfca', background: '#f4f7f2',
                }}
              >
                View Scan
              </a>
            )}
            {!isHealthy && scanId && (
              <a
                href={`/treatments?scanId=${scanId}`}
                style={{
                  flex: 1, textAlign: 'center', fontSize: 11, fontWeight: 600,
                  color: '#ffffff', textDecoration: 'none',
                  padding: '4px 0', borderRadius: 6,
                  background: '#4d8558',
                }}
              >
                Treatments
              </a>
            )}
          </div>
        </div>
      </Popup>
    </Marker>
  );
};
