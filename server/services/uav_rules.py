"""Rules of the UAV orthomosaic upload and tree-crown analysis (pure functions).

Extracted from routers/uav.py::upload_orthomosaic and ::analyze_inspection without behaviour
change (PA-19). No Firestore, no FastAPI, no clock and no uuid: the time and the identifiers are
passed in by the router.
"""

from typing import Any, Dict, Mapping, Optional, Tuple


# ─── Orthomosaic upload (extracted from upload_orthomosaic) ────────────────────

def orthomosaic_artifact(artifact_id: str, file_name: str, file_size: int, uploaded_at: str, meta: Any) -> Dict[str, Any]:
    """Artifact appended to the inspection for an uploaded orthomosaic."""
    return {
        "id": artifact_id,
        "fileName": file_name,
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


def upload_audit(inspection_id: str, file_size: int, meta: Any) -> Dict[str, Any]:
    return {"inspectionId": inspection_id, "bytes": file_size, "gsdCm": meta.gsd_cm, "bandCount": meta.band_count}


# ─── Tree-crown analysis (extracted from analyze_inspection) ───────────────────

def orthomosaic_source(ortho: Optional[Mapping[str, Any]]) -> Optional[Tuple[Any, bool]]:
    """Raster path and multispectral flag of the orthomosaic, or None when it has no file path."""
    if not ortho or not ortho.get("orthomosaic", {}).get("filePath"):
        return None
    return ortho["orthomosaic"]["filePath"], bool(ortho["orthomosaic"].get("isMultispectral"))


def empty_results_update(generated_at: str, now: Any) -> Dict[str, Any]:
    """Inspection fields written when no crown was detected."""
    return {
        "processingStatus": "reviewed",
        "resultsSummary": {
            "treesAnalyzed": 0,
            "healthyTrees": 0,
            "anomalyTrees": 0,
            "avgConfidence": 0,
            "generatedAt": generated_at,
        },
        "updatedAt": now,
    }


def empty_analysis_response(inspection_id: str) -> Dict[str, Any]:
    return {
        "inspectionId": inspection_id,
        "treeCount": 0,
        "summary": {"treesAnalyzed": 0, "healthyTrees": 0, "anomalyTrees": 0},
    }


def classification_track(is_multispectral: bool) -> str:
    """Name of the scoring pipeline stored in the summary."""
    return "multispectral_ndvi" if is_multispectral else "rgb_classifier"


def tree_payload(payload: Dict[str, Any], generated_at: str) -> Dict[str, Any]:
    """Tree record as stored in Firestore (updated in place, as the original).

    Firestore disallows nested arrays: geo_polygon goes from List[List[float]] to
    List[Map(lng, lat)]; points that are not pairs are dropped.
    """
    payload["generatedAt"] = generated_at
    ring = payload.get("geo_polygon")
    if isinstance(ring, list):
        payload["geo_polygon"] = [
            {"lng": float(pt[0]), "lat": float(pt[1])}
            for pt in ring
            if isinstance(pt, (list, tuple)) and len(pt) >= 2
        ]
    return payload


def analysis_summary(summary: Dict[str, Any], generated_at: str, track: str) -> Dict[str, Any]:
    """Summary from ml.tree_health.summarise, completed in place with the run date and pipeline."""
    summary["generatedAt"] = generated_at
    summary["pipeline"] = track
    return summary


def analysis_audit(inspection_id: str, summary: Mapping[str, Any], track: str) -> Dict[str, Any]:
    return {"inspectionId": inspection_id, "trees": summary["treesAnalyzed"],
            "anomalies": summary["anomalyTrees"], "pipeline": track}


def analysis_response(inspection_id: str, summary: Mapping[str, Any]) -> Dict[str, Any]:
    return {"inspectionId": inspection_id, "treeCount": summary["treesAnalyzed"], "summary": summary}
