// @vitest-environment jsdom
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// Tests de caractérisation (PA-31) : écrits sur la page AVANT son découpage, ils passent sans modification après.
const { api, base, auth, toast } = vi.hoisted(() => ({
  api: {
    fetchTreatmentPlans: vi.fn(), updateTreatmentStep: vi.fn(), createTreatmentLog: vi.fn(), fetchTreatmentLogs: vi.fn(),
    uploadStepPhoto: vi.fn(), deleteTreatmentPlan: vi.fn(), deleteTreatmentStep: vi.fn(), completeTreatmentPlan: vi.fn(),
    archiveTreatmentPlan: vi.fn(), unarchiveTreatmentPlan: vi.fn(),
  },
  base: { getDocs: vi.fn(), getDoc: vi.fn() },
  auth: { currentUser: null as null | { uid: string } },
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
vi.mock('../services/apiService', () => api);
vi.mock('../firebaseConfig', () => ({ auth }));
vi.mock('../firestoreDb', () => ({ db: {} }));
vi.mock('sonner', () => ({ toast }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, nom: string) => nom,
  query: (nom: string) => nom,
  where: () => null,
  doc: (_db: unknown, ...chemin: string[]) => chemin.join('/'),
  ...base,
}));

import { Treatments } from '../pages/Treatments';

const MAINTENANT = new Date(2026, 11, 26, 12);
const jour = (n: number) => new Date(2026, 11, 26 + n, 9).toISOString();
const date = (n: number) => new Date(jour(n)).toLocaleDateString();
const faite = {
  id: 's0', order: 0, title: 'Tailler', description: 'Couper les branches', dueDate: jour(-5), completed: true, completedAt: jour(-1),
  product: 'Sécateur', quantity: '1', notes: 'Bien passé', photoUrl: 'https://exemple.test/p.jpg', distanceFromScan: 80,
  completionLocation: { lat: 36.1, lng: 10.2 },
};
const etape = (id: string, order: number, due: number, plus = {}) => ({ id, order, title: `Étape ${order}`, description: 'd', dueDate: jour(due), completed: false, ...plus });
const actif = () => ({
  id: 'p1', userId: 'u1', groveId: 'g1', groveName: 'Nord', diseaseName: 'Peacock Spot', analysisId: 'a1', status: 'active', createdAt: jour(-6),
  scanLocation: { lat: 36.123456, lng: 10.5 }, steps: [etape('s3', 3, 4), etape('s1', 1, -2), { ...faite }, etape('s2', 2, 0)],
});
const plan = (id: string, status: string, steps: unknown[] = [], plus = {}) =>
  ({ id, groveId: 'g2', groveName: `Parcelle ${id}`, diseaseName: 'Aculus', analysisId: `a-${id}`, status, createdAt: jour(-9), steps, ...plus });
const journal = [
  { id: 'l1', groveId: 'g1', groveName: 'Nord', date: jour(-1), treatmentType: 'spray', product: 'Cuivre', quantity: '2L', notes: 'Matin', weatherConditions: { temp: 18, humidity: 60, wind: 3 } },
  { id: 'l2', groveId: 'g2', groveName: 'Sud', date: jour(-2), treatmentType: 'inconnu', product: 'Compost', quantity: '5kg' },
];
const document_ = ({ id, ...champs }: { id: string } & Record<string, unknown>) => ({ id, data: () => champs });
let donnees: Record<string, Array<{ id: string }>>;

async function afficher(adresse = '/treatments') {
  const vue = render(<MemoryRouter initialEntries={[adresse]}><Treatments /></MemoryRouter>);
  await waitFor(() => expect(screen.getByText('Treatment Plans')).toBeTruthy());
  return vue;
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom }) as HTMLButtonElement;
const cliquer = async (nom: string | RegExp) => { await act(async () => { fireEvent.click(bouton(nom)); }); };
const carte = (id: string) => document.getElementById(`plan-${id}`)!;
const ouvrir = (id: string) => fireEvent.click(carte(id).querySelector('button')!);
/** Ligne d'une étape dans un plan ouvert. */
const ligne = (titre: string) => screen.getAllByText(titre).map((e) => e.closest('.relative.flex')).find(Boolean) as HTMLElement;
const pastille = (titre: string) => ligne(titre).querySelector('button')!;
const cocher = async (titre: string) => { await act(async () => { fireEvent.click(pastille(titre)); }); };
const remplir = (champ: HTMLElement, value: string) => fireEvent.change(champ, { target: { value } });
const formulaire = (appel = 0) => Object.fromEntries((api.createTreatmentLog.mock.calls[appel][0] as FormData).entries());

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn(() => 'blob:apercu');
  auth.currentUser = { uid: 'u1' };
  donnees = { groves: [{ id: 'g1', name: 'Nord' }, { id: 'g2', name: 'Sud' }] as never, analysis_history: [] };
  base.getDocs.mockImplementation(async (nom: string) => ({ docs: donnees[nom].map(document_) }));
  api.fetchTreatmentPlans.mockResolvedValue({ plans: [actif()] });
  api.fetchTreatmentLogs.mockResolvedValue({ logs: journal });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('plans', () => {
  it('affiche les compteurs et le résumé de chaque plan', async () => {
    api.fetchTreatmentPlans.mockResolvedValue([actif(), plan('p2', 'completed', [{ ...faite, completedAt: jour(-30) }]), plan('p3', 'archived')]);
    await afficher();
    const compteur = (nom: string) => screen.getByText(nom).nextElementSibling!.textContent;
    expect(['Active Plans', 'Overdue Steps', 'Completed This Week'].map(compteur)).toEqual(['1', '1', '1']);
    ['Active', '1/4 steps', 'Tree at 36.12346, 10.50000'].forEach((texte) => expect(within(carte('p1')).getByText(texte)).toBeTruthy());
    expect(within(carte('p1')).getByRole('link').getAttribute('href')).toBe('/history/a1');
    ['Completed', '1/1 steps'].forEach((texte) => expect(within(carte('p2')).getByText(texte)).toBeTruthy());
    ['Archived', '0/0 steps'].forEach((texte) => expect(within(carte('p3')).getByText(texte)).toBeTruthy());
  });

  it('gère une liste vide, une lecture impossible et un visiteur non connecté', async () => {
    api.fetchTreatmentPlans.mockResolvedValue({ plans: [] });
    await afficher();
    expect(screen.getByText('No treatment plans yet')).toBeTruthy();
    cleanup();
    api.fetchTreatmentPlans.mockRejectedValue(new Error('panne'));
    await afficher();
    expect(screen.getByText('No treatment plans yet')).toBeTruthy();
    cleanup();
    auth.currentUser = null;
    api.fetchTreatmentPlans.mockClear();
    await afficher();
    expect(api.fetchTreatmentPlans).not.toHaveBeenCalled();
  });

  it("trie les étapes, affiche l'échéance et verrouille les suivantes", async () => {
    await afficher();
    ouvrir('p1');
    const titres = ['Tailler', 'Étape 1', 'Étape 2', 'Étape 3'];
    expect([...carte('p1').querySelectorAll('.relative.flex .text-sm')].map((e) => e.textContent)).toEqual(titres);
    ['Done', 'Overdue', 'Due today', date(4)].forEach((texte, i) => expect(within(ligne(titres[i])).getByText(texte)).toBeTruthy());
    expect(titres.map((t) => pastille(t).disabled)).toEqual([false, false, true, true]);
    ['Sécateur', '1', 'Bien passé', /Applied 80m from scan point\s*\(far from target\)/].forEach((texte) => expect(within(ligne('Tailler')).getByText(texte)).toBeTruthy());
    expect(within(ligne('Tailler')).getByAltText('Step photo').getAttribute('src')).toBe(faite.photoUrl);
    ouvrir('p1');
    expect(screen.queryByText('Étape 1')).toBeNull();
  });

  it("retrouve l'analyse des anciens plans", async () => {
    api.fetchTreatmentPlans.mockResolvedValue({ plans: [plan('p2', 'active', [], { analysisId: undefined, scanLocation: { lat: 1, lng: 2 } }), plan('p3', 'active', [], { analysisId: undefined, diseaseName: 'Autre', scanLocation: { lat: 1, lng: 2 } })] });
    donnees.analysis_history = [{ id: 'trouvee', groveId: 'g2', diseaseName: 'Aculus' }] as never;
    await afficher();
    expect(['p2', 'p3'].map((id) => within(carte(id)).getByRole('link').getAttribute('href'))).toEqual(['/history/trouvee', '/satellite']);
  });
});

