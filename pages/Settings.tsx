import React, { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import { AboutSection } from '../components/settings/AboutSection';
import { AlertTypesSection } from '../components/settings/AlertTypesSection';
import { AppearanceSection } from '../components/settings/AppearanceSection';
import { LocalData } from '../components/settings/LocalData';
import { NotificationsSection } from '../components/settings/NotificationsSection';
import { OperationJobs } from '../components/settings/OperationJobs';
import { OperationsActivity } from '../components/settings/OperationsActivity';
import { OperationsMetrics } from '../components/settings/OperationsMetrics';
import { PersistenceStatus } from '../components/settings/PersistenceStatus';
import { ProfileSection } from '../components/settings/ProfileSection';
import { RoleManagement } from '../components/settings/RoleManagement';
import { ScheduleAutomation } from '../components/settings/ScheduleAutomation';
import { useOperations } from '../components/settings/useOperations';
import { usePreferences } from '../components/settings/usePreferences';
import { useSchedules } from '../components/settings/useSchedules';
import { normalizeRole } from '../utils/settings';

interface SettingsProps {
  user: User;
  isDarkMode: boolean;
  toggleTheme: () => void;
  onLogout: () => void;
}

export const Settings: React.FC<SettingsProps> = ({ user, isDarkMode, toggleTheme, onLogout }) => {
  const prefs = usePreferences(user);
  const roles = prefs.userRoles.map(normalizeRole);
  const isAdmin = roles.includes('admin');
  const canManageOperations = isAdmin || roles.includes('operator');
  const operations = useOperations(user.uid);
  const schedules = useSchedules(user.uid, canManageOperations, operations);
  const [cacheMessage, setCacheMessage] = useState<string | null>(null);

  if (prefs.loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-olive-600" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6 md:space-y-8 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">System Settings</h2>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Manage your profile, visual preferences, and notification controls.
          </p>
        </div>
        <PersistenceStatus status={prefs.status} />
      </div>

      <ProfileSection user={user} />
      <AppearanceSection isDarkMode={isDarkMode} toggleTheme={toggleTheme} />
      <NotificationsSection {...prefs} />
      <AlertTypesSection {...prefs} />

      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Trash2 className="w-5 h-5 text-slate-600 dark:text-slate-300" />
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Data</h3>
        </div>

        <LocalData onLogout={onLogout} onCacheCleared={setCacheMessage} />
        <OperationsActivity history={operations.history} />
        <OperationJobs {...operations} />
        {canManageOperations && <ScheduleAutomation schedules={schedules} />}
        <OperationsMetrics {...operations} />
        {isAdmin && (
          <RoleManagement
            currentUserId={user.uid}
            onOwnRolesChanged={prefs.setUserRoles}
            onRoleUpdated={() => void operations.history.reload({ silent: true })}
          />
        )}

        {cacheMessage && (
          <p className="text-sm text-slate-600 dark:text-slate-300">{cacheMessage}</p>
        )}
      </section>

      <AboutSection email={user.email} userRoles={prefs.userRoles} />
    </div>
  );
};
