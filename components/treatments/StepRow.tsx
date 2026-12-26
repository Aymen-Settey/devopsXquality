import React from 'react';
import { CheckCircle, X } from 'lucide-react';
import type { TreatmentStep } from '../../types';
import { dueBadge, isFarFromScan } from '../../utils/treatments';

/** Produit, notes, photo et distance d'une étape faite. */
function StepResult({ step }: { step: TreatmentStep }) {
  return (
    <>
      {(step.product || step.quantity) && (
        <div className="flex items-center gap-3 mt-1.5 text-xs">
          {step.product && (
            <span className="bg-olive-50 dark:bg-olive-900/20 text-olive-700 dark:text-olive-400 px-2 py-0.5 rounded font-medium">
              {step.product}
            </span>
          )}
          {step.quantity && (
            <span className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded font-medium">
              {step.quantity}
            </span>
          )}
        </div>
      )}
      {step.notes && (
        <p className="text-xs text-slate-400 dark:text-slate-500 italic mt-1">
          {step.notes}
        </p>
      )}
      {step.photoUrl && (
        <img
          src={step.photoUrl}
          alt="Step photo"
          className="mt-1.5 w-16 h-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
        />
      )}
      {step.distanceFromScan != null && <ScanDistance distance={step.distanceFromScan} />}
    </>
  );
}

function ScanDistance({ distance }: { distance: number }) {
  const far = isFarFromScan(distance);
  return (
    <p className={`text-xs mt-1 ${far ? 'text-orange-600 dark:text-orange-400' : 'text-green-600 dark:text-green-400'}`}>
      Applied {distance}m from scan point
      {far && ' (far from target)'}
    </p>
  );
}

function dotColor(completed: boolean, locked: boolean) {
  if (completed) return 'bg-green-500 border-green-500 text-white';
  if (locked) return 'bg-slate-100 dark:bg-slate-700 border-slate-200 dark:border-slate-600 cursor-not-allowed';
  return 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 hover:border-olive-500 cursor-pointer';
}

interface StepRowProps {
  step: TreatmentStep;
  /** Une étape précédente n'est pas encore faite. */
  locked: boolean;
  onOpen: () => void;
  onDelete: () => void;
}

export function StepRow({ step, locked, onOpen, onDelete }: StepRowProps) {
  const due = dueBadge(step);
  return (
    <div className={`relative flex items-start gap-3 ${locked ? 'opacity-40' : ''}`}>
      {/* Timeline dot / checkbox */}
      <button
        onClick={onOpen}
        disabled={locked}
        title={locked ? 'Complete previous steps first' : ''}
        className={`absolute -left-6 top-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${dotColor(step.completed, locked)}`}
      >
        {step.completed && <CheckCircle className="w-3 h-3" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`text-sm font-medium ${
              step.completed
                ? 'line-through text-slate-400 dark:text-slate-500'
                : 'text-slate-800 dark:text-white'
            }`}
          >
            {step.title}
          </span>
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium ${due.color}`}
          >
            {due.label}
          </span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {step.description}
        </p>
        {step.completed && <StepResult step={step} />}
      </div>

      {/* Delete step X button */}
      <button
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
        className="flex-shrink-0 mt-0.5 p-1 rounded text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
        title="Delete this step"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
