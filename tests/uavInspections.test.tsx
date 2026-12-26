// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within, type Matcher } from '@testing-library/react';

// Tests de caractérisation (PA-31) : écrits sur la page AVANT son découpage, ils passent sans modification après.
const { api, base, auth } = vi.hoisted(() => ({
  api: { generateUavFlightPlan: vi.fn(), uploadUavOrthomosaic: vi.fn(), analyzeUavInspection: vi.fn() },
  base: { getDocs: vi.fn(), addDoc: vi.fn(), updateDoc: vi.fn() },
  auth: { currentUser: null as null | { uid: string } },
}));
vi.mock('../services/apiService', () => api);
vi.mock('../firebaseConfig', () => ({ auth }));
vi.mock('../firestoreDb', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, nom: string) => nom,
  query: (nom: string) => nom,
  where: () => null,
  orderBy: () => null,
  doc: (_db: unknown, ...chemin: string[]) => chemin.join('/'),
  serverTimestamp: () => 'maintenant',
  arrayUnion: (...ajouts: unknown[]) => ({ ajouts }),
  ...base,
}));
vi.mock('../components/map/MapView', () => ({ MapView: ({ children, zoom }: { children: React.ReactNode; zoom: number }) => <div data-testid="carte">{zoom}{children}</div> }));
vi.mock('../components/map/CrownOverlay', () => ({ CrownOverlay: (props: object) => <i data-testid="couronnes">{JSON.stringify(props)}</i> }));

import { UAVInspections } from '../pages/UAVInspections';

const plan = { waypointCount: 12, areaHa: 2.5, totalLengthM: 1234, estimatedDurationMin: 7.25, swathSpacingM: 9.5 };
const complete = {
  id: 'i1', groveName: 'Nord', groveId: 'g1', status: 'in_progress', plannedDate: '2026-12-20T12:00:00', notes: 'Vol du matin', flightPlan: plan,
  artifacts: [
    { id: 'a1', fileName: 'ortho.tif', mimeType: 'image/tiff', size: 2048, source: 'auto', status: 'reviewed', uploadedAt: 'x', url: 'https://exemple.test/a1' },
    { size: 15 * 1024 * 1024, status: 'processing' },
    {},
  ],
  resultsSummary: { treesAnalyzed: 10, anomalyTrees: 3, healthyTrees: 7, avgConfidence: 88.25, generatedAt: '2026-12-20' },
};
const vide = { id: 'i2', status: 'inconnu', plannedDate: null };
const alerte = { id: 'al1', groveName: 'Sud', groveId: 'g2', severity: 'anomaly', message: 'NDVI en baisse' };
const document_ = ({ id, ...champs }: { id: string } & Record<string, unknown>) => ({ id, data: () => champs });
let donnees: Record<string, Array<{ id: string }>>;

