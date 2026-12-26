import React from 'react';
import { AlertTriangle, Bug, Droplets, Satellite, Snowflake, Thermometer, Wind } from 'lucide-react';
import type { AlertTypeKey } from '../../utils/settings';
import type { Preferences } from './usePreferences';
import { ToggleSwitch } from './ui';

const ALERT_TYPES: Array<{
  key: AlertTypeKey;
  label: string;
  description: string;
  colorClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: 'vi_decline',
    label: 'Satellite Anomalies',
    description: 'Vegetation index decline or sudden canopy stress.',
    colorClass: 'text-blue-500',
    icon: Satellite,
  },
  {
    key: 'disease_detection',
    label: 'Disease Detection',
    description: 'AI-confirmed disease findings from leaf analysis.',
    colorClass: 'text-red-500',
    icon: Bug,
  },
  {
    key: 'weather_frost',
    label: 'Frost Warnings',
    description: 'Freezing temperatures that may damage trees.',
    colorClass: 'text-cyan-500',
    icon: Snowflake,
  },
  {
    key: 'weather_heat',
    label: 'Heat Stress',
    description: 'High temperature events impacting orchard health.',
    colorClass: 'text-orange-500',
    icon: Thermometer,
  },
  {
    key: 'weather_fungal',
    label: 'Fungal Risk',
    description: 'Humidity-driven conditions favorable for fungi.',
    colorClass: 'text-amber-500',
    icon: Droplets,
  },
  {
    key: 'weather_storm',
    label: 'Storm Alerts',
    description: 'Strong wind events and weather disturbances.',
    colorClass: 'text-slate-500',
    icon: Wind,
  },
];

export function AlertTypesSection({ preferences, updatePrefs }: Pick<Preferences, 'preferences' | 'updatePrefs'>) {
  return (
    <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-5 h-5 text-slate-600 dark:text-slate-300" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Alert Types</h3>
      </div>

      <div className="grid grid-cols-1 gap-3">
        {ALERT_TYPES.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.key}
              className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center flex-shrink-0">
                  <Icon className={`w-4 h-4 ${item.colorClass}`} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.label}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.description}</p>
                </div>
              </div>
              <ToggleSwitch
                enabled={preferences.enabledTypes[item.key]}
                disabled={!preferences.pushEnabled}
                onToggle={() =>
                  updatePrefs((current) => ({
                    ...current,
                    enabledTypes: {
                      ...current.enabledTypes,
                      [item.key]: !current.enabledTypes[item.key],
                    },
                  }))
                }
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
