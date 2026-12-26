import React from 'react';
import { Bell, Clock3 } from 'lucide-react';
import type { SeverityThreshold } from '../../utils/settings';
import type { Preferences } from './usePreferences';
import { ToggleSwitch } from './ui';

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${String(h).padStart(2, '0')}:00` }));

const SEVERITY_OPTIONS: Array<{ value: SeverityThreshold; label: string }> = [
  { value: 'watch', label: 'All alerts' },
  { value: 'anomaly', label: 'Critical only' },
];

function QuietHourSelect({ label, value, disabled, onChange }: {
  label: string;
  value: number | null;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">{label}</span>
      <select
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500 disabled:opacity-60"
      >
        <option value="">Off</option>
        {HOUR_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

type Props = Pick<Preferences, 'preferences' | 'updatePrefs' | 'updateQuietHour'>;

export function NotificationsSection({ preferences, updatePrefs, updateQuietHour }: Props) {
  return (
    <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
      <div className="flex items-center gap-2">
        <Bell className="w-5 h-5 text-slate-600 dark:text-slate-300" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Notifications</h3>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 border border-slate-200 dark:border-slate-700 rounded-lg p-4">
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Push Notifications</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Enable disease and environmental alerts.</p>
          </div>
          <ToggleSwitch
            enabled={preferences.pushEnabled}
            onToggle={() => updatePrefs((current) => ({ ...current, pushEnabled: !current.pushEnabled }))}
          />
        </div>

        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Minimum Severity</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Reduce noise by receiving critical alerts only.</p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-1">
              {SEVERITY_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => updatePrefs((current) => ({ ...current, severityThreshold: value }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${preferences.severityThreshold === value
                    ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <Clock3 className="w-4 h-4 text-slate-500" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Quiet Hours</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <QuietHourSelect
              label="Start"
              value={preferences.quietHoursStart}
              disabled={!preferences.pushEnabled}
              onChange={(value) => updateQuietHour('quietHoursStart', value)}
            />

            <QuietHourSelect
              label="End"
              value={preferences.quietHoursEnd}
              disabled={!preferences.pushEnabled}
              onChange={(value) => updateQuietHour('quietHoursEnd', value)}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Set both start and end times to pause notifications during rest windows.
          </p>
        </div>
      </div>
    </section>
  );
}
