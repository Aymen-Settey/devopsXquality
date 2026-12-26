import React from 'react';
import { Loader2, Plus } from 'lucide-react';
import type { GroveParcel } from '../../types';
import { Field, FieldError, INPUT_CLASSES, NotesField, RequiredMark, TextField } from './fields';
import { TREATMENT_TYPES } from './treatmentTypes';
import type { useLogForm } from './useTreatmentForms';

export function LogFormCard({ groves, log }: { groves: GroveParcel[]; log: ReturnType<typeof useLogForm> }) {
  const { form, change, errors, submitting, submit, setVisible } = log;
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
      <h4 className="font-semibold text-slate-800 dark:text-white">New Treatment Log</h4>
      <p className="text-xs text-slate-600 dark:text-slate-400">Fields marked with * are required.</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field id="log-date" label="Date">
          <input id="log-date" type="date" value={form.date} onChange={(e) => change({ date: e.target.value })} className={INPUT_CLASSES} />
        </Field>
        <Field id="log-grove" label="Grove" required error={errors.groveId}>
          <select id="log-grove" aria-required="true" value={form.groveId} onChange={(e) => change({ groveId: e.target.value })} className={INPUT_CLASSES}>
            <option value="">Select grove...</option>
            {groves.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </Field>
      </div>

      <div>
        <p id="log-type-label" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Treatment Type <RequiredMark /></p>
        <div role="group" aria-labelledby="log-type-label" className="flex flex-wrap gap-2">
          {TREATMENT_TYPES.map(t => (
            <button
              key={t.value}
              onClick={() => change({ treatmentType: t.value })}
              aria-pressed={form.treatmentType === t.value}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                form.treatmentType === t.value
                  ? 'bg-olive-600 text-white border-olive-600'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-olive-400'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
        <FieldError message={errors.treatmentType} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <TextField id="log-product" label="Product" required error={errors.product} value={form.product} placeholder="e.g. Copper sulfate" onChange={(product) => change({ product })} />
        <TextField id="log-quantity" label="Quantity (optional)" error={errors.quantity} value={form.quantity} placeholder="e.g. 2L per hectare" onChange={(quantity) => change({ quantity })} />
      </div>
      <TextField id="log-disease" label="Target Disease (optional)" value={form.disease} placeholder="e.g. Peacock Spot" onChange={(disease) => change({ disease })} />
      <NotesField id="log-notes" label="Notes (optional)" error={errors.notes} value={form.notes} placeholder="Any additional observations..." onChange={(notes) => change({ notes })} />

      <div className="flex justify-end gap-2">
        <button
          onClick={() => setVisible(false)}
          className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={() => void submit()}
          disabled={submitting}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-olive-600 hover:bg-olive-700 disabled:bg-olive-400 text-white transition-colors flex items-center gap-2"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {submitting ? 'Saving...' : 'Save Log'}
        </button>
      </div>
    </div>
  );
}
