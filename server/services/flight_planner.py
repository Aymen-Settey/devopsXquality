"""
UAV flight plan generator.

Given a grove polygon (GeoJSON in EPSG:4326), produces a serpentine
(boustrophedon / "lawnmower") set of waypoints with overlap suitable
for multispectral drone capture.

Algorithm
---------
1. Project polygon to a local equal-area tangent plane (simple
   equirectangular approx around the centroid — fine for parcels of a
   few hectares; no pyproj dependency).
2. Compute the swath width on the ground from sensor params:
       swath_m = (gsd_cm / 100) * image_width_px
   The flight-line spacing accounts for the requested side-overlap.
3. Sweep parallel lines across the polygon's bounding box, intersect
   each line with the polygon, alternate direction to form a serpentine.
4. Convert the sampled waypoints back to lat/lng.
5. Estimate flight duration from total path length + drone speed.

Returns a JSON-serialisable dict embedded directly into the
``InspectionPlan`` Firestore document under ``flightPlan``.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

from shapely.geometry import LineString, Polygon, shape
from shapely.ops import transform

from services.errors import ClientMessageError


EARTH_R = 6_378_137.0  # meters (WGS84 equatorial)


def _to_local_xy(lon: float, lat: float, lon0: float, lat0: float) -> Tuple[float, float]:
    """Equirectangular projection around (lon0, lat0)."""
    lat0_rad = math.radians(lat0)
    x = math.radians(lon - lon0) * EARTH_R * math.cos(lat0_rad)
    y = math.radians(lat - lat0) * EARTH_R
    return x, y


def _from_local_xy(x: float, y: float, lon0: float, lat0: float) -> Tuple[float, float]:
    lat0_rad = math.radians(lat0)
    lon = lon0 + math.degrees(x / (EARTH_R * math.cos(lat0_rad)))
    lat = lat0 + math.degrees(y / EARTH_R)
    return lon, lat


def _project_polygon(geojson_polygon: Dict) -> Tuple[Polygon, float, float]:
    """Project a GeoJSON polygon (lng/lat) to a local meter plane.

    Returns the projected polygon plus the (lon0, lat0) anchor used.
    """
    raw = shape(geojson_polygon)
    if not raw.is_valid:
        raw = raw.buffer(0)
    centroid = raw.centroid
    lon0, lat0 = centroid.x, centroid.y

    def fwd(x, y, z=None):
        nx, ny = _to_local_xy(x, y, lon0, lat0)
        return (nx, ny) if z is None else (nx, ny, z)

    projected = transform(fwd, raw)
    return projected, lon0, lat0


def _swath_spacing(gsd_cm: float, image_width_px: int, side_overlap_pct: float) -> float:
    """Distance between adjacent flight lines on the ground (meters)."""
    swath_m = (gsd_cm / 100.0) * image_width_px
    return max(swath_m * (1.0 - side_overlap_pct / 100.0), 1.0)


def generate_flight_plan(
    geometry: Dict,
    *,
    altitude_m: float = 60.0,
    gsd_cm: float = 5.0,
    image_width_px: int = 5280,   # DJI Mavic 3M RGB sensor approx
    side_overlap_pct: float = 70.0,
    front_overlap_pct: float = 80.0,
    drone_speed_mps: float = 5.0,
    heading_deg: float = 0.0,
    max_waypoints: int = 500,
) -> Dict:
    """Generate a serpentine flight plan over a grove polygon.

    Parameters
    ----------
    geometry : dict
        GeoJSON Polygon (``{"type": "Polygon", "coordinates": [[[lng, lat], ...]]}``).
    altitude_m : float
        Above-Ground-Level altitude in meters.
    gsd_cm : float
        Target ground sample distance in centimeters per pixel (5–8 cm typical
        for multispectral inspections at this altitude).
    image_width_px : int
        Sensor width in pixels (used to derive swath width).
    side_overlap_pct, front_overlap_pct : float
        Standard photogrammetry overlap settings (0–100).
    drone_speed_mps : float
        Cruise speed used for duration estimate.
    heading_deg : float
        Direction of flight lines in degrees clockwise from local north
        (0 = north-south lines). Useful when prevailing wind is known.
    max_waypoints : int
        Safety cap; the generator densifies long lines but never exceeds this.

    Returns
    -------
    dict
        Serializable plan ready to merge into Firestore.
    """
    if not isinstance(geometry, dict) or "coordinates" not in geometry:
        raise ClientMessageError("geometry must be a GeoJSON Polygon dict")

    projected, lon0, lat0 = _project_polygon(geometry)
    if projected.is_empty:
        raise ClientMessageError("polygon is empty after projection")

    area_m2 = projected.area
    area_ha = area_m2 / 10_000.0

    spacing = _swath_spacing(gsd_cm, image_width_px, side_overlap_pct)

    # Rotate the polygon so flight lines become axis-aligned (we sweep
    # along the local Y axis at constant X). Heading 0° = south→north lines.
    angle = math.radians(heading_deg)
    cos_a, sin_a = math.cos(-angle), math.sin(-angle)

    def rot(x, y, z=None):
        rx = x * cos_a - y * sin_a
        ry = x * sin_a + y * cos_a
        return (rx, ry) if z is None else (rx, ry, z)

    def unrot(x, y, z=None):
        rx = x * math.cos(angle) - y * math.sin(angle)
        ry = x * math.sin(angle) + y * math.cos(angle)
        return (rx, ry) if z is None else (rx, ry, z)

    rotated = transform(rot, projected)
    min_x, min_y, max_x, max_y = rotated.bounds

    # Generate parallel sweep lines.
    n_lines = max(1, int(math.ceil((max_x - min_x) / spacing)) + 1)
    waypoints_local: List[Tuple[float, float]] = []
    direction = 1  # +1 = bottom→top, -1 = top→bottom
    total_length_m = 0.0
    prev: Tuple[float, float] | None = None

    for i in range(n_lines):
        x = min_x + i * spacing
        line = LineString([(x, min_y - 1.0), (x, max_y + 1.0)])
        clipped = line.intersection(rotated)
        if clipped.is_empty:
            continue

        # Could be a LineString or MultiLineString; collect endpoints in
        # increasing-y order, then reverse on alternate sweeps.
        segments = []
        if clipped.geom_type == "LineString":
            segments = [list(clipped.coords)]
        elif clipped.geom_type == "MultiLineString":
            for geom in clipped.geoms:
                segments.append(list(geom.coords))
        else:
            continue

        for seg in segments:
            ys = sorted({round(c[1], 3) for c in seg})
            if len(ys) < 2:
                continue
            y_lo, y_hi = ys[0], ys[-1]
            pts = [(x, y_lo), (x, y_hi)] if direction > 0 else [(x, y_hi), (x, y_lo)]
            for p in pts:
                if prev is not None:
                    total_length_m += math.hypot(p[0] - prev[0], p[1] - prev[1])
                waypoints_local.append(p)
                prev = p

        direction *= -1

    if not waypoints_local:
        raise ClientMessageError("no waypoints could be generated for this polygon")

    # Densify if needed to satisfy front-overlap (capture trigger spacing).
    trigger_spacing = max(
        (gsd_cm / 100.0) * image_width_px * (1.0 - front_overlap_pct / 100.0),
        1.0,
    )
    densified: List[Tuple[float, float]] = []
    for i, p in enumerate(waypoints_local):
        if i == 0:
            densified.append(p)
            continue
        a = waypoints_local[i - 1]
        seg_len = math.hypot(p[0] - a[0], p[1] - a[1])
        steps = max(1, int(seg_len / trigger_spacing))
        for s in range(1, steps + 1):
            t = s / steps
            densified.append((a[0] + (p[0] - a[0]) * t, a[1] + (p[1] - a[1]) * t))
        if len(densified) > max_waypoints:
            break

    if len(densified) > max_waypoints:
        # Resample down evenly.
        step = len(densified) / max_waypoints
        densified = [densified[int(i * step)] for i in range(max_waypoints)]

    # Un-rotate and unproject back to lng/lat.
    waypoints_geo: List[Dict] = []
    for idx, (x, y) in enumerate(densified):
        ux, uy = unrot(x, y)
        lng, lat = _from_local_xy(ux, uy, lon0, lat0)
        waypoints_geo.append({
            "index": idx,
            "lat": round(lat, 7),
            "lng": round(lng, 7),
            "altitudeM": round(altitude_m, 1),
        })

    # Duration estimate: path length + 20% turn overhead.
    estimated_seconds = (total_length_m / max(drone_speed_mps, 0.1)) * 1.20

    return {
        "version": 1,
        "areaHa": round(area_ha, 4),
        "altitudeM": round(altitude_m, 1),
        "gsdCm": round(gsd_cm, 2),
        "sideOverlapPct": round(side_overlap_pct, 1),
        "frontOverlapPct": round(front_overlap_pct, 1),
        "headingDeg": round(heading_deg, 1),
        "swathSpacingM": round(spacing, 2),
        "triggerSpacingM": round(trigger_spacing, 2),
        "lineSpacingM": round(spacing, 2),
        "totalLengthM": round(total_length_m, 1),
        "estimatedDurationMin": round(estimated_seconds / 60.0, 1),
        "droneSpeedMps": round(drone_speed_mps, 2),
        "waypointCount": len(waypoints_geo),
        "waypoints": waypoints_geo,
    }
