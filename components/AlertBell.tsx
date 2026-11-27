import React, { useEffect, useState, useRef } from 'react';
import { Bell, AlertTriangle, Eye, Bug, Snowflake, Thermometer, Droplets, Wind, Satellite } from 'lucide-react';
import { auth } from '../firebaseConfig';
import { fetchAlerts, markAlertRead } from '../services/apiService';
import type { Alert } from '../types';

export const AlertBell: React.FC = () => {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = alerts.filter((a) => !a.read).length;

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    fetchAlerts(user.uid)
      .then(setAlerts)
      .catch((err) => console.error('Failed to fetch alerts:', err));
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleMarkRead = async (alertId: string) => {
    try {
      await markAlertRead(alertId);
      setAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, read: true } : a))
      );
    } catch (err) {
      console.error('Failed to mark alert read:', err);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
      >
        <Bell className="w-5 h-5 text-slate-600 dark:text-slate-300" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-4.5 h-4.5 min-w-[18px] px-1 flex items-center justify-center text-[10px] font-bold text-white bg-red-500 rounded-full">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 w-80 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden z-[9999]">
          <div className="p-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800 dark:text-white">Alerts</h4>
            {unreadCount > 0 && (
              <span className="text-xs text-red-500 font-medium">{unreadCount} new</span>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto">
            {alerts.length === 0 ? (
              <div className="p-4 text-center text-sm text-slate-400">
                No alerts yet. Sync satellite data and run a health check.
              </div>
            ) : (
              alerts.slice(0, 20).map((alert) => (
                <div
                  key={alert.id}
                  className={`p-3 border-b border-slate-100 dark:border-slate-700 last:border-0 ${
                    !alert.read ? 'bg-red-50/50 dark:bg-red-900/10' : ''
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {(() => {
                      const iconCls = `w-4 h-4 mt-0.5 flex-shrink-0 ${alert.severity === 'anomaly' ? 'text-red-500' : 'text-yellow-500'}`;
                      switch (alert.type) {
                        case 'disease_detection': return <Bug className={iconCls} />;
                        case 'weather_frost': return <Snowflake className={iconCls} />;
                        case 'weather_heat': return <Thermometer className={iconCls} />;
                        case 'weather_fungal': return <Droplets className={iconCls} />;
                        case 'weather_storm': return <Wind className={iconCls} />;
                        case 'vi_decline': return <Satellite className={iconCls} />;
                        default: return <AlertTriangle className={iconCls} />;
                      }
                    })()}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-white truncate">
                          {alert.groveName}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            alert.severity === 'anomaly'
                              ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                              : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
                          }`}
                        >
                          {alert.severity}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                        {alert.message}
                      </p>
                      <div className="flex items-center justify-between mt-1.5">
                        <span className="text-[10px] text-slate-400">
                          {new Date(alert.date).toLocaleDateString()}
                        </span>
                        {!alert.read && (
                          <button
                            onClick={() => handleMarkRead(alert.id)}
                            className="flex items-center gap-1 text-[10px] text-blue-500 hover:text-blue-600 font-medium"
                          >
                            <Eye className="w-3 h-3" />
                            Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
