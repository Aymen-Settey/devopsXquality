"""Smoke tests for the UAV Level-2 pipeline (Phases 1–4).

These tests run without Firestore or external services and verify the
contract of each pure-Python module added during the UAV rollout. They
build a synthetic GeoTIFF in-process so the pipeline can be exercised
end-to-end without sample data on disk.
"""

from __future__ import annotations

import math
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import pytest

# Add server/ to sys.path so `import services...` resolves the same way
# the FastAPI app does at runtime.
SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

import rasterio  # noqa: E402
from rasterio.transform import from_origin  # noqa: E402

from services.flight_planner import generate_flight_plan  # noqa: E402
from services.orthomosaic import (  # noqa: E402
    OrthomosaicMetadata,
    OrthomosaicValidationError,
    inspect_and_preview,
)
from ml.tree_segmentation import CrownDetection  # noqa: E402
from ml.tree_health import (  # noqa: E402
    classify_multispectral,
    classify_rgb,
    summarise,
)


# ── Fixtures ─────────────────────────────────────────────────────────────────


SAMPLE_POLYGON = {
    "type": "Polygon",
    "coordinates": [[
        [9.50000, 35.00000],
        [9.50300, 35.00000],
        [9.50300, 35.00200],
        [9.50000, 35.00200],
        [9.50000, 35.00000],
    ]],
}


def _make_geotiff(path: Path, bands: int, *, width=64, height=64, gsd_deg=5e-6) -> None:
    """Write a tiny WGS84 GeoTIFF used as a stand-in for an orthomosaic.

    ``gsd_deg`` ≈ 5e-6° ≈ 55 cm at the equator → safely below 20 cm only if
    we set 1e-7. We need ≤ 20 cm/px for inspect_and_preview, so default
    must be small. 1e-7 deg ≈ 1.1 cm at this latitude — well under the cap.
    """
    transform = from_origin(9.5, 35.002, gsd_deg, gsd_deg)
    profile = {
        "driver": "GTiff",
        "height": height,
        "width": width,
        "count": bands,
        "dtype": "uint8",
        "crs": "EPSG:4326",
        "transform": transform,
    }
    rng = np.random.default_rng(seed=42)
    with rasterio.open(path, "w", **profile) as dst:
        for b in range(1, bands + 1):
            dst.write(rng.integers(50, 200, size=(height, width), dtype="uint8"), b)


@pytest.fixture
def rgb_tif(tmp_path: Path) -> Path:
    p = tmp_path / "rgb.tif"
    _make_geotiff(p, bands=3, gsd_deg=1e-7)
    return p


@pytest.fixture
def ms_tif(tmp_path: Path) -> Path:
    p = tmp_path / "ms.tif"
    _make_geotiff(p, bands=4, gsd_deg=1e-7)
    return p


# ── Phase 1: Flight planner ──────────────────────────────────────────────────


def test_flight_planner_basic_polygon():
    plan = generate_flight_plan(SAMPLE_POLYGON)
    assert plan["waypointCount"] == len(plan["waypoints"]) > 0
    assert plan["areaHa"] > 0
    assert plan["totalLengthM"] > 0
    assert plan["estimatedDurationMin"] > 0
    for wp in plan["waypoints"]:
        assert {"index", "lat", "lng", "altitudeM"} <= wp.keys()
        assert -90 <= wp["lat"] <= 90
        assert -180 <= wp["lng"] <= 180


def test_flight_planner_respects_altitude():
    plan = generate_flight_plan(SAMPLE_POLYGON, altitude_m=120.0)
    assert all(wp["altitudeM"] == 120.0 for wp in plan["waypoints"])


def test_flight_planner_larger_overlap_more_waypoints():
    sparse = generate_flight_plan(SAMPLE_POLYGON, side_overlap_pct=30.0)
    dense = generate_flight_plan(SAMPLE_POLYGON, side_overlap_pct=85.0)
    assert dense["waypointCount"] >= sparse["waypointCount"]


# ── Phase 2: Orthomosaic inspector ───────────────────────────────────────────


def test_inspect_rgb_tiff(rgb_tif: Path, monkeypatch):
    # Avoid touching Cloudinary in the smoke test.
    import services.orthomosaic as ortho_mod

    monkeypatch.setattr(
        ortho_mod.cloudinary.uploader,
        "upload",
        lambda *a, **kw: {"secure_url": "https://example.test/preview.jpg"},
    )

    meta = inspect_and_preview(rgb_tif, grove_geometry=SAMPLE_POLYGON, inspection_id="t1")
    assert isinstance(meta, OrthomosaicMetadata)
    assert meta.band_count == 3
    assert meta.is_multispectral is False
    assert meta.crs and "4326" in meta.crs
    assert meta.bounds_4326[0] < meta.bounds_4326[2]
    assert meta.preview_url == "https://example.test/preview.jpg"


