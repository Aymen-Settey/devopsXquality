// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// Tests de caractérisation (PA-31) : écrits sur la page AVANT son découpage, ils décrivent ce qu'elle fait.
// Ils passent sans modification sur les deux versions. Firebase et l'API sont remplacés, rien ne part sur le réseau.
const { api, firestore, updateProfile } = vi.hoisted(() => {
  const noms = [
    'createOperationSchedule', 'deleteOperationSchedule', 'fetchOperationHistory', 'fetchOperationJobs',
    'fetchOperationMetrics', 'fetchOperationSchedules', 'fetchUserRoleProfile', 'retryOperationJob',
    'runDueOperationSchedules', 'runOperationScheduleNow', 'updateOperationSchedule', 'updateUserRole',
  ] as const;
  return {
    api: Object.fromEntries(noms.map((n) => [n, vi.fn()])) as Record<(typeof noms)[number], ReturnType<typeof vi.fn>>,
    firestore: { getDoc: vi.fn(), setDoc: vi.fn() },
    updateProfile: vi.fn(),
  };
});
vi.mock('../services/apiService', () => api);
vi.mock('../firestoreDb', () => ({ db: {} }));
vi.mock('firebase/auth', () => ({ updateProfile }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...chemin: string[]) => chemin.join('/'),
  serverTimestamp: () => 'maintenant',
  ...firestore,
}));

import { Settings } from '../pages/Settings';

const job = (id: string, champs = {}) => ({
  id, userId: 'u1', action: 'sync_satellite', status: 'completed', createdAt: '2026-12-20T10:00:00Z', ...champs,
});
const planification = (id: string, champs = {}) => ({
  id, userId: 'u1', action: 'check_alerts', enabled: true, intervalHours: 24, payload: {}, ...champs,
});
const metriques = {
  days: 7, total: 10, completed: 7, failed: 2, running: 1, queued: 3, deadLettered: 5, successRate: 77.77,
  averageDurationSeconds: 12.34,
  byAction: { check_alerts: { total: 6, completed: 5, failed: 1, running: 0, queued: 0, deadLettered: 0 } },
  recentFailures: [{ id: 'f1', action: 'action_inconnue', errorMessage: '', createdAt: '' }],
};

const user = {
  uid: 'u1', email: 'malek@example.com', displayName: 'Malek',
  getIdTokenResult: vi.fn(async () => ({ claims: {} as Record<string, unknown> })),
};
const toggleTheme = vi.fn();
const onLogout = vi.fn();

/** Laisse finir les réponses en cours, puis React applique tout avant de rendre la main. */
const chargement = () => act(async () => { await new Promise((fini) => setTimeout(fini)); });
/** Affiche la page pour un utilisateur, et attend la fin du chargement. */
async function afficher(donnees: Record<string, unknown> | null = { role: 'admin' }, sombre = false) {
  firestore.getDoc.mockResolvedValue({ exists: () => donnees !== null, data: () => donnees });
  const vue = render(<Settings user={user as never} isDarkMode={sombre} toggleTheme={toggleTheme} onLogout={onLogout} />);
  await chargement(); // profil et rôles
  await chargement(); // listes, demandées une fois les rôles connus
  await screen.findByText('System Settings');
  await waitFor(() => expect(vue.container.textContent).not.toMatch(/Loading (operation|automation)/));
  return vue;
}
const cliquer = (nom: string | RegExp, rang = 0) => fireEvent.click(screen.getAllByRole('button', { name: nom })[rang]);
const ecrire = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } });
/** Bloc encadré dont voici le titre. */
const bloc = (titre: string) => within(screen.getByText(titre).closest('.border') as HTMLElement);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  user.getIdTokenResult.mockResolvedValue({ claims: {} });
  firestore.setDoc.mockResolvedValue(undefined);
  updateProfile.mockResolvedValue(undefined);
  api.fetchOperationHistory.mockResolvedValue({ operations: [] });
  api.fetchOperationJobs.mockResolvedValue({ jobs: [] });
  api.fetchOperationSchedules.mockResolvedValue({ schedules: [] });
  api.fetchOperationMetrics.mockResolvedValue(metriques);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('droits', () => {
  it('un utilisateur simple ne voit ni les planifications ni la gestion des rôles', async () => {
    await afficher(null);
    expect(screen.queryByText('Operation Automation')).toBeNull();
    expect(screen.queryByText('Role Management (Admin)')).toBeNull();
    expect(api.fetchOperationSchedules).not.toHaveBeenCalled();
  });

  it('un opérateur voit les planifications, pas la gestion des rôles', async () => {
    await afficher({ roles: [' Operator ', 3] });
    expect(screen.getByText('Operation Automation')).toBeTruthy();
    expect(screen.queryByText('Role Management (Admin)')).toBeNull();
  });

  it('le rôle peut venir du jeton', async () => {
    user.getIdTokenResult.mockResolvedValue({ claims: { isAdmin: true } });
    await afficher({});
    expect(screen.getByText('Role Management (Admin)')).toBeTruthy();
  });

  it('un jeton illisible n’empêche pas la page de s’afficher', async () => {
    user.getIdTokenResult.mockRejectedValue(new Error('jeton'));
    await afficher({ role: 'operator' });
    expect(screen.getByText('operator')).toBeTruthy();
  });
});

