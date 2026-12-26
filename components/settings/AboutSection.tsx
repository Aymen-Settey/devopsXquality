import React from 'react';
import { Info } from 'lucide-react';

export function AboutSection({ email, userRoles }: { email: string | null; userRoles: string[] }) {
  return (
    <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Info className="w-5 h-5 text-slate-600 dark:text-slate-300" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">About</h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
          <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">API Server</p>
          <p className="text-slate-800 dark:text-slate-100 mt-1 break-all">
            {import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
          <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">App Version</p>
          <p className="text-slate-800 dark:text-slate-100 mt-1">{import.meta.env.VITE_APP_VERSION ?? '1.0.0'}</p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
          <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">Access Role</p>
          <p className="text-slate-800 dark:text-slate-100 mt-1">
            {userRoles.length > 0 ? userRoles.join(', ') : 'user'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 md:col-span-2">
          <p className="text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide font-semibold">Connected Account</p>
          <p className="text-slate-800 dark:text-slate-100 mt-1 break-all">{email}</p>
        </div>
      </div>
    </section>
  );
}
