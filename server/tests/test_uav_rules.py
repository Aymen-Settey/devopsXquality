"""Tests unitaires purs de services/uav_rules.py (sans Firestore, sans FastAPI, sans horloge).

Les règles extraites de routers/uav.py (PA-19) sont testées directement, à partir de données en
mémoire. Le comportement des routes reste couvert par tests/test_uav.py.
"""

import sys
import types
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services import uav_rules as rules  # noqa: E402

META = types.SimpleNamespace(
    preview_url="https://img/p.jpg", file_path="/data/o.tif", width=10, height=20, band_count=3,
    crs="EPSG:32632", bounds_4326=(1.0, 2.0, 3.0, 4.0), gsd_cm=4.2, is_multispectral=False, warnings=[])


# ─── Dépôt d'orthomosaïque ────────────────────────────────────────────────────

def test_artefact_d_orthomosaique():
    a = rules.orthomosaic_artifact("ortho-1", "f.tif", 99, "2026-12-26T09:00:00+00:00", META)

    assert list(a) == ["id", "fileName", "mimeType", "size", "source", "status", "uploadedAt", "url", "kind",
                       "orthomosaic"]
    assert (a["id"], a["fileName"], a["size"], a["url"], a["mimeType"]) == (
        "ortho-1", "f.tif", 99, "https://img/p.jpg", "image/tiff")
    assert a["orthomosaic"] == {"filePath": "/data/o.tif", "width": 10, "height": 20, "bandCount": 3,
                                "crs": "EPSG:32632", "boundsLngLat": [1.0, 2.0, 3.0, 4.0], "gsdCm": 4.2,
                                "isMultispectral": False, "warnings": []}


def test_audit_du_depot():
    assert rules.upload_audit("i1", 99, META) == {"inspectionId": "i1", "bytes": 99, "gsdCm": 4.2, "bandCount": 3}


# ─── Analyse ──────────────────────────────────────────────────────────────────

@pytest.mark.parametrize(
    "ortho, attendu",
    [
        (None, None),
        ({}, None),
        ({"kind": "orthomosaic"}, None),
        ({"orthomosaic": {"filePath": ""}}, None),
        ({"orthomosaic": {"filePath": "/a.tif"}}, ("/a.tif", False)),
        ({"orthomosaic": {"filePath": "/a.tif", "isMultispectral": 1}}, ("/a.tif", True)),
    ],
)
def test_source_de_l_analyse(ortho, attendu):
    assert rules.orthomosaic_source(ortho) == attendu


def test_resultats_vides():
    maj = rules.empty_results_update("2026-12-26T09:00:00", "maintenant")

    assert maj == {"processingStatus": "reviewed",
                   "resultsSummary": {"treesAnalyzed": 0, "healthyTrees": 0, "anomalyTrees": 0, "avgConfidence": 0,
                                      "generatedAt": "2026-12-26T09:00:00"},
                   "updatedAt": "maintenant"}
    assert rules.empty_analysis_response("i1") == {
        "inspectionId": "i1", "treeCount": 0, "summary": {"treesAnalyzed": 0, "healthyTrees": 0, "anomalyTrees": 0}}


@pytest.mark.parametrize("multispectral, piste", [(True, "multispectral_ndvi"), (False, "rgb_classifier")])
def test_piste_de_classification(multispectral, piste):
    assert rules.classification_track(multispectral) == piste


def test_arbre_polygone_converti_pour_firestore():
    arbre = {"id": "t1", "geo_polygon": [[1, 2], (3, "4.5"), [5], "x", [6, 7, 8]]}

    resultat = rules.tree_payload(arbre, "2026-12-26")

    assert resultat is arbre  # modifié sur place, comme avant
    assert arbre == {"id": "t1", "generatedAt": "2026-12-26",
                     "geo_polygon": [{"lng": 1.0, "lat": 2.0}, {"lng": 3.0, "lat": 4.5}, {"lng": 6.0, "lat": 7.0}]}


@pytest.mark.parametrize("polygone", [None, "texte", {"lng": 1}])
def test_arbre_polygone_non_liste_inchange(polygone):
    assert rules.tree_payload({"geo_polygon": polygone}, "d")["geo_polygon"] == polygone


def test_arbre_sans_polygone():
    assert rules.tree_payload({"id": "t"}, "d") == {"id": "t", "generatedAt": "d"}


def test_arbre_point_illisible_leve():
    with pytest.raises(ValueError):
        rules.tree_payload({"geo_polygon": [["a", 1]]}, "d")


def test_resume_complete_sur_place():
    resume = {"treesAnalyzed": 4, "anomalyTrees": 1}

    assert rules.analysis_summary(resume, "d", "rgb_classifier") is resume
    assert resume == {"treesAnalyzed": 4, "anomalyTrees": 1, "generatedAt": "d", "pipeline": "rgb_classifier"}


def test_audit_et_reponse_de_l_analyse():
    resume = {"treesAnalyzed": 4, "anomalyTrees": 1, "pipeline": "rgb_classifier"}

    assert rules.analysis_audit("i1", resume, "rgb_classifier") == {
        "inspectionId": "i1", "trees": 4, "anomalies": 1, "pipeline": "rgb_classifier"}
    assert rules.analysis_response("i1", resume) == {"inspectionId": "i1", "treeCount": 4, "summary": resume}