describe('profil, thème et session', () => {
  it('enregistre le nom sans espaces autour', async () => {
    await afficher();
    ecrire(screen.getByLabelText('Display Name'), '  Malek F  ');
    cliquer('Save profile');
    await screen.findByText('Profile updated successfully.');
    expect(updateProfile).toHaveBeenCalledWith(user, { displayName: 'Malek F' });
    expect(firestore.setDoc).toHaveBeenCalledWith('users/u1', { displayName: 'Malek F', profileUpdatedAt: 'maintenant' }, { merge: true });
  });

  it('refuse un nom vide et signale un échec', async () => {
    await afficher();
    ecrire(screen.getByLabelText('Display Name'), '   ');
    cliquer('Save profile');
    expect(screen.getByText('Display name cannot be empty.')).toBeTruthy();
    expect(updateProfile).not.toHaveBeenCalled();
    updateProfile.mockRejectedValue(new Error('panne'));
    ecrire(screen.getByLabelText('Display Name'), 'Malek');
    cliquer('Save profile');
    await screen.findByText('Failed to update profile. Please try again.');
  });

  it('change le thème et déconnecte', async () => {
    await afficher(null, true);
    fireEvent.click(bloc('Dark Mode').getByRole('button', { pressed: true }));
    cliquer('Sign out');
    expect(toggleTheme).toHaveBeenCalledOnce();
    expect(onLogout).toHaveBeenCalledOnce();
  });

  it('vide seulement le cache d’OliveGuard, après confirmation', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false);
    localStorage.setItem('oliveguard:a', '1');
    localStorage.setItem('autre', '1');
    sessionStorage.setItem('oliveguard:b', '1');
    await afficher();
    cliquer('Clear cache');
    expect(localStorage.getItem('oliveguard:a')).toBe('1');
    confirmer.mockReturnValue(true);
    cliquer('Clear cache');
    expect(screen.getByText('Cleared 2 local cache items.')).toBeTruthy();
    expect(localStorage.getItem('autre')).toBe('1');
    cliquer('Clear cache');
    expect(screen.getByText('No removable local cache items were found.')).toBeTruthy();
  });
});

describe('préférences de notification', () => {
  const enregistrees = () => firestore.setDoc.mock.calls.at(-1)![1].notificationPrefs;

  it('enregistre chaque réglage', async () => {
    await afficher({ notificationPrefs: { quietHoursStart: 22, quietHoursEnd: 6, enabledTypes: { weather_heat: false } } });
    expect(screen.getByText('Autosave is enabled')).toBeTruthy();
    cliquer('Critical only');
    await screen.findByText('Preferences saved');
    expect(enregistrees()).toMatchObject({ severityThreshold: 'anomaly', quietHoursStart: 22, enabledTypes: { weather_heat: false, vi_decline: true } });
    cliquer('All alerts');
    expect(enregistrees().severityThreshold).toBe('watch');
    fireEvent.click(bloc('Heat Stress').getByRole('button'));
    expect(enregistrees().enabledTypes.weather_heat).toBe(true);
    await waitFor(() => screen.getByText('Preferences saved'));
    // Éteindre le début des heures calmes éteint aussi la fin.
    ecrire(screen.getByLabelText('Start'), '');
    expect(enregistrees()).toMatchObject({ quietHoursStart: null, quietHoursEnd: null });
    ecrire(screen.getByLabelText('End'), '7');
    expect(enregistrees()).toMatchObject({ quietHoursStart: null, quietHoursEnd: 7 });
    fireEvent.click(bloc('Push Notifications').getByRole('button'));
    expect(enregistrees().pushEnabled).toBe(false);
    expect((screen.getByLabelText('Start') as HTMLSelectElement).disabled).toBe(true);
    await waitFor(() => screen.getByText('Preferences saved'));
  });

  it('signale une lecture ou un enregistrement impossible', async () => {
    firestore.setDoc.mockRejectedValue(new Error('panne'));
    await afficher();
    cliquer('Critical only');
    await screen.findByText('Could not save preferences');
    cleanup();
    firestore.getDoc.mockReset();
    firestore.getDoc.mockRejectedValue(new Error('panne'));
    render(<Settings user={user as never} isDarkMode={false} toggleTheme={toggleTheme} onLogout={onLogout} />);
    await screen.findByText('Could not save preferences');
  });
});

