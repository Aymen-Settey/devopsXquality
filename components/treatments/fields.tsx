import React from 'react';

export const INPUT_CLASSES = 'w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-white';
const TEXT_CLASSES = `${INPUT_CLASSES} placeholder:text-slate-400`;

export const RequiredMark = () => <span aria-hidden="true" className="text-red-600 dark:text-red-400">*</span>;

export const FieldError = ({ message }: { message?: string }) =>
  message ? <p className="text-xs text-red-500 mt-1">{message}</p> : null;

interface FieldProps { id: string; label: string; required?: boolean; error?: string; children: React.ReactNode }

/** Un champ avec son nom et son message d'erreur. */
export function Field({ id, label, required, error, children }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
        {label}{required && <>{' '}<RequiredMark /></>}
      </label>
      {children}
      <FieldError message={error} />
    </div>
  );
}

interface TextFieldProps extends Omit<FieldProps, 'children'> {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}

export function TextField({ value, placeholder, onChange, ...field }: TextFieldProps) {
  return (
    <Field {...field}>
      <input
        id={field.id}
        aria-required={field.required}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={TEXT_CLASSES}
      />
    </Field>
  );
}

export function NotesField({ value, placeholder, onChange, ...field }: TextFieldProps) {
  return (
    <Field {...field}>
      <textarea
        id={field.id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        placeholder={placeholder}
        className={`${TEXT_CLASSES} resize-none`}
      />
    </Field>
  );
}
