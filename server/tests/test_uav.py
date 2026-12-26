"""Tests de routers/uav.py : plan de vol, dépôt d'orthomosaïque, analyse des couronnes, liste des arbres.

Chaque test appelle une vraie route FastAPI par TestClient. Firestore, l'authentification (auth),
le planificateur de vol, le traitement des orthomosaïques (rasterio, Cloudinary) et les modèles de
segmentation et de santé des arbres sont remplacés par des faux en mémoire, avec la même méthode
que tests/test_operations.py, dont le faux Firestore est réutilisé. utils est le vrai module (pur).
Aucun réseau, aucun fichier raster, aucun modèle réel.
"""

import datetime
import importlib
import sys
import types
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
TESTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
sys.path.insert(0, str(TESTS_DIR))

from services.errors import INTERNAL_ERROR, ClientMessageError  # noqa: E402
from test_operations import _OpsDb, _OpsDocRef, _OpsQuery  # noqa: E402

GEOMETRIE = {"type": "Polygon", "coordinates": [[[9.5, 35.0], [9.503, 35.0], [9.503, 35.002], [9.5, 35.0]]]}


# ---------------------------------------------------------------------------
# Faux Firestore étendu : stream(), sous-collections et écritures par lots
# ---------------------------------------------------------------------------

class _UavQuery(_OpsQuery):
    def document(self, doc_id):
        return _UavDocRef(self._db, self._path + (doc_id,))

    def limit(self, n):
        return _UavQuery(self._db, self._path, self._filters, self._order, n)

    def stream(self):
        return self.get()


class _UavDocRef(_OpsDocRef):
    def collection(self, name):
        return _UavQuery(self._db, self.path + (name,))


class _Batch:
    def __init__(self, db):
        self._db = db
        self._pending = []

    def set(self, ref, data):
        self._pending.append((ref.path, dict(data)))

    def commit(self):
        self._db.commits.append([path[-1] for path, _ in self._pending])
        for path, data in self._pending:
            self._db.docs[path] = data
        self._pending = []


class _UavDb(_OpsDb):
    def __init__(self, docs=None, failing=()):
        super().__init__(docs, failing)
        self.commits = []

    def collection(self, name):
        return _UavQuery(self, (name,))

    def batch(self):
        return _Batch(self)


# ---------------------------------------------------------------------------
# Faux modules
# ---------------------------------------------------------------------------

class _State:
    def __init__(self):
        self.user = "u1"
        self.groves = {"g1": {"userId": "u1", "geometry": GEOMETRIE}, "g-vide": {"userId": "u1"}}
        self.resolve_error = None
        self.role_error = None
        self.plan_error = None
        self.stream_error = None
        self.inspect_error = None
        self.segment_error = None
        self.crowns = ["c1", "c2"]
        self.healths = []
        self.multispectral = None
        self.rate_limits = []
        self.audits = []
        self.calls = []
        self.unlinks = []


class _Record:
    def __init__(self, record_id, data):
        self.id = record_id
        self.status = data.get("status", "healthy")
        self._data = data

    def to_dict(self):
        return dict(self._data)


class _FakePath:
    def __init__(self, state):
        self._state = state

    def unlink(self, missing_ok=False):
        self._state.unlinks.append(missing_ok)


