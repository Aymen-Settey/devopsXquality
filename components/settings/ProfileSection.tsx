import React, { useEffect, useState } from 'react';
import { Save, User as UserIcon } from 'lucide-react';
import { updateProfile, type User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firestoreDb';
import { BusyIcon } from './ui';

export function ProfileSection({ user }: { user: User }) {
  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);

  useEffect(() => {
    setDisplayName(user.displayName ?? '');
  }, [user.displayName]);

  const handleSaveProfile = async () => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      setProfileMessage('Display name cannot be empty.');
      return;
    }

    setProfileSaving(true);
    setProfileMessage(null);

    try {
      await updateProfile(user, { displayName: trimmed });
      await setDoc(
        doc(db, 'users', user.uid),
        { displayName: trimmed, profileUpdatedAt: serverTimestamp() },
        { merge: true },
      );
      setProfileMessage('Profile updated successfully.');
    } catch (error) {
      console.error('Failed to update profile:', error);
      setProfileMessage('Failed to update profile. Please try again.');
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-5 md:p-6">
      <div className="flex flex-col lg:flex-row lg:items-center gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-14 w-14 rounded-xl bg-olive-100 dark:bg-olive-900/40 flex items-center justify-center flex-shrink-0">
            <UserIcon className="w-7 h-7 text-olive-700 dark:text-olive-300" />
          </div>
          <div className="min-w-0">
            <p className="text-lg font-semibold text-slate-900 dark:text-white truncate">
              {displayName.trim() || user.displayName || 'OliveGuard User'}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
          </div>
        </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
          <label className="block">
            <span className="text-xs uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">
              Display Name
            </span>
            <input
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-olive-500"
            />
          </label>
          <button
            type="button"
            onClick={handleSaveProfile}
            disabled={profileSaving}
            className="h-10 px-4 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70"
          >
            <BusyIcon busy={profileSaving} icon={Save} className="w-4 h-4" />
            Save profile
          </button>
        </div>
      </div>

      {profileMessage && (
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{profileMessage}</p>
      )}
    </section>
  );
}
