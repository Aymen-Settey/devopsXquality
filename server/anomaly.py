"""
Simple anomaly detection for olive grove vegetation index time series.
Uses z-score deviation from a rolling baseline — no ML needed.
"""

import statistics
from datetime import datetime, timedelta


def compute_parcel_health(vi_timeseries: list[dict], window_days: int = 90) -> dict:
    """
    Assess grove health from NDVI time series.

    Algorithm:
    1. Take the last `window_days` of NDVI mean values.
    2. Compute a rolling baseline (mean + stddev of older readings).
    3. Compare the most recent 3 readings to the baseline.
    4. If recent readings are >1 sigma below baseline → "watch"
       If recent readings are >2 sigma below baseline → "anomaly"
       Otherwise → "healthy"

    Returns:
        {
            "healthStatus": "healthy" | "watch" | "anomaly" | "unknown",
            "lastNdvi": float,
            "baselineNdvi": float,
            "deviation": float (in sigma units),
            "message": str,
        }
    """
    if not vi_timeseries:
        return {
            "healthStatus": "unknown",
            "lastNdvi": None,
            "baselineNdvi": None,
            "deviation": 0,
            "message": "No satellite data available.",
        }

    # Filter out entries with high cloud coverage and extract NDVI means
    valid = []
    for entry in vi_timeseries:
        cloud = entry.get("cloudCoverage", 100)
        ndvi_data = entry.get("ndvi", {})
        ndvi_mean = ndvi_data.get("mean", 0) if isinstance(ndvi_data, dict) else 0
        date_str = entry.get("date", "")

        if cloud < 70 and ndvi_mean > 0 and date_str:
            valid.append({"date": date_str, "ndvi": ndvi_mean})

    if len(valid) < 5:
        return {
            "healthStatus": "unknown",
            "lastNdvi": valid[-1]["ndvi"] if valid else None,
            "baselineNdvi": None,
            "deviation": 0,
            "message": "Insufficient clear-sky observations for analysis.",
        }

    # Sort by date
    valid.sort(key=lambda x: x["date"])

    # Split into baseline (older) and recent (last 3 readings)
    recent_count = min(3, len(valid) // 3)
    if recent_count < 1:
        recent_count = 1

    baseline_readings = [v["ndvi"] for v in valid[:-recent_count]]
    recent_readings = [v["ndvi"] for v in valid[-recent_count:]]

    if len(baseline_readings) < 3:
        return {
            "healthStatus": "unknown",
            "lastNdvi": recent_readings[-1],
            "baselineNdvi": None,
            "deviation": 0,
            "message": "Not enough baseline data yet.",
        }

    baseline_mean = statistics.mean(baseline_readings)
    baseline_std = statistics.stdev(baseline_readings) if len(baseline_readings) > 1 else 0.05
    # Ensure minimum std to avoid division by near-zero
    baseline_std = max(baseline_std, 0.02)

    recent_mean = statistics.mean(recent_readings)
    deviation = (baseline_mean - recent_mean) / baseline_std  # positive = declining

    last_ndvi = valid[-1]["ndvi"]

    if deviation > 2:
        status = "anomaly"
        message = f"NDVI has dropped significantly ({recent_mean:.3f} vs baseline {baseline_mean:.3f}). Possible disease or severe stress detected."
    elif deviation > 1:
        status = "watch"
        message = f"NDVI shows a moderate decline ({recent_mean:.3f} vs baseline {baseline_mean:.3f}). Monitor closely."
    else:
        status = "healthy"
        message = f"Vegetation indices are within normal range (NDVI {recent_mean:.3f}, baseline {baseline_mean:.3f})."

    return {
        "healthStatus": status,
        "lastNdvi": round(last_ndvi, 4),
        "baselineNdvi": round(baseline_mean, 4),
        "deviation": round(deviation, 2),
        "message": message,
    }