describe("arrivée depuis une analyse (?scanId=)", () => {
  const ouvert = () => screen.queryByText('Étape 1') !== null;

  it("ouvre le plan lié et le fait défiler à l'écran", async () => {
    await afficher('/treatments?scanId=a1');
    expect(ouvert()).toBe(true);
    expect(carte('p1').className).toContain('ring-2');
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' }));
  });

  it('cherche sinon par parcelle et maladie', async () => {
    base.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ groveId: 'g1', diseaseName: 'Peacock Spot' }) });
    await afficher('/treatments?scanId=autre');
    expect(base.getDoc).toHaveBeenCalledWith('analysis_history/autre');
    expect(ouvert()).toBe(true);
  });

  it("n'ouvre rien si l'analyse est absente ou illisible", async () => {
    base.getDoc.mockResolvedValue({ exists: () => false });
    await afficher('/treatments?scanId=autre');
    expect(ouvert()).toBe(false);
    cleanup();
    base.getDoc.mockRejectedValue(new Error('panne'));
    await afficher('/treatments?scanId=autre');
    expect(ouvert()).toBe(false);
  });
});

describe('actions sur un plan', () => {
  it.each([
    ['active', 'Complete Treatment', 'completeTreatmentPlan', 'Completed', 'Failed to complete treatment plan.'],
    ['completed', 'Archive (hide from map)', 'archiveTreatmentPlan', 'Archived', 'Failed to archive plan.'],
    ['archived', 'Unarchive (show on map)', 'unarchiveTreatmentPlan', 'Completed', 'Failed to unarchive plan.'],
  ] as const)('%s : %s', async (status, action, appel, etat, erreur) => {
    api.fetchTreatmentPlans.mockResolvedValue({ plans: [plan('p2', status, [faite])] });
    api[appel].mockRejectedValueOnce(new Error('panne'));
    await afficher();
    ouvrir('p2');
    await cliquer(action);
    expect(toast.error).toHaveBeenCalledWith(erreur);
    await cliquer(action);
    expect(api[appel]).toHaveBeenLastCalledWith('p2');
    expect(within(carte('p2')).getByText(etat)).toBeTruthy();
    expect(screen.queryByRole('button', { name: action })).toBeNull();
  });

  it('ne propose de terminer que si toutes les étapes sont faites', async () => {
    api.fetchTreatmentPlans.mockResolvedValue({ plans: [actif(), plan('p2', 'active')] });
    await afficher();
    ouvrir('p1');
    expect(screen.queryByText('Complete Treatment')).toBeNull();
    ouvrir('p2');
    expect(screen.queryByText('Étape 1')).toBeNull();
    expect(screen.queryByText('Complete Treatment')).toBeNull();
  });

  it('supprime un plan après confirmation', async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    api.deleteTreatmentPlan.mockRejectedValueOnce(new Error('panne'));
    await afficher();
    ouvrir('p1');
    await cliquer('Delete this plan');
    expect(api.deleteTreatmentPlan).not.toHaveBeenCalled();
    await cliquer('Delete this plan');
    expect(toast.error).toHaveBeenCalledWith('Failed to delete plan.');
    await cliquer('Delete this plan');
    expect(window.confirm).toHaveBeenLastCalledWith('Delete treatment plan for "Peacock Spot" at Nord? This cannot be undone.');
    expect(screen.getByText('No treatment plans yet')).toBeTruthy();
  });

  it('supprime une étape et renumérote les autres', async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    api.deleteTreatmentStep.mockRejectedValueOnce(new Error('panne'));
    await afficher();
    ouvrir('p1');
    const supprimer = async () => { await act(async () => { fireEvent.click(within(ligne('Étape 1')).getByTitle('Delete this step')); }); };
    await supprimer();
    expect(api.deleteTreatmentStep).not.toHaveBeenCalled();
    await supprimer();
    expect(toast.error).toHaveBeenCalledWith('Failed to delete step.');
    await supprimer();
    expect(api.deleteTreatmentStep).toHaveBeenLastCalledWith('p1', 's1');
    expect(screen.queryByText('Étape 1')).toBeNull();
    expect(within(carte('p1')).getByText('1/3 steps')).toBeTruthy();
  });
});

