"""Tree-crown segmentation for UAV orthomosaics.

Wraps DeepForest (https://deepforest.readthedocs.io/) — a pretrained
RetinaNet model that returns bounding boxes for individual tree crowns
from RGB aerial imagery at ~5–10 cm GSD.

DeepForest pulls heavy dependencies (torch, torchvision, opencv). To
keep the FastAPI app boot-time light and resilient when those wheels
are not installed, this module imports DeepForest **lazily** inside
``segment_crowns``. If the import fails, the function raises
``CrownSegmentationUnavailable`` and the caller can return HTTP 503.

Outputs are georeferenced — every detected crown carries both a pixel
bbox (in raster coords) and a lat/lng polygon (EPSG:4326) so the web
map can render them on top of the existing grove view.
"""

from __future__ import annotations

import math
import uuid
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import List, Optional

import numpy as np
import rasterio
from rasterio.warp import transform_bounds
from rasterio.transform import xy as transform_xy
from rasterio.windows import Window


class CrownSegmentationUnavailable(RuntimeError):
    """Raised when DeepForest cannot be imported or its model loaded."""


@dataclass
class CrownDetection:
    id: str
    confidence: float
    pixel_bbox: List[int]            # [x_min, y_min, x_max, y_max] in raster pixels
    geo_polygon: List[List[float]]   # [[lng, lat], …] WGS84
    center_lng: float
    center_lat: float
    area_m2: Optional[float] = None

    def to_dict(self) -> dict:
        return asdict(self)


# ─── Internal model cache ────────────────────────────────────────────────────

_MODEL = None


def _load_model():
    """Lazy-load the pretrained DeepForest tree-crown model.

    The first call downloads the model checkpoint (~80 MB) to the
    DeepForest cache dir. Subsequent calls reuse the in-memory instance.
    """
    global _MODEL
    if _MODEL is not None:
        return _MODEL

    try:
        from deepforest import main as df_main  # noqa: WPS433  (lazy import)
    except Exception as e:  # pragma: no cover - depends on env
        raise CrownSegmentationUnavailable(
            f"DeepForest is not installed or failed to import: {e}"
        ) from e

    try:
        model = df_main.deepforest()
        # ``use_release`` downloads the latest pretrained weights if absent.
        if hasattr(model, "use_release"):
            model.use_release()
        elif hasattr(model, "load_model"):
            model.load_model("weecology/deepforest-tree")
        _MODEL = model
        return _MODEL
    except Exception as e:  # pragma: no cover - network / checkpoint errors
        raise CrownSegmentationUnavailable(
            f"Failed to load DeepForest pretrained model: {e}"
        ) from e


# ─── Public API ──────────────────────────────────────────────────────────────


