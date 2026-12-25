"""Tests unitaires de routers/treatments.py (plans de traitement et chronologie).

Chaque test appelle une vraie route FastAPI par TestClient. Firestore (config.db), l'API
OpenWeather (requests.get) et Cloudinary sont remplacés par des faux en mémoire, avec la
méthode des tests de L (sys.modules + monkeypatch) : la logique métier est donc testée
isolément, sans réseau ni base réelle.
Les tests d'intégration contre l'émulateur Firebase viendront dans une PR suivante. Après la
refonte, la logique extraite dans services/ aura aussi ses propres tests unitaires purs.
"""

import datetime
import importlib
import itertools
import math
import sys
import types
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))


# ---------------------------------------------------------------------------
# Faux Firestore en mémoire : documents rangés par chemin
# (collection, id, sous-collection, id, ...).
# ---------------------------------------------------------------------------

class _Snap:
    def __init__(self, doc_id, data):
        self.id = doc_id
        self.exists = data is not None
        self._data = data

    def to_dict(self):
        return dict(self._data) if self._data is not None else None


class _DocRef:
    def __init__(self, db, path):
        self._db = db
        self.path = path
        self.id = path[-1]

    def get(self):
        return _Snap(self.id, self._db.docs.get(self.path))

    def update(self, data):
        self._db.updates.append((self.path, dict(data)))
        self._db.docs.setdefault(self.path, {}).update(data)

    def collection(self, name):
        return _Query(self._db, self.path + (name,))


class _Query:
    def __init__(self, db, coll_path, filters=(), order=None, max_items=None):
        self._db = db
        self._path = coll_path
        self._filters = filters
        self._order = order
        self._limit = max_items

    def document(self, doc_id):
        return _DocRef(self._db, self._path + (doc_id,))

    def where(self, field, op, value):
        assert op == "==", "le faux Firestore ne gère que l'égalité"
        return _Query(self._db, self._path, self._filters + ((field, value),), self._order, self._limit)

    def order_by(self, field, direction="ASCENDING"):
        return _Query(self._db, self._path, self._filters, (field, direction), self._limit)

    def limit(self, n):
        return _Query(self._db, self._path, self._filters, self._order, n)

    def get(self):
        if self._path[-1] in self._db.failing:
            raise RuntimeError(f"collection {self._path[-1]} indisponible")
        snaps = [
            _Snap(path[-1], data)
            for path, data in self._db.docs.items()
            if path[:-1] == self._path and all(data.get(f) == v for f, v in self._filters)
        ]
        if self._order:
            field, direction = self._order
            snaps.sort(key=lambda s: s.to_dict().get(field), reverse=direction == "DESCENDING")
        return snaps[: self._limit] if self._limit is not None else snaps

    def add(self, data):
        doc_id = f"auto-{next(self._db.ids)}"
        self._db.docs[self._path + (doc_id,)] = dict(data)
        self._db.adds.append((self._path, dict(data)))
        return None, _DocRef(self._db, self._path + (doc_id,))


class _FakeDb:
    def __init__(self, docs=None, failing=()):
        self.docs = {tuple(path.split("/")): dict(data) for path, data in (docs or {}).items()}
        self.failing = set(failing)
        self.updates = []
        self.adds = []
        self.ids = itertools.count(1)

    def collection(self, name):
        return _Query(self, (name,))

    def data(self, path):
        return self.docs.get(tuple(path.split("/")))


# ---------------------------------------------------------------------------
# Chargement du routeur avec les faux modules (méthode de test_weather_tolerance.py)
# ---------------------------------------------------------------------------

@pytest.fixture
def load(monkeypatch):
    def _load(db, openweather_key=""):
        monkeypatch.setitem(
            sys.modules,
            "config",
            types.SimpleNamespace(db=db, GEMINI_API_KEY="", OPENWEATHER_API_KEY=openweather_key),
        )
        uploader = types.ModuleType("cloudinary.uploader")
        cloudinary = types.ModuleType("cloudinary")
        cloudinary.uploader = uploader
        monkeypatch.setitem(sys.modules, "cloudinary", cloudinary)
        monkeypatch.setitem(sys.modules, "cloudinary.uploader", uploader)
        # utils et ml.constants réels : bibliothèque standard seulement.
        monkeypatch.delitem(sys.modules, "utils", raising=False)
        monkeypatch.delitem(sys.modules, "routers.treatments", raising=False)
        treatments = importlib.import_module("routers.treatments")
        app = FastAPI()
        app.include_router(treatments.router)
        return TestClient(app), treatments

    yield _load
    sys.modules.pop("routers.treatments", None)