def _modules(state):
    auth = types.ModuleType("auth")

    def resolve_request_user_id(request, claimed_user_id=None, required=False):
        if state.resolve_error is not None:
            raise state.resolve_error
        return claimed_user_id

    def require_operator_role(request, user_id):
        if state.role_error is not None:
            raise state.role_error

    def get_grove_and_authorize(request, grove_id):
        if grove_id not in state.groves:
            raise HTTPException(status_code=404, detail="Grove not found")
        return None, dict(state.groves[grove_id]), state.user

    def enforce_rate_limit(scope, key, max_calls, window_seconds=60):
        state.rate_limits.append((scope, key, max_calls))

    auth.resolve_request_user_id = resolve_request_user_id
    auth.require_operator_role = require_operator_role
    auth.get_grove_and_authorize = get_grove_and_authorize
    auth.enforce_rate_limit = enforce_rate_limit
    auth.audit_operation = lambda action, user_id, status, metadata=None: state.audits.append(
        (action, user_id, status, metadata))

    planner = types.ModuleType("services.flight_planner")

    def generate_flight_plan(geometry, **params):
        state.calls.append(("plan", geometry, params))
        if state.plan_error is not None:
            raise state.plan_error
        return {"waypointCount": 12, "areaHa": 1.5, "waypoints": [[9.5, 35.0]]}

    planner.generate_flight_plan = generate_flight_plan

    ortho = types.ModuleType("services.orthomosaic")

    class OrthomosaicValidationError(ClientMessageError):
        pass

    def stream_to_disk(upload_file, inspection_id, original_filename):
        state.calls.append(("stream", inspection_id, original_filename))
        if state.stream_error is not None:
            raise state.stream_error
        return _FakePath(state), 2048

    def inspect_and_preview(disk_path, grove_geometry=None, inspection_id=None):
        state.calls.append(("inspect", grove_geometry, inspection_id))
        if state.inspect_error is not None:
            raise state.inspect_error
        return types.SimpleNamespace(
            preview_url="https://img/preview.jpg", file_path="/data/i1/ortho.tif", width=64, height=32,
            band_count=4, crs="EPSG:4326", bounds_4326=(9.5, 35.0, 9.6, 35.1), gsd_cm=2.5,
            is_multispectral=True, warnings=["w"])

    ortho.OrthomosaicValidationError = OrthomosaicValidationError
    ortho.MAX_UPLOAD_BYTES = 1024
    ortho.stream_to_disk = stream_to_disk
    ortho.inspect_and_preview = inspect_and_preview

    segmentation = types.ModuleType("ml.tree_segmentation")

    class CrownSegmentationUnavailable(RuntimeError):
        pass

    def segment_crowns(raster_path):
        state.calls.append(("segment", raster_path))
        if state.segment_error is not None:
            raise state.segment_error
        return state.crowns

    segmentation.CrownSegmentationUnavailable = CrownSegmentationUnavailable
    segmentation.segment_crowns = segment_crowns

    health = types.ModuleType("ml.tree_health")

    def classify(track):
        def run(raster_path, crowns):
            state.calls.append((track, raster_path, list(crowns)))
            return list(state.healths)
        return run

    def summarise(results):
        results = list(results)
        healthy = sum(1 for r in results if r.status == "healthy")
        anomaly = sum(1 for r in results if r.status == "anomaly")
        return {"treesAnalyzed": len(results), "healthyTrees": healthy, "anomalyTrees": anomaly,
                "watchTrees": len(results) - healthy - anomaly, "avgConfidence": 80.0}

    health.classify_multispectral = classify("multispectral")
    health.classify_rgb = classify("rgb")
    health.summarise = summarise

    firestore = types.ModuleType("firebase_admin.firestore")
    firestore.ArrayUnion = lambda values: ("ArrayUnion", values)
    firebase_admin = types.ModuleType("firebase_admin")
    firebase_admin.firestore = firestore

    return {"auth": auth, "services.flight_planner": planner, "services.orthomosaic": ortho,
            "ml.tree_segmentation": segmentation, "ml.tree_health": health,
            "firebase_admin": firebase_admin, "firebase_admin.firestore": firestore}


@pytest.fixture
def load(monkeypatch):
    """Charge routers.uav avec des faux ; renvoie (client, module, état)."""

    def _load(db):
        state = _State()
        monkeypatch.setitem(sys.modules, "config", types.SimpleNamespace(
            db=db, RATE_LIMIT_READ_PER_WINDOW=60, RATE_LIMIT_SYNC_PER_WINDOW=10))
        for name, module in _modules(state).items():
            monkeypatch.setitem(sys.modules, name, module)
        monkeypatch.delitem(sys.modules, "routers.uav", raising=False)
        uav = importlib.import_module("routers.uav")
        monkeypatch.setattr(uav, "uuid", types.SimpleNamespace(
            uuid4=lambda: types.SimpleNamespace(hex="abcdef1234567890")))
        app = FastAPI()
        app.include_router(uav.router)
        return TestClient(app), uav, state

    yield _load
    sys.modules.pop("routers.uav", None)


def _ortho(uploaded_at, file_path="/data/ortho.tif", multispectral=False):
    return {"kind": "orthomosaic", "uploadedAt": uploaded_at,
            "orthomosaic": {"filePath": file_path, "isMultispectral": multispectral}}


def _inspection(**fields):
    base = {"userId": "u1", "groveId": "g1", "artifacts": [_ortho("2026-12-01T00:00:00")]}
    base.update(fields)
    return {"uav_inspections/i1": base}


