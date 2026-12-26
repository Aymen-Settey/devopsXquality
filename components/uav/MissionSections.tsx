import React from 'react';
import { Route, Sparkles } from 'lucide-react';
import type { FlightPlan, UavAnalysisSummary } from '../../services/apiService';
import type { BadgeStyle, FlightForm, InspectionPlan, InspectionResultsSummary, SummaryForm } from '../../utils/uav';
import { ActionButton, ErrorText, NumberFields, SectionTitle, Stat, type FieldSpec } from './fields';
import type { useFlightPlan, useSummaryForm, useTreeAnalysis } from './useMissionTools';

const DARK = 'text-slate-800 dark:text-slate-100';
const RED = 'text-red-600 dark:text-red-400';
const GREEN = 'text-green-600 dark:text-green-400';

interface StatusSectionProps<S extends string> {
  title: string;
  config: Record<S, BadgeStyle>;
  current: S;
  busy: boolean;
  onChange: (status: S) => void;
}

/** État actuel et boutons pour en changer (étape de la mission ou traitement des images). */
export function StatusSection<S extends string>({ title, config, current, busy, onChange }: StatusSectionProps<S>) {
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{title}</p>
        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${config[current].text} ${config[current].bg}`}>
          {config[current].label}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(Object.keys(config) as S[]).map((status) => (
          <button
            key={status}
            onClick={() => onChange(status)}
            disabled={busy || current === status}
            className={`px-2 py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
              current === status
                ? 'border-olive-500 bg-olive-50 dark:bg-olive-900/20 text-olive-700 dark:text-olive-400'
                : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
            } disabled:opacity-40`}
          >
            {config[status].label}
          </button>
        ))}
      </div>
    </section>
  );
}

const SUMMARY_FIELDS: FieldSpec<keyof SummaryForm>[] = [
  { name: 'treesAnalyzed', label: 'Trees analyzed', min: 0 },
  { name: 'anomalyTrees', label: 'Anomaly trees', min: 0 },
  { name: 'healthyTrees', label: 'Healthy trees', min: 0 },
  { name: 'avgConfidence', label: 'Avg confidence (%)', min: 0, max: 100, step: '0.1' },
];

function SummaryStats({ summary }: { summary: InspectionResultsSummary }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Stat label="Trees" className={`text-sm font-bold ${DARK}`}>{summary.treesAnalyzed}</Stat>
      <Stat label="Anomalies" className={`text-sm font-bold ${RED}`}>{summary.anomalyTrees}</Stat>
      <Stat label="Healthy" className={`text-sm font-bold ${GREEN}`}>{summary.healthyTrees}</Stat>
      <Stat label="Confidence" className={`text-sm font-bold ${DARK}`}>
        {summary.avgConfidence != null ? `${summary.avgConfidence.toFixed(1)}%` : 'N/A'}
      </Stat>
    </div>
  );
}

interface ResultsSectionProps { inspection: InspectionPlan; summary: ReturnType<typeof useSummaryForm>; busy: boolean }

export function ResultsSection({ inspection, summary, busy }: ResultsSectionProps) {
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">Results</p>
      {inspection.resultsSummary && <SummaryStats summary={inspection.resultsSummary} />}
      <NumberFields fields={SUMMARY_FIELDS} form={summary.form} onChange={summary.setForm} />
      <button
        onClick={() => void summary.submit(inspection)}
        disabled={busy}
        className="w-full py-1.5 rounded-md bg-olive-600 hover:bg-olive-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
      >
        Save Summary
      </button>
    </section>
  );
}

const FLIGHT_FIELDS: FieldSpec<keyof FlightForm>[] = [
  { name: 'altitude', label: 'Altitude (m)', min: 10, max: 400 },
  { name: 'gsd', label: 'GSD (cm/px)', min: 1, max: 20, step: '0.5' },
  { name: 'sideOverlap', label: 'Side overlap %', min: 0, max: 95 },
  { name: 'frontOverlap', label: 'Front overlap %', min: 0, max: 95 },
];

function FlightStats({ plan }: { plan: FlightPlan }) {
  const bold = `font-bold ${DARK}`;
  return (
    <div className="grid grid-cols-2 gap-2 text-[11px]">
      <Stat label="Area" className={bold}>{plan.areaHa.toFixed(2)} ha</Stat>
      <Stat label="Path length" className={bold}>{(plan.totalLengthM / 1000).toFixed(2)} km</Stat>
      <Stat label="Est. duration" className={bold}>{plan.estimatedDurationMin.toFixed(1)} min</Stat>
      <Stat label="Line spacing" className={bold}>{plan.swathSpacingM.toFixed(1)} m</Stat>
    </div>
  );
}

export function FlightPlanSection({ inspection, flight }: { inspection: InspectionPlan; flight: ReturnType<typeof useFlightPlan> }) {
  const plan = inspection.flightPlan;
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <SectionTitle icon={Route}>Flight Plan</SectionTitle>
        {plan && (
          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-olive-50 dark:bg-olive-900/20 text-olive-700 dark:text-olive-400">
            {plan.waypointCount} pts
          </span>
        )}
      </div>
      <NumberFields fields={FLIGHT_FIELDS} form={flight.form} onChange={flight.setForm} />
      {plan && <FlightStats plan={plan} />}
      <ErrorText message={flight.error} />
      <ActionButton
        icon={Route}
        label={plan ? 'Regenerate Flight Plan' : 'Generate Flight Plan'}
        busy={flight.busyId === inspection.id}
        disabled={!inspection.groveId}
        onClick={() => void flight.generate(inspection)}
      />
    </section>
  );
}

function AnalysisStats({ result }: { result: UavAnalysisSummary }) {
  return (
    <div className="grid grid-cols-2 gap-2 text-[11px]">
      <Stat label="Trees detected" className={`font-bold ${DARK}`}>{result.treesAnalyzed}</Stat>
      <Stat label="Healthy" className={`font-bold ${GREEN}`}>{result.healthyTrees}</Stat>
      <Stat label="Anomalies" className={`font-bold ${RED}`}>{result.anomalyTrees}</Stat>
      <Stat label="Pipeline" className={`font-bold ${DARK} text-[10px] uppercase`}>{result.pipeline ?? '—'}</Stat>
    </div>
  );
}

export function TreeAnalysisSection({ inspection, analysis }: { inspection: InspectionPlan; analysis: ReturnType<typeof useTreeAnalysis> }) {
  const notUploaded = inspection.processingStatus === 'not_uploaded';
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
      <SectionTitle icon={Sparkles}>Tree Analysis</SectionTitle>
      <p className="text-[10px] text-slate-500 dark:text-slate-400">
        Segments individual tree crowns with DeepForest and scores each crown using
        NDVI (multispectral) or the leaf-disease classifier (RGB).
      </p>
      <ErrorText message={analysis.error} />
      {analysis.result && <AnalysisStats result={analysis.result} />}
      <ActionButton
        icon={Sparkles}
        label="Run Tree Analysis"
        busy={analysis.busyId === inspection.id}
        disabled={notUploaded}
        onClick={() => void analysis.analyze(inspection)}
      />
      {notUploaded && <p className="text-[10px] text-slate-400">Upload an orthomosaic first.</p>}
    </section>
  );
}