SCAN = {"lat": 36.8065, "lng": 10.1815}
PLAN = {
    "userId": "u1",
    "groveId": "g1",
    "groveName": "Oliveraie Nord",
    "diseaseName": "Peacock Spot",
    "status": "active",
    "scanLocation": SCAN,
}


def _plan_db(step1_title="Sanitation pruning", step0_completed=True, plan_status="active", step1_completed=False):
    plan = dict(PLAN, status=plan_status)
    return _FakeDb({
        "treatment_plans/p1": plan,
        "treatment_plans/p1/steps/s0": {"order": 0, "title": "Apply copper fungicide", "completed": step0_completed},
        "treatment_plans/p1/steps/s1": {"order": 1, "title": step1_title, "completed": step1_completed},
    })


def _plan_status_updates(db):
    return [data for path, data in db.updates if path == ("treatment_plans", "p1")]


# ---------------------------------------------------------------------------
# update_treatment_step
# ---------------------------------------------------------------------------

def test_etape_refusee_si_etape_precedente_non_terminee(load):
    db = _plan_db(step0_completed=False)
    client, _ = load(db)

    r = client.put("/treatment-plans/p1/steps/s1", json={"completed": True})

    assert r.status_code == 400
    assert r.json()["detail"] == "Complete previous steps first"
    assert db.updates == []
    assert db.adds == []
    assert db.data("treatment_plans/p1/steps/s1")["completed"] is False


def test_distance_gps_calculee_depuis_le_point_de_scan(load):
    db = _plan_db()
    client, treatments = load(db)
    lat, lng = 36.8165, 10.1815  # 0,01° plus au nord que le scan

    r = client.put(
        "/treatment-plans/p1/steps/s1",
        json={"completed": True, "completionLat": lat, "completionLng": lng},
    )

    assert r.status_code == 200
    step = db.data("treatment_plans/p1/steps/s1")
    assert step["completed"] is True
    assert step["completionLocation"]["lat"] == lat
    assert step["completionLocation"]["lng"] == lng
    attendu = round(treatments.haversine_meters(SCAN["lat"], SCAN["lng"], lat, lng), 1)
    assert step["distanceFromScan"] == attendu
    assert r.json()["distanceFromScan"] == attendu
    # Contrôle indépendant : 0,01° de latitude = 6 371 000 m × 0,01 × π/180 ≈ 1 112 m.
    assert step["distanceFromScan"] == pytest.approx(6371000 * math.radians(0.01), abs=1)


@pytest.mark.parametrize(
    "titre, type_attendu",
    [
        ("Follow-up fungicide spray", "spray"),
        ("Sanitation pruning", "pruning"),
        ("Release predator mites", "biological"),
        ("Reduce nitrogen fertilization", "fertilizer"),
        ("Inspect and assess", "other"),
    ],
)
def test_type_de_traitement_deduit_du_titre(load, titre, type_attendu):
    db = _plan_db(step1_title=titre)
    client, _ = load(db)

    r = client.put("/treatment-plans/p1/steps/s1", json={"completed": True})

    assert r.status_code == 200
    assert len(db.adds) == 1
    assert db.adds[0][1]["treatmentType"] == type_attendu


def test_fin_etape_cree_le_journal_de_traitement(load):
    db = _plan_db()
    client, _ = load(db)

    r = client.put("/treatment-plans/p1/steps/s1", json={"completed": True})

    assert r.status_code == 200
    assert len(db.adds) == 1
    collection, log = db.adds[0]
    assert collection == ("treatment_logs",)
    assert log["planId"] == "p1"
    assert log["stepId"] == "s1"
    assert log["userId"] == "u1"
    assert log["groveId"] == "g1"
    assert log["groveName"] == "Oliveraie Nord"
    assert log["targetDisease"] == "Peacock Spot"
    assert log["product"] == "Sanitation pruning"  # titre, faute de produit saisi
    assert log["notes"] == "Completed step: Sanitation pruning"
    assert isinstance(log["date"], datetime.datetime)


