"""Benchmark router — temporary endpoints for Section V.E measurements.

Provides:
  POST /bench/upload           — raw bandwidth measurement (accept & discard payload)
  POST /bench/inference        — run actual DeepForest inference on a dummy tile, return timing
  POST /bench/echo/{size_kb}   — upload payload of given size and immediately return timing

These endpoints are unauthenticated and should be removed before production.
"""

import time
import torch
from fastapi import APIRouter, Request, Query
from services.errors import log_error, public_message

router = APIRouter(prefix="/bench", tags=["benchmark"])


@router.post("/upload")
async def bench_upload(request: Request):
    """Accept raw body bytes and report received size + server-side timing."""
    t0 = time.perf_counter()
    body = await request.body()
    t1 = time.perf_counter()
    return {
        "received_bytes": len(body),
        "server_read_ms": round((t1 - t0) * 1000, 2),
    }


@router.post("/echo/{size_kb}")
async def bench_echo(size_kb: int, request: Request):
    """Accept a request body, measure server-side read time, then respond
    with timing info.  Use this to measure HTTP round-trip at various
    payload sizes without needing a real file.
    """
    t0 = time.perf_counter()
    body = await request.body()
    t_read = time.perf_counter()

    return {
        "received_bytes": len(body),
        "requested_kb": size_kb,
        "server_read_ms": round((t_read - t0) * 1000, 2),
        "total_server_ms": round((time.perf_counter() - t0) * 1000, 2),
    }


@router.post("/inference")
async def bench_inference(
    request: Request,
    image_size: int = Query(800, description="Square input tile size for dummy inference"),
):
    """Run *actual* DeepForest RetinaNet forward pass on a random tile and
    report wall-clock inference time.  This measures the real compute cost
    the cloud backend pays per tile, including model load on first call.
    """
    t0 = time.perf_counter()
    body = await request.body()  # drain any payload the client sent
    t_read = time.perf_counter()

    # Lazy-load the DeepForest model (cached after first call)
    from ml.tree_segmentation import _load_model, CrownSegmentationUnavailable
    try:
        model = _load_model()
    except CrownSegmentationUnavailable as e:
        log_error("loading the tree detection model")
        return {"error": public_message(e)}

    t_model_ready = time.perf_counter()

    # Run actual inference on a random tile
    import numpy as np
    dummy_tile = np.random.randint(0, 255, (image_size, image_size, 3), dtype=np.uint8)
    t_inf_start = time.perf_counter()
    results = model.predict_image(image=dummy_tile)
    t_inf_end = time.perf_counter()

    n_detections = len(results) if results is not None else 0

    return {
        "received_bytes": len(body),
        "image_size": image_size,
        "server_read_ms": round((t_read - t0) * 1000, 2),
        "model_load_ms": round((t_model_ready - t_read) * 1000, 2),
        "inference_ms": round((t_inf_end - t_inf_start) * 1000, 2),
        "total_server_ms": round((time.perf_counter() - t0) * 1000, 2),
        "detections": n_detections,
    }