def segment_crowns(
    raster_path: str | Path,
    *,
    patch_size: int = 1500,
    patch_overlap: float = 0.20,
    iou_threshold: float = 0.30,
    min_score: float = 0.20,
    max_crowns: int = 5000,
) -> List[CrownDetection]:
    """Run tiled tree-crown detection over a GeoTIFF orthomosaic.

    Parameters
    ----------
    raster_path
        Path to the input orthomosaic. Must have a CRS and ≥3 bands
        (RGB; only the first three are used).
    patch_size
        Tile side length in pixels DeepForest sees in a single forward
        pass. ~1500 px works well for 5 cm GSD imagery.
    patch_overlap
        Overlap between adjacent tiles (0–1). DeepForest handles seam NMS.
    iou_threshold
        IoU above which overlapping detections are merged.
    min_score
        Drop detections below this confidence.
    max_crowns
        Safety cap on the number of returned crowns.

    Returns
    -------
    list of ``CrownDetection``.

    Raises
    ------
    CrownSegmentationUnavailable
        If DeepForest is missing or the model fails to load.
    """
    raster_path = Path(raster_path)
    if not raster_path.exists():
        raise FileNotFoundError(raster_path)

    model = _load_model()

    # DeepForest exposes ``predict_tile`` for georeferenced rasters and
    # returns a GeoPandas / pandas frame. We tolerate either.
    try:
        predict = model.predict_tile
    except AttributeError:  # pragma: no cover
        raise CrownSegmentationUnavailable("DeepForest model missing predict_tile API")

    df = predict(
        path=str(raster_path),
        patch_size=patch_size,
        patch_overlap=patch_overlap,
        iou_threshold=iou_threshold,
    )

    if df is None or len(df) == 0:
        return []

    # Filter low-confidence detections and cap the result set.
    if "score" in df.columns:
        df = df[df["score"] >= min_score]
    if len(df) > max_crowns:
        df = df.nlargest(max_crowns, "score")

    detections: List[CrownDetection] = []

    with rasterio.open(raster_path) as src:
        transform = src.transform
        src_crs = src.crs
        for _, row in df.iterrows():
            x_min = int(round(float(row["xmin"])))
            y_min = int(round(float(row["ymin"])))
            x_max = int(round(float(row["xmax"])))
            y_max = int(round(float(row["ymax"])))
            score = float(row.get("score", 0.0))

            # Pixel corners → native CRS coords → WGS84.
            corners_px = [
                (x_min, y_min),
                (x_max, y_min),
                (x_max, y_max),
                (x_min, y_max),
            ]
            geo_corners = []
            for (px, py) in corners_px:
                gx, gy = transform_xy(transform, py, px, offset="ul")
                geo_corners.append((gx, gy))

            try:
                # transform corners to EPSG:4326 if needed
                if src_crs and not src_crs.to_string().upper().startswith("EPSG:4326"):
                    minx = min(c[0] for c in geo_corners)
                    maxx = max(c[0] for c in geo_corners)
                    miny = min(c[1] for c in geo_corners)
                    maxy = max(c[1] for c in geo_corners)
                    minlng, minlat, maxlng, maxlat = transform_bounds(
                        src_crs, "EPSG:4326", minx, miny, maxx, maxy
                    )
                    geo_corners = [
                        (minlng, minlat),
                        (maxlng, minlat),
                        (maxlng, maxlat),
                        (minlng, maxlat),
                    ]
            except Exception:
                pass  # fall back to native coords

            geo_polygon = [[c[0], c[1]] for c in geo_corners]
            center_lng = sum(c[0] for c in geo_corners) / len(geo_corners)
            center_lat = sum(c[1] for c in geo_corners) / len(geo_corners)

            # Approximate ground area from pixel bbox & GSD.
            try:
                px_w = abs(x_max - x_min)
                px_h = abs(y_max - y_min)
                if src_crs and src_crs.is_geographic:
                    cy = (geo_corners[0][1] + geo_corners[2][1]) / 2.0
                    mpx = abs(transform.a) * 111_320.0 * math.cos(math.radians(cy))
                    mpy = abs(transform.e) * 111_320.0
                else:
                    mpx = abs(transform.a)
                    mpy = abs(transform.e)
                area_m2 = float(px_w * mpx * px_h * mpy)
            except Exception:
                area_m2 = None

            detections.append(CrownDetection(
                id=f"tree-{uuid.uuid4().hex[:10]}",
                confidence=round(score, 4),
                pixel_bbox=[x_min, y_min, x_max, y_max],
                geo_polygon=geo_polygon,
                center_lng=round(center_lng, 7),
                center_lat=round(center_lat, 7),
                area_m2=round(area_m2, 3) if area_m2 is not None else None,
            ))

    return detections


def read_crown_crop(raster_path: str | Path, pixel_bbox: List[int],
                    bands: Optional[List[int]] = None,
                    pad_px: int = 4) -> np.ndarray:
    """Read a single crown bounding box out of the orthomosaic.

    Returned array shape is ``(bands, h, w)``; bands default to the
    first three (RGB).
    """
    x_min, y_min, x_max, y_max = pixel_bbox
    with rasterio.open(raster_path) as src:
        h, w = src.height, src.width
        x0 = max(0, x_min - pad_px)
        y0 = max(0, y_min - pad_px)
        x1 = min(w, x_max + pad_px)
        y1 = min(h, y_max + pad_px)
        window = Window(col_off=x0, row_off=y0,
                        width=max(1, x1 - x0), height=max(1, y1 - y0))
        if bands is None:
            bands = list(range(1, min(src.count, 3) + 1))
        return src.read(indexes=bands, window=window)
