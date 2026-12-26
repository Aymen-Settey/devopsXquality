import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { ToggleSwitch } from './ui';

export function AppearanceSection({ isDarkMode, toggleTheme }: { isDarkMode: boolean; toggleTheme: () => void }) {
  return (
    <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
      <div className="flex items-center gap-2">
        {isDarkMode ? <Moon className="w-5 h-5 text-slate-600 dark:text-slate-300" /> : <Sun className="w-5 h-5 text-amber-500" />}
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Appearance</h3>
      </div>

      <div className="flex items-center justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Dark Mode</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Use a low-glare interface for evening field sessions.</p>
        </div>
        <ToggleSwitch enabled={isDarkMode} onToggle={toggleTheme} />
      </div>
    </section>
  );
}