describe('terminer une étape', () => {
  it('envoie la photo, enregistre et ajoute une ligne au journal', async () => {
    api.uploadStepPhoto.mockResolvedValue({ photoUrl: 'https://exemple.test/neuve.jpg' });
    await afficher();
    ouvrir('p1');
    await cocher('Étape 1');
    expect((screen.getByLabelText('Product used') as HTMLInputElement).value).toBe('Étape 1');
    const photo = new File(['x'], 'p.jpg');
    fireEvent.change(screen.getByLabelText('Photo proof (recommended)'), { target: { files: [] } });
    expect(screen.queryByAltText('Preview')).toBeNull();
    fireEvent.change(screen.getByLabelText('Photo proof (recommended)'), { target: { files: [photo] } });
    expect(screen.getByAltText('Preview').getAttribute('src')).toBe('blob:apercu');
    remplir(screen.getByLabelText('Notes (optional)'), 'Fait');
    remplir(screen.getByLabelText('Product used'), 'Cuivre');
    remplir(screen.getByLabelText('Quantity'), '2L');
    await cliquer('Mark as Done');
    expect(api.uploadStepPhoto).toHaveBeenCalledWith('p1', 's1', photo);
    expect(api.updateTreatmentStep).toHaveBeenCalledWith('p1', 's1', {
      completed: true, completedAt: MAINTENANT.toISOString(), notes: 'Fait', photoUrl: 'https://exemple.test/neuve.jpg', product: 'Cuivre', quantity: '2L',
    });
    expect(formulaire()).toEqual({
      userId: 'u1', groveId: 'g1', groveName: 'Nord', date: '2026-12-26', treatmentType: 'other', product: 'Cuivre', quantity: '2L',
      targetDisease: 'Peacock Spot', notes: 'Fait', planId: 'p1', stepId: 's1',
    });
    expect(toast.success).toHaveBeenCalledWith('Step completed.');
    expect(api.fetchTreatmentLogs).toHaveBeenCalledTimes(2);
    expect(within(ligne('Étape 1')).getByText('Done')).toBeTruthy();
    expect(pastille('Étape 2').disabled).toBe(false);
    expect(screen.queryByText('Complete Step')).toBeNull();
  });

  it('refuse une note trop longue, puis enregistre sans photo ni note', async () => {
    api.fetchTreatmentPlans.mockResolvedValue({ plans: [{ ...actif(), diseaseName: '' }] });
    await afficher();
    ouvrir('p1');
    await cocher('Étape 1');
    remplir(screen.getByLabelText('Notes (optional)'), 'x'.repeat(1001));
    remplir(screen.getByLabelText('Product used'), 'x'.repeat(500));
    remplir(screen.getByLabelText('Quantity'), 'x'.repeat(500));
    await cliquer('Mark as Done');
    expect(api.updateTreatmentStep).not.toHaveBeenCalled();
    expect(document.querySelectorAll('.text-red-500.mt-1')).toHaveLength(3);
    remplir(screen.getByLabelText('Notes (optional)'), '');
    remplir(screen.getByLabelText('Product used'), '');
    remplir(screen.getByLabelText('Quantity'), '');
    await cliquer('Mark as Done');
    expect(api.uploadStepPhoto).not.toHaveBeenCalled();
    expect(formulaire()).toEqual({
      userId: 'u1', groveId: 'g1', groveName: 'Nord', date: '2026-12-26', treatmentType: 'other', product: 'Étape 1', quantity: '', planId: 'p1', stepId: 's1',
    });
  });

  it("garde la fenêtre ouverte après une erreur, et la vide à l'annulation", async () => {
    api.updateTreatmentStep.mockRejectedValueOnce(new Error('panne'));
    await afficher();
    ouvrir('p1');
    await cocher('Étape 1');
    remplir(screen.getByLabelText('Notes (optional)'), 'Fait');
    await cliquer('Mark as Done');
    expect(toast.error).toHaveBeenCalledWith('Failed to complete step.');
    expect((screen.getByLabelText('Notes (optional)') as HTMLTextAreaElement).value).toBe('Fait');
    await cliquer('Cancel');
    await cocher('Étape 1');
    expect((screen.getByLabelText('Notes (optional)') as HTMLTextAreaElement).value).toBe('');
  });

  it("n'écrit pas dans le journal si la session est fermée, et montre l'attente", async () => {
    let finir!: (v: unknown) => void;
    api.updateTreatmentStep.mockReturnValue(new Promise((r) => { finir = r; }));
    await afficher();
    ouvrir('p1');
    await cocher('Étape 1');
    auth.currentUser = null;
    await cliquer('Mark as Done');
    expect(bouton('Completing...').disabled).toBe(true);
    await act(async () => finir({}));
    expect(api.createTreatmentLog).not.toHaveBeenCalled();
    expect(within(ligne('Étape 1')).getByText('Done')).toBeTruthy();
  });
});

