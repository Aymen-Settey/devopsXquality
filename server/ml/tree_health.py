"""Per-tree health classification for UAV inspections.

Given a list of detected crown bboxes (see ``ml.tree_segmentation``) and
the source orthomosaic, this module assigns a health status to each
tree. Two scoring tracks are supported:

* **Multispectral track** — when the raster has ≥4 bands (typically
  R, G, B, NIR or R, G, RE, NIR) we compute NDVI per crown polygon and
  map the value to ``healthy`` / ``watch`` / ``anomaly`` using thresholds
  consistent with the satellite tier (see ``anomaly.compute_parcel_health``).
* **RGB track** — when only RGB is available we crop each crown and run
  the existing EfficientNetB0 leaf-disease classifier as a proxy. The
  predicted class is mapped to the same three-tier status.

Both tracks produce a uniform output shape so downstream aggregation is
trivial.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Iterable, List, Optional

import numpy as np
import rasterio
from rasterio.windows import Window

from ml.tree_segmentation import CrownDetection


HEALTHY_NDVI_MIN = 0.55      # above → healthy
WATCH_NDVI_MIN = 0.40        # 0.40–0.55 → watch, below → anomaly


@dataclass
class TreeHealth:
    id: str
    status: str                  # 'healthy' | 'watch' | 'anomaly' | 'unknown'
    confidence: float
    score_method: str            # 'ndvi' | 'rgb_classifier'
    ndvi: Optional[float] = None
    diseaseLabel: Optional[str] = None
    geo_polygon: Optional[List[List[float]]] = None
    center_lng: Optional[float] = None
    center_lat: Optional[float] = None
    area_m2: Optional[float] = None

    def to_dict(self) -> dict:
        return asdict(self)


# ─── Helpers ─────────────────────────────────────────────────────────────────


def _read_window(src: rasterio.io.DatasetReader, bbox: List[int],
                 bands: List[int]) -> np.ndarray:
    x_min, y_min, x_max, y_max = bbox
    h, w = src.height, src.width
    x0 = max(0, x_min)
    y0 = max(0, y_min)
    x1 = min(w, x_max)
    y1 = min(h, y_max)
    if x1 <= x0 or y1 <= y0:
        return np.zeros((len(bands), 1, 1), dtype="float32")
    window = Window(col_off=x0, row_off=y0,
                    width=x1 - x0, height=y1 - y0)
    return src.read(indexes=bands, window=window).astype("float32")


def _status_from_ndvi(ndvi: float) -> tuple[str, float]:
    if ndvi >= HEALTHY_NDVI_MIN:
        # Confidence scales with how far above threshold we are.
        return "healthy", min(1.0, 0.6 + (ndvi - HEALTHY_NDVI_MIN) * 1.5)
    if ndvi >= WATCH_NDVI_MIN:
        return "watch", 0.7
    return "anomaly", min(1.0, 0.6 + (WATCH_NDVI_MIN - ndvi) * 2.0)


def _status_from_disease(disease_name: str, confidence: float) -> tuple[str, float]:
    """Map the EfficientNet leaf-classifier output to a tree-level status."""
    name = (disease_name or "").lower()
    if "health" in name:
        return "healthy", confidence
    # Anything non-healthy → anomaly when confident, watch when borderline.
    return ("anomaly" if confidence >= 0.6 else "watch"), confidence


# ─── Multispectral track ─────────────────────────────────────────────────────


def classify_multispectral(raster_path: str | Path,
                            crowns: Iterable[CrownDetection],
                            *,
                            red_band: int = 1,
                            nir_band: int = 4) -> List[TreeHealth]:
    """Compute NDVI per crown and assign a health status.

    Defaults assume band order R, G, B, NIR (DJI Mavic 3M output).
    """
    results: List[TreeHealth] = []
    with rasterio.open(raster_path) as src:
        if src.count < max(red_band, nir_band):
            return results
        for crown in crowns:
            red = _read_window(src, crown.pixel_bbox, [red_band])
            nir = _read_window(src, crown.pixel_bbox, [nir_band])
            denom = red + nir
            denom = np.where(denom < 1e-6, 1.0, denom)
            ndvi = (nir - red) / denom
            ndvi = np.clip(ndvi, -1.0, 1.0)
            mean_ndvi = float(np.nanmean(ndvi))
            status, confidence = _status_from_ndvi(mean_ndvi)
            results.append(TreeHealth(
                id=crown.id,
                status=status,
                confidence=round(confidence, 4),
                score_method="ndvi",
                ndvi=round(mean_ndvi, 4),
                geo_polygon=crown.geo_polygon,
                center_lng=crown.center_lng,
                center_lat=crown.center_lat,
                area_m2=crown.area_m2,
            ))
    return results


# ─── RGB track (EfficientNet classifier) ─────────────────────────────────────


def classify_rgb(raster_path: str | Path,
                  crowns: Iterable[CrownDetection]) -> List[TreeHealth]:
    """Run the leaf-disease classifier on each crown crop.

    Uses the existing model loaded by ``ml.model``. If the model isn't
    available, returns ``status='unknown'`` for every crown so the
    pipeline still completes gracefully.
    """
    from PIL import Image  # lazy
    from ml import model as model_module
    from ml.constants import CLASS_NAMES

    results: List[TreeHealth] = []
    if model_module.model is None:
        for crown in crowns:
            results.append(TreeHealth(
                id=crown.id,
                status="unknown",
                confidence=0.0,
                score_method="rgb_classifier",
                geo_polygon=crown.geo_polygon,
                center_lng=crown.center_lng,
                center_lat=crown.center_lat,
                area_m2=crown.area_m2,
            ))
        return results

    with rasterio.open(raster_path) as src:
        bands = [1, 2, 3] if src.count >= 3 else [1, 1, 1]
        for crown in crowns:
            arr = _read_window(src, crown.pixel_bbox, bands)
            if arr.size == 0:
                continue
            # Robust 2–98% stretch → uint8 RGB.
            flat = arr.reshape(arr.shape[0], -1)
            lo = np.nanpercentile(flat, 2, axis=1).reshape(-1, 1, 1)
            hi = np.nanpercentile(flat, 98, axis=1).reshape(-1, 1, 1)
            denom = np.where((hi - lo) < 1e-6, 1.0, (hi - lo))
            stretched = np.clip((arr - lo) / denom, 0.0, 1.0)
            rgb = (stretched * 255).astype("uint8").transpose(1, 2, 0)
            img = Image.fromarray(rgb, mode="RGB").resize((224, 224))
            batch = np.expand_dims(np.array(img, dtype="float32"), axis=0)

            preds = model_module.model.predict(batch, verbose=0)
            class_idx = int(np.argmax(preds[0]))
            confidence = float(preds[0][class_idx])
            disease_name = CLASS_NAMES[class_idx] if class_idx < len(CLASS_NAMES) else "Unknown"
            status, status_conf = _status_from_disease(disease_name, confidence)

            results.append(TreeHealth(
                id=crown.id,
                status=status,
                confidence=round(status_conf, 4),
                score_method="rgb_classifier",
                diseaseLabel=disease_name,
                geo_polygon=crown.geo_polygon,
                center_lng=crown.center_lng,
                center_lat=crown.center_lat,
                area_m2=crown.area_m2,
            ))
    return results


# ─── Aggregation ─────────────────────────────────────────────────────────────


def summarise(results: Iterable[TreeHealth]) -> dict:
    """Aggregate per-tree results into the shape the UI's
    ``InspectionResultsSummary`` already expects."""
    results = list(results)
    trees = len(results)
    healthy = sum(1 for r in results if r.status == "healthy")
    anomaly = sum(1 for r in results if r.status == "anomaly")
    confidences = [r.confidence for r in results if r.confidence is not None]
    avg = float(np.mean(confidences)) * 100 if confidences else 0.0
    return {
        "treesAnalyzed": trees,
        "healthyTrees": healthy,
        "anomalyTrees": anomaly,
        "watchTrees": trees - healthy - anomaly,
        "avgConfidence": round(avg, 2),
    }
