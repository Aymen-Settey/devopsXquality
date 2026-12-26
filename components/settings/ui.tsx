import React from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

// Éléments d'affichage communs aux blocs de la page Settings.

export function ToggleSwitch({
  enabled,
  onToggle,
  disabled = false,
}: {
  enabled: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={enabled}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${enabled ? 'bg-olive-600' : 'bg-slate-300 dark:bg-slate-600'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'
          }`}
      />
    </button>
  );
}

export function RefreshButton({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={refreshing}
      className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-2"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
      Refresh
    </button>
  );
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3 text-xs text-red-700 dark:text-red-300">
      {children}
    </div>
  );
}

/** Icône d'un bouton, remplacée par un indicateur pendant l'action. */
export function BusyIcon({ busy, icon: Icon, className = 'w-3.5 h-3.5' }: {
  busy: boolean;
  icon: React.ComponentType<{ className?: string }>;
  className?: string;
}) {
  return busy ? <Loader2 className={`${className} animate-spin`} /> : <Icon className={className} />;
}

/** Contenu chargé par l'API : chargement, erreur, liste vide, puis le contenu. */
export function RemoteContent({ loading, loadingText, error, empty, emptyText, children }: {
  loading: boolean;
  loadingText: string;
  error?: string | null;
  empty: boolean;
  emptyText: string;
  children: () => React.ReactNode;
}) {
  if (loading) {
    return (
      <div className="py-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        {loadingText}
      </div>
    );
  }
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (empty) return <p className="text-xs text-slate-500 dark:text-slate-400">{emptyText}</p>;
  return <>{children()}</>;
}
