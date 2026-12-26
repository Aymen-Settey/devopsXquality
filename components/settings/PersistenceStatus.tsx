import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Save } from 'lucide-react';
import type { Preferences } from './usePreferences';

const STATUS = {
  saved: { icon: CheckCircle2, className: 'text-green-600 dark:text-green-400', label: 'Preferences saved' },
  error: { icon: AlertTriangle, className: 'text-red-600 dark:text-red-400', label: 'Could not save preferences' },
  saving: { icon: Loader2, className: 'text-olive-600 dark:text-olive-400 animate-spin', label: 'Saving changes...' },
  idle: { icon: Save, className: 'text-slate-500 dark:text-slate-400', label: 'Autosave is enabled' },
};

export function PersistenceStatus({ status }: Pick<Preferences, 'status'>) {
  const { icon: Icon, className, label } = STATUS[status];
  return (
    <div className="flex items-center gap-2 text-sm">
      <Icon className={`w-4 h-4 ${className}`} />
      <span className="text-slate-600 dark:text-slate-300">{label}</span>
    </div>
  );
}