describe("détail d'une étape faite", () => {
  it('affiche puis modifie le détail', async () => {
    api.updateTreatmentStep.mockRejectedValueOnce(new Error('panne'));
    await afficher();
    ouvrir('p1');
    await cocher('Tailler');
    [`Completed ${date(-1)}`, '80m (far)', '36.10000, 10.20000', 'Nord · Peacock Spot'].forEach((texte) => expect(screen.getByText(texte)).toBeTruthy());
    expect(screen.getByAltText('Step proof').getAttribute('src')).toBe(faite.photoUrl);
    remplir(screen.getByPlaceholderText('Product used'), 'Scie');
    remplir(screen.getByPlaceholderText('e.g. 50L'), '3');
    remplir(screen.getByPlaceholderText('Add or update notes...'), 'Corrigé');
    await cliquer('Save Changes');
    expect(toast.error).toHaveBeenCalledWith('Failed to save.');
    await cliquer('Save Changes');
    expect(api.updateTreatmentStep).toHaveBeenLastCalledWith('p1', 's0', { notes: 'Corrigé', product: 'Scie', quantity: '3' });
    ['Scie', '3', 'Corrigé'].forEach((texte) => expect(within(ligne('Tailler')).getByText(texte)).toBeTruthy());
    expect(screen.queryByText('Save Changes')).toBeNull();
  });

  it("n'affiche que ce qui existe", async () => {
    api.fetchTreatmentPlans.mockResolvedValue({ plans: [plan('p2', 'active', [etape('s1', 1, 0, { completed: true, distanceFromScan: 10 })]), plan('p4', 'active', [etape('s9', 9, 0, { completed: true, quantity: '4' })])] });
    await afficher();
    ouvrir('p2');
    expect(within(ligne('Étape 1')).getByText('Applied 10m from scan point')).toBeTruthy();
    await cocher('Étape 1');
    expect(screen.getByText('10m')).toBeTruthy();
    ['Photo Proof', 'Applied at'].forEach((texte) => expect(screen.queryByText(texte)).toBeNull());
    await cliquer('Close');
    ouvrir('p4');
    expect(within(ligne('Étape 9')).getByText('4')).toBeTruthy();
    await cocher('Étape 9');
    expect(screen.queryByText('Distance from scan:')).toBeNull();
  });

  it('annule une étape faite après confirmation et rouvre le plan', async () => {
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    api.updateTreatmentStep.mockRejectedValueOnce(new Error('panne'));
    api.fetchTreatmentPlans.mockResolvedValue({ plans: [plan('p2', 'completed', [faite]), actif()] });
    await afficher();
    ouvrir('p2');
    await cocher('Tailler');
    await cliquer('Mark as Incomplete');
    expect(api.updateTreatmentStep).not.toHaveBeenCalled();
    await cliquer('Mark as Incomplete');
    expect(toast.error).toHaveBeenCalledWith('Failed to undo.');
    await cliquer('Mark as Incomplete');
    expect(api.updateTreatmentStep).toHaveBeenLastCalledWith('p2', 's0', { completed: false });
    expect(within(carte('p2')).getByText('Active')).toBeTruthy();
    expect(within(ligne('Tailler')).getByText('Overdue')).toBeTruthy();
    expect(within(carte('p1')).getByText('1/4 steps')).toBeTruthy();
  });
});

