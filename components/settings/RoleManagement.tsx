import React, { useState } from 'react';
import { RefreshCw, Shield } from 'lucide-react';
import { fetchUserRoleProfile, updateUserRole } from '../../services/apiService';
import type { UserRoleProfile, UserRoleValue } from '../../types';
import { normalizeRole } from '../../utils/settings';
import { BusyIcon, ErrorBox } from './ui';

function RoleEditor({ profile, value, onChange, saving, message, onApply }: {
  profile: UserRoleProfile;
  value: UserRoleValue;
  onChange: (value: UserRoleValue) => void;
  saving: boolean;
  message: string | null;
  onApply: () => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Target User</p>
          <p className="text-sm text-slate-800 dark:text-slate-100 break-all">{profile.userId}</p>
        </div>
        <span className={`text-xs font-semibold uppercase px-2 py-1 rounded-full ${profile.isAdmin
          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
          : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
          }`}>
          Current: {profile.role}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
        <label className="block">
          <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">Assign Role</span>
          <select
            value={value}
            onChange={(event) => onChange(normalizeRole(event.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
          >
            <option value="user">user</option>
            <option value="operator">operator</option>
            <option value="admin">admin</option>
          </select>
        </label>
        <button
          type="button"
          onClick={onApply}
          disabled={saving}
          className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70"
        >
          <BusyIcon busy={saving} icon={Shield} className="w-4 h-4" />
          Apply Role
        </button>
      </div>

      {message && (
        <p className="text-xs text-slate-600 dark:text-slate-300">{message}</p>
      )}
    </div>
  );
}

export function RoleManagement({ currentUserId, onOwnRolesChanged, onRoleUpdated }: {
  currentUserId: string;
  onOwnRolesChanged: (roles: string[]) => void;
  onRoleUpdated: () => void;
}) {
  const [roleTargetUserId, setRoleTargetUserId] = useState('');
  const [roleLookupLoading, setRoleLookupLoading] = useState(false);
  const [roleLookupError, setRoleLookupError] = useState<string | null>(null);
  const [roleLookupResult, setRoleLookupResult] = useState<UserRoleProfile | null>(null);
  const [roleUpdateValue, setRoleUpdateValue] = useState<UserRoleValue>('user');
  const [roleUpdateSaving, setRoleUpdateSaving] = useState(false);
  const [roleUpdateMessage, setRoleUpdateMessage] = useState<string | null>(null);

  const handleLookupRole = async () => {
    const target = roleTargetUserId.trim();
    if (!target) {
      setRoleLookupError('Please enter a target user ID.');
      return;
    }

    setRoleLookupLoading(true);
    setRoleLookupError(null);
    setRoleUpdateMessage(null);
    try {
      const profile = await fetchUserRoleProfile(target);
      setRoleLookupResult(profile);
      setRoleUpdateValue(normalizeRole(profile.role));
    } catch (error) {
      console.error('Role lookup failed:', error);
      setRoleLookupResult(null);
      setRoleLookupError(error instanceof Error ? error.message : 'Role lookup failed.');
    } finally {
      setRoleLookupLoading(false);
    }
  };

  const handleUpdateRole = async () => {
    const target = roleLookupResult?.userId || roleTargetUserId.trim();
    if (!target) {
      setRoleLookupError('Please enter a target user ID before updating.');
      return;
    }

    setRoleUpdateSaving(true);
    setRoleUpdateMessage(null);
    setRoleLookupError(null);
    try {
      const result = await updateUserRole(target, roleUpdateValue);
      setRoleLookupResult(result);
      if (target === currentUserId) {
        onOwnRolesChanged(result.roles);
      }

      if (result.claimsSynced) {
        setRoleUpdateMessage(`Role updated to ${result.role}.`);
      } else {
        setRoleUpdateMessage(`Role updated to ${result.role}, but claim sync warning: ${result.claimsError ?? 'unknown error'}.`);
      }

      onRoleUpdated();
    } catch (error) {
      console.error('Role update failed:', error);
      setRoleUpdateMessage(error instanceof Error ? error.message : 'Role update failed.');
    } finally {
      setRoleUpdateSaving(false);
    }
  };

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Role Management (Admin)</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Lookup a user by UID and assign access roles.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
        <input
          type="text"
          value={roleTargetUserId}
          onChange={(event) => setRoleTargetUserId(event.target.value)}
          placeholder="Target user UID"
          className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
        />
        <button
          type="button"
          onClick={() => void handleLookupRole()}
          disabled={roleLookupLoading}
          className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium inline-flex items-center justify-center gap-2"
        >
          <BusyIcon busy={roleLookupLoading} icon={RefreshCw} className="w-4 h-4" />
          Lookup
        </button>
      </div>

      {roleLookupError && <ErrorBox>{roleLookupError}</ErrorBox>}

      {roleLookupResult && (
        <RoleEditor
          profile={roleLookupResult}
          value={roleUpdateValue}
          onChange={setRoleUpdateValue}
          saving={roleUpdateSaving}
          message={roleUpdateMessage}
          onApply={() => void handleUpdateRole()}
        />
      )}
    </div>
  );
}
