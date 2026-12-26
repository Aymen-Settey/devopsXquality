import React, { useEffect, useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { auth } from '../firebaseConfig';
import { db } from '../firestoreDb';
import {
  Search, Calendar, Filter, ChevronRight, CheckCircle2, AlertCircle,
  Loader2, ScanLine, Trash2, AlertTriangle, X,
} from 'lucide-react';
import { DiseasePrediction } from '../types';
import { deleteAnalysis } from '../services/apiService';
import { toast } from 'sonner';

interface HistoryItem extends DiseasePrediction {
  id: string;
  imageUrl: string;
  timestamp: any;
  groveId?: string;
}

type DatePreset = 'today' | 'week' | 'month' | 'all';
type SeverityFilter = 'All' | 'None' | 'Low' | 'Medium' | 'High';
type HealthFilter = 'All' | 'Healthy' | 'Diseased';

export const History: React.FC = () => {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Filters
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('All');
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('All');

  // Pagination
  const [displayCount, setDisplayCount] = useState(10);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmItem, setConfirmItem] = useState<HistoryItem | null>(null);

  useEffect(() => {
    const fetchHistory = async () => {
      const user = auth.currentUser;
      if (!user) return;

      try {
        const q = query(
          collection(db, 'analysis_history'),
          where('userId', '==', user.uid),
          orderBy('timestamp', 'desc')
        );

        const querySnapshot = await getDocs(q);
        const data = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as HistoryItem[];

        setHistory(data);
      } catch (error) {
        console.error('Error fetching history:', error);
      } finally {
        setLoading(false);
      }
    };

    void fetchHistory();
  }, []);

  const toDate = (ts: any): Date | null => {
    if (!ts) return null;
    if (ts.toDate) return ts.toDate();
    const d = new Date(ts);
    return isNaN(d.getTime()) ? null : d;
  };

  const formatDate = (timestamp: any) => {
    const date = toDate(timestamp);
    if (!date) return '';
    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };

  const filteredHistory = useMemo(() => {
    const now = new Date();

    // Compute date boundary from preset
    let dateStart: Date | null = null;
    let dateEnd: Date | null = null;

    if (datePreset === 'today') {
      dateStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (datePreset === 'week') {
      const day = now.getDay();
      dateStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
    } else if (datePreset === 'month') {
      dateStart = new Date(now.getFullYear(), now.getMonth(), 1);
    }

    // Custom date range overrides preset
    if (customStart) {
      dateStart = new Date(customStart);
      dateStart.setHours(0, 0, 0, 0);
    }
    if (customEnd) {
      dateEnd = new Date(customEnd);
      dateEnd.setHours(23, 59, 59, 999);
    }

    return history.filter(item => {
      // Date filter
      const itemDate = toDate(item.timestamp);
      if (dateStart && itemDate && itemDate < dateStart) return false;
      if (dateEnd && itemDate && itemDate > dateEnd) return false;

      // Severity filter
      if (severityFilter !== 'All' && item.severity !== severityFilter) return false;

      // Health filter
      if (healthFilter === 'Healthy' && item.diseaseName !== 'Healthy') return false;
      if (healthFilter === 'Diseased' && item.diseaseName === 'Healthy') return false;

      // Text search
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        if (
          !item.diseaseName.toLowerCase().includes(term) &&
          !item.description.toLowerCase().includes(term)
        ) return false;
      }

      return true;
    });
  }, [history, datePreset, customStart, customEnd, severityFilter, healthFilter, searchTerm]);

  const visibleItems = filteredHistory.slice(0, displayCount);

  // Reset displayCount when filters change
  useEffect(() => {
    setDisplayCount(10);
  }, [datePreset, customStart, customEnd, severityFilter, healthFilter, searchTerm]);

  const handleDelete = async (e: React.MouseEvent, item: HistoryItem) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmItem(item);
  };

  const confirmDelete = async () => {
    const item = confirmItem;
    if (!item) return;
    const user = auth.currentUser;
    if (!user) return;
    setConfirmItem(null);
    setDeleting(item.id);
    try {
      const result = await deleteAnalysis(item.id, user.uid);
      setHistory((prev) => prev.filter((h) => h.id !== item.id));
      const parts = [`${item.diseaseName} scan removed`];
      if (result.deletedPlans > 0) parts.push(`${result.deletedPlans} treatment plan${result.deletedPlans > 1 ? 's' : ''} deleted`);
      if (result.deletedAlerts > 0) parts.push(`${result.deletedAlerts} alert${result.deletedAlerts > 1 ? 's' : ''} cleared`);
      toast.success('Scan deleted', { description: parts.join(' · ') });
    } catch (err) {
      console.error('Delete failed:', err);
      toast.error('Delete failed', { description: 'Could not delete the scan. Please try again.' });
    } finally {
      setDeleting(null);
    }
  };

  const severityColor = (sev: string) => {
    switch (sev) {
      case 'High': return 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400';
      case 'Medium': return 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400';
      case 'Low': return 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400';
      default: return 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400';
    }
  };

  const chipClass = (active: boolean) =>
    active
      ? 'bg-olive-600 text-white'
      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700';

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-olive-600" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Analysis History</h2>
        <p className="text-slate-500 dark:text-slate-400">
          {history.length} total scan{history.length !== 1 ? 's' : ''} recorded
        </p>
      </div>

      {/* Filter bar */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-4">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by disease name or description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm w-full focus:outline-none focus:ring-2 focus:ring-olive-500"
          />
        </div>

        {/* Filter chips - scrollable on mobile */}
        <div className="flex flex-wrap gap-3 overflow-x-auto pb-1">
          {/* Date presets */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <Calendar className="w-4 h-4 text-slate-400" />
            {(['today', 'week', 'month', 'all'] as DatePreset[]).map(preset => (
              <button
                key={preset}
                onClick={() => { setDatePreset(preset); setCustomStart(''); setCustomEnd(''); }}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${chipClass(datePreset === preset && !customStart && !customEnd)}`}
              >
                {preset === 'today' ? 'Today' : preset === 'week' ? 'This Week' : preset === 'month' ? 'This Month' : 'All'}
              </button>
            ))}
          </div>

          {/* Custom date range */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <input
              type="date"
              value={customStart}
              onChange={(e) => { setCustomStart(e.target.value); setDatePreset('all'); }}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-olive-500"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => { setCustomEnd(e.target.value); setDatePreset('all'); }}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-olive-500"
            />
          </div>

          {/* Divider */}
          <div className="hidden md:block w-px h-6 bg-slate-200 dark:bg-slate-700 self-center" />

          {/* Severity filter */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <Filter className="w-4 h-4 text-slate-400" />
            {(['All', 'None', 'Low', 'Medium', 'High'] as SeverityFilter[]).map(sev => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${chipClass(severityFilter === sev)}`}
              >
                {sev}
              </button>
            ))}
          </div>

          {/* Divider */}
          <div className="hidden md:block w-px h-6 bg-slate-200 dark:bg-slate-700 self-center" />

          {/* Health filter */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <ScanLine className="w-4 h-4 text-slate-400" />
            {(['All', 'Healthy', 'Diseased'] as HealthFilter[]).map(h => (
              <button
                key={h}
                onClick={() => setHealthFilter(h)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${chipClass(healthFilter === h)}`}
              >
                {h}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results count */}
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Showing {visibleItems.length} of {filteredHistory.length} result{filteredHistory.length !== 1 ? 's' : ''}
      </p>

      {/* Cards grid */}
      {filteredHistory.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="inline-flex p-4 rounded-full bg-slate-100 dark:bg-slate-900/50 mb-4">
            <Search className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">No records found</h3>
          <p className="text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-2">
            {searchTerm || severityFilter !== 'All' || healthFilter !== 'All' || datePreset !== 'all' || customStart || customEnd
              ? 'Try adjusting your filters or search terms.'
              : 'Upload an image in the Analysis page to start tracking diseases.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleItems.map((item) => {
            const isHealthy = item.diseaseName.toLowerCase() === 'healthy';

            return (
              <Link
                key={item.id}
                to={`/history/${item.id}`}
                className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden hover:shadow-lg hover:scale-[1.02] transition-all duration-200 cursor-pointer group block"
              >
                {/* Image */}
                <div className="relative h-40 bg-slate-100 dark:bg-slate-900">
                  <img
                    src={item.imageUrl}
                    alt={item.diseaseName}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 right-3 bg-white/90 dark:bg-black/80 backdrop-blur-sm px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-sm">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    <span className="text-slate-700 dark:text-slate-300">{formatDate(item.timestamp)}</span>
                  </div>
                </div>

                {/* Body */}
                <div className="p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-white text-lg">{item.diseaseName}</h3>
                      <div className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full mt-1.5 ${severityColor(item.severity)}`}>
                        {isHealthy
                          ? <CheckCircle2 className="w-3.5 h-3.5" />
                          : <AlertCircle className="w-3.5 h-3.5" />
                        }
                        Severity: {item.severity}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="block text-2xl font-bold text-slate-900 dark:text-white">
                        {(item.confidence * 100).toFixed(0)}%
                      </span>
                      <span className="text-xs text-slate-500 uppercase tracking-wide">Confidence</span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2 mb-3">
                    {item.description}
                  </p>

                  {/* View link hint */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1 text-olive-600 dark:text-olive-400 text-xs font-medium group-hover:gap-2 transition-all">
                      View details <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                    <button
                      onClick={(e) => handleDelete(e, item)}
                      disabled={deleting === item.id}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50"
                      title="Delete scan"
                    >
                      {deleting === item.id
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : <Trash2 className="w-4 h-4" />
                      }
                    </button>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Load More */}
      {displayCount < filteredHistory.length && (
        <div className="flex justify-center pt-2">
          <button
            onClick={() => setDisplayCount(prev => prev + 10)}
            className="px-6 py-2.5 bg-olive-600 hover:bg-olive-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            Load More
          </button>
        </div>
      )}

      {/* Delete confirmation modal */}
      {confirmItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setConfirmItem(null)} />
          <div className="relative bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 max-w-sm w-full p-6 animate-fade-in">
            <button
              onClick={() => setConfirmItem(null)}
              className="absolute top-3 right-3 p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mb-4">
                <AlertTriangle className="w-6 h-6 text-red-500" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">Delete Scan</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-1">
                Are you sure you want to delete the <strong className="text-slate-700 dark:text-slate-200">{confirmItem.diseaseName}</strong> scan?
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mb-6">
                This will also remove related alerts and treatment plans. This action cannot be undone.
              </p>
              <div className="flex gap-3 w-full">
                <button
                  onClick={() => setConfirmItem(null)}
                  className="flex-1 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-600 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-red-500 hover:bg-red-600 text-white text-sm font-semibold transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
