"""UAV (drone) inspection endpoints.

Phase 1 + 2 surface
-------------------
* ``POST /uav/flight-plan`` — generate a serpentine flight plan over a
  grove and (optionally) persist it onto an existing inspection document.
* ``POST /uav/{inspection_id}/upload-orthomosaic`` — ingest a GeoTIFF
  orthomosaic, validate it, generate a Cloudinary preview, and attach
  metadata to the inspection document for later ML processing.

Future phases will add tree-crown segmentation and per-tree health
classification.
"""

import datetime
import uuid
from typing import Optional

from fastapi import APIRouter, HTTPException, Request, UploadFile, File, Form
from pydantic import BaseModel, Field
from firebase_admin import firestore as fb_firestore

from config import db, RATE_LIMIT_READ_PER_WINDOW, RATE_LIMIT_SYNC_PER_WINDOW
from utils import normalize_geometry
from auth import (
    enforce_rate_limit, require_operator_role,
    get_grove_and_authorize, audit_operation,
    resolve_request_user_id,
)
from services.flight_planner import generate_flight_plan
from services.orthomosaic import (
    stream_to_disk, inspect_and_preview,
    OrthomosaicValidationError, MAX_UPLOAD_BYTES,
)
from services.errors import ClientMessageError, internal_error, log_error, public_message

router = APIRouter()

TREE_DETECTION_UNAVAILABLE = "Détection des arbres indisponible. Réessayez plus tard."


def _load_inspection_for_user(inspection_id: str, user_id: str):
    """Fetch an inspection doc and ensure it belongs to the user."""
    ref = db.collection("uav_inspections").document(inspection_id)
    snap = ref.get()
    if not snap.exists:
        raise HTTPException(status_code=404, detail="Inspection not found")
    data = snap.to_dict() or {}
    if data.get("userId") != user_id:
        raise HTTPException(status_code=403, detail="Inspection does not belong to user")
    return ref, data


class FlightPlanRequest(BaseModel):
    groveId: str
    inspectionId: Optional[str] = None
    altitudeM: float = Field(60.0, ge=10.0, le=400.0)
    gsdCm: float = Field(5.0, ge=1.0, le=20.0)
    imageWidthPx: int = Field(5280, ge=640, le=20000)
    sideOverlapPct: float = Field(70.0, ge=0.0, le=95.0)
    frontOverlapPct: float = Field(80.0, ge=0.0, le=95.0)
    droneSpeedMps: float = Field(5.0, gt=0.0, le=20.0)
    headingDeg: float = Field(0.0, ge=-360.0, le=360.0)