def test_produit_et_notes_saisis_remplacent_les_valeurs_par_defaut(load):
    db = _plan_db()
    client, _ = load(db)

    client.put(
        "/treatment-plans/p1/steps/s1",
        json={"completed": True, "product": "Bouillie bordelaise", "quantity": "2 kg", "notes": "Vent faible"},
    )

    log = db.adds[0][1]
    assert log["product"] == "Bouillie bordelaise"
    assert log["quantity"] == "2 kg"
    assert log["notes"] == "Vent faible"


def test_annulation_etape_repasse_le_plan_en_actif(load):
    db = _plan_db(plan_status="completed", step1_completed=True)
    client, _ = load(db)

    r = client.put("/treatment-plans/p1/steps/s1", json={"completed": False})

    assert r.status_code == 200
    step = db.data("treatment_plans/p1/steps/s1")
    assert step["completed"] is False
    assert step["completedAt"] is None
    assert _plan_status_updates(db) == [{"status": "active"}]
    assert db.data("treatment_plans/p1")["status"] == "active"
    assert db.adds == []


@pytest.mark.xfail(
    strict=True,
    reason=(
        "Bug connu : `if not body.completed:` est vrai quand completed vaut None, donc modifier "
        "seulement le titre d'une étape repasse un plan terminé en « active ». "
        "Correction prévue dans une PR fix: séparée ; retirer ce marqueur à ce moment-là."
    ),
)
def test_modifier_seulement_le_titre_ne_change_pas_le_statut_du_plan(load):
    db = _plan_db(plan_status="completed", step1_completed=True)
    client, _ = load(db)

    r = client.put("/treatment-plans/p1/steps/s1", json={"title": "Taille sanitaire"})

    assert r.status_code == 200
    assert db.data("treatment_plans/p1/steps/s1")["title"] == "Taille sanitaire"
    assert db.data("treatment_plans/p1")["status"] == "completed"


# ---------------------------------------------------------------------------
# ai_generate_treatment_plan (sans clé Gemini : modèle de secours)
# ---------------------------------------------------------------------------

class _WeatherResponse:
    def __init__(self, payload):
        self._payload = payload

    def json(self):
        return self._payload


def test_plan_genere_depuis_le_modele_avec_meteo_et_surface(load, monkeypatch):
    db = _FakeDb({"groves/g1": {"name": "Oliveraie Nord", "areaHectares": 2.5}})
    client, treatments = load(db, openweather_key="cle-de-test")
    appels = []

    def fake_get(url, timeout):
        appels.append(url)
        return _WeatherResponse({
            "main": {"temp": 38, "humidity": 85},
            "wind": {"speed": 3},
            "weather": [{"description": "clear sky"}],
        })

    monkeypatch.setattr(treatments.http_requests, "get", fake_get)

    r = client.post(
        "/treatment-plans/ai-generate",
        data={"userId": "u1", "groveId": "g1", "diseaseName": "Peacock Spot", "latitude": "36.8", "longitude": "10.1"},
    )

    assert r.status_code == 200
    body = r.json()
    modele = treatments.TREATMENT_SCHEDULES["Peacock Spot"]
    assert [s["title"] for s in body["steps"]] == [s["title"] for s in modele]
    assert [s["priority"] for s in body["steps"]] == [
        "high" if s["dayOffset"] == 0 else "medium" for s in modele
    ]
    assert body["steps"][0]["priority"] == "high"
    for etape in body["steps"]:
        assert "High temperature (38" in etape["description"]
        assert "High humidity (85%)" in etape["description"]
        assert etape["description"].endswith("Coverage: 2.5 hectares.")
    assert len(appels) == 1 and "lat=36.8" in appels[0] and "lon=10.1" in appels[0]
    assert body["context"]["groveName"] == "Oliveraie Nord"
    assert body["context"]["groveArea"] == 2.5
    assert body["context"]["weather"]["temp"] == 38
    assert body["context"]["season"] in {"Winter", "Spring", "Summer", "Autumn"}


