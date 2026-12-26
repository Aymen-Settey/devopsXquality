import React from 'react';
import type { TreatmentStep } from '../../types';
import { isFarFromScan, type OpenStep } from '../../utils/treatments';
import type { useStepDetail } from './useTreatmentForms';

type Detail = ReturnType<typeof useStepDetail>;

function ScanDistance({ distance }: { distance: number }) {
  const far = isFarFromScan(distance);
  return (
    <div className="flex items-center gap-2">
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">Distance from scan:</p>
      <span className={`text-sm font-bold ${far ? 'text-orange-500' : 'text-green-600'}`}>
        {distance}m {far ? '(far)' : ''}
      </span>
    </div>
  );
}

/** Ce qui a été enregistré sur le terrain : photo, distance et position. */
function StepEvidence({ step }: { step: TreatmentStep }) {
  return (
    <>
      {step.photoUrl && (
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Photo Proof</p>
          <img src={step.photoUrl} alt="Step proof" className="w-full h-40 object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
        </div>
      )}
      {step.distanceFromScan != null && <ScanDistance distance={step.distanceFromScan} />}
      {step.completionLocation && (
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Applied at</p>
          <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
            {step.completionLocation.lat.toFixed(5)}, {step.completionLocation.lng.toFixed(5)}
          </p>
        </div>
      )}
    </>
  );
}

function EditableFields({ form, setForm }: Detail) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Product</p>
          <input
            value={form.product}
            onChange={(e) => setForm({ ...form, product: e.target.value })}
            className="w-full text-sm border border-slate-200 dark:border-slate-600 rounded-lg p-2 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-olive-500"
            placeholder="Product used"
          />
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Quantity</p>
          <input
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            className="w-full text-sm border border-slate-200 dark:border-slate-600 rounded-lg p-2 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-olive-500"
            placeholder="e.g. 50L"
          />
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Notes</p>
        <textarea
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          rows={3}
          className="w-full text-sm border border-slate-200 dark:border-slate-600 rounded-lg p-2.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-olive-500 resize-none"
          placeholder="Add or update notes..."
        />
      </div>
    </>
  );
}

export function StepDetailModal({ step, plan, detail }: OpenStep & { detail: Detail }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-700">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-800 dark:text-white">{step.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{plan.groveName} &middot; {plan.diseaseName}</p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 font-semibold">
              Completed {step.completedAt ? new Date(step.completedAt).toLocaleDateString() : ''}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">Description</p>
            <p className="text-sm text-slate-600 dark:text-slate-300">{step.description}</p>
          </div>
          <StepEvidence step={step} />
          <EditableFields {...detail} />
        </div>

        <div className="p-4 border-t border-slate-100 dark:border-slate-700 space-y-2">
          <div className="flex gap-2">
            <button
              onClick={detail.close}
              className="flex-1 py-2.5 rounded-lg border border-slate-200 dark:border-slate-600 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              Close
            </button>
            <button
              onClick={() => void detail.save({ step, plan })}
              disabled={detail.saving}
              className="flex-1 py-2.5 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-sm font-semibold disabled:bg-slate-300 transition-colors"
            >
              {detail.saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
          <button
            onClick={() => void detail.undo({ step, plan })}
            className="w-full py-2 rounded-lg border border-red-200 dark:border-red-800 text-sm font-medium text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            Mark as Incomplete
          </button>
        </div>
      </div>
    </div>
  );
}