describe('historique et tâches', () => {
  it('affiche les opérations et recharge la liste', async () => {
    api.fetchOperationHistory.mockResolvedValue({ operations: [
      { id: 'o1', action: 'role-update', userId: 'u1', status: 'success', date: 'illisible' },
      { id: 'o2', action: 'inconnue', userId: 'u1', status: 'error', date: '2026-12-20T10:00:00Z' },
    ] });
    await afficher(null);
    const activite = bloc('Operations Activity');
    expect(activite.getByText('Role Updated')).toBeTruthy();
    expect(activite.getByText('Unknown time')).toBeTruthy();
    expect(activite.getByText('inconnue')).toBeTruthy();
    fireEvent.click(activite.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.fetchOperationHistory).toHaveBeenCalledTimes(2));
    expect(api.fetchOperationHistory).toHaveBeenCalledWith('u1', 12);
  });

  it('affiche chaque état d’une tâche', async () => {
    api.fetchOperationJobs.mockResolvedValue({ jobs: [
      job('fini0000', { attempt: 1, maxAttempts: 3 }),
      job('court000', { status: 'running' }),
      job('attente0', { status: 'queued', retryScheduleError: 'file pleine' }),
      job('relance0', { status: 'failed', willRetry: true, nextRetryAt: '2026-12-20T10:00:00Z', retryBackoffSeconds: 30, errorMessage: 'délai dépassé' }),
      job('abandon0', { status: 'failed', deadLetteredAt: '2026-12-20T10:00:00Z', deadLetterReason: 'trop d’essais' }),
    ] });
    await afficher(null);
    const texte = screen.getByText('Live Operation Jobs').closest('.border')!.textContent!;
    for (const attendu of ['Attempt 1/3', 'running', 'Retry scheduling issue: file pleine', 'délai dépassé', '(in ~30s)', 'dead-lettered', '(trop d’essais)', 'Retry Dead-letter Job']) {
      expect(texte).toContain(attendu);
    }
    expect(texte).not.toContain('Retry Job');
  });

  it('relance une tâche en échec, et signale un refus', async () => {
    api.fetchOperationJobs.mockResolvedValue({ jobs: [job('echec000', { status: 'failed' })] });
    api.retryOperationJob.mockResolvedValueOnce({});
    await afficher(null);
    cliquer('Retry Job');
    await waitFor(() => expect(api.fetchOperationJobs).toHaveBeenCalledTimes(2));
    expect(api.retryOperationJob).toHaveBeenCalledWith('echec000', 'u1');
    expect(api.fetchOperationHistory).toHaveBeenCalledTimes(2);
    api.retryOperationJob.mockRejectedValueOnce(new Error('refusé'));
    cliquer('Retry Job');
    await screen.findByText('refusé');
  });

  it('signale les listes indisponibles', async () => {
    for (const f of [api.fetchOperationHistory, api.fetchOperationJobs, api.fetchOperationSchedules, api.fetchOperationMetrics]) f.mockRejectedValue(new Error('panne'));
    await afficher();
    for (const m of ['activity', 'jobs', 'schedules', 'metrics']) expect(screen.getByText(`Unable to load operation ${m} right now.`)).toBeTruthy();
  });
});

