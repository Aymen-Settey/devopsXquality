import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Le module parle à Firebase (jeton) et au réseau (fetch) : les deux sont remplacés, aucun appel réel ne part.
const { auth } = vi.hoisted(() => ({
  auth: { currentUser: null as null | { getIdToken: () => Promise<string> } },
}));
vi.mock('../firebaseConfig', () => ({ auth }));

import * as api from '../services/apiService';

const API = 'http://localhost:8000';
const fetchMock = vi.fn<typeof fetch>();

const repondre = (corps: unknown, status = 200) =>
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(corps), { status }));

/** Dernier appel réseau, sous une forme facile à comparer. */
function dernierAppel() {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return {
    url: String(url),
    methode: init?.method ?? 'GET',
    entetes: new Headers(init?.headers),
    corps: init?.body,
  };
}

beforeEach(() => {
  auth.currentUser = null;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('jeton d’authentification', () => {
  it('est joint à la requête quand un utilisateur est connecté', async () => {
    auth.currentUser = { getIdToken: async () => 'jeton-factice' };
    repondre({ alerts: [] });
    await api.fetchAlerts('u1');
    expect(dernierAppel().entetes.get('Authorization')).toBe('Bearer jeton-factice');
  });

  it('est absent sans utilisateur connecté', async () => {
    repondre({ alerts: [] });
    await api.fetchAlerts('u1');
    expect(dernierAppel().entetes.has('Authorization')).toBe(false);
  });

  it('une panne de Firebase n’empêche pas la requête de partir', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    auth.currentUser = { getIdToken: async () => { throw new Error('Firebase injoignable'); } };
    repondre({ alerts: [{ id: 'a1' }] });
    await expect(api.fetchAlerts('u1')).resolves.toEqual([{ id: 'a1' }]);
    expect(dernierAppel().entetes.has('Authorization')).toBe(false);
  });
});

describe('analyzeImageWithAI', () => {
  const image = new File(['x'], 'feuille.jpg', { type: 'image/jpeg' });
  const reponse = {
    analysisId: 'an1', diseaseName: 'Olive peacock spot', confidence: 0.93, severity: 'medium',
    description: 'Taches', imageUrl: 'https://example.com/i.jpg',
  };

  it('envoie l’image avec sa position et ne garde que les champs attendus', async () => {
    repondre({ ...reponse, champInterne: 'à ignorer' });
    const resultat = await api.analyzeImageWithAI(image, 'u1', { lat: 34.7, lng: 10.7, groveId: 'g1' });
    expect(resultat).toEqual(reponse);

    const { url, methode, corps } = dernierAppel();
    expect([methode, url]).toEqual(['POST', `${API}/analyze`]);
    const formulaire = corps as FormData;
    expect((formulaire.get('file') as File).name).toBe('feuille.jpg');
    expect(['userId', 'latitude', 'longitude', 'groveId'].map((c) => formulaire.get(c))).toEqual(['u1', '34.7', '10.7', 'g1']);
  });

  it('n’envoie aucune position quand elle est inconnue', async () => {
    repondre(reponse);
    await api.analyzeImageWithAI(image, 'u1', null);
    expect((dernierAppel().corps as FormData).has('latitude')).toBe(false);
  });

  it('remonte le message du serveur en cas d’échec', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    repondre({ detail: 'Image illisible' }, 400);
    await expect(api.analyzeImageWithAI(image, 'u1')).rejects.toThrow('Image illisible');
  });
});

describe('réponses dont seule une partie est rendue', () => {
  it('extrait la série temporelle, les alertes et la recommandation', async () => {
    repondre({ timeseries: [{ date: '2026-12-01' }] });
    await expect(api.fetchNdviTimeseries('g1', '2026-12-01', '2026-12-24')).resolves.toEqual([{ date: '2026-12-01' }]);
    expect(dernierAppel().url).toBe(`${API}/groves/g1/ndvi-timeseries?start_date=2026-12-01&end_date=2026-12-24`);

    repondre({ recommendation: 'Traiter au cuivre' });
    await expect(api.getSmartRecommendation('peacock', 0.9, 'high', 0, 10.7)).resolves.toBe('Traiter au cuivre');
    // Une latitude de 0 est une vraie valeur : elle doit partir.
    expect((dernierAppel().corps as FormData).get('lat')).toBe('0');
  });

  it('requestSmartRecommendation joint le jeton et rend la réponse entière', async () => {
    auth.currentUser = { getIdToken: async () => 'jeton-1' };
    const complete = { recommendation: 'Tailler', source: 'gemini', steps: [{ title: 'Tailler', description: 'Branches', dayOffset: 0 }] };
    repondre(complete);
    const formulaire = new FormData();
    await expect(api.requestSmartRecommendation(formulaire)).resolves.toEqual(complete);
    expect(dernierAppel().entetes.get('Authorization')).toBe('Bearer jeton-1');
    expect(dernierAppel().corps).toBe(formulaire);

    repondre({ detail: 'Modèle indisponible' }, 503);
    await expect(api.requestSmartRecommendation(formulaire)).rejects.toThrow('Modèle indisponible');
  });
});

