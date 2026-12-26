import React from 'react';
import { LogOut } from 'lucide-react';

function removeKeys(storage: Storage, matches: (key: string) => boolean): number {
  const keys = Object.keys(storage).filter(matches);
  keys.forEach((key) => storage.removeItem(key));
  return keys.length;
}

/** Efface les réglages d'OliveGuard gardés par le navigateur, et rien d'autre. Renvoie le message à afficher. */
function clearLocalCache(): string {
  const isOurs = (key: string) => key.startsWith('oliveguard:');
  const removed = removeKeys(localStorage, (key) => key === 'theme' || isOurs(key)) + removeKeys(sessionStorage, isOurs);
  return removed > 0
    ? `Cleared ${removed} local cache item${removed === 1 ? '' : 's'}.`
    : 'No removable local cache items were found.';
}

export function LocalData({ onLogout, onCacheCleared }: { onLogout: () => void; onCacheCleared: (message: string) => void }) {
  const handleClearCache = () => {
    if (window.confirm('Clear local OliveGuard cache on this browser?')) {
      onCacheCleared(clearLocalCache());
    }
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Clear Local Cache</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Remove browser-only OliveGuard settings and temporary data.
          </p>
        </div>
        <button
          type="button"
          onClick={handleClearCache}
          className="h-10 px-4 rounded-lg border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 text-sm font-medium"
        >
          Clear cache
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Session</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sign out from this browser and return to authentication.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </>
  );
}
