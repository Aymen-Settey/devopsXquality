import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firestoreDb';
import { MapContainer, TileLayer, Marker, Polygon } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ChevronRight, MapPin, Calendar, CheckCircle2, AlertCircle,
  FileDown, Sprout, ArrowLeft, Loader2,
} from 'lucide-react';
import { getCoordinateRing, geoJsonToLatLng } from '../utils/geo';
import { exportAnalysisReport } from '../utils/exportPdf';

interface ScanData {
  diseaseName: string;
  confidence: number;
  severity: 'Low' | 'Medium' | 'High' | 'None';
  description: string;
  recommendations?: string[];
  imageUrl?: string;
  timestamp?: any;
  groveId?: string;
  location?: { lat: number; lng: number };
  userId?: string;
}

interface GroveData {
  id: string;
  name: string;
  geometry?: any;
}

function createDiseaseIcon(diseaseName: string) {
  const isHealthy = diseaseName === 'Healthy';
  const color = isHealthy ? '#4d8558' : '#ef4444';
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
        ${isHealthy
          ? '<path d="M20 6L9 17l-5-5"/>'
          : '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'}
      </svg>
    </div>`,
  });
}

export const ScanDetail: React.FC = () => {
  const { scanId } = useParams<{ scanId: string }>();
  const [scan, setScan] = useState<ScanData | null>(null);
  const [grove, setGrove] = useState<GroveData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchScan = async () => {
      if (!scanId) return;

      try {
        const scanRef = doc(db, 'analysis_history', scanId);
        const scanSnap = await getDoc(scanRef);

        if (!scanSnap.exists()) {
          setLoading(false);
          return;
        }

        const data = scanSnap.data() as ScanData;
        setScan(data);

        // If scan has a groveId, fetch the grove document
        if (data.groveId) {
          try {
            const groveRef = doc(db, 'groves', data.groveId);
            const groveSnap = await getDoc(groveRef);
            if (groveSnap.exists()) {
              setGrove({ id: groveSnap.id, ...groveSnap.data() } as GroveData);
            }
          } catch (err) {
            console.error('Error fetching grove:', err);
          }
        }
      } catch (error) {
        console.error('Error fetching scan:', error);
      } finally {
        setLoading(false);
      }
    };

    void fetchScan();
  }, [scanId]);

  const formatTimestamp = (ts: any): string => {
    if (!ts) return 'Unknown';
    const date = ts.toDate ? ts.toDate() : new Date(ts);
    if (isNaN(date.getTime())) return 'Unknown';
    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'long',
      timeStyle: 'short',
    }).format(date);
  };

  const handleExportPdf = () => {
    if (!scan) return;
    exportAnalysisReport(
      {
        diseaseName: scan.diseaseName,
        confidence: scan.confidence,
        severity: scan.severity,
        description: scan.description,
      },
      scan.imageUrl,
      scan.location,
    );
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-olive-600" />
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="p-4 md:p-8 max-w-7xl mx-auto">
        <div className="text-center py-16">
          <div className="inline-flex p-4 rounded-full bg-slate-100 dark:bg-slate-900/50 mb-4">
            <AlertCircle className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Scan not found</h3>
          <p className="text-slate-500 dark:text-slate-400 mt-2">
            The scan record could not be found or may have been deleted.
          </p>
          <Link
            to="/history"
            className="inline-flex items-center gap-2 mt-4 text-olive-600 hover:text-olive-700 font-medium text-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to History
          </Link>
        </div>
      </div>
    );
  }

  const isHealthy = scan.diseaseName.toLowerCase() === 'healthy';
  const confidence = (scan.confidence * 100).toFixed(1);
  const lat = scan.location?.lat;
  const lng = scan.location?.lng;
  const hasLocation = lat !== undefined && lng !== undefined;

  // Build grove polygon positions
  let grovePositions: [number, number][] | null = null;
  if (grove?.geometry) {
    try {
      const ring = getCoordinateRing(grove.geometry);
      grovePositions = geoJsonToLatLng(ring) as [number, number][];
    } catch {
      grovePositions = null;
    }
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto">
      {/* Breadcrumbs */}
      <nav className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 mb-6">
        <Link to="/" className="hover:text-olive-600 transition-colors">Dashboard</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <Link to="/history" className="hover:text-olive-600 transition-colors">History</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-slate-800 dark:text-white font-medium">{scan.diseaseName}</span>
      </nav>

      {/* Two column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Scan data */}
        <div className="space-y-4">
          {/* Image */}
          {scan.imageUrl && !scan.imageUrl.includes('placehold') && (
            <img
              src={scan.imageUrl}
              alt={scan.diseaseName}
              className="w-full h-64 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
            />
          )}

          {/* Status card */}
          <div className={`p-4 rounded-xl border ${
            isHealthy
              ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
              : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
          }`}>
            <div className="flex items-center gap-3">
              {isHealthy
                ? <CheckCircle2 className="w-8 h-8 text-green-600 dark:text-green-400 flex-shrink-0" />
                : <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400 flex-shrink-0" />
              }
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{scan.diseaseName}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Confidence: {confidence}% | Severity: {scan.severity}
                </p>
              </div>
            </div>
          </div>

          {/* Observation */}
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">Observation</h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{scan.description}</p>
          </div>

          {/* Metadata */}
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-3">Details</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1.5 mb-1">
                  <Calendar className="w-3.5 h-3.5" /> Date
                </span>
                <p className="text-slate-800 dark:text-slate-200 font-medium">{formatTimestamp(scan.timestamp)}</p>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1.5 mb-1">
                  <Sprout className="w-3.5 h-3.5" /> Grove
                </span>
                <p className="text-slate-800 dark:text-slate-200 font-medium">{grove?.name || 'Not linked'}</p>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1.5 mb-1">
                  <MapPin className="w-3.5 h-3.5" /> Location
                </span>
                <p className="text-slate-800 dark:text-slate-200 font-medium">
                  {hasLocation ? `${lat!.toFixed(5)}, ${lng!.toFixed(5)}` : 'No GPS'}
                </p>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 mb-1 block">Scan ID</span>
                <p className="text-slate-800 dark:text-slate-200 font-mono text-xs truncate" title={scanId}>{scanId}</p>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 flex-wrap">
            <button
              onClick={handleExportPdf}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-olive-600 hover:bg-olive-700 text-white rounded-lg text-sm font-medium transition-colors"
            >
              <FileDown className="w-4 h-4" />
              Export PDF
            </button>
            {scan.groveId && (
              <Link
                to={`/treatments?scanId=${scanId}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-olive-600 hover:bg-olive-700 text-white rounded-lg text-sm font-medium transition-colors"
              >
                <Sprout className="w-4 h-4" />
                View Treatment Plan
              </Link>
            )}
            <Link
              to="/history"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg text-sm font-medium transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to History
            </Link>
          </div>
        </div>

        {/* Right: Map */}
        <div
          className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden"
          style={{ height: 500 }}
        >
          {hasLocation ? (
            <MapContainer
              center={[lat!, lng!]}
              zoom={16}
              className="w-full h-full"
              scrollWheelZoom={true}
            >
              <TileLayer
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                attribution="&copy; Esri"
              />
              <TileLayer
                url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                attribution="&copy; Esri"
              />
              <Marker
                position={[lat!, lng!]}
                icon={createDiseaseIcon(scan.diseaseName)}
              />
              {grovePositions && (
                <Polygon
                  positions={grovePositions}
                  pathOptions={{
                    color: '#4d8558',
                    weight: 2,
                    dashArray: '6 4',
                    fillColor: '#4d8558',
                    fillOpacity: 0.1,
                  }}
                />
              )}
            </MapContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 gap-3">
              <MapPin className="w-10 h-10" />
              <p className="text-sm font-medium">No location data for this scan</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