describe('planifications', () => {
  beforeEach(() => {
    api.fetchOperationSchedules.mockResolvedValue({ schedules: [
      planification('s1', { nextRunAt: '2026-12-20T10:00:00Z', lastRunAt: '2026-12-19T10:00:00Z' }),
      planification('s2', { enabled: false, action: 'compute_health', payload: { groveId: 'g9' } }),
    ] });
  });

  it('affiche la portée et l’état', async () => {
    await afficher();
    const texte = screen.getByText('Operation Automation').closest('.border')!.textContent!;
    for (const attendu of ['Every 24h • Scope: All groves', 'Scope: g9', 'Next run: Paused', 'Last run:', 'enabled', 'paused']) expect(texte).toContain(attendu);
  });

  it('crée une planification après vérification des champs', async () => {
    api.createOperationSchedule.mockResolvedValue({});
    await afficher();
    const [intervalle] = screen.getAllByLabelText('Interval (h)');
    ecrire(intervalle, '200');
    cliquer('Add schedule');
    expect(screen.getByText('Interval must be between 1 and 168 hours.')).toBeTruthy();
    ecrire(intervalle, '12');
    ecrire(screen.getByLabelText('Action'), 'sync_satellite');
    cliquer('Add schedule');
    expect(screen.getByText('Grove ID is required for grove-specific schedule actions.')).toBeTruthy();
    ecrire(screen.getByLabelText('Grove ID (optional)'), ' g1 ');
    cliquer('Add schedule');
    await screen.findByText('Automation schedule created.');
    expect(api.createOperationSchedule).toHaveBeenCalledWith('u1', 'sync_satellite', 12, 'g1', true);
    await waitFor(() => expect(api.fetchOperationMetrics).toHaveBeenCalledTimes(2));
    ecrire(screen.getByLabelText('Action'), 'check_alerts');
    cliquer('Add schedule');
    await waitFor(() => expect(api.createOperationSchedule).toHaveBeenLastCalledWith('u1', 'check_alerts', 12, undefined, true));
    await waitFor(() => expect((screen.getByLabelText('Grove ID (optional)') as HTMLInputElement).value).toBe(''));
  });

  it('modifie, suspend et lance une planification', async () => {
    api.updateOperationSchedule.mockResolvedValue({});
    api.runOperationScheduleNow.mockResolvedValue({ job: { id: 'abcdefghij' } });
    await afficher();
    const champ = screen.getAllByLabelText('Interval (h)')[1];
    ecrire(champ, '0');
    cliquer('Save interval');
    expect(screen.getByText('Interval must be between 1 and 168 hours.')).toBeTruthy();
    ecrire(champ, '48');
    cliquer('Save interval');
    await screen.findByText('Schedule interval updated to 48h.');
    expect(api.updateOperationSchedule).toHaveBeenLastCalledWith('s1', 'u1', { intervalHours: 48 });
    await waitFor(() => expect((screen.getAllByRole('button', { name: 'Pause' })[0] as HTMLButtonElement).disabled).toBe(false));
    cliquer('Pause');
    await screen.findByText('Schedule paused.');
    expect(api.updateOperationSchedule).toHaveBeenLastCalledWith('s1', 'u1', { enabled: false });
    await waitFor(() => expect((screen.getAllByRole('button', { name: 'Run now' })[0] as HTMLButtonElement).disabled).toBe(false));
    cliquer('Run now');
    await screen.findByText('Schedule run queued as job #abcdefgh.');
    cliquer('Enable');
    await screen.findByText('Schedule enabled.');
  });

  it('supprime après confirmation', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false);
    api.deleteOperationSchedule.mockResolvedValue({});
    await afficher();
    cliquer('Delete');
    expect(api.deleteOperationSchedule).not.toHaveBeenCalled();
    confirmer.mockReturnValue(true);
    cliquer('Delete');
    await screen.findByText('Schedule deleted.');
    expect(api.deleteOperationSchedule).toHaveBeenCalledWith('s1', 'u1');
  });

  it('résume le lancement des planifications en attente', async () => {
    api.runDueOperationSchedules.mockResolvedValue({ processed: 2, createdJobs: [{}], skipped: [{}], failures: [{}, {}] });
    await afficher();
    cliquer('Run due now');
    await screen.findByText('Processed 2 due schedules and queued 1 job. 1 schedule skipped. 2 schedules failed.');
    expect(api.runDueOperationSchedules).toHaveBeenCalledWith('u1', 10);
  });

  it('affiche le message d’erreur de chaque action', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await afficher();
    const actions: Array<[string, ReturnType<typeof vi.fn>, string]> = [
      ['Add schedule', api.createOperationSchedule, 'Failed to create operation schedule.'],
      ['Save interval', api.updateOperationSchedule, 'Failed to update schedule interval.'],
      ['Pause', api.updateOperationSchedule, 'Failed to update schedule state.'],
      ['Run now', api.runOperationScheduleNow, 'Failed to run schedule.'],
      ['Delete', api.deleteOperationSchedule, 'Failed to delete schedule.'],
      ['Run due now', api.runDueOperationSchedules, 'Failed to run due schedules.'],
    ];
    for (const [bouton, appel, message] of actions) {
      appel.mockRejectedValueOnce('sans détail');
      cliquer(bouton);
      await screen.findByText(message);
      appel.mockRejectedValueOnce(new Error(`détail ${bouton}`));
      await waitFor(() => expect((screen.getAllByRole('button', { name: bouton })[0] as HTMLButtonElement).disabled).toBe(false));
      cliquer(bouton);
      await screen.findByText(`détail ${bouton}`);
      await waitFor(() => expect((screen.getAllByRole('button', { name: bouton })[0] as HTMLButtonElement).disabled).toBe(false));
    }
  });
});