async function afficher(choix?: string) {
  const vue = render(<UAVInspections />);
  await waitFor(() => expect(screen.queryByText('Loading...')).toBeNull());
  if (choix) choisir(choix);
  return vue;
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom }) as HTMLButtonElement;
const cliquer = async (nom: string | RegExp) => { await act(async () => { fireEvent.click(bouton(nom)); }); };
/** Ouvre ou ferme une inspection depuis la liste. */
const choisir = (nom: string) => fireEvent.click(screen.getAllByText(nom).map((e) => e.closest('button')).find(Boolean)!);
const remplir = (libelle: string, value: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value } });
const section = (titre: Matcher) => screen.getByText(titre).closest('section')!;
const fichiers = (titre: string, ...files: File[]) => fireEvent.change(section(titre).querySelector('input[type=file]')!, { target: { files } });
const ecritures = () => base.updateDoc.mock.calls;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  auth.currentUser = { uid: 'u1' };
  donnees = { uav_inspections: [complete, vide], alerts: [alerte] };
  base.getDocs.mockImplementation(async (nom: string) => ({ docs: donnees[nom].map(document_) }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('liste', () => {
  it('affiche les inspections, avec des valeurs par défaut pour un document incomplet', async () => {
    await afficher();
    const [nord, sansNom] = ['Nord', 'Unknown Grove'].map((nom) => within(screen.getByText(nom).closest('button')!));
    ['In Progress', 'Reviewed', '3 artifacts', 'Vol du matin', '10', '3', '7', new Date(complete.plannedDate).toLocaleDateString()]
      .forEach((texte) => expect(nord.getByText(texte)).toBeTruthy());
    ['Planned', 'No Upload', '0 artifacts', 'TBD', 'No summary saved yet.'].forEach((texte) => expect(sansNom.getByText(texte)).toBeTruthy());
  });

  it("déduit l'état du traitement et lit les dates de Firebase", async () => {
    const jour = new Date(2026, 11, 24);
    donnees.uav_inspections = [
      { id: 'a', groveName: 'A', artifacts: [{}], plannedDate: { toDate: () => jour } },
      { id: 'b', groveName: 'B', processingStatus: 'processing', artifacts: 'illisible', plannedDate: 'illisible' },
    ] as never;
    await afficher();
    const [a, b] = ['A', 'B'].map((nom) => within(screen.getByText(nom).closest('button')!));
    ['Uploaded', '1 artifact', jour.toLocaleDateString()].forEach((texte) => expect(a.getByText(texte)).toBeTruthy());
    ['Processing', '0 artifacts', 'TBD'].forEach((texte) => expect(b.getByText(texte)).toBeTruthy());
  });

  it('gère une liste vide et une lecture impossible', async () => {
    donnees = { uav_inspections: [], alerts: [] };
    await afficher();
    expect(screen.getByText('No inspection plans yet')).toBeTruthy();
    expect(screen.getByText('No active alerts')).toBeTruthy();
    cleanup();
    base.getDocs.mockRejectedValue(new Error('panne'));
    await afficher();
    expect(screen.getByText('No inspection plans yet')).toBeTruthy();
  });

  it('ne lit rien sans utilisateur connecté', async () => {
    auth.currentUser = null;
    render(<UAVInspections />);
    await act(async () => {});
    expect(base.getDocs).not.toHaveBeenCalled();
    expect(screen.getAllByText('Loading...')).toHaveLength(2);
  });

  it("ouvre puis ferme le détail d'une inspection", async () => {
    await afficher('Nord');
    expect(screen.getByText('Lifecycle')).toBeTruthy();
    expect(screen.queryByText('Results Summary')).toBeNull();
    choisir('Nord');
    expect(screen.queryByText('Lifecycle')).toBeNull();
    choisir('Nord');
    fireEvent.click(screen.getByRole('heading', { name: 'Nord' }).closest('.sticky')!.querySelector('button')!);
    expect(screen.queryByText('Lifecycle')).toBeNull();
  });
});

describe('création depuis une alerte', () => {
  it("enregistre un plan et l'ajoute en tête de liste", async () => {
    base.addDoc.mockResolvedValue({ id: 'neuf' });
    await afficher();
    await cliquer('Create Inspection Plan');
    expect(base.addDoc).toHaveBeenCalledWith('uav_inspections', {
      userId: 'u1', groveId: 'g2', groveName: 'Sud', status: 'planned', triggerAlertId: 'al1', plannedDate: 'maintenant',
      notes: 'Auto-generated from anomaly alert: NDVI en baisse', createdAt: 'maintenant', processingStatus: 'not_uploaded',
      artifacts: [], resultsSummary: null, results: null,
    });
    expect(screen.getAllByText('Results Summary')[0].closest('button')!.textContent).toContain('Sud');
  });

  it("n'ajoute rien si l'écriture échoue ou si la session est fermée", async () => {
    base.addDoc.mockRejectedValue(new Error('panne'));
    await afficher();
    await cliquer('Create Inspection Plan');
    auth.currentUser = null;
    await cliquer('Create Inspection Plan');
    expect(base.addDoc).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('Results Summary')).toHaveLength(2);
  });
});

describe('états de la mission', () => {
  it("change l'étape et le traitement", async () => {
    await afficher('Nord');
    expect((within(section('Lifecycle')).getByRole('button', { name: 'In Progress' }) as HTMLButtonElement).disabled).toBe(true);
    await cliquer('Completed');
    await cliquer('Processing');
    expect(ecritures()).toEqual([
      ['uav_inspections/i1', { status: 'completed', updatedAt: 'maintenant' }],
      ['uav_inspections/i1', { processingStatus: 'processing', updatedAt: 'maintenant' }],
    ]);
    expect(within(section('Lifecycle')).getAllByText('Completed')).toHaveLength(2);
    expect(within(section((_t, e) => e?.tagName === 'P' && e.textContent === 'Processing')).getAllByText('Processing')).toHaveLength(3);
  });

  it("garde l'état précédent si l'écriture échoue", async () => {
    base.updateDoc.mockRejectedValue(new Error('panne'));
    await afficher('Nord');
    await cliquer('Cancelled');
    await cliquer('Uploaded');
    expect(within(section('Lifecycle')).getAllByText('In Progress')).toHaveLength(2);
    expect(bouton('Cancelled').disabled).toBe(false);
  });
});

describe('résultats', () => {
  it('affiche, corrige et enregistre le résumé', async () => {
    await afficher('Nord');
    expect(screen.getByText('88.3%')).toBeTruthy();
    expect((screen.getByLabelText('Avg confidence (%)') as HTMLInputElement).value).toBe('88.25');
    remplir('Trees analyzed', '20');
    remplir('Anomaly trees', '4');
    remplir('Healthy trees', '16');
    remplir('Avg confidence (%)', '');
    await cliquer('Save Summary');
    expect(ecritures()).toEqual([['uav_inspections/i1', {
      resultsSummary: { treesAnalyzed: 20, anomalyTrees: 4, healthyTrees: 16, avgConfidence: undefined, generatedAt: expect.any(String) },
      processingStatus: 'reviewed', updatedAt: 'maintenant',
    }]]);
    expect(screen.getByText('N/A')).toBeTruthy();
  });

  it.each([
    ['nombre négatif', { 'Trees analyzed': '-1' }],
    ['plus d’anomalies que d’arbres', { 'Anomaly trees': '11' }],
    ['plus d’arbres sains que d’arbres', { 'Healthy trees': '11' }],
    ['confiance au-dessus de 100', { 'Avg confidence (%)': '101' }],
  ])("n'enregistre pas : %s", async (_cas, saisie) => {
    await afficher('Nord');
    Object.entries(saisie).forEach(([libelle, valeur]) => remplir(libelle, valeur));
    await cliquer('Save Summary');
    expect(ecritures()).toEqual([]);
  });

  it("vide les champs d'une inspection sans résumé et accepte un résumé à zéro", async () => {
    base.updateDoc.mockRejectedValueOnce(new Error('panne'));
    await afficher('Nord');
    choisir('Unknown Grove');
    expect((screen.getByLabelText('Trees analyzed') as HTMLInputElement).value).toBe('');
    await cliquer('Save Summary');
    expect(screen.queryByText('Confidence')).toBeNull();
    await cliquer('Save Summary');
    expect(screen.getByText('Confidence')).toBeTruthy();
  });
});

describe('plan de vol', () => {
  it('affiche le plan et en demande un nouveau sans les valeurs vides', async () => {
    api.generateUavFlightPlan.mockResolvedValue({ plan: { ...plan, waypointCount: 30 } });
    await afficher('Nord');
    ['12 pts', '2.50 ha', '1.23 km', '7.3 min', '9.5 m'].forEach((texte) => expect(screen.getByText(texte)).toBeTruthy());
    remplir('Altitude (m)', '');
    remplir('GSD (cm/px)', '4');
    remplir('Side overlap %', '0');
    remplir('Front overlap %', '75');
    await cliquer('Regenerate Flight Plan');
    expect(api.generateUavFlightPlan).toHaveBeenCalledWith('g1', 'i1', { gsdCm: 4, sideOverlapPct: 0, frontOverlapPct: 75 });
    expect(screen.getByText('30 pts')).toBeTruthy();
  });

  it("affiche l'erreur, et bloque le bouton sans parcelle", async () => {
    api.generateUavFlightPlan.mockRejectedValueOnce(new Error('Parcelle trop petite')).mockRejectedValueOnce({});
    await afficher('Nord');
    await cliquer('Regenerate Flight Plan');
    expect(screen.getByText('Parcelle trop petite')).toBeTruthy();
    await cliquer('Regenerate Flight Plan');
    expect(screen.getByText('Failed to generate flight plan')).toBeTruthy();
    choisir('Unknown Grove');
    expect(bouton('Generate Flight Plan').disabled).toBe(true);
  });
});

describe('fichiers', () => {
  it("envoie une orthomosaïque et l'ajoute aux fichiers", async () => {
    api.uploadUavOrthomosaic.mockResolvedValue({ artifact: { id: 'o1', fileName: 'vol.tif', mimeType: 'image/tiff', size: 0, uploadedAt: 'x', url: 'https://exemple.test/o1' } });
    await afficher('Unknown Grove');
    expect(bouton('Upload GeoTIFF').disabled).toBe(true);
    expect(bouton('Run Tree Analysis').disabled).toBe(true);
    const fichier = new File(['x'.repeat(1536)], 'vol.tif');
    fichiers('Orthomosaic', fichier);
    expect(screen.getByText('vol.tif — 1.5 KB')).toBeTruthy();
    await cliquer('Upload GeoTIFF');
    expect(api.uploadUavOrthomosaic).toHaveBeenCalledWith('i2', fichier, 'u1');
    expect(screen.getByText('Artifacts (1)')).toBeTruthy();
    expect(screen.getByText('0 B')).toBeTruthy();
    expect(screen.queryByText('Upload an orthomosaic first.')).toBeNull();
    expect(bouton('Upload GeoTIFF').disabled).toBe(true);
  });

  it("affiche les erreurs d'envoi", async () => {
    api.uploadUavOrthomosaic.mockRejectedValueOnce(new Error('Fichier trop gros')).mockRejectedValueOnce({});
    await afficher('Nord');
    fichiers('Orthomosaic', new File(['x'], 'vol.tif'));
    await cliquer('Upload GeoTIFF');
    expect(screen.getByText('Fichier trop gros')).toBeTruthy();
    await cliquer('Upload GeoTIFF');
    expect(screen.getByText('Failed to upload orthomosaic')).toBeTruthy();
    auth.currentUser = null;
    await cliquer('Upload GeoTIFF');
    expect(screen.getByText('Select a GeoTIFF file first.')).toBeTruthy();
  });

  it('liste les fichiers existants', async () => {
    await afficher('Nord');
    const liste = within(section('Artifacts (3)'));
    ['ortho.tif', '2.0 KB', '15 MB', 'reviewed', 'processing', 'uploaded'].forEach((texte) => expect(liste.getByText(texte)).toBeTruthy());
    expect(liste.getAllByText('artifact')).toHaveLength(2);
    expect(liste.getAllByRole('link').map((lien) => lien.getAttribute('href'))).toEqual(['https://exemple.test/a1']);
  });

  it('enregistre des fichiers sans rouvrir une mission déjà relue', async () => {
    await afficher('Nord');
    fichiers('Upload Files', new File(['abc'], 'a.jpg', { type: 'image/jpeg' }), new File([], 'b.bin'));
    expect(screen.getByText('3 B')).toBeTruthy();
    await cliquer('Register Artifacts');
    const commun = { source: 'manual', status: 'uploaded', id: expect.stringMatching(/^local-\d+-\d$/), uploadedAt: expect.any(String) };
    expect(ecritures()).toEqual([['uav_inspections/i1', {
      artifacts: { ajouts: [
        { ...commun, fileName: 'a.jpg', mimeType: 'image/jpeg', size: 3 },
        { ...commun, fileName: 'b.bin', mimeType: 'application/octet-stream', size: 0 },
      ] },
      processingStatus: 'uploaded', updatedAt: 'maintenant',
    }]]);
    expect(screen.getByText('Artifacts (5)')).toBeTruthy();
    expect(screen.getByText('Tree Crowns Map')).toBeTruthy();
    expect(bouton('Register Artifacts').disabled).toBe(true);
  });

  it("garde la sélection si l'enregistrement échoue", async () => {
    base.updateDoc.mockRejectedValue(new Error('panne'));
    await afficher('Unknown Grove');
    fichiers('Upload Files', new File(['abc'], 'a.jpg'));
    await cliquer('Register Artifacts');
    expect(screen.getByText('a.jpg')).toBeTruthy();
    expect(screen.getByText('No artifacts registered yet.')).toBeTruthy();
  });
});

describe('analyse des arbres', () => {
  const summary = { treesAnalyzed: 50, anomalyTrees: 5, healthyTrees: 45, avgConfidence: 91, generatedAt: 'x', pipeline: 'rgb' };

  it('lance l’analyse, puis affiche les résultats et la carte des couronnes', async () => {
    donnees.uav_inspections = [{ ...complete, resultsSummary: null, artifacts: [{}] }] as never;
    api.analyzeUavInspection.mockResolvedValueOnce({ summary }).mockResolvedValueOnce({ summary: { ...summary, pipeline: undefined } });
    await afficher('Nord');
    expect(screen.queryByText('Tree Crowns Map')).toBeNull();
    await cliquer('Run Tree Analysis');
    expect(api.analyzeUavInspection).toHaveBeenCalledWith('i1', 'u1');
    expect(within(section('Tree Analysis')).getByText('rgb')).toBeTruthy();
    expect(screen.getByText('91.0%')).toBeTruthy();
    expect(JSON.parse(screen.getByTestId('couronnes').textContent!)).toEqual({ inspectionId: 'i1', userId: 'u1' });
    await cliquer('Run Tree Analysis');
    expect(within(section('Tree Analysis')).getByText('—')).toBeTruthy();
  });

  it("affiche l'erreur d'analyse", async () => {
    api.analyzeUavInspection.mockRejectedValueOnce(new Error('Modèle absent')).mockRejectedValueOnce({});
    await afficher('Nord');
    await cliquer('Run Tree Analysis');
    expect(screen.getByText('Modèle absent')).toBeTruthy();
    await cliquer('Run Tree Analysis');
    expect(screen.getByText('Failed to analyze inspection')).toBeTruthy();
    auth.currentUser = null;
    await cliquer('Run Tree Analysis');
    expect(api.analyzeUavInspection).toHaveBeenCalledTimes(2);
  });

  it('bloque seulement le bouton de l’opération en cours', async () => {
    api.analyzeUavInspection.mockReturnValue(new Promise(() => {}));
    await afficher('Nord');
    await cliquer('Run Tree Analysis');
    expect(bouton('Run Tree Analysis').disabled).toBe(true);
    expect(bouton('Save Summary').disabled).toBe(false);
  });
});
