"""
Sentinel Hub API wrapper for fetching Sentinel-2 vegetation indices.
Uses the Copernicus Data Space Ecosystem (CDSE) as the backend.
"""

import math
import os
import base64
from datetime import datetime, timedelta
from sentinelhub import (
    SHConfig,
    SentinelHubStatistical,
    SentinelHubRequest,
    DataCollection,
    MimeType,
    BBox,
    Geometry,
    CRS,
    SentinelHubStatisticalDownloadClient,
)
from shapely.geometry import shape

# Fault tolerance (reliability action plan, L): the library defaults (4 attempts, 5 s pause,
# 120 s timeout per request) made a Sentinel Hub outage cost 66 s before an error 500.
SENTINEL_HUB_TIMEOUT_SECONDS = float(os.getenv("SENTINEL_HUB_TIMEOUT_SECONDS", "20"))
SENTINEL_HUB_MAX_ATTEMPTS = int(os.getenv("SENTINEL_HUB_MAX_ATTEMPTS", "2"))


class SentinelHubUnavailable(Exception):
    """Sentinel Hub could not answer: network error, timeout, refused or missing credentials.

    The message only holds the type of the original error, never its text, which may
    contain request details.
    """


def get_config() -> SHConfig:
    """Create Sentinel Hub config from environment variables."""
    config = SHConfig()
    config.sh_client_id = os.getenv("SENTINEL_HUB_CLIENT_ID", "")
    config.sh_client_secret = os.getenv("SENTINEL_HUB_CLIENT_SECRET", "")
    config.sh_base_url = "https://sh.dataspace.copernicus.eu"
    config.sh_token_url = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
    config.download_timeout_seconds = SENTINEL_HUB_TIMEOUT_SECONDS
    config.max_download_attempts = SENTINEL_HUB_MAX_ATTEMPTS
    config.download_sleep_time = 1
    return config


def _fetch(request):
    """Run a Sentinel Hub request; any failure becomes SentinelHubUnavailable."""
    try:
        return request.get_data()[0]
    except Exception as exc:
        raise SentinelHubUnavailable(type(exc).__name__) from exc


# Evalscript for computing multiple vegetation indices
EVALSCRIPT_STATS = """
//VERSION=3
function setup() {
  return {
    input: [
      { bands: ["B02", "B03", "B04", "B05", "B08", "B11", "B12", "SCL"], units: "DN" }
    ],
    output: [
      { id: "ndvi", bands: 1 },
      { id: "ndre", bands: 1 },
      { id: "evi",  bands: 1 },
      { id: "ndmi", bands: 1 },
      { id: "dataMask", bands: 1 }
    ]
  };
}

function evaluatePixel(sample) {
  // Cloud mask: SCL values 3 (cloud shadow), 8 (cloud medium prob), 9 (cloud high prob), 10 (thin cirrus)
  let scl = sample.SCL;
  if (scl === 3 || scl === 8 || scl === 9 || scl === 10 || scl === 0) {
    return { ndvi: [0], ndre: [0], evi: [0], ndmi: [0], dataMask: [0] };
  }

  let B02 = sample.B02;
  let B03 = sample.B03;
  let B04 = sample.B04;
  let B05 = sample.B05;
  let B08 = sample.B08;
  let B11 = sample.B11;

  let ndvi = (B08 - B04) / (B08 + B04 + 1e-10);
  let ndre = (B08 - B05) / (B08 + B05 + 1e-10);
  let evi  = 2.5 * (B08 - B04) / (B08 + 6 * B04 - 7.5 * B02 + 10000 + 1e-10);
  let ndmi = (B08 - B11) / (B08 + B11 + 1e-10);

  return {
    ndvi: [ndvi],
    ndre: [ndre],
    evi:  [evi],
    ndmi: [ndmi],
    dataMask: [1]
  };
}
"""

# Evalscript for NDVI map image (green-yellow-red colormap)
EVALSCRIPT_NDVI_MAP = """
//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "SCL", "dataMask"] }],
    output: { bands: 4 },
    mosaicking: "ORBIT"
  };
}

function evaluatePixel(samples) {
  // Pick the first sample that is valid (dataMask=1) and not flagged as definite cloud.
  let chosen = null;
  for (let i = 0; i < samples.length; i++) {
    let s = samples[i];
    if (s.dataMask !== 1) continue;
    let scl = s.SCL;
    // Skip only hard clouds / no-data (8, 9, 10 = clouds; 0 = no data)
    if (scl === 0 || scl === 8 || scl === 9 || scl === 10) continue;
    chosen = s;
    break;
  }
  if (!chosen) {
    // Fallback: take the first sample that has any data, even if cloudy
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].dataMask === 1) { chosen = samples[i]; break; }
    }
  }
  if (!chosen) return [0, 0, 0, 0];

  let ndvi = (chosen.B08 - chosen.B04) / (chosen.B08 + chosen.B04 + 1e-10);

  // Color ramp: red (0) -> yellow (0.4) -> green (0.8+)
  let r, g, b;
  if (ndvi < 0) {
    r = 0.5; g = 0.1; b = 0.1;
  } else if (ndvi < 0.2) {
    r = 0.8; g = 0.2; b = 0.1;
  } else if (ndvi < 0.4) {
    r = 0.9; g = 0.6; b = 0.1;
  } else if (ndvi < 0.6) {
    r = 0.7; g = 0.8; b = 0.2;
  } else if (ndvi < 0.8) {
    r = 0.3; g = 0.7; b = 0.2;
  } else {
    r = 0.1; g = 0.5; b = 0.1;
  }
  return [r, g, b, 0.8]; // semi-transparent
}
"""


