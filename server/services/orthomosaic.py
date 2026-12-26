"""Orthomosaic ingestion service for UAV inspections.

Phase 2 of the Level-2 UAV pipeline. Handles:

* Streaming GeoTIFF uploads to disk under ``UPLOADS_DIR/{inspection_id}/``.
* Metadata extraction via rasterio (CRS, bounds, GSD, band count).
* Validation (bounds inside grove, GSD ≤ threshold).
* Downsampled RGB preview generation + Cloudinary upload.

The heavy ML segmentation runs in a separate module (see
``ml.tree_segmentation``) and consumes the persisted GeoTIFF + metadata
this service produces.
"""

from __future__ import annotations

import io
import math
import os
import shutil
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional, Tuple

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.warp import transform_bounds
from PIL import Image
import cloudinary.uploader

from shapely.geometry import Polygon as ShapelyPolygon, shape

from services.errors import ClientMessageError


UPLOADS_DIR = Path(os.getenv("UAV_UPLOADS_DIR", "uploads/uav")).resolve()
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_BYTES = int(os.getenv("UAV_MAX_UPLOAD_BYTES", str(500 * 1024 * 1024)))  # 500 MB
MAX_GSD_CM = float(os.getenv("UAV_MAX_GSD_CM", "20.0"))
PREVIEW_MAX_PX = int(os.getenv("UAV_PREVIEW_MAX_PX", "2048"))


@dataclass
class OrthomosaicMetadata:
    """Lightweight description of an uploaded orthomosaic.

    Stored alongside the artifact record on the inspection document so
    later stages (segmentation, classification) can locate and validate
    the source file without re-reading the whole raster.
    """
    file_path: str
    file_size: int
    width: int
    height: int
    band_count: int
    crs: Optional[str]
    bounds_4326: Tuple[float, float, float, float]  # (minlng, minlat, maxlng, maxlat)
    gsd_cm: Optional[float]
    is_multispectral: bool
    preview_url: Optional[str] = None
    warnings: list[str] = field(default_factory=list)


class OrthomosaicValidationError(ClientMessageError):
    """Raised when the uploaded raster fails preflight checks."""


# ─── Public API ──────────────────────────────────────────────────────────────


def storage_dir_for(inspection_id: str) -> Path:
    safe_id = inspection_id.replace("/", "_").replace("\\", "_")
    d = UPLOADS_DIR / safe_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def stream_to_disk(upload_file, inspection_id: str, original_filename: str) -> Tuple[Path, int]:
    """Stream a FastAPI UploadFile to disk, enforcing the size cap.

    Returns the on-disk path and the total bytes written.
    """
    extension = Path(original_filename).suffix or ".tif"
    if extension.lower() not in {".tif", ".tiff"}:
        raise OrthomosaicValidationError(
            f"Unsupported file extension '{extension}'. Expected GeoTIFF (.tif/.tiff)."
        )

    target = storage_dir_for(inspection_id) / f"{uuid.uuid4().hex}{extension.lower()}"
    total = 0
    with target.open("wb") as fh:
        while True:
            chunk = upload_file.file.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_UPLOAD_BYTES:
                fh.close()
                target.unlink(missing_ok=True)
                raise OrthomosaicValidationError(
                    f"File exceeds maximum size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB."
                )
            fh.write(chunk)
    return target, total


