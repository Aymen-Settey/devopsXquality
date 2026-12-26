import { describe, expect, it } from 'vitest';
import {
  computeAreaHectares,
  findGroveForPoint,
  geoJsonToLatLng,
  getCoordinateRing,
  latLngToGeoJson,
  pointInPolygon,
} from '../utils/geo';

// Carré de 0,01° de côté près de Sfax, au format GeoJSON [longitude, latitude].
const CARRE = [[10.7, 34.7], [10.71, 34.7], [10.71, 34.71], [10.7, 34.71], [10.7, 34.7]];
const CARRE_OBJETS = CARRE.map(([lng, lat]) => ({ lng, lat }));

describe('getCoordinateRing', () => {
  it('lit les trois formats enregistrés dans Firestore', () => {
    expect(getCoordinateRing({ coordinates: [CARRE] })).toEqual(CARRE); // GeoJSON (web)
    expect(getCoordinateRing({ coordinates: CARRE_OBJETS })).toEqual(CARRE_OBJETS); // objets (mobile, seed)
    expect(getCoordinateRing({ coordinates: CARRE })).toEqual(CARRE); // anneau à plat
  });

  it('rend un anneau vide quand la géométrie manque', () => {
    expect(getCoordinateRing(undefined)).toEqual([]);
    expect(getCoordinateRing({})).toEqual([]);
    expect(getCoordinateRing({ coordinates: [] })).toEqual([]);
  });
});

describe('conversions GeoJSON et Leaflet', () => {
  it('inverse longitude et latitude, pour les tableaux comme pour les objets', () => {
    expect(geoJsonToLatLng([[10.7, 34.7]])).toEqual([[34.7, 10.7]]);
    expect(geoJsonToLatLng([{ lng: 10.7, lat: 34.7 }])).toEqual([[34.7, 10.7]]);
  });

  it('un aller-retour rend les coordonnées de départ', () => {
    expect(latLngToGeoJson(geoJsonToLatLng(CARRE))).toEqual(CARRE);
  });
});

describe('computeAreaHectares', () => {
  it('calcule la surface d’un carré de 0,01° à 1 % près', () => {
    // Valeur attendue calculée à part : 1111,95 m × 1111,95 m × cos(34,705°), en hectares.
    const attendu = (1111.95 * 1111.95 * Math.cos((34.705 * Math.PI) / 180)) / 10000;
    expect(Math.abs(computeAreaHectares(CARRE) - attendu) / attendu).toBeLessThan(0.01);
  });

  it('ne dépend pas du sens de parcours du polygone', () => {
    expect(computeAreaHectares([...CARRE].reverse())).toBeCloseTo(computeAreaHectares(CARRE), 6);
  });

  it('vaut 0 sans polygone', () => {
    expect(computeAreaHectares([])).toBe(0);
  });
});

describe('pointInPolygon et findGroveForPoint', () => {
  const parcelles = [
    { id: 'sans-geometrie' },
    { id: 'web', geometry: { coordinates: [CARRE] } },
    { id: 'mobile', geometry: { coordinates: CARRE_OBJETS.map((p) => ({ ...p, lng: p.lng + 1 })) } },
  ];

  it('distingue l’intérieur de l’extérieur', () => {
    expect(pointInPolygon(34.705, 10.705, CARRE)).toBe(true);
    expect(pointInPolygon(34.705, 10.705, CARRE_OBJETS)).toBe(true);
    expect(pointInPolygon(34.72, 10.705, CARRE)).toBe(false);
    expect(pointInPolygon(34.705, 10.72, CARRE)).toBe(false);
  });

  it('retrouve la parcelle qui contient le point, quel que soit le format', () => {
    expect(findGroveForPoint(34.705, 10.705, parcelles)?.id).toBe('web');
    expect(findGroveForPoint(34.705, 11.705, parcelles)?.id).toBe('mobile');
    expect(findGroveForPoint(0, 0, parcelles)).toBeUndefined();
  });
});
