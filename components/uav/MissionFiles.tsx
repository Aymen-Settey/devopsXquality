import React from 'react';
import { FileText, ImagePlus, MapPin, Upload } from 'lucide-react';
import { formatBytes, PROCESSING_CONFIG, type InspectionArtifact, type InspectionPlan } from '../../utils/uav';
import { CrownOverlay } from '../map/CrownOverlay';
import { MapView } from '../map/MapView';
import { ActionButton, ErrorText, FileInput, SectionTitle } from './fields';
import type { useArtifactUpload, useOrthomosaic } from './useMissionTools';

export function OrthomosaicSection({ inspection, ortho }: { inspection: InspectionPlan; ortho: ReturnType<typeof useOrthomosaic> }) {
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
      <SectionTitle icon={ImagePlus}>Orthomosaic</SectionTitle>
      <FileInput
        ref={ortho.inputRef}
        accept=".tif,.tiff,image/tiff"
        onChange={(e) => ortho.setFiles(Array.from(e.target.files ?? []))}
      />
      {ortho.file && (
        <p className="text-[10px] text-slate-500">
          {ortho.file.name} — {formatBytes(ortho.file.size)}
        </p>
      )}
      <ErrorText message={ortho.error} />
      <ActionButton
        icon={Upload}
        label="Upload GeoTIFF"
        busy={ortho.busyId === inspection.id}
        disabled={!ortho.file}
        onClick={() => void ortho.upload(inspection)}
      />
      <p className="text-[10px] text-slate-400">
        Accepts GeoTIFF up to 500 MB. RGB orthomosaics ≤ 20 cm GSD; multispectral (4+ bands)
        unlocks NDVI-based per-tree scoring.
      </p>
    </section>
  );
}

export function CrownMap({ inspectionId, userId }: { inspectionId: string; userId: string }) {
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
      <SectionTitle icon={MapPin}>Tree Crowns Map</SectionTitle>
      <div className="h-64 w-full rounded-md overflow-hidden border border-slate-200 dark:border-slate-700">
        <MapView zoom={17}>
          <CrownOverlay
            inspectionId={inspectionId}
            userId={userId}
          />
        </MapView>
      </div>
      <div className="flex flex-wrap gap-2 text-[10px]">
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-green-600 inline-block" /> Healthy
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-yellow-500 inline-block" /> Watch
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block" /> Anomaly
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 inline-block" /> Unknown
        </span>
      </div>
    </section>
  );
}

export function ArtifactList({ artifacts }: { artifacts: InspectionArtifact[] }) {
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2">
        Artifacts ({artifacts.length})
      </p>
      {artifacts.length === 0 ? (
        <p className="text-[11px] text-slate-400">No artifacts registered yet.</p>
      ) : (
        <ul className="space-y-1.5 max-h-40 overflow-y-auto">
          {artifacts.map((artifact) => (
            <li key={artifact.id} className="text-xs rounded-md border border-slate-200 dark:border-slate-700 p-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-700 dark:text-slate-200 truncate text-[11px]">{artifact.fileName}</p>
                  <p className="text-[10px] text-slate-400">{formatBytes(artifact.size)}</p>
                </div>
                <span className={`text-[9px] px-1 py-0.5 rounded font-semibold uppercase ${PROCESSING_CONFIG[artifact.status].text} ${PROCESSING_CONFIG[artifact.status].bg}`}>
                  {artifact.status}
                </span>
              </div>
              {artifact.url && (
                <a href={artifact.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10px] text-olive-600 dark:text-olive-400 hover:underline">
                  <FileText className="w-3 h-3" /> Open
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function UploadSection({ inspection, upload }: { inspection: InspectionPlan; upload: ReturnType<typeof useArtifactUpload> }) {
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
      <SectionTitle icon={Upload}>Upload Files</SectionTitle>
      <FileInput
        ref={upload.inputRef}
        multiple
        onChange={(event) => upload.setFiles(event.target.files ? Array.from(event.target.files) : [])}
      />
      {upload.files.length > 0 && (
        <ul className="space-y-0.5 max-h-20 overflow-y-auto">
          {upload.files.map((file) => (
            <li key={`${file.name}-${file.size}`} className="text-[10px] text-slate-500 flex justify-between gap-2">
              <span className="truncate">{file.name}</span>
              <span className="text-slate-400 flex-shrink-0">{formatBytes(file.size)}</span>
            </li>
          ))}
        </ul>
      )}
      <ActionButton
        icon={Upload}
        label="Register Artifacts"
        busy={upload.busy}
        disabled={upload.files.length === 0}
        onClick={() => void upload.register(inspection)}
      />
    </section>
  );
}
