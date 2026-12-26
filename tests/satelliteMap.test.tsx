// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// Tests de caractérisation (PA-31) : écrits sur la page AVANT son découpage, ils passent sans modification après.
// La carte, Firebase et l'API sont remplacés : chaque élément de carte affiche simplement ce qu'il reçoit.
const { api, base, auth, fitBounds } = vi.hoisted(() => ({
  api: { fetchNdviTimeseries: vi.fn(), fetchNdviMap: vi.fn(), fetchTreatmentPlans: vi.fn(), fetchOperationJob: vi.fn(), startOperationJob: vi.fn() },
  base: { getDocs: vi.fn(), addDoc: vi.fn(), deleteDoc: vi.fn() },
  auth: { currentUser: null as null | { uid: string } },
  fitBounds: vi.fn(),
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
  ...base,
}));
vi.mock('react-leaflet', () => ({
  useMap: () => ({ fitBounds }),
  ImageOverlay: ({ url, bounds }: { url: string; bounds: unknown }) => <i data-testid="calque">{url} {JSON.stringify(bounds)}</i>,
}));
vi.mock('../components/map/MapView', () => ({
  MapView: ({ children, fitBounds: cadre }: { children: React.ReactNode; fitBounds?: unknown }) => <div data-testid="carte" data-cadre={JSON.stringify(cadre)}>{children}</div>,
}));
vi.mock('../components/map/SearchLocation', () => ({ SearchLocation: () => null }));
vi.mock('../components/map/DrawPolygon', () => ({
  DrawPolygon: ({ active, onComplete }: { active: boolean; onComplete: (v: Array<[number, number]>) => void }) =>
    active ? <button onClick={() => onComplete([[36, 10], [36, 10.01], [36.01, 10.01]])}>tracer</button> : null,
}));
vi.mock('../components/map/GrovePolygon', () => ({
  GrovePolygon: ({ grove, selected, onClick }: { grove: { id: string }; selected: boolean; onClick: (id: string) => void }) =>
    <button data-testid="polygone" onClick={() => onClick(grove.id)}>{grove.id} {String(selected)}</button>,
}));
vi.mock('../components/map/AnalysisMarker', () => ({ AnalysisMarker: (props: object) => <i data-testid="marqueur">{JSON.stringify(props)}</i> }));
vi.mock('../components/charts/VITimeSeriesChart', () => ({ VITimeSeriesChart: ({ data }: { data: unknown[] }) => <i>courbe {data.length}</i> }));
vi.mock('../components/WeatherWidget', () => ({ WeatherWidget: (props: object) => <i data-testid="meteo">{JSON.stringify(props)}</i> }));

import { SatelliteMap } from '../pages/SatelliteMap';

const document_ = ({ id, ...champs }: { id: string } & Record<string, unknown>) => ({ id, data: () => champs });
const carre = [{ lng: 10, lat: 36 }, { lng: 12, lat: 36 }, { lng: 12, lat: 38 }, { lng: 10, lat: 38 }];
const parcelles = [
  { id: 'g1', name: 'Nord', areaHectares: 2.5, geometry: { type: 'Polygon', coordinates: carre } },
  { id: 'g2', name: 'Sud', areaHectares: 1.2, healthStatus: 'watch', lastNdvi: 0.45678, lastSatelliteCheck: 'illisible',
    geometry: { type: 'Polygon', coordinates: [[[0, 1], [2, 1], [2, 3], [0, 3]]] } },
];
const analyse = (id: string, champs = {}) => ({ id, diseaseName: 'peacock', confidence: 0.9, groveId: 'g1', location: { lat: 36, lng: 10 }, ...champs });
const points = [{ date: '2026-12-01' }, { date: '2026-12-06' }];

let donnees: Record<string, unknown[]>;