describe('plans et journal de traitement', () => {
  it('confirmTreatmentPlan envoie les étapes en JSON', async () => {
    repondre({ id: 'p1' });
    const etapes = [{ title: 'Tailler', description: 'Branches atteintes', dayOffset: 0 }];
    await api.confirmTreatmentPlan('u1', 'g1', 'peacock', undefined, undefined, undefined, etapes);
    const formulaire = dernierAppel().corps as FormData;
    expect(JSON.parse(String(formulaire.get('steps_json')))).toEqual(etapes);
    expect(formulaire.has('analysisId')).toBe(false);
  });

  it('fetchTreatmentLogs ne filtre par parcelle que si elle est donnée', async () => {
    repondre([]);
    await api.fetchTreatmentLogs('u1');
    expect(dernierAppel().url).toBe(`${API}/treatment-logs?userId=u1`);
    await api.fetchTreatmentLogs('u1', 'g1');
    expect(dernierAppel().url).toBe(`${API}/treatment-logs?userId=u1&groveId=g1`);
  });
});

describe('méthode et adresse de chaque appel', () => {
  const appels: Array<[string, () => Promise<unknown>, string, string]> = [
    ['deleteAnalysis', () => api.deleteAnalysis('a1', 'u1'), 'DELETE', '/analysis/a1?userId=u1'],
    ['fetchNdviMap', () => api.fetchNdviMap('g1', '2026-12-01'), 'GET', '/groves/g1/ndvi-map?date=2026-12-01'],
    ['syncGroveTimeseries', () => api.syncGroveTimeseries('g1'), 'POST', '/groves/g1/sync-satellite'],
    ['fetchGroveHealth', () => api.fetchGroveHealth('g1'), 'GET', '/groves/g1/health'],
    ['checkAlerts', () => api.checkAlerts('u1'), 'POST', '/alerts/check'],
    ['fetchWeather', () => api.fetchWeather(34.7, 10.7), 'GET', '/weather?lat=34.7&lon=10.7'],
    ['generateAITreatmentPlan', () => api.generateAITreatmentPlan('u1', 'g1', 'peacock', 0.9, 'high'), 'POST', '/treatment-plans/ai-generate'],
    ['fetchTreatmentPlans', () => api.fetchTreatmentPlans('u1'), 'GET', '/treatment-plans?userId=u1'],
    ['updateTreatmentStep', () => api.updateTreatmentStep('p1', 's1', { done: true }), 'PUT', '/treatment-plans/p1/steps/s1'],
    ['deleteTreatmentPlan', () => api.deleteTreatmentPlan('p1'), 'DELETE', '/treatment-plans/p1'],
    ['completeTreatmentPlan', () => api.completeTreatmentPlan('p1'), 'PUT', '/treatment-plans/p1/complete'],
    ['archiveTreatmentPlan', () => api.archiveTreatmentPlan('p1'), 'PUT', '/treatment-plans/p1/archive'],
    ['unarchiveTreatmentPlan', () => api.unarchiveTreatmentPlan('p1'), 'PUT', '/treatment-plans/p1/unarchive'],
    ['deleteTreatmentStep', () => api.deleteTreatmentStep('p1', 's1'), 'DELETE', '/treatment-plans/p1/steps/s1'],
    ['createTreatmentLog', () => api.createTreatmentLog(new FormData()), 'POST', '/treatment-logs'],
    ['fetchGroveTimeline', () => api.fetchGroveTimeline('g1'), 'GET', '/groves/g1/timeline?limit=50'],
    ['fetchOperationHistory', () => api.fetchOperationHistory('u1'), 'GET', '/operations/history?userId=u1&limit=20'],
    ['updateUserRole', () => api.updateUserRole('u2', 'operator'), 'PUT', '/users/role'],
    ['startOperationJob', () => api.startOperationJob('u1', 'sync_satellite'), 'POST', '/jobs/operations/start'],
    ['createOperationSchedule', () => api.createOperationSchedule('u1', 'sync_satellite', 24), 'POST', '/jobs/operations/schedules'],
    ['deleteOperationSchedule', () => api.deleteOperationSchedule('o1', 'u1'), 'DELETE', '/jobs/operations/schedules/o1?userId=u1'],
    ['generateUavFlightPlan', () => api.generateUavFlightPlan('g1'), 'POST', '/uav/flight-plan'],
    ['fetchUavInspectionTrees', () => api.fetchUavInspectionTrees('i1', 'u1'), 'GET', '/uav/i1/trees?userId=u1'],
  ];

  it.each(appels)('%s', async (_nom, appeler, methode, chemin) => {
    repondre({});
    await appeler();
    expect(dernierAppel()).toMatchObject({ methode, url: `${API}${chemin}` });
  });

  it.each(appels)('%s signale un échec du serveur', async (_nom, appeler) => {
    repondre({ detail: '' }, 500);
    await expect(appeler()).rejects.toThrow(/^Failed to /);
  });
});

describe('markAlertRead', () => {
  it('appelle l’adresse de l’alerte', async () => {
    repondre({});
    await api.markAlertRead('aB3_x-9');
    expect(dernierAppel()).toMatchObject({ methode: 'PUT', url: `${API}/alerts/aB3_x-9/read` });
  });

  it.each(['..', '../users/role?x=1', ''])('refuse l’identifiant « %s », sans rien envoyer', async (id) => {
    await expect(api.markAlertRead(id)).rejects.toThrow('Invalid alert id');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('plan de vol : réponse d’erreur illisible', () => {
  it('garde un message par défaut si le serveur ne répond pas en JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>502</html>', { status: 502 }));
    await expect(api.generateUavFlightPlan('g1')).rejects.toThrow('Failed to generate flight plan');
  });
});
