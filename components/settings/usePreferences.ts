import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firestoreDb';
import {
  DEFAULT_PREFERENCES, extractRoleLabels, mergePreferences, withQuietHour,
  type NotificationPrefs, type QuietHourKey,
} from '../../utils/settings';

async function readClaimRoles(user: User): Promise<string[]> {
  try {
    const tokenResult = await user.getIdTokenResult();
    return extractRoleLabels(tokenResult.claims as unknown as Record<string, unknown>);
  } catch (error) {
    console.warn('Unable to read token claims for role display:', error);
    return [];
  }
}

/** Préférences de notification et rôles de l'utilisateur, lus dans Firestore et enregistrés à chaque changement. */
export function usePreferences(user: User) {
  const [preferences, setPreferences] = useState<NotificationPrefs>(DEFAULT_PREFERENCES);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadPreferences = async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        const userData = snap.exists() ? snap.data() : null;
        const claimRoles = await readClaimRoles(user);
        const docRoles = extractRoleLabels(userData as Record<string, unknown> | null);
        if (mounted) {
          setPreferences(mergePreferences(userData?.notificationPrefs));
          setUserRoles(Array.from(new Set([...docRoles, ...claimRoles])));
          setSaveState('idle');
        }
      } catch (error) {
        console.error('Failed to load notification preferences:', error);
        if (mounted) setSaveState('error');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadPreferences();
    return () => {
      mounted = false;
    };
  }, [user.uid]);

  const persistPreferences = async (nextPrefs: NotificationPrefs) => {
    setPreferences(nextPrefs);
    setSaving(true);
    setSaveState('idle');
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        { notificationPrefs: nextPrefs, notificationPrefsUpdatedAt: serverTimestamp() },
        { merge: true },
      );
      setSaveState('saved');
    } catch (error) {
      console.error('Failed to save notification preferences:', error);
      setSaveState('error');
    } finally {
      setSaving(false);
    }
  };

  const updatePrefs = (updater: (current: NotificationPrefs) => NotificationPrefs) => {
    void persistPreferences(updater(preferences));
  };
  const updateQuietHour = (key: QuietHourKey, value: string) => {
    updatePrefs((current) => withQuietHour(current, key, value));
  };

  const status: 'idle' | 'saved' | 'error' | 'saving' = saving ? 'saving' : saveState;
  return { preferences, updatePrefs, updateQuietHour, userRoles, setUserRoles, loading, status };
}

export type Preferences = ReturnType<typeof usePreferences>;
