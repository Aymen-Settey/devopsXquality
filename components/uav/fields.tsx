import React from 'react';
import { Loader2, type LucideIcon } from 'lucide-react';

const ACTION_CLASSES = 'w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-olive-600 hover:bg-olive-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors';
const FILE_CLASSES = 'w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-medium file:bg-olive-50 file:text-olive-700 dark:file:bg-olive-900/30 dark:file:text-olive-400';

export const FileInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>((props, ref) => (
  <input ref={ref} type="file" {...props} className={FILE_CLASSES} />
));

interface ActionButtonProps {
  icon: LucideIcon;
  label: string;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
}

/** Bouton vert d'une section, avec une roue qui tourne pendant l'opération. */
export function ActionButton({ icon: Icon, label, busy, disabled, onClick }: ActionButtonProps) {
  return (
    <button onClick={onClick} disabled={disabled || busy} className={ACTION_CLASSES}>
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Icon className="w-3.5 h-3.5" />}
      {label}
    </button>
  );
}

export function SectionTitle({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
      <Icon className="w-3.5 h-3.5 text-olive-500" />
      {children}
    </p>
  );
}

export function ErrorText({ message }: { message: string | null }) {
  return message ? <p className="text-[11px] text-red-600 dark:text-red-400">{message}</p> : null;
}

/** Une valeur et son nom. */
export function Stat({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md bg-slate-50 dark:bg-slate-900/40 p-2">
      <p className="text-[10px] text-slate-400">{label}</p>
      <p className={className}>{children}</p>
    </div>
  );
}

export interface FieldSpec<K extends string> { name: K; label: string; min: number; max?: number; step?: string }

interface NumberFieldsProps<K extends string> {
  fields: FieldSpec<K>[];
  form: Record<K, string>;
  onChange: (form: Record<K, string>) => void;
}

/** Champs numériques sur deux colonnes. */
export function NumberFields<K extends string>({ fields, form, onChange }: NumberFieldsProps<K>) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {fields.map(({ name, label, ...limits }) => (
        <label key={name} className="block">
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{label}</span>
          <input type="number" {...limits} value={form[name]} onChange={(e) => onChange({ ...form, [name]: e.target.value })} className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
        </label>
      ))}
    </div>
  );
}
