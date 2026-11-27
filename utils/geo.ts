import type { LatLngTuple } from 'leaflet';

/**
 * Extract the coordinate ring from a geometry, handling all storage formats:
 * - Web-created: coordinates = [[[lng,lat],...]] → coordinates[0] is the ring of arrays
 * - Mobile-created: coordinates = [{lng,lat},...] → coordinates itself is the ring of objects
 * - Seed-created: coordinates = [{lng,lat},...] → same as mobile
 */
export function getCoordinateRing(geometry: any): any[] {
  const coords = geometry?.coordinates;
  if (!coords) return [];
  // If coordinates[0] is an array of arrays → GeoJSON format [[lng,lat],...]
  if (Array.isArray(coords[0]) && Array.isArray(coords[0][0])) {
    return coords[0]; // standard GeoJSON: coords[0] is the outer ring
  }
  // If coordinates[0] is a {lng,lat} object → flat ring of objects
  if (coords[0] && typeof coords[0] === 'object' && 'lng' in coords[0]) {
    return coords; // already the ring
  }
  // If coordinates[0] is a [lng,lat] array → single ring stored flat
  if (Array.isArray(coords[0]) && typeof coords[0][0] === 'number') {
    return coords;
  }
  // Fallback: try coords[0]
  return coords[0] || coords;
}

/**
 * Convert coordinate ring (any format) to Leaflet [lat, lng] tuples.
 */
export function geoJsonToLatLng(coords: any[]): LatLngTuple[] {
  return coords.map((c: any) => {
    if (Array.isArray(c)) return [c[1], c[0]] as LatLngTuple;
    return [c.lat, c.lng] as LatLngTuple;
  });
}

/**
 * Convert Leaflet [lat, lng] tuples to GeoJSON [lng, lat] coordinates.
 */
export function latLngToGeoJson(latLngs: LatLngTuple[]): number[][] {
  return latLngs.map(([lat, lng]) => [lng, lat]);
}

/**
 * Compute polygon area in hectares using the Shoelace formula
 * on a spherical approximation (good enough for small parcels).
 * Expects GeoJSON coordinates: [lng, lat] in degrees.
 */
export function computeAreaHectares(coords: number[][]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000; // Earth radius in meters

  let area = 0;
  const n = coords.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [lng1, lat1] = coords[i];
    const [lng2, lat2] = coords[j];
    area += toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  area = Math.abs((area * R * R) / 2);
  return area / 10000; // m² to hectares
}

/**
 * Ray-casting point-in-polygon test.
 * Works with any coordinate format: [lng,lat] arrays or {lng,lat} objects.
 */
export function pointInPolygon(lat: number, lng: number, ring: any[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Array.isArray(ring[i]) ? ring[i][1] : ring[i].lat;
    const yi = Array.isArray(ring[i]) ? ring[i][0] : ring[i].lng;
    const xj = Array.isArray(ring[j]) ? ring[j][1] : ring[j].lat;
    const yj = Array.isArray(ring[j]) ? ring[j][0] : ring[j].lng;
    if ((yi > lng) !== (yj > lng) && lat < ((xj - xi) * (lng - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Find which grove (if any) contains the given lat/lng point.
 * Returns the grove or undefined.
 */
export function findGroveForPoint(lat: number, lng: number, groves: any[]): any | undefined {
  for (const grove of groves) {
    const coords = grove.geometry?.coordinates;
    if (!coords) continue;
    const ring = getCoordinateRing(grove.geometry);
    if (pointInPolygon(lat, lng, ring)) return grove;
  }
  return undefined;
}