describe('mesures', () => {
  it('affiche les chiffres et change de période', async () => {
    await afficher(null);
    const texte = screen.getByText('Operations Observability').closest('.border')!.textContent!;
    for (const attendu of ['77.8%', '12.3s', 'Active4', 'Dead-lettered5', 'Total 6 • Completed 5', 'action_inconnue', 'Unknown failure error.', 'Unknown time']) expect(texte).toContain(attendu);
    api.fetchOperationMetrics.mockResolvedValue({ ...metriques, averageDurationSeconds: null, byAction: {}, recentFailures: [] });
    ecrire(screen.getByDisplayValue('Last 7 days'), '30');
    await screen.findByText('N/A');
    expect(api.fetchOperationMetrics).toHaveBeenLastCalledWith('u1', 30);
    expect(screen.getByText('No action-level metrics in this time window.')).toBeTruthy();
    expect(screen.getByText('No failed jobs in this period.')).toBeTruthy();
  });

  it('gère l’absence de mesures', async () => {
    api.fetchOperationMetrics.mockResolvedValue(null);
    await afficher(null);
    expect(screen.getByText('No operation metrics available yet.')).toBeTruthy();
  });
});

describe('gestion des rôles', () => {
  const profil = { userId: 'u2', role: 'Operator', roles: ['operator'], isAdmin: false };

  it('cherche un utilisateur puis change son rôle', async () => {
    api.fetchUserRoleProfile.mockResolvedValue(profil);
    await afficher();
    cliquer('Lookup');
    expect(screen.getByText('Please enter a target user ID.')).toBeTruthy();
    ecrire(screen.getByPlaceholderText('Target user UID'), ' u2 ');
    cliquer('Lookup');
    await screen.findByText('Current: Operator');
    expect(api.fetchUserRoleProfile).toHaveBeenCalledWith('u2');
    const choix = screen.getByLabelText('Assign Role') as HTMLSelectElement;
    expect(choix.value).toBe('operator');
    ecrire(choix, 'admin');
    api.updateUserRole.mockResolvedValueOnce({ ...profil, role: 'admin', isAdmin: true, claimsSynced: true });
    cliquer('Apply Role');
    await screen.findByText('Role updated to admin.');
    expect(api.updateUserRole).toHaveBeenCalledWith('u2', 'admin');
    await waitFor(() => expect(api.fetchOperationHistory).toHaveBeenCalledTimes(2));
    api.updateUserRole.mockResolvedValueOnce({ ...profil, claimsSynced: false });
    cliquer('Apply Role');
    await screen.findByText('Role updated to Operator, but claim sync warning: unknown error.');
    api.updateUserRole.mockRejectedValueOnce(new Error('interdit'));
    cliquer('Apply Role');
    await screen.findByText('interdit');
  });

  it('met à jour ses propres droits', async () => {
    api.fetchUserRoleProfile.mockResolvedValue({ ...profil, userId: 'u1' });
    api.updateUserRole.mockResolvedValue({ ...profil, userId: 'u1', claimsSynced: true });
    await afficher();
    ecrire(screen.getByPlaceholderText('Target user UID'), 'u1');
    cliquer('Lookup');
    await screen.findByText('Current: Operator');
    cliquer('Apply Role');
    await waitFor(() => expect(screen.queryByText('Role Management (Admin)')).toBeNull());
  });

  it('signale une recherche impossible', async () => {
    api.fetchUserRoleProfile.mockRejectedValue('sans détail');
    await afficher();
    ecrire(screen.getByPlaceholderText('Target user UID'), 'u2');
    cliquer('Lookup');
    await screen.findByText('Role lookup failed.');
  });
});