def _updates(db, path="uav_inspections/i1"):
    return [data for p, data in db.updates if p == tuple(path.split("/"))]


IMAGE = {"file": ("ortho.tif", b"octets", "image/tiff")}


# ---------------------------------------------------------------------------
# Plan de vol
# ---------------------------------------------------------------------------

def test_plan_de_vol_sans_inspection(load):
    db = _UavDb()
    client, _, state = load(db)

    r = client.post("/uav/flight-plan", json={"groveId": "g1", "altitudeM": 80})

    assert r.status_code == 200 and r.json()["inspectionId"] is None
    plan = r.json()["plan"]
    assert (plan["waypointCount"], plan["groveId"]) == (12, "g1") and plan["generatedAt"].endswith("+00:00")
    _, geometrie, params = state.calls[0]
    assert geometrie == GEOMETRIE and params["altitude_m"] == 80 and params["heading_deg"] == 0.0
    assert state.rate_limits == [("uav-flight-plan", "u1:g1", 60)]
    assert state.audits == [("uav-flight-plan", "u1", "success",
                             {"groveId": "g1", "inspectionId": None, "waypoints": 12, "areaHa": 1.5})]
    assert db.updates == []


def test_plan_de_vol_enregistre_dans_l_inspection(load):
    db = _UavDb(_inspection())
    client, _, _ = load(db)

    r = client.post("/uav/flight-plan", json={"groveId": "g1", "inspectionId": "i1"})

    assert r.json()["inspectionId"] == "i1"
    (maj,) = _updates(db)
    assert maj["flightPlan"]["waypointCount"] == 12 and isinstance(maj["updatedAt"], datetime.datetime)


@pytest.mark.parametrize(
    "docs, corps, status, detail",
    [
        ({}, {"groveId": "g1", "inspectionId": "absente"}, 404, "Inspection not found"),
        (_inspection(userId="u2"), {"groveId": "g1", "inspectionId": "i1"}, 403, "Inspection does not belong to user"),
        ({}, {"groveId": "g-vide"}, 400, "Grove has no geometry"),
        ({}, {"groveId": "inconnu"}, 404, "Grove not found"),
    ],
)
def test_plan_de_vol_refuse_et_audite(load, docs, corps, status, detail):
    client, _, state = load(_UavDb(docs))

    r = client.post("/uav/flight-plan", json=corps)

    assert (r.status_code, r.json()["detail"]) == (status, detail)
    assert state.audits[-1][2:] == ("error", {"groveId": corps["groveId"], "error": detail})


def test_plan_de_vol_geometrie_invalide_400_sans_audit(load):
    client, _, state = load(_UavDb())
    state.plan_error = ClientMessageError("polygone trop petit")

    r = client.post("/uav/flight-plan", json={"groveId": "g1"})

    assert (r.status_code, r.json()["detail"]) == (400, "polygone trop petit")
    assert state.audits == []


def test_plan_de_vol_erreur_interne_500(load, caplog):
    client, _, state = load(_UavDb())
    state.role_error = RuntimeError("panne")

    r = client.post("/uav/flight-plan", json={"groveId": "g1"})

    assert (r.status_code, r.json()["detail"]) == (500, INTERNAL_ERROR)
    assert state.audits == [("uav-flight-plan", "u1", "error", {"groveId": "g1", "error": INTERNAL_ERROR})]
    assert "Error generating UAV flight plan" in caplog.text and "panne" in caplog.text


def test_plan_de_vol_parametres_hors_bornes_422(load):
    client, _, _ = load(_UavDb())

    assert client.post("/uav/flight-plan", json={"groveId": "g1", "altitudeM": 5}).status_code == 422


# ---------------------------------------------------------------------------
# Dépôt d'orthomosaïque
# ---------------------------------------------------------------------------