def get_ndvi_timeseries(
    geometry_geojson: dict,
    start_date: str,
    end_date: str,
) -> list[dict]:
    """
    Fetch NDVI/NDRE/EVI/NDMI time series statistics for a GeoJSON polygon.
    Returns a list of { date, ndvi, ndre, evi, ndmi, cloudCoverage } dicts.
    """
    config = get_config()
    geo = Geometry(geometry_geojson, crs=CRS.WGS84)

    request = SentinelHubStatistical(
        aggregation=SentinelHubStatistical.aggregation(
            evalscript=EVALSCRIPT_STATS,
            time_interval=(start_date, end_date),
            aggregation_interval="P1D",
            resolution=(0.0001, 0.0001),
        ),
        input_data=[
            SentinelHubStatistical.input_data(
                DataCollection.SENTINEL2_L2A.define_from(
                    "s2l2a", service_url=config.sh_base_url
                ),
                maxcc=0.7,
            )
        ],
        geometry=geo,
        config=config,
    )

    data = _fetch(request)
    results = []

    for interval_data in data.get("data", []):
        interval = interval_data.get("interval", {})
        date_str = interval.get("from", "")[:10]

        outputs = interval_data.get("outputs", {})

        def _safe_float(val, default=0):
            """Convert to float, replacing NaN/Inf with default."""
            f = float(val) if val is not None else default
            return default if not math.isfinite(f) else f

        def extract_stats(output_name):
            stats = outputs.get(output_name, {}).get("bands", {}).get("B0", {}).get("stats", {})
            return {
                "mean": round(_safe_float(stats.get("mean", 0)), 4),
                "min": round(_safe_float(stats.get("min", 0)), 4),
                "max": round(_safe_float(stats.get("max", 0)), 4),
            }

        # Compute cloud coverage from dataMask
        mask_stats = outputs.get("dataMask", {}).get("bands", {}).get("B0", {}).get("stats", {})
        valid_ratio = _safe_float(mask_stats.get("mean", 1), default=1)
        cloud_pct = round((1 - valid_ratio) * 100, 1)

        results.append({
            "date": date_str,
            "ndvi": extract_stats("ndvi"),
            "ndre": extract_stats("ndre"),
            "evi": extract_stats("evi"),
            "ndmi": extract_stats("ndmi"),
            "cloudCoverage": cloud_pct,
        })

    return results


def get_ndvi_map(
    geometry_geojson: dict,
    date: str,
    resolution: int = 10,
) -> dict:
    """
    Fetch an NDVI color-mapped image for a GeoJSON polygon on a specific date.
    Returns { imageBase64, bounds } where bounds is [[south, west], [north, east]].
    """
    config = get_config()

    # Compute bounding box from geometry
    geom_shape = shape(geometry_geojson)
    minx, miny, maxx, maxy = geom_shape.bounds
    bbox = BBox([minx, miny, maxx, maxy], crs=CRS.WGS84)

    # Size in pixels
    width = max(int((maxx - minx) * 111320 / resolution), 64)
    height = max(int((maxy - miny) * 111320 / resolution), 64)
    # Cap size to avoid huge requests
    width = min(width, 1024)
    height = min(height, 1024)

    date_obj = datetime.strptime(date, "%Y-%m-%d")
    # Widen the search window to ±15 days so we always find a usable Sentinel-2 scene
    date_from = (date_obj - timedelta(days=15)).strftime("%Y-%m-%d")
    date_to = (date_obj + timedelta(days=15)).strftime("%Y-%m-%d")

    request = SentinelHubRequest(
        evalscript=EVALSCRIPT_NDVI_MAP,
        input_data=[
            SentinelHubRequest.input_data(
                data_collection=DataCollection.SENTINEL2_L2A.define_from(
                    "s2l2a", service_url=config.sh_base_url
                ),
                time_interval=(date_from, date_to),
                maxcc=0.8,
                mosaicking_order="leastCC",
            )
        ],
        responses=[SentinelHubRequest.output_response("default", MimeType.PNG)],
        bbox=bbox,
        size=[width, height],
        config=config,
    )

    response = _fetch(request)
    img_base64 = base64.b64encode(response).decode("utf-8")

    return {
        "imageBase64": img_base64,
        "bounds": [[miny, minx], [maxy, maxx]],  # [[south, west], [north, east]]
    }