@router.post("/uav/flight-plan")
async def create_flight_plan(payload: FlightPlanRequest, request: Request):
    """Generate a UAV flight plan for a grove polygon.

    If ``inspectionId`` is supplied, the plan is merged into the
    ``uav_inspections`` document under the ``flightPlan`` field. The
    document must belong to the authenticated user.
    """
    effective_user_id = "anonymous"
    try:
        _, grove, effective_user_id = get_grove_and_authorize(request, payload.groveId)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("uav-flight-plan", f"{effective_user_id}:{payload.groveId}",
                           RATE_LIMIT_READ_PER_WINDOW)

        geometry = normalize_geometry(grove.get("geometry", {}))
        if not geometry:
            raise HTTPException(status_code=400, detail="Grove has no geometry")

        plan = generate_flight_plan(
            geometry,
            altitude_m=payload.altitudeM,
            gsd_cm=payload.gsdCm,
            image_width_px=payload.imageWidthPx,
            side_overlap_pct=payload.sideOverlapPct,
            front_overlap_pct=payload.frontOverlapPct,
            drone_speed_mps=payload.droneSpeedMps,
            heading_deg=payload.headingDeg,
        )
        plan["generatedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        plan["groveId"] = payload.groveId

        persisted_id = None
        if payload.inspectionId:
            insp_ref = db.collection("uav_inspections").document(payload.inspectionId)
            snap = insp_ref.get()
            if not snap.exists:
                raise HTTPException(status_code=404, detail="Inspection not found")
            data = snap.to_dict() or {}
            if data.get("userId") != effective_user_id:
                raise HTTPException(status_code=403, detail="Inspection does not belong to user")

            insp_ref.update({
                "flightPlan": plan,
                "updatedAt": datetime.datetime.now(datetime.timezone.utc),
            })
            persisted_id = payload.inspectionId

        audit_operation("uav-flight-plan", effective_user_id, "success", {
            "groveId": payload.groveId,
            "inspectionId": persisted_id,
            "waypoints": plan["waypointCount"],
            "areaHa": plan["areaHa"],
        })

        return {"plan": plan, "inspectionId": persisted_id}

    except HTTPException as e:
        audit_operation("uav-flight-plan", effective_user_id, "error", {
            "groveId": payload.groveId,
            "error": str(e.detail),
        })
        raise
    except ClientMessageError as e:
        raise HTTPException(status_code=400, detail=public_message(e)) from e
    except ValueError as e:
        log_error("reading flight plan parameters")
        raise HTTPException(status_code=400, detail="Invalid flight plan parameters.") from e
    except Exception as e:
        audit_operation("uav-flight-plan", effective_user_id, "error", {
            "groveId": payload.groveId,
            "error": public_message(e),
        })
        raise internal_error("generating UAV flight plan") from e


# ─── Phase 2: orthomosaic upload ─────────────────────────────────────────────


@router.post("/uav/{inspection_id}/upload-orthomosaic")
async def upload_orthomosaic(
    inspection_id: str,
    request: Request,
    file: UploadFile = File(...),
    userId: str = Form(...),
):
    """Ingest a GeoTIFF orthomosaic for an existing inspection.

    The file is streamed to ``UAV_UPLOADS_DIR`` on the server, validated
    with rasterio, then a JPEG preview is uploaded to Cloudinary. An
    artifact record (``source='auto'``) is appended to the inspection
    document and ``processingStatus`` is advanced to ``'uploaded'``.
    """
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(
            request, claimed_user_id=userId, required=False
        )
        require_operator_role(request, effective_user_id)
        enforce_rate_limit(
            "uav-upload", f"{effective_user_id}:{inspection_id}",
            RATE_LIMIT_SYNC_PER_WINDOW,
        )

        ref, inspection = _load_inspection_for_user(inspection_id, effective_user_id)
        grove_id = inspection.get("groveId")
        grove_geometry = None
        if grove_id:
            grove_snap = db.collection("groves").document(grove_id).get()
            if grove_snap.exists:
                grove_geometry = normalize_geometry((grove_snap.to_dict() or {}).get("geometry", {}))

        # Stream + validate.
        try:
            disk_path, file_size = stream_to_disk(file, inspection_id, file.filename or "ortho.tif")
        except OrthomosaicValidationError as e:
            raise HTTPException(status_code=400, detail=public_message(e)) from e

        try:
            meta = inspect_and_preview(
                disk_path,
                grove_geometry=grove_geometry,
                inspection_id=inspection_id,
            )
        except OrthomosaicValidationError as e:
            disk_path.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail=public_message(e)) from e
        except Exception as e:
            disk_path.unlink(missing_ok=True)
            raise internal_error("reading orthomosaic") from e

        artifact_id = f"ortho-{uuid.uuid4().hex[:12]}"
        uploaded_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
        artifact = {
            "id": artifact_id,
            "fileName": file.filename or "orthomosaic.tif",
            "mimeType": "image/tiff",
            "size": file_size,
            "source": "auto",
            "status": "uploaded",
            "uploadedAt": uploaded_at,
            "url": meta.preview_url,
            "kind": "orthomosaic",
            "orthomosaic": {
                "filePath": meta.file_path,
                "width": meta.width,
                "height": meta.height,
                "bandCount": meta.band_count,
                "crs": meta.crs,
                "boundsLngLat": list(meta.bounds_4326),
                "gsdCm": meta.gsd_cm,
                "isMultispectral": meta.is_multispectral,
                "warnings": meta.warnings,
            },
        }

        ref.update({
            "artifacts": fb_firestore.ArrayUnion([artifact]),
            "processingStatus": "uploaded",
            "updatedAt": datetime.datetime.now(datetime.timezone.utc),
        })

        audit_operation("uav-upload", effective_user_id, "success", {
            "inspectionId": inspection_id,
            "bytes": file_size,
            "gsdCm": meta.gsd_cm,
            "bandCount": meta.band_count,
        })

        return {
            "inspectionId": inspection_id,
            "artifact": artifact,
        }

    except HTTPException as e:
        audit_operation("uav-upload", effective_user_id, "error", {
            "inspectionId": inspection_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("uav-upload", effective_user_id, "error", {
            "inspectionId": inspection_id,
            "error": public_message(e),
        })
        raise internal_error("uploading orthomosaic") from e


# ─── Phase 3 + 4: tree-crown analysis ────────────────────────────────────────


def _latest_orthomosaic(inspection: dict) -> Optional[dict]:
    """Return the most recent orthomosaic artifact, or None."""
    artifacts = inspection.get("artifacts") or []
    orthos = [a for a in artifacts if isinstance(a, dict) and a.get("kind") == "orthomosaic"]
    if not orthos:
        return None
    # Sort by uploadedAt descending.
    orthos.sort(key=lambda a: a.get("uploadedAt", ""), reverse=True)
    return orthos[0]


@router.post("/uav/{inspection_id}/analyze")
async def analyze_inspection(
    inspection_id: str,
    request: Request,
    userId: str = Form(...),
):
    """Run tree-crown segmentation **and** per-tree health classification
    on the most recently uploaded orthomosaic for an inspection.

    Pipeline
    --------
    1. Locate the latest ``orthomosaic`` artifact on the inspection.
    2. Lazily import DeepForest and run tiled crown detection.
    3. Score every crown — multispectral NDVI when available, otherwise
       the existing EfficientNet leaf classifier on RGB crops.
    4. Persist results into ``uav_inspections/{id}/trees`` (subcollection)
       and update the parent's ``resultsSummary`` + ``processingStatus``.
    """
    effective_user_id = "anonymous"
    try:
        effective_user_id = resolve_request_user_id(
            request, claimed_user_id=userId, required=False
        )
        require_operator_role(request, effective_user_id)
        enforce_rate_limit(
            "uav-analyze", f"{effective_user_id}:{inspection_id}",
            RATE_LIMIT_SYNC_PER_WINDOW,
        )

        ref, inspection = _load_inspection_for_user(inspection_id, effective_user_id)
        ortho = _latest_orthomosaic(inspection)
        if not ortho or not ortho.get("orthomosaic", {}).get("filePath"):
            raise HTTPException(
                status_code=400,
                detail="No orthomosaic uploaded for this inspection.",
            )

        raster_path = ortho["orthomosaic"]["filePath"]
        is_multispectral = bool(ortho["orthomosaic"].get("isMultispectral"))

        # Mark as processing immediately so the UI reflects progress.
        ref.update({
            "processingStatus": "processing",
            "updatedAt": datetime.datetime.now(datetime.timezone.utc),
        })

        try:
            from ml.tree_segmentation import (
                segment_crowns, CrownSegmentationUnavailable,
            )
        except Exception as e:
            ref.update({"processingStatus": "uploaded"})
            log_error("importing the tree detection module")
            raise HTTPException(status_code=503, detail=TREE_DETECTION_UNAVAILABLE) from e

        try:
            crowns = segment_crowns(raster_path)
        except CrownSegmentationUnavailable as e:
            ref.update({"processingStatus": "uploaded"})
            log_error("loading the tree detection model")
            raise HTTPException(status_code=503, detail=TREE_DETECTION_UNAVAILABLE) from e
        except FileNotFoundError:
            ref.update({"processingStatus": "uploaded"})
            raise HTTPException(
                status_code=410,
                detail="Orthomosaic file is missing on the server.",
            )
        except Exception as e:
            ref.update({"processingStatus": "uploaded"})
            raise internal_error("detecting trees") from e

        if not crowns:
            ref.update({
                "processingStatus": "reviewed",
                "resultsSummary": {
                    "treesAnalyzed": 0,
                    "healthyTrees": 0,
                    "anomalyTrees": 0,
                    "avgConfidence": 0,
                    "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                },
                "updatedAt": datetime.datetime.now(datetime.timezone.utc),
            })
            return {
                "inspectionId": inspection_id,
                "treeCount": 0,
                "summary": {"treesAnalyzed": 0, "healthyTrees": 0, "anomalyTrees": 0},
            }

        from ml.tree_health import (
            classify_multispectral, classify_rgb, summarise,
        )

        if is_multispectral:
            healths = classify_multispectral(raster_path, crowns)
            track = "multispectral_ndvi"
        else:
            healths = classify_rgb(raster_path, crowns)
            track = "rgb_classifier"

        # Persist per-tree records into a subcollection. Use a batched
        # write capped at 400 docs per batch (Firestore limit is 500).
        trees_col = ref.collection("trees")
        # Wipe any previous run to avoid stale crowns.
        for stale in trees_col.limit(500).stream():
            stale.reference.delete()

        batch = db.batch()
        in_batch = 0
        generated_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
        for record in healths:
            tree_doc = trees_col.document(record.id)
            payload = record.to_dict()
            payload["generatedAt"] = generated_at
            # Firestore disallows nested arrays. Convert geo_polygon
            # from List[List[float]] to List[Map(lng, lat)].
            ring = payload.get("geo_polygon")
            if isinstance(ring, list):
                payload["geo_polygon"] = [
                    {"lng": float(pt[0]), "lat": float(pt[1])}
                    for pt in ring
                    if isinstance(pt, (list, tuple)) and len(pt) >= 2
                ]
            batch.set(tree_doc, payload)
            in_batch += 1
            if in_batch >= 400:
                batch.commit()
                batch = db.batch()
                in_batch = 0
        if in_batch > 0:
            batch.commit()

        summary = summarise(healths)
        summary["generatedAt"] = generated_at
        summary["pipeline"] = track

        ref.update({
            "resultsSummary": summary,
            "processingStatus": "reviewed",
            "updatedAt": datetime.datetime.now(datetime.timezone.utc),
        })

        audit_operation("uav-analyze", effective_user_id, "success", {
            "inspectionId": inspection_id,
            "trees": summary["treesAnalyzed"],
            "anomalies": summary["anomalyTrees"],
            "pipeline": track,
        })

        return {
            "inspectionId": inspection_id,
            "treeCount": summary["treesAnalyzed"],
            "summary": summary,
        }

    except HTTPException as e:
        audit_operation("uav-analyze", effective_user_id, "error", {
            "inspectionId": inspection_id,
            "error": str(e.detail),
        })
        raise
    except Exception as e:
        audit_operation("uav-analyze", effective_user_id, "error", {
            "inspectionId": inspection_id,
            "error": public_message(e),
        })
        raise internal_error("analyzing UAV inspection") from e


@router.get("/uav/{inspection_id}/trees")
async def list_inspection_trees(
    inspection_id: str,
    request: Request,
    userId: str,
):
    """Return all per-tree analysis records for an inspection."""
    effective_user_id = resolve_request_user_id(
        request, claimed_user_id=userId, required=False
    )
    enforce_rate_limit(
        "uav-trees-list", f"{effective_user_id}:{inspection_id}",
        RATE_LIMIT_READ_PER_WINDOW,
    )
    _load_inspection_for_user(inspection_id, effective_user_id)

    trees_col = db.collection("uav_inspections").document(inspection_id).collection("trees")
    trees = []
    for d in trees_col.stream():
        data = d.to_dict() or {}
        # Convert geo_polygon back from List[Map(lng,lat)] to List[List[float]]
        # so the client overlay can consume it directly.
        ring = data.get("geo_polygon")
        if isinstance(ring, list) and ring and isinstance(ring[0], dict):
            data["geo_polygon"] = [
                [pt.get("lng"), pt.get("lat")]
                for pt in ring
                if isinstance(pt, dict) and "lng" in pt and "lat" in pt
            ]
        trees.append(data)
    return {"inspectionId": inspection_id, "trees": trees, "count": len(trees)}