def test_depot_d_orthomosaique(load):
    db = _UavDb({**_inspection(), "groves/g1": {"geometry": GEOMETRIE}})
    client, _, state = load(db)

    r = client.post("/uav/i1/upload-orthomosaic", files=IMAGE, data={"userId": "u1"})

    assert r.status_code == 200
    artefact = r.json()["artifact"]
    assert artefact == {
        "id": "ortho-abcdef123456", "fileName": "ortho.tif", "mimeType": "image/tiff", "size": 2048,
        "source": "auto", "status": "uploaded", "uploadedAt": artefact["uploadedAt"],
        "url": "https://img/preview.jpg", "kind": "orthomosaic",
        "orthomosaic": {"filePath": "/data/i1/ortho.tif", "width": 64, "height": 32, "bandCount": 4,
                        "crs": "EPSG:4326", "boundsLngLat": [9.5, 35.0, 9.6, 35.1], "gsdCm": 2.5,
                        "isMultispectral": True, "warnings": ["w"]}}
    assert r.json()["inspectionId"] == "i1"
    assert state.calls[0] == ("stream", "i1", "ortho.tif")
    assert state.calls[1] == ("inspect", {"type": "Polygon", "coordinates": [GEOMETRIE["coordinates"][0]]}, "i1")
    (maj,) = _updates(db)
    assert maj["artifacts"] == ("ArrayUnion", [artefact]) and maj["processingStatus"] == "uploaded"
    assert state.rate_limits == [("uav-upload", "u1:i1", 10)]
    assert state.audits == [("uav-upload", "u1", "success",
                             {"inspectionId": "i1", "bytes": 2048, "gsdCm": 2.5, "bandCount": 4})]
    assert state.unlinks == []


@pytest.mark.parametrize(
    "docs",
    [_inspection(), _inspection(groveId=None), {**_inspection(), "groves/g1": {"name": "sans géométrie"}}],
    ids=["verger-absent", "sans-verger", "verger-sans-geometrie"],
)
def test_depot_sans_geometrie_de_verger(load, docs):
    client, _, state = load(_UavDb(docs))

    r = client.post("/uav/i1/upload-orthomosaic", files=IMAGE, data={"userId": "u1"})

    assert r.status_code == 200
    attendu = {} if "groves/g1" in docs else None
    assert state.calls[1] == ("inspect", attendu, "i1")


def test_depot_nom_de_fichier_vide(load):
    db = _UavDb(_inspection())
    client, _, state = load(db)

    r = client.post("/uav/i1/upload-orthomosaic", files={"file": ("", b"x", "image/tiff")}, data={"userId": "u1"})

    # Sans nom de fichier, FastAPI refuse la partie comme fichier : 422 avant la route.
    assert r.status_code == 422 and state.calls == []


def test_depot_transfert_refuse_400(load):
    client, uav, state = load(_UavDb(_inspection()))
    state.stream_error = sys.modules["services.orthomosaic"].OrthomosaicValidationError("fichier trop gros")

    r = client.post("/uav/i1/upload-orthomosaic", files=IMAGE, data={"userId": "u1"})

    assert (r.status_code, r.json()["detail"]) == (400, "fichier trop gros")
    assert state.audits == [("uav-upload", "u1", "error", {"inspectionId": "i1", "error": "fichier trop gros"})]
    assert state.unlinks == []


@pytest.mark.parametrize(
    "erreur, status, detail",
    [("validation", 400, "GSD trop grossier"), ("autre", 500, INTERNAL_ERROR)],
)
def test_depot_lecture_refusee_supprime_le_fichier(load, erreur, status, detail):
    db = _UavDb(_inspection())
    client, _, state = load(db)
    classe = sys.modules["services.orthomosaic"].OrthomosaicValidationError if erreur == "validation" else OSError
    state.inspect_error = classe("GSD trop grossier")

    r = client.post("/uav/i1/upload-orthomosaic", files=IMAGE, data={"userId": "u1"})

    assert (r.status_code, r.json()["detail"]) == (status, detail)
    assert state.unlinks == [True] and db.updates == []


@pytest.mark.parametrize(
    "docs, status, detail",
    [({}, 404, "Inspection not found"), (_inspection(userId="u2"), 403, "Inspection does not belong to user")],
)
def test_depot_inspection_refusee(load, docs, status, detail):
    client, _, state = load(_UavDb(docs))

    r = client.post("/uav/i1/upload-orthomosaic", files=IMAGE, data={"userId": "u1"})

    assert (r.status_code, r.json()["detail"]) == (status, detail)
    assert state.calls == []


