import React, { useEffect, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { AlertTriangle, CheckCircle, Activity, Loader2, Clock, Trees } from 'lucide-react';
import { collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { auth } from '../firebaseConfig';
import { db } from '../firestoreDb';
import type { GroveParcel } from '../types';
import { fetchOperationJob, startOperationJob } from '../services/apiService';

// Stable colour map keyed by disease name
const DISEASE_COLORS: Record<string, string> = {
  'Healthy':           '#4d8558',
  'Aculus olearius':   '#eab308',
  'Peacock Spot':      '#ef4444',
};
const FALLBACK_COLORS = ['#3b82f6', '#a855f7', '#f97316', '#06b6d4'];

function diseaseColor(name: string, fallbackIndex: number) {
  return DISEASE_COLORS[name] ?? FALLBACK_COLORS[fallbackIndex % FALLBACK_COLORS.length];
}

interface HistoryItem {
  id: string;
  diseaseName: string;
  confidence: number;
  severity: string;
  timestamp: any;
}

interface DashboardProps {
  isDarkMode: boolean;
}

interface HealthCheckFeedback {
  type: 'success' | 'error' | 'info';
  message: string;
}

const JOB_POLL_INTERVAL_MS = 1500;
const JOB_POLL_MAX_ATTEMPTS = 120;

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// ─── small reusable stat card ─────────────────────────────────────────────────
function StatCard({
  icon, iconBg, label, value, sub,
}: {
  icon: React.ReactNode; iconBg: string;
  label: string; value: string; sub: string;
}) {
  return (
    <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700 flex items-center gap-4">
      <div className={`p-3 ${iconBg} rounded-lg flex-shrink-0`}>{icon}</div>
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">{label}</p>
        <h3 className="text-2xl font-bold text-slate-800 dark:text-white">{value}</h3>
        <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">{sub}</span>
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="h-full flex items-center justify-center">
      <p className="text-sm text-slate-400 dark:text-slate-500 text-center max-w-xs">{message}</p>
    </div>
  );
}

// ─── main component ───────────────────────────────────────────────────────────
export const Dashboard: React.FC<DashboardProps> = ({ isDarkMode }) => {
  const [records, setRecords] = useState<HistoryItem[]>([]);
  const [groves, setGroves] = useState<GroveParcel[]>([]);
  const [loading, setLoading] = useState(true);
  const [healthCheckRunning, setHealthCheckRunning] = useState(false);
  const [healthCheckFeedback, setHealthCheckFeedback] = useState<HealthCheckFeedback | null>(null);

  const waitForJobCompletion = async (jobId: string, userId: string) => {
    for (let attempt = 0; attempt < JOB_POLL_MAX_ATTEMPTS; attempt += 1) {
      const job = await fetchOperationJob(jobId, userId);

      if (job.status === 'completed') {
        return job;
      }

      if (job.status === 'failed') {
        throw new Error(job.errorMessage || 'Health check job failed.');
      }

      setHealthCheckFeedback({
        type: 'info',
        message: job.status === 'queued'
          ? `Job queued (#${job.id.slice(0, 8)}). Waiting for execution...`
          : `Job running (#${job.id.slice(0, 8)}). Computing grove health...`,
      });

      await wait(JOB_POLL_INTERVAL_MS);
    }

    throw new Error('Health check job timed out. Please retry.');
  };

  const fetchData = async (options?: { silent?: boolean }) => {
    const user = auth.currentUser;
    if (!user) {
      if (!options?.silent) setLoading(false);
      return;
    }

    if (!options?.silent) setLoading(true);
    try {
      const q = query(
        collection(db, 'analysis_history'),
        where('userId', '==', user.uid),
        orderBy('timestamp', 'desc'),
      );
      const snap = await getDocs(q);
      setRecords(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as HistoryItem[]);

      const grovesQ = query(
        collection(db, 'groves'),
        where('userId', '==', user.uid),
      );
      const grovesSnap = await getDocs(grovesQ);
      setGroves(grovesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as GroveParcel[]);
    } catch (e) {
      console.error('Dashboard fetch error:', e);
    } finally {
      if (!options?.silent) setLoading(false);
    }
  };

  const handleRunHealthCheck = async () => {
    const user = auth.currentUser;
    if (!user) return;

    setHealthCheckRunning(true);
    setHealthCheckFeedback({ type: 'info', message: 'Creating health check job...' });
    try {
      const startedJob = await startOperationJob(user.uid, 'check_alerts');
      setHealthCheckFeedback({
        type: 'info',
        message: `Job queued (#${startedJob.id.slice(0, 8)}). Waiting for execution...`,
      });

      const completedJob = await waitForJobCompletion(startedJob.id, user.uid);
      const result = (completedJob.result ?? {}) as Record<string, unknown>;
      const checked = Number(result.checked ?? 0);
      const newAlerts = Number(result.newAlerts ?? 0);

      await fetchData({ silent: true });
      setHealthCheckFeedback({
        type: 'success',
        message: `Completed: ${checked} groves checked, ${newAlerts} new alert${newAlerts === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      setHealthCheckFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to run health checks.',
      });
    } finally {
      setHealthCheckRunning(false);
    }
  };

  useEffect(() => {
    void fetchData();
  }, []);

  // ── derived values ──────────────────────────────────────────────────────────
  const total = records.length;

  // Disease distribution → donut chart
  const diseaseCounts: Record<string, number> = {};
  records.forEach(r => {
    diseaseCounts[r.diseaseName] = (diseaseCounts[r.diseaseName] ?? 0) + 1;
  });
  const healthData = Object.entries(diseaseCounts).map(([name, count]) => ({
    name,
    value: Math.round((count / (total || 1)) * 100),
    count,
  }));
  const diseaseNames = Object.keys(diseaseCounts);

  // Stat cards
  const alertCount = records.filter(r => r.diseaseName !== 'Healthy').length;
  const healthyPct = total
    ? Math.round(((diseaseCounts['Healthy'] ?? 0) / total) * 100)
    : 0;
  const avgConfidence = total
    ? Math.round(records.reduce((s, r) => s + r.confidence * 100, 0) / total)
    : 0;

  // Last scan label
  const lastScanLabel = (() => {
    if (!records[0]) return '—';
    const ts = records[0].timestamp;
    const d = ts?.toDate ? ts.toDate() : new Date(ts);
    const mins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (mins < 60) return `${mins}m ago`;
    if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
    return `${Math.floor(mins / 1440)}d ago`;
  })();

  // Activity per day for last 7 days → stacked bar chart
  const last7Days: { date: string; [key: string]: number | string }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Days.push({ date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) });
  }
  records.forEach(r => {
    const ts = r.timestamp;
    const d = ts?.toDate ? ts.toDate() : new Date(ts);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const slot = last7Days.find(s => s.date === label);
    if (slot) slot[r.diseaseName] = ((slot[r.diseaseName] as number) ?? 0) + 1;
  });

  const tooltipStyle = {
    borderRadius: '8px',
    border: isDarkMode ? '1px solid #334155' : 'none',
    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
    backgroundColor: isDarkMode ? '#1e293b' : '#fff',
    color: isDarkMode ? '#fff' : '#000',
  };
  const tickStyle = { fill: '#94a3b8', fontSize: 12 };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-green-600" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 md:space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">Farm Overview</h2>
          <p className="text-sm md:text-base text-slate-500 dark:text-slate-400 mt-1">
            Based on {total} analysis{total !== 1 ? 'es' : ''} performed
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleRunHealthCheck()}
            disabled={healthCheckRunning || groves.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white text-sm font-semibold transition-colors"
            title={groves.length === 0 ? 'Add a grove first to run health checks' : 'Run health checks for all groves'}
          >
            {healthCheckRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking groves...
              </>
            ) : (
              <>
                <Trees className="w-4 h-4" />
                Check All Groves
              </>
            )}
          </button>
          <div className="flex items-center gap-2 bg-white dark:bg-slate-800 px-4 py-2 rounded-full shadow-sm border border-slate-200 dark:border-slate-700">
            <span className="w-3 h-3 rounded-full bg-green-500 animate-pulse" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">System Operational</span>
          </div>
        </div>
      </div>

      {healthCheckFeedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            healthCheckFeedback.type === 'success'
              ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-800 dark:text-green-300'
              : healthCheckFeedback.type === 'error'
                ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300'
          }`}
        >
          <span>{healthCheckFeedback.message}</span>
          {healthCheckFeedback.type === 'error' && (
            <button
              onClick={() => handleRunHealthCheck()}
              className="px-3 py-1.5 rounded-lg border border-current/30 hover:bg-white/70 dark:hover:bg-slate-800/50 transition-colors text-xs font-semibold"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
        <StatCard
          icon={<Activity className="w-6 h-6 text-blue-500" />}
          iconBg="bg-blue-50 dark:bg-blue-900/30"
          label="Total Analyses" value={String(total)} sub="All time" />
        <StatCard
          icon={<CheckCircle className="w-6 h-6 text-green-500" />}
          iconBg="bg-green-50 dark:bg-green-900/30"
          label="Healthy Leaves" value={`${healthyPct}%`} sub="Of all scans" />
        <StatCard
          icon={<AlertTriangle className="w-6 h-6 text-red-500" />}
          iconBg="bg-red-50 dark:bg-red-900/30"
          label="Disease Detections" value={String(alertCount)}
          sub={alertCount > 0 ? 'Requires attention' : 'All clear'} />
        <StatCard
          icon={<Clock className="w-6 h-6 text-green-500" />}
          iconBg="bg-green-50 dark:bg-green-900/30"
          label="Last Scan" value={lastScanLabel}
          sub={total > 0 ? `Avg confidence ${avgConfidence}%` : 'No scans yet'} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── Analysis Activity — last 7 days ── */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700">
          <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-6">
            Analysis Activity (Last 7 Days)
          </h3>
          {total === 0 ? (
            <div className="h-64 md:h-80">
              <EmptyState message="No analyses yet. Run your first scan to see activity here." />
            </div>
          ) : (
            <div className="h-64 md:h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last7Days} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? '#334155' : '#f1f5f9'} />
                  <XAxis dataKey="date" axisLine={false} tickLine={false} tick={tickStyle} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={tickStyle} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ color: isDarkMode ? '#94a3b8' : '#64748b', fontSize: 12 }} />
                  {diseaseNames.map((name, i) => (
                    <Bar
                      key={name}
                      dataKey={name}
                      stackId="a"
                      fill={diseaseColor(name, i)}
                      radius={i === diseaseNames.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* ── Orchard Health Status — donut ── */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700">
          <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-6">Orchard Health Status</h3>
          {total === 0 ? (
            <div className="h-48">
              <EmptyState message="No data yet." />
            </div>
          ) : (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={healthData}
                      cx="50%" cy="50%"
                      innerRadius={52} outerRadius={72}
                      paddingAngle={4}
                      dataKey="value"
                      stroke={isDarkMode ? '#1e293b' : '#fff'}
                    >
                      {healthData.map((entry, i) => (
                        <Cell key={i} fill={diseaseColor(entry.name, i)} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: any, _: any, p: any) =>
                        [`${v}%  (${p.payload.count} scan${p.payload.count !== 1 ? 's' : ''})`, p.payload.name]
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-3 mt-4">
                {healthData.map((item, i) => (
                  <div key={item.name} className="flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <div
                        className="w-3 h-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: diseaseColor(item.name, i) }}
                      />
                      <span className="text-sm text-slate-600 dark:text-slate-300 font-medium">{item.name}</span>
                    </div>
                    <span className="text-sm font-bold text-slate-800 dark:text-white">{item.value}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Grove Health Overview */}
      {groves.length > 0 && (
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700">
          <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
            <Trees className="w-5 h-5 text-olive-600 dark:text-olive-400" />
            Grove Health Overview
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {groves.map((grove) => {
              const status = grove.healthStatus ?? 'unknown';
              const statusConfig: Record<string, { bg: string; text: string; label: string }> = {
                healthy: { bg: 'bg-green-50 dark:bg-green-900/20', text: 'text-green-700 dark:text-green-400', label: 'Healthy' },
                watch: { bg: 'bg-yellow-50 dark:bg-yellow-900/20', text: 'text-yellow-700 dark:text-yellow-400', label: 'Watch' },
                anomaly: { bg: 'bg-red-50 dark:bg-red-900/20', text: 'text-red-700 dark:text-red-400', label: 'Anomaly' },
                unknown: { bg: 'bg-slate-50 dark:bg-slate-700/30', text: 'text-slate-500 dark:text-slate-400', label: 'No data' },
              };
              const cfg = statusConfig[status] ?? statusConfig.unknown;

              return (
                <div
                  key={grove.id}
                  className={`${cfg.bg} rounded-lg p-4 border border-slate-100 dark:border-slate-700`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                      {grove.name}
                    </span>
                    <span className={`text-xs font-bold uppercase px-2 py-0.5 rounded ${cfg.text} ${cfg.bg}`}>
                      {cfg.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{grove.areaHectares} ha</span>
                    {grove.lastNdvi != null && (
                      <span className="font-mono">NDVI {grove.lastNdvi.toFixed(3)}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};