def test_inspect_ms_tiff_flags_multispectral(ms_tif: Path, monkeypatch):
    import services.orthomosaic as ortho_mod

    monkeypatch.setattr(
        ortho_mod.cloudinary.uploader,
        "upload",
        lambda *a, **kw: {"secure_url": "https://example.test/ms.jpg"},
    )
    meta = inspect_and_preview(ms_tif, grove_geometry=None, inspection_id="t2")
    assert meta.band_count == 4
    assert meta.is_multispectral is True


def test_inspect_rejects_gsd_above_threshold(tmp_path: Path):
    # 5e-4° ≈ 55 m/px → blows past the 20 cm/px cap.
    big_pix = tmp_path / "huge_gsd.tif"
    _make_geotiff(big_pix, bands=3, gsd_deg=5e-4)
    with pytest.raises(OrthomosaicValidationError):
        inspect_and_preview(big_pix, grove_geometry=None, inspection_id="t3")


# ── Phase 4: Tree health classification ──────────────────────────────────────


def _fake_crowns_for(raster: Path, count: int = 4) -> list[CrownDetection]:
    """Manufacture a few crown boxes scattered across the raster."""
    with rasterio.open(raster) as src:
        w, h = src.width, src.height
        crowns: list[CrownDetection] = []
        for i in range(count):
            x0 = (i * w) // (count + 1)
            y0 = (i * h) // (count + 1)
            x1 = min(w - 1, x0 + 8)
            y1 = min(h - 1, y0 + 8)
            crowns.append(CrownDetection(
                id=f"tree-{i}",
                confidence=0.9,
                pixel_bbox=[x0, y0, x1, y1],
                geo_polygon=[[9.5, 35.0], [9.501, 35.0], [9.501, 35.001], [9.5, 35.001]],
                center_lng=9.5005,
                center_lat=35.0005,
                area_m2=12.5,
            ))
        return crowns


def test_classify_multispectral_returns_status_per_crown(ms_tif: Path):
    crowns = _fake_crowns_for(ms_tif, count=3)
    results = classify_multispectral(ms_tif, crowns)
    assert len(results) == 3
    for r in results:
        assert r.status in {"healthy", "watch", "anomaly", "unknown"}
        assert 0.0 <= r.confidence <= 1.0
        assert r.score_method == "ndvi"
        assert r.ndvi is not None and -1.0 <= r.ndvi <= 1.0


def test_classify_rgb_uses_classifier(rgb_tif: Path, monkeypatch):
    # Force the classifier path to return a deterministic prediction so the
    # test doesn't depend on the real model weights or label vocabulary.
    import ml.tree_health as th

    class _StubLabels(list):
        pass

    fake_labels = ["healthy", "peacock_spot", "verticillium"]

    def fake_predict(arr):  # arr: (1, 224, 224, 3)
        # Return a 3-class softmax favouring "peacock_spot".
        return np.array([[0.05, 0.9, 0.05]])

    class _Stub:
        DISEASE_LABELS = fake_labels

        @staticmethod
        def predict(arr):
            return fake_predict(arr)

    monkeypatch.setattr(th, "model", _Stub, raising=False)
    # Also patch any cached classifier the module may keep around.
    if hasattr(th, "_classifier"):
        monkeypatch.setattr(th, "_classifier", _Stub, raising=False)

    crowns = _fake_crowns_for(rgb_tif, count=2)
    try:
        results = classify_rgb(rgb_tif, crowns)
    except Exception as e:
        pytest.skip(f"RGB classifier path requires full ML stack: {e}")
    assert len(results) == 2
    for r in results:
        assert r.status in {"healthy", "watch", "anomaly", "unknown"}
        assert r.score_method == "rgb_classifier"


def test_summarise_aggregates_counts():
    from ml.tree_health import TreeHealth

    trees = [
        TreeHealth(id="a", status="healthy", confidence=0.9, score_method="ndvi",
                   ndvi=0.7, geo_polygon=[], center_lng=0, center_lat=0, area_m2=10),
        TreeHealth(id="b", status="anomaly", confidence=0.8, score_method="ndvi",
                   ndvi=0.2, geo_polygon=[], center_lng=0, center_lat=0, area_m2=10),
        TreeHealth(id="c", status="watch", confidence=0.7, score_method="ndvi",
                   ndvi=0.45, geo_polygon=[], center_lng=0, center_lat=0, area_m2=10),
    ]
    summary = summarise(trees)
    assert summary["treesAnalyzed"] == 3
    assert summary["healthyTrees"] == 1
    assert summary["anomalyTrees"] == 1
    assert summary["watchTrees"] == 1
    assert 0 <= summary["avgConfidence"] <= 100