describe('journal', () => {
  const lignes = () => [...document.querySelectorAll('.divide-y > div')];
  const [parcelle, type] = [0, 1].map((i) => () => screen.getAllByRole('combobox')[i]);

  it('affiche et filtre les traitements', async () => {
    await afficher();
    await cliquer('Treatment Log');
    expect(lignes()).toHaveLength(2);
    ['18°C 60% 3m/s', date(-1), `${date(-1)} - Nord`, 'Cuivre (2L)'].forEach((texte) => expect(within(lignes()[0] as HTMLElement).getByText(texte)).toBeTruthy());
    expect(within(lignes()[1] as HTMLElement).getAllByText('—')).toHaveLength(2);
    remplir(parcelle(), 'g1');
    expect(lignes()).toHaveLength(1);
    remplir(type(), 'pruning');
    expect(screen.getByText('No treatment logs yet')).toBeTruthy();
    await cliquer('Plans');
    expect(screen.getByText('Active Plans')).toBeTruthy();
  });

  it('refuse un formulaire incomplet, puis enregistre', async () => {
    await afficher();
    await cliquer('Treatment Log');
    await cliquer('Add Log');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-12-26');
    remplir(screen.getByLabelText('Notes (optional)'), 'x'.repeat(1001));
    remplir(screen.getByLabelText('Quantity (optional)'), 'x'.repeat(500));
    await cliquer('Save Log');
    ['Select a grove', 'Product name is required (at least 2 characters)', 'Notes too long (max 1000 chars)'].forEach((texte) => expect(screen.getByText(texte)).toBeTruthy());
    expect(document.querySelectorAll('.text-red-500.mt-1')).toHaveLength(4);
    remplir(screen.getByLabelText('Date'), '2026-12-20');
    remplir(screen.getByLabelText(/^Grove/), 'g2');
    await cliquer('Pruning');
    expect(bouton('Pruning').getAttribute('aria-pressed')).toBe('true');
    remplir(screen.getByLabelText(/^Product/), 'Sécateur');
    remplir(screen.getByLabelText('Quantity (optional)'), '1');
    remplir(screen.getByLabelText('Target Disease (optional)'), 'Aculus');
    remplir(screen.getByLabelText('Notes (optional)'), 'ok');
    await cliquer('Save Log');
    expect(formulaire()).toEqual({
      userId: 'u1', groveId: 'g2', groveName: 'Sud', date: '2026-12-20', treatmentType: 'pruning', product: 'Sécateur', quantity: '1', targetDisease: 'Aculus', notes: 'ok',
    });
    expect(toast.success).toHaveBeenCalledWith('Treatment saved.');
    await waitFor(() => expect(api.fetchTreatmentPlans).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('New Treatment Log')).toBeNull();
    await cliquer('Add Log');
    expect((screen.getByLabelText(/^Product/) as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText(/^Grove/) as HTMLSelectElement).value).toBe('g2');
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('2026-12-20');
  });

  it("garde la saisie après une erreur ou un changement d'onglet", async () => {
    api.createTreatmentLog.mockRejectedValueOnce(new Error('panne'));
    await afficher();
    await cliquer('Treatment Log');
    await cliquer('Add Log');
    remplir(screen.getByLabelText(/^Grove/), 'g1');
    remplir(screen.getByLabelText(/^Product/), 'Cuivre');
    await cliquer('Save Log');
    expect(formulaire()).toEqual({ userId: 'u1', groveId: 'g1', groveName: 'Nord', date: '2026-12-26', treatmentType: 'spray', product: 'Cuivre', quantity: '' });
    expect(toast.error).toHaveBeenCalledWith('Failed to create treatment log.');
    await cliquer('Plans');
    await cliquer('Treatment Log');
    expect((screen.getByLabelText(/^Product/) as HTMLInputElement).value).toBe('Cuivre');
    await cliquer('Cancel');
    await cliquer('Add Log');
    expect((screen.getByLabelText(/^Product/) as HTMLInputElement).value).toBe('Cuivre');
    auth.currentUser = null;
    await cliquer('Save Log');
    expect(api.createTreatmentLog).toHaveBeenCalledTimes(1);
  });
});