async function afficher() {
  const vue = render(<SatelliteMap />);
  await waitFor(() => expect(screen.queryByText('Loading groves...')).toBeNull());
  await act(async () => {});
  return vue;
}
const cliquer = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }));
const choisir = (id: string) => fireEvent.click(screen.getAllByTestId('polygone').find((p) => p.textContent!.startsWith(id))!);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  auth.currentUser = { uid: 'u1' };
  donnees = { groves: parcelles, analysis_history: [] };
  base.getDocs.mockImplementation(async (nom: string) => ({ docs: donnees[nom].map((d) => document_(d as { id: string })) }));
  api.fetchTreatmentPlans.mockResolvedValue({ plans: [] });
  api.fetchNdviTimeseries.mockResolvedValue(points);
  api.startOperationJob.mockResolvedValue({ id: 'tache-123456' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('parcelles', () => {
  it('se choisit dans la liste avec un vrai bouton, utilisable au clavier', async () => {
    await afficher();
    const nord = () => screen.getByRole('button', { name: /^Nord/ });
    expect(nord().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(nord());
    expect(nord().getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Compute Health' })).toBeTruthy();
    expect(within(nord()).queryByRole('button')).toBeNull();
  });

  it('affiche la liste, la surface totale et le cadrage de la carte', async () => {
    await afficher();
    expect(screen.getByText('2 registered')).toBeTruthy();
    expect(screen.getByText('3.7 ha')).toBeTruthy();
    expect(JSON.parse(screen.getByTestId('carte').dataset.cadre!)).toHaveLength(8);
    expect(screen.queryByText('Map Pins')).toBeNull();
  });

  it('gère une liste vide, une lecture impossible et un visiteur non connecté', async () => {
    donnees.groves = [];
    await afficher();
    expect(screen.getByText('No groves registered yet')).toBeTruthy();
    expect(screen.getByTestId('carte').dataset.cadre).toBeUndefined();
    cleanup();
    base.getDocs.mockRejectedValue(new Error('panne'));
    api.fetchTreatmentPlans.mockRejectedValue(new Error('panne'));
    await afficher();
    expect(screen.getByText('No groves registered yet')).toBeTruthy();
    cleanup();
    base.getDocs.mockClear();
    auth.currentUser = null;
    render(<SatelliteMap />);
    expect(screen.getByText('Loading groves...')).toBeTruthy();
    expect(base.getDocs).not.toHaveBeenCalled();
  });

  it('enregistre une parcelle dessinée', async () => {
    base.addDoc.mockResolvedValue({ id: 'g3' });
    await afficher();
    cliquer('Register New Grove');
    expect(screen.getByText('Drawing mode active')).toBeTruthy();
    cliquer('tracer');
    expect(screen.getByText('Grove drawn (3 points)')).toBeTruthy();
    const nom = screen.getByPlaceholderText('Enter grove name...');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(nom, { target: { value: 'x'.repeat(500) } });
    cliquer('Save');
    expect(base.addDoc).not.toHaveBeenCalled();
    expect(nom.nextElementSibling!.className).toContain('text-red-500');
    fireEvent.change(nom, { target: { value: ' Est ' } });
    cliquer('Save');
    await screen.findByText('Est');
    const [collection, envoye] = base.addDoc.mock.calls[0];
    expect(collection).toBe('groves');
    expect(envoye).toMatchObject({ userId: 'u1', name: 'Est', createdAt: 'maintenant', geometry: { type: 'Polygon' } });
    expect(envoye.geometry.coordinates[0]).toEqual({ lng: 10, lat: 36 });
    expect(envoye.areaHectares).toBeGreaterThan(40);
    expect(screen.queryByPlaceholderText('Enter grove name...')).toBeNull();
  });

  it('garde le formulaire si l’enregistrement échoue, et annule le dessin', async () => {
    base.addDoc.mockRejectedValue(new Error('panne'));
    await afficher();
    cliquer('Add Grove');
    cliquer('Cancel');
    expect(screen.queryByText('Drawing mode active')).toBeNull();
    cliquer('Add Grove');
    cliquer('tracer');
    fireEvent.change(screen.getByPlaceholderText('Enter grove name...'), { target: { value: 'Est' } });
    cliquer('Save');
    await waitFor(() => expect(base.addDoc).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Save' }).nextElementSibling!);
    expect(screen.queryByPlaceholderText('Enter grove name...')).toBeNull();
  });

  it('supprime une parcelle et ferme son panneau', async () => {
    await afficher();
    const supprimer = () => screen.getByRole('button', { name: 'Delete Nord' });
    base.deleteDoc.mockRejectedValueOnce(new Error('panne'));
    fireEvent.click(supprimer());
    await act(async () => {});
    expect(screen.getByText('2 registered')).toBeTruthy();
    fireEvent.click(screen.getByText('Nord'));
    expect(screen.getByText('Compute Health')).toBeTruthy();
    fireEvent.click(supprimer());
    await screen.findByText('1 registered');
    expect(base.deleteDoc).toHaveBeenLastCalledWith('groves/g1');
    expect(screen.queryByText('Compute Health')).toBeNull();
  });
});

describe('marqueurs des analyses', () => {
  it('suit l’état des plans de traitement', async () => {
    donnees.analysis_history = [
      analyse('a1'), analyse('a2'), analyse('a3', { diseaseName: 'autre' }), analyse('a4'),
      analyse('a5', { timestamp: { toDate: () => new Date(2026, 11, 1) } }), analyse('sans-lieu', { location: undefined }),
    ];
    const plan = (analysisId: string | undefined, status: string, champs = {}) => ({ analysisId, status, ...champs });
    api.fetchTreatmentPlans.mockResolvedValue([
      plan('a1', 'completed'), plan('a1', 'active'), plan('a1', 'archived'),
      plan('a2', 'archived'),
      plan(undefined, 'active', { groveId: 'g1', diseaseName: 'autre' }),
      plan(undefined, 'active', { groveId: 'inconnue', diseaseName: 'autre' }), plan(undefined, 'active'),
      plan('a4', 'archived'), plan('a4', 'active'),
    ]);
    await afficher();
    const etats = screen.getAllByTestId('marqueur').map((m) => JSON.parse(m.textContent!)).map((m) => [m.scanId, m.treatmentStatus]);
    expect(etats).toEqual([['a1', 'completed'], ['a3', 'active'], ['a4', 'active'], ['a5', 'none']]);
    expect(JSON.parse(screen.getAllByTestId('marqueur')[3].textContent!).timestamp).toBe(new Date(2026, 11, 1).toLocaleDateString());
    expect(screen.getByText('Map Pins')).toBeTruthy();
  });
});

describe('panneau d’une parcelle', () => {
  it('affiche l’état, la météo au centre et recadre la carte', async () => {
    await afficher();
    choisir('g2');
    expect(screen.getByText('Watch')).toBeTruthy();
    expect(screen.getByText('0.457')).toBeTruthy();
    expect(screen.getByText('Unknown')).toBeTruthy();
    expect(JSON.parse(screen.getByTestId('meteo').textContent!)).toEqual({ lat: 2, lng: 1, groveName: 'Sud' });
    expect(fitBounds).toHaveBeenCalledOnce();
    choisir('g1');
    expect(screen.getByText('No data')).toBeTruthy();
    expect(screen.getByText('Never')).toBeTruthy();
    expect(JSON.parse(screen.getByTestId('meteo').textContent!)).toEqual({ lat: 37, lng: 11, groveName: 'Nord' });
    choisir('g1');
    expect(screen.queryByText('Compute Health')).toBeNull();
  });

  it('synchronise, puis affiche et retire un calque NDVI', async () => {
    api.fetchOperationJob.mockResolvedValue({ id: 'tache-123456', status: 'completed', result: { synced: 9 } });
    await afficher();
    choisir('g1');
    expect(screen.getByText(/to fetch satellite data/)).toBeTruthy();
    cliquer('Sync Last 6 Months');
    expect(screen.getByText('Creating sync job...')).toBeTruthy();
    for (const b of ['Syncing satellite data...', 'Compute Health', 'Sync + Compute Health']) expect((screen.getByRole('button', { name: b }) as HTMLButtonElement).disabled).toBe(true);
    await screen.findByText('Satellite data synced (9 points loaded).');
    expect(api.startOperationJob).toHaveBeenCalledWith('u1', 'sync_satellite', 'g1');
    expect(api.fetchNdviTimeseries.mock.calls[0]).toEqual(['g1', expect.stringMatching(/^\d{4}-\d\d-\d\d$/), new Date().toISOString().slice(0, 10)]);
    expect(screen.getByText('courbe 2')).toBeTruthy();
    expect(screen.queryByText('Never')).toBeNull();

    const date = document.querySelector('input[type=date]')!;
    expect((screen.getByRole('button', { name: 'Load' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(date, { target: { value: '2026-12-01' } });
    api.fetchNdviMap.mockRejectedValueOnce(new Error('panne'));
    cliquer('Load');
    await screen.findByRole('button', { name: 'Load' });
    expect(screen.queryByTestId('calque')).toBeNull();
    api.fetchNdviMap.mockResolvedValue({ imageBase64: 'QUJD', bounds: [[0, 0], [1, 1]] });
    cliquer('Load');
    expect((await screen.findByTestId('calque')).textContent).toBe('data:image/png;base64,QUJD [[0,0],[1,1]]');
    expect(api.fetchNdviMap).toHaveBeenLastCalledWith('g1', '2026-12-01');
    cliquer('Remove overlay');
    expect(screen.queryByTestId('calque')).toBeNull();
    choisir('g2');
    expect(screen.queryByText('courbe 2')).toBeNull();
    expect(screen.queryByText(/points loaded/)).toBeNull();
  });

  it('calcule la santé', async () => {
    api.fetchOperationJob.mockResolvedValueOnce({ id: 't', status: 'completed', result: { healthStatus: 'anomaly', lastNdvi: 0.2 } });
    await afficher();
    choisir('g1');
    cliquer('Compute Health');
    expect(screen.getByRole('button', { name: 'Computing health...' })).toBeTruthy();
    await screen.findByText('Health updated: Anomaly (NDVI 0.200).');
    expect(screen.getByText('0.200')).toBeTruthy();
    expect(api.startOperationJob).toHaveBeenCalledWith('u1', 'compute_health', 'g1');
    expect(api.fetchNdviTimeseries).not.toHaveBeenCalled();
    api.fetchOperationJob.mockResolvedValueOnce({ id: 't', status: 'completed', result: null });
    cliquer('Compute Health');
    await screen.findByText('Health updated: Unknown.');
    expect(screen.queryByText('0.200')).toBeNull();
  });

  it('synchronise et calcule en une fois', async () => {
    api.fetchOperationJob.mockResolvedValueOnce({ id: 't', status: 'completed', result: { sync: { synced: 4 }, health: { healthStatus: 'healthy', lastNdvi: 0.7 } } });
    await afficher();
    choisir('g1');
    cliquer('Sync + Compute Health');
    expect(screen.getByRole('button', { name: 'Sync + compute running...' })).toBeTruthy();
    await screen.findByText('Refresh complete (4 points): Healthy (NDVI 0.700).');
    expect(api.startOperationJob).toHaveBeenCalledWith('u1', 'sync_and_compute', 'g1');
    expect(screen.getByText('courbe 2')).toBeTruthy();
    api.fetchOperationJob.mockResolvedValueOnce({ id: 't', status: 'completed' });
    cliquer('Sync + Compute Health');
    await screen.findByText('Refresh complete (2 points): Unknown.');
  });

  it('propose de relancer la même action après une erreur', async () => {
    await afficher();
    choisir('g1');
    const actions = [
      ['Sync Last 6 Months', 'sync_satellite', 'Failed to sync satellite data.'],
      ['Compute Health', 'compute_health', 'Failed to compute grove health.'],
      ['Sync + Compute Health', 'sync_and_compute', 'Failed to refresh grove status.'],
    ];
    for (const [bouton, tache, message] of actions) {
      api.startOperationJob.mockRejectedValueOnce('sans détail');
      cliquer(bouton);
      await screen.findByText(message);
      api.startOperationJob.mockClear();
      api.fetchOperationJob.mockResolvedValueOnce({ id: 't', status: 'failed', errorMessage: `détail ${tache}` });
      cliquer('Retry');
      await screen.findByText(`détail ${tache}`);
      expect(api.startOperationJob).toHaveBeenCalledWith('u1', tache, 'g1');
    }
    api.fetchOperationJob.mockResolvedValueOnce({ id: 't', status: 'failed' });
    cliquer('Retry');
    await screen.findByText('Operation job failed.');
  });

  it('suit une tâche en cours, puis abandonne après 3 minutes', async () => {
    await afficher();
    choisir('g1');
    vi.useFakeTimers();
    const avancer = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    api.fetchOperationJob.mockResolvedValue({ id: 'tache-123456', status: 'queued' });
    cliquer('Compute Health');
    await avancer(0);
    expect(screen.getByText('Job queued (#tache-12). Waiting to start...')).toBeTruthy();
    api.fetchOperationJob.mockResolvedValue({ id: 'tache-123456', status: 'running' });
    await avancer(1500);
    expect(screen.getByText('Job running (#tache-12). Processing...')).toBeTruthy();
    await avancer(180000);
    expect(screen.getByText('Operation timed out. Please retry.')).toBeTruthy();
    expect(api.fetchOperationJob).toHaveBeenCalledTimes(120);
  });
});