def inspect_and_preview(
    raster_path: Path,
    *,
    grove_geometry: Optional[dict] = None,
    inspection_id: str,
) -> OrthomosaicMetadata:
    """Open the GeoTIFF, validate it, and emit a Cloudinary preview.

    Parameters
    ----------
    raster_path
        Path to the uploaded GeoTIFF on disk.
    grove_geometry
        Optional GeoJSON polygon used to check that the raster overlaps
        the grove. Mismatched bounds emit a warning rather than failing
        (user may have a slightly larger flight extent).
    inspection_id
        Used as part of the Cloudinary public_id namespace.
    """
    warnings: list[str] = []

    with rasterio.open(raster_path) as src:
        if src.count < 1:
            raise OrthomosaicValidationError("Raster has no bands.")
        width = src.width
        height = src.height
        band_count = src.count
        crs = src.crs.to_string() if src.crs else None

        if not src.crs:
            raise OrthomosaicValidationError(
                "Raster has no CRS. Re-export the orthomosaic with embedded coordinates."
            )

        # Compute GSD in cm (use the geographic-aware approach: convert
        # one pixel width into meters at the raster centre).
        transform = src.transform
        px_size_x = transform.a
        px_size_y = -transform.e
        if src.crs.is_geographic:
            # Degrees → meters at the centre latitude.
            cy = (src.bounds.top + src.bounds.bottom) / 2.0
            meters_per_deg_lat = 111_320.0
            meters_per_deg_lng = 111_320.0 * math.cos(math.radians(cy))
            gsd_m = (abs(px_size_x) * meters_per_deg_lng + abs(px_size_y) * meters_per_deg_lat) / 2.0
        else:
            gsd_m = (abs(px_size_x) + abs(px_size_y)) / 2.0
        gsd_cm = gsd_m * 100.0

        if gsd_cm > MAX_GSD_CM:
            raise OrthomosaicValidationError(
                f"Ground sample distance {gsd_cm:.2f} cm/px exceeds the "
                f"{MAX_GSD_CM:.0f} cm threshold for Level-2 inspection."
            )

        bounds_native = src.bounds
        try:
            bounds_4326 = transform_bounds(src.crs, "EPSG:4326",
                                           bounds_native.left, bounds_native.bottom,
                                           bounds_native.right, bounds_native.top,
                                           densify_pts=21)
        except Exception:
            bounds_4326 = (
                bounds_native.left, bounds_native.bottom,
                bounds_native.right, bounds_native.top,
            )

        is_multispectral = band_count >= 4  # RGB+NIR or more

        # Build a preview RGB image. If we have ≥3 bands, take bands 1-3
        # assuming the standard R,G,B order; otherwise replicate.
        scale = min(1.0, PREVIEW_MAX_PX / max(width, height))
        out_w = max(1, int(width * scale))
        out_h = max(1, int(height * scale))

        if band_count >= 3:
            preview_arr = src.read(
                indexes=[1, 2, 3],
                out_shape=(3, out_h, out_w),
                resampling=Resampling.bilinear,
            )
        else:
            single = src.read(1, out_shape=(out_h, out_w), resampling=Resampling.bilinear)
            preview_arr = np.stack([single, single, single], axis=0)

    # Normalise to 8-bit per channel (robust contrast stretch).
    preview_arr = preview_arr.astype("float32")
    flat = preview_arr.reshape(preview_arr.shape[0], -1)
    lo = np.nanpercentile(flat, 2, axis=1).reshape(-1, 1, 1)
    hi = np.nanpercentile(flat, 98, axis=1).reshape(-1, 1, 1)
    denom = np.where((hi - lo) < 1e-6, 1.0, (hi - lo))
    stretched = np.clip((preview_arr - lo) / denom, 0.0, 1.0)
    rgb8 = (stretched * 255).astype("uint8")
    rgb8 = np.transpose(rgb8, (1, 2, 0))  # HWC
    preview_img = Image.fromarray(rgb8, mode="RGB")

    preview_buffer = io.BytesIO()
    preview_img.save(preview_buffer, format="JPEG", quality=85)
    preview_bytes = preview_buffer.getvalue()

    preview_url: Optional[str] = None
    try:
        upload_result = cloudinary.uploader.upload(
            preview_bytes,
            folder="uav_orthomosaics",
            public_id=f"{inspection_id}_{uuid.uuid4().hex[:8]}",
        )
        preview_url = upload_result.get("secure_url")
    except Exception as e:  # pragma: no cover — depends on external service
        warnings.append(f"Preview upload failed: {e}")

    # Grove overlap warning (non-fatal).
    if grove_geometry:
        try:
            grove_poly: ShapelyPolygon = shape(grove_geometry).buffer(0)
            raster_box = ShapelyPolygon([
                (bounds_4326[0], bounds_4326[1]),
                (bounds_4326[2], bounds_4326[1]),
                (bounds_4326[2], bounds_4326[3]),
                (bounds_4326[0], bounds_4326[3]),
            ])
            if not grove_poly.intersects(raster_box):
                warnings.append("Orthomosaic bounds do not overlap the linked grove polygon.")
        except Exception as e:
            warnings.append(f"Could not verify grove overlap: {e}")

    return OrthomosaicMetadata(
        file_path=str(raster_path),
        file_size=raster_path.stat().st_size,
        width=width,
        height=height,
        band_count=band_count,
        crs=crs,
        bounds_4326=tuple(bounds_4326),  # type: ignore[arg-type]
        gsd_cm=round(gsd_cm, 3),
        is_multispectral=is_multispectral,
        preview_url=preview_url,
        warnings=warnings,
    )


def delete_inspection_storage(inspection_id: str) -> None:
    """Best-effort cleanup of an inspection's on-disk orthomosaics."""
    d = UPLOADS_DIR / inspection_id
    if d.exists():
        shutil.rmtree(d, ignore_errors=True)