def test_depot_erreurs_d_acces_et_internes(load, caplog):
    client, _, state = load(_UavDb(_inspection()))
    state.role_error = HTTPException(status_code=403, detail="Operator role required")
    assert client.post("/uav/i1/upload-orthomosaic", files=IMAGE, data={"userId": "u1"}).status_code == 403
    state.role_error = None
    state.resolve_error = RuntimeError("jeton illisible")

    r = client.post("/uav/i1/upload-orthomosaic", files=IMAGE, data={"userId": "u1"})

    assert (r.status_code, r.json()["detail"]) == (500, INTERNAL_ERROR)
    assert state.audits[-1] == ("uav-upload", "anonymous", "error", {"inspectionId": "i1", "error": INTERNAL_ERROR})
    assert "Error uploading orthomosaic" in caplog.text and "jeton illisible" in caplog.text


# ---------------------------------------------------------------------------
# Analyse des couronnes
# ---------------------------------------------------------------------------

def _arbres(n, **data):
    return [_Record(f"t{i:03d}", {"id": f"t{i:03d}", "status": "anomaly" if i % 3 == 0 else "healthy", **data})
            for i in range(n)]


@pytest.mark.parametrize(
    "artefacts",
    [[], [{"kind": "photo"}, "pas un dict"], [_ortho("2026-12-01", file_path=None)], [{"kind": "orthomosaic"}]],
    ids=["aucun", "aucun-ortho", "sans-chemin", "sans-bloc-ortho"],
)
def test_analyse_sans_orthomosaique_400(load, artefacts):
    db = _UavDb(_inspection(artifacts=artefacts))
    client, _, state = load(db)

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert (r.status_code, r.json()["detail"]) == (400, "No orthomosaic uploaded for this inspection.")
    assert db.updates == []
    assert state.audits == [("uav-analyze", "u1", "error",
                             {"inspectionId": "i1", "error": "No orthomosaic uploaded for this inspection."})]


def test_analyse_rgb_du_plus_recent_et_ecriture_des_arbres(load):
    db = _UavDb({**_inspection(artifacts=[_ortho("2026-12-01", "/vieux.tif", True), _ortho("2026-12-03", "/recent.tif"),
                                          {"kind": "orthomosaic", "orthomosaic": {"filePath": "/sans-date.tif"}}]),
                 "uav_inspections/i1/trees/ancien": {"id": "ancien"}})
    client, _, state = load(db)
    state.healths = _arbres(3, geo_polygon=[[1, 2], [3, "4"], [5], "x", (6, 7)])

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert r.status_code == 200
    assert state.calls[:2] == [("segment", "/recent.tif"), ("rgb", "/recent.tif", ["c1", "c2"])]
    assert db.deletes == [("uav_inspections", "i1", "trees", "ancien")]
    assert db.commits == [["t000", "t001", "t002"]]
    arbre = db.data("uav_inspections/i1/trees/t001")
    assert arbre["geo_polygon"] == [{"lng": 1.0, "lat": 2.0}, {"lng": 3.0, "lat": 4.0}, {"lng": 6.0, "lat": 7.0}]
    en_cours, fin = _updates(db)
    assert en_cours["processingStatus"] == "processing"
    assert fin["processingStatus"] == "reviewed"
    resume = fin["resultsSummary"]
    assert (resume["treesAnalyzed"], resume["anomalyTrees"], resume["pipeline"]) == (3, 1, "rgb_classifier")
    assert resume["generatedAt"] == arbre["generatedAt"]
    assert r.json() == {"inspectionId": "i1", "treeCount": 3, "summary": resume}
    assert state.audits == [("uav-analyze", "u1", "success",
                             {"inspectionId": "i1", "trees": 3, "anomalies": 1, "pipeline": "rgb_classifier"})]


def test_analyse_multispectrale_et_polygone_non_liste(load):
    db = _UavDb(_inspection(artifacts=[_ortho("2026-12-01", "/ms.tif", True)]))
    client, _, state = load(db)
    state.healths = _arbres(1, geo_polygon="texte")

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert r.json()["summary"]["pipeline"] == "multispectral_ndvi"
    assert state.calls[1][0] == "multispectral"
    assert db.data("uav_inspections/i1/trees/t000")["geo_polygon"] == "texte"


@pytest.mark.parametrize("nombre, lots", [(0, []), (1, [1]), (400, [400]), (401, [400, 1]), (801, [400, 400, 1])])
def test_analyse_ecriture_par_lots_de_400(load, nombre, lots):
    db = _UavDb(_inspection())
    client, _, state = load(db)
    state.healths = _arbres(nombre)

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert r.status_code == 200 and r.json()["treeCount"] == nombre
    assert [len(lot) for lot in db.commits] == lots