def test_plan_genere_maladie_inconnue_sans_meteo(load, monkeypatch):
    db = _FakeDb()  # verger absent : nom et surface par défaut
    client, treatments = load(db)  # pas de clé OpenWeather : aucun appel réseau

    def interdit(*args, **kwargs):
        raise AssertionError("aucun appel météo attendu")

    monkeypatch.setattr(treatments.http_requests, "get", interdit)

    r = client.post(
        "/treatment-plans/ai-generate",
        data={"userId": "u1", "groveId": "g1", "diseaseName": "Maladie inconnue"},
    )

    assert r.status_code == 200
    body = r.json()
    assert [s["title"] for s in body["steps"]] == [
        "Consult agronomist", "Apply recommended treatment", "Monitor and re-assess",
    ]
    assert [s["priority"] for s in body["steps"]] == ["high", "medium", "medium"]
    for etape in body["steps"]:
        assert "Note:" not in etape["description"]
        assert "Coverage" not in etape["description"]
    assert body["context"]["groveName"] == "Unknown Grove"
    assert body["context"]["weather"] is None


# ---------------------------------------------------------------------------
# grove_timeline
# ---------------------------------------------------------------------------

def _jour(n):
    return datetime.datetime(2026, 12, n, 9, 0, tzinfo=datetime.timezone.utc)


def _timeline_db(failing=()):
    return _FakeDb(
        {
            "analysis_history/a1": {"groveId": "g1", "diseaseName": "Peacock Spot", "confidence": 0.9,
                                    "severity": "High", "timestamp": _jour(1)},
            "analysis_history/a2": {"groveId": "autre", "diseaseName": "Hors verger", "timestamp": _jour(20)},
            "treatment_logs/l1": {"groveId": "g1", "product": "Cuivre", "treatmentType": "spray",
                                  "quantity": "2 kg", "date": _jour(3)},
            "alerts/al1": {"groveId": "g1", "groveName": "Oliveraie Nord", "message": "Gel",
                           "severity": "high", "date": _jour(4)},
            "treatment_plans/p1": {"groveId": "g1", "diseaseName": "Peacock Spot"},
            "treatment_plans/p1/steps/s0": {"completed": True, "title": "Taille", "description": "d",
                                            "completedAt": _jour(2)},
            "treatment_plans/p1/steps/s1": {"completed": False, "title": "Non faite", "dueDate": _jour(25)},
            "groves/g1/vi_timeseries/v1": {"date": "2026-12-05", "ndvi": {"mean": 0.61234}},
        },
        failing=failing,
    )


def test_chronologie_fusionne_et_trie_par_date_decroissante(load):
    client, _ = load(_timeline_db())

    r = client.get("/groves/g1/timeline")

    assert r.status_code == 200
    events = r.json()["events"]
    assert [e["type"] for e in events] == ["ndvi", "alert", "treatment", "plan_step", "detection"]
    assert [e["title"] for e in events] == ["NDVI Reading", "Oliveraie Nord alert", "Cuivre", "Taille", "Peacock Spot"]
    assert events[0]["description"] == "NDVI value: 0.6123"
    assert events[-1]["description"] == "Detected with 90% confidence. Severity: High"
    assert events[3]["metadata"] == {"planId": "p1", "stepId": "s0"}


def test_chronologie_respecte_la_limite(load):
    client, _ = load(_timeline_db())

    r = client.get("/groves/g1/timeline", params={"limit": 2})

    assert [e["type"] for e in r.json()["events"]] == ["ndvi", "alert"]


def test_chronologie_tolere_une_erreur_ndvi(load):
    client, _ = load(_timeline_db(failing={"vi_timeseries"}))

    r = client.get("/groves/g1/timeline")

    assert r.status_code == 200
    assert [e["type"] for e in r.json()["events"]] == ["alert", "treatment", "plan_step", "detection"]
