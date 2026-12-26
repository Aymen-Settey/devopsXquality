import React from 'react';
import { CheckCircle, Loader2 } from 'lucide-react';
import type { OpenStep } from '../../utils/treatments';
import { Field, NotesField, TextField } from './fields';
import type { useStepCompletion } from './useTreatmentForms';

type Completion = ReturnType<typeof useStepCompletion>;

function PhotoField({ photo, choosePhoto }: Completion) {
  return (
    <Field id="step-photo" label="Photo proof (recommended)">
      <input
        id="step-photo"
        type="file"
        accept="image/*"
        onChange={(e) => choosePhoto(e.target.files?.[0] ?? null)}
        className="w-full text-sm text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-olive-50 file:text-olive-700 dark:file:bg-olive-900/30 dark:file:text-olive-400 hover:file:bg-olive-100 dark:hover:file:bg-olive-900/50"
      />
      {photo && (
        <img
          src={photo.preview}
          alt="Preview"
          className="mt-2 w-full max-h-40 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
        />
      )}
    </Field>
  );
}

export function StepCompletionModal({ step, plan, completion }: OpenStep & { completion: Completion }) {
  const { form, setForm, errors } = completion;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl w-full max-w-md mx-4 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
          <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Complete Step</h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{step.title}</p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
            Due: {new Date(step.dueDate).toLocaleDateString()} | Grove: {plan.groveName}
          </p>
        </div>

        <div className="p-4 space-y-4 max-h-96 overflow-y-auto">
          <NotesField id="step-notes" label="Notes (optional)" error={errors.notes} value={form.notes} placeholder="How did it go? Any issues?" onChange={(notes) => setForm({ ...form, notes })} />
          <PhotoField {...completion} />
          <div className="grid grid-cols-2 gap-3">
            <TextField id="step-product" label="Product used" error={errors.product} value={form.product} placeholder="Product used" onChange={(product) => setForm({ ...form, product })} />
            <TextField id="step-quantity" label="Quantity" error={errors.quantity} value={form.quantity} placeholder="Quantity" onChange={(quantity) => setForm({ ...form, quantity })} />
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 dark:border-slate-700 flex gap-2">
          <button
            onClick={completion.close}
            className="flex-1 px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors border border-slate-200 dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            onClick={() => void completion.submit()}
            disabled={completion.busy}
            className="flex-1 px-4 py-2 rounded-lg text-sm font-medium bg-olive-600 hover:bg-olive-700 disabled:bg-olive-400 text-white transition-colors flex items-center justify-center gap-2"
          >
            {completion.busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            {completion.busy ? 'Completing...' : 'Mark as Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