def test_analyse_aucune_couronne(load):
    db = _UavDb(_inspection())
    client, _, state = load(db)
    state.crowns = []

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert r.json() == {"inspectionId": "i1", "treeCount": 0,
                        "summary": {"treesAnalyzed": 0, "healthyTrees": 0, "anomalyTrees": 0}}
    _, fin = _updates(db)
    assert fin["processingStatus"] == "reviewed"
    assert {k: v for k, v in fin["resultsSummary"].items() if k != "generatedAt"} == {
        "treesAnalyzed": 0, "healthyTrees": 0, "anomalyTrees": 0, "avgConfidence": 0}
    assert state.audits == [] and db.commits == []


@pytest.mark.parametrize(
    "erreur, status, detail",
    [
        ("indisponible", 503, "Détection des arbres indisponible. Réessayez plus tard."),
        (FileNotFoundError("x"), 410, "Orthomosaic file is missing on the server."),
        (RuntimeError("mémoire"), 500, INTERNAL_ERROR),
    ],
)
def test_analyse_segmentation_en_echec_remet_le_statut(load, erreur, status, detail):
    db = _UavDb(_inspection())
    client, _, state = load(db)
    if erreur == "indisponible":
        erreur = sys.modules["ml.tree_segmentation"].CrownSegmentationUnavailable("modèle absent")
    state.segment_error = erreur

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert (r.status_code, r.json()["detail"]) == (status, detail)
    assert [u["processingStatus"] for u in _updates(db)] == ["processing", "uploaded"]
    assert state.audits[-1][2] == "error"


def test_analyse_module_de_segmentation_absent_503(load, monkeypatch):
    db = _UavDb(_inspection())
    client, _, _ = load(db)
    monkeypatch.setitem(sys.modules, "ml.tree_segmentation", None)

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert r.status_code == 503
    assert r.json()["detail"] == "Détection des arbres indisponible. Réessayez plus tard."
    assert [u["processingStatus"] for u in _updates(db)] == ["processing", "uploaded"]


def test_analyse_module_de_sante_absent_500(load, monkeypatch, caplog):
    db = _UavDb(_inspection())
    client, _, state = load(db)
    monkeypatch.setitem(sys.modules, "ml.tree_health", None)

    r = client.post("/uav/i1/analyze", data={"userId": "u1"})

    assert r.status_code == 500
    assert [u["processingStatus"] for u in _updates(db)] == ["processing"]  # statut laissé à « processing »
    assert "Error analyzing UAV inspection" in caplog.text


def test_analyse_inspection_refusee_et_erreur_interne(load):
    client, _, state = load(_UavDb(_inspection(userId="u2")))

    assert client.post("/uav/i1/analyze", data={"userId": "u1"}).status_code == 403
    state.resolve_error = RuntimeError("panne")
    r = client.post("/uav/i1/analyze", data={"userId": "u1"})
    assert (r.status_code, r.json()["detail"]) == (500, INTERNAL_ERROR)
    assert state.audits[-1] == ("uav-analyze", "anonymous", "error", {"inspectionId": "i1", "error": INTERNAL_ERROR})


# ---------------------------------------------------------------------------
# Liste des arbres
# ---------------------------------------------------------------------------

def test_liste_des_arbres_polygones_reconvertis(load):
    db = _UavDb({**_inspection(),
                 "uav_inspections/i1/trees/a": {"geo_polygon": [{"lng": 1, "lat": 2}, {"lng": 3}, "x", {"lng": 5, "lat": 6}]},
                 "uav_inspections/i1/trees/b": {"geo_polygon": [[1, 2]]},
                 "uav_inspections/i1/trees/c": {"geo_polygon": []},
                 "uav_inspections/i1/trees/d": {}})
    client, _, state = load(db)

    r = client.get("/uav/i1/trees", params={"userId": "u1"})

    assert r.json() == {"inspectionId": "i1", "count": 4, "trees": [
        {"geo_polygon": [[1, 2], [5, 6]]}, {"geo_polygon": [[1, 2]]}, {"geo_polygon": []}, {}]}
    assert state.rate_limits == [("uav-trees-list", "u1:i1", 60)]


def test_liste_des_arbres_inspection_refusee(load):
    client, _, _ = load(_UavDb(_inspection(userId="u2")))

    assert client.get("/uav/i1/trees", params={"userId": "u1"}).status_code == 403
    assert client.get("/uav/absente/trees", params={"userId": "u1"}).status_code == 404
