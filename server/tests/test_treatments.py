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
    def __init__(self, doc_id, data, reference=None):
        self.id = doc_id
        self.exists = data is not None
        self._data = data
        self.reference = reference

    def to_dict(self):
        return dict(self._data) if self._data is not None else None


class _DocRef:
    def __init__(self, db, path):
        self._db = db
        self.path = path
        self.id = path[-1]

    def get(self):
        return _Snap(self.id, self._db.docs.get(self.path), self)

    def delete(self):
        self._db.deletes.append(self.path)
        self._db.docs.pop(self.path, None)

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
            _Snap(path[-1], data, _DocRef(self._db, path))
            for path, data in list(self._db.docs.items())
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
        self.deletes = []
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


# ---------------------------------------------------------------------------
# Routes simples : confirm, get, delete, complete, archive, unarchive, treatment-logs
# ---------------------------------------------------------------------------

def test_confirmation_enregistre_le_plan_et_ses_etapes(load):
    db = _FakeDb({"groves/g1": {"name": "Oliveraie Nord"}})
    client, _ = load(db)
    etapes = '[{"title": "Cuivre", "description": "d0", "dayOffset": 0}, {"description": "d1"}]'

    r = client.post(
        "/treatment-plans/confirm",
        data={"userId": "u1", "groveId": "g1", "diseaseName": "Peacock Spot", "analysisId": "a1",
              "latitude": "36.8", "longitude": "10.1", "steps_json": etapes},
    )

    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "active"
    assert body["groveName"] == "Oliveraie Nord"
    assert body["scanLocation"] == {"lat": 36.8, "lng": 10.1}
    plan = db.data(f"treatment_plans/{body['id']}")
    assert plan["userId"] == "u1" and plan["analysisId"] == "a1"
    assert [a[0] for a in db.adds] == [("treatment_plans",)] + [("treatment_plans", body["id"], "steps")] * 2
    s0, s1 = (a[1] for a in db.adds[1:])
    assert (s0["title"], s0["order"], s0["completed"]) == ("Cuivre", 0, False)
    assert (s1["title"], s1["order"]) == ("Step 2", 1)  # titre par défaut
    # Échéance : dayOffset, sinon idx × 3 jours.
    assert (s1["dueDate"] - s0["dueDate"]) == datetime.timedelta(days=3)


def test_confirmation_sans_gps_ni_verger(load):
    db = _FakeDb()
    client, _ = load(db)

    r = client.post(
        "/treatment-plans/confirm",
        data={"userId": "u1", "groveId": "absent", "diseaseName": "X", "steps_json": "[]"},
    )

    assert r.status_code == 200
    assert r.json()["scanLocation"] is None
    assert r.json()["groveName"] == "Unknown Grove"
    assert r.json()["steps"] == []


def test_confirmation_json_invalide_renvoie_500(load):
    client, _ = load(_FakeDb())

    r = client.post(
        "/treatment-plans/confirm",
        data={"userId": "u1", "groveId": "g1", "diseaseName": "X", "steps_json": "pas du json"},
    )

    assert r.status_code == 500


def test_liste_des_plans_filtree_triee_et_dates_iso(load):
    db = _FakeDb({
        "treatment_plans/ancien": {"userId": "u1", "createdAt": _jour(1)},
        "treatment_plans/recent": {"userId": "u1", "createdAt": _jour(10)},
        "treatment_plans/autre": {"userId": "u2", "createdAt": _jour(5)},
        "treatment_plans/recent/steps/b": {"order": 1, "dueDate": _jour(12)},
        "treatment_plans/recent/steps/a": {"order": 0, "dueDate": _jour(11), "completedAt": _jour(11)},
    })
    client, _ = load(db)

    r = client.get("/treatment-plans", params={"userId": "u1"})

    assert r.status_code == 200
    plans = r.json()["plans"]
    assert [p["id"] for p in plans] == ["recent", "ancien"]
    assert plans[0]["createdAt"] == _jour(10).isoformat()
    assert [s["id"] for s in plans[0]["steps"]] == ["a", "b"]
    assert plans[0]["steps"][0]["completedAt"] == _jour(11).isoformat()
    assert plans[1]["steps"] == []


def test_suppression_etape_renumerote_les_suivantes(load):
    db = _FakeDb({
        "treatment_plans/p1": {"status": "active"},
        "treatment_plans/p1/steps/s0": {"order": 0},
        "treatment_plans/p1/steps/s1": {"order": 1},
        "treatment_plans/p1/steps/s2": {"order": 2},
    })
    client, _ = load(db)

    r = client.delete("/treatment-plans/p1/steps/s1")

    assert r.json() == {"success": True}
    assert db.data("treatment_plans/p1/steps/s1") is None
    assert db.data("treatment_plans/p1/steps/s0")["order"] == 0
    assert db.data("treatment_plans/p1/steps/s2")["order"] == 1


def test_suppression_plan_supprime_aussi_ses_etapes(load):
    db = _FakeDb({
        "treatment_plans/p1": {"status": "active"},
        "treatment_plans/p1/steps/s0": {"order": 0},
        "treatment_plans/p1/steps/s1": {"order": 1},
        "treatment_plans/p2": {"status": "active"},
    })
    client, _ = load(db)

    r = client.delete("/treatment-plans/p1")

    assert r.json() == {"success": True}
    assert sorted(db.deletes) == [
        ("treatment_plans", "p1"),
        ("treatment_plans", "p1", "steps", "s0"),
        ("treatment_plans", "p1", "steps", "s1"),
    ]
    assert db.data("treatment_plans/p2") is not None


@pytest.mark.parametrize(
    "methode, url",
    [
        ("put", "/treatment-plans/absent/steps/s0"),
        ("delete", "/treatment-plans/absent/steps/s0"),
        ("delete", "/treatment-plans/absent"),
        ("put", "/treatment-plans/absent/complete"),
        ("put", "/treatment-plans/absent/archive"),
        ("put", "/treatment-plans/absent/unarchive"),
    ],
)
def test_plan_ou_etape_absent_renvoie_404(load, methode, url):
    db = _FakeDb()
    client, _ = load(db)

    r = client.request(methode.upper(), url, json={"completed": True} if methode == "put" else None)

    assert r.status_code == 404
    assert db.updates == [] and db.deletes == [] and db.adds == []


@pytest.mark.parametrize(
    "action, statut_depart, etapes_terminees, code, statut_final",
    [
        ("complete", "active", [True, True], 200, "completed"),
        ("complete", "active", [True, False], 400, "active"),
        ("complete", "completed", [True, True], 400, "completed"),
        ("archive", "completed", [], 200, "archived"),
        ("archive", "active", [], 400, "active"),
        ("unarchive", "archived", [], 200, "completed"),
        ("unarchive", "completed", [], 400, "completed"),
    ],
)
def test_transitions_de_statut_du_plan(load, action, statut_depart, etapes_terminees, code, statut_final):
    docs = {"treatment_plans/p1": {"status": statut_depart}}
    for i, fait in enumerate(etapes_terminees):
        docs[f"treatment_plans/p1/steps/s{i}"] = {"order": i, "completed": fait}
    db = _FakeDb(docs)
    client, _ = load(db)

    r = client.put(f"/treatment-plans/p1/{action}")

    assert r.status_code == code
    assert db.data("treatment_plans/p1")["status"] == statut_final
    if code == 200:
        assert r.json() == {"success": True, "status": statut_final}
    else:
        assert _plan_status_updates(db) == []


def test_journal_manuel_meteo_au_centre_du_verger_et_photo(load, monkeypatch):
    anneau = [[10.0, 36.0], [11.0, 36.0], [11.0, 37.0], [10.0, 37.0]]
    db = _FakeDb({"groves/g1": {"name": "Oliveraie Nord", "geometry": {"coordinates": [anneau]}}})
    client, treatments = load(db, openweather_key="cle-de-test")
    appels = []

    def fake_get(url, timeout):
        appels.append(url)
        return _WeatherResponse({"main": {"temp": 21, "humidity": 40}, "wind": {"speed": 2},
                                 "weather": [{"description": "clear sky"}]})

    envois = []

    def fake_upload(contenu, folder):
        envois.append((contenu, folder))
        return {"secure_url": "https://exemple.test/photo.jpg"}

    monkeypatch.setattr(treatments.http_requests, "get", fake_get)
    monkeypatch.setattr(treatments.cloudinary.uploader, "upload", fake_upload, raising=False)

    r = client.post(
        "/treatment-logs",
        data={"userId": "u1", "groveId": "g1", "date": "2026-12-20", "treatmentType": "spray", "product": "Cuivre"},
        files={"photo": ("p.jpg", b"octets-image", "image/jpeg")},
    )

    assert r.status_code == 200
    log = db.adds[0][1]
    assert db.adds[0][0] == ("treatment_logs",)
    assert log["groveName"] == "Oliveraie Nord"
    # Centre de l'anneau : moyenne des 4 sommets, soit lat 36,5 et lon 10,5.
    assert len(appels) == 1 and "lat=36.5" in appels[0] and "lon=10.5" in appels[0]
    assert log["weather"] == {"temp": 21, "humidity": 40, "windSpeed": 2, "description": "clear sky"}
    assert envois == [(b"octets-image", "treatment_logs")]
    assert log["photoUrl"] == "https://exemple.test/photo.jpg"
    assert r.json()["id"].startswith("auto-")


def test_journal_manuel_sans_geometrie_ni_photo(load, monkeypatch):
    db = _FakeDb({"groves/g1": {"name": "Oliveraie Nord"}})
    client, treatments = load(db, openweather_key="cle-de-test")

    def interdit(*args, **kwargs):
        raise AssertionError("aucun appel météo attendu sans géométrie")

    monkeypatch.setattr(treatments.http_requests, "get", interdit)

    r = client.post(
        "/treatment-logs",
        data={"userId": "u1", "groveId": "g1", "date": "2026-12-20", "treatmentType": "other"},
    )

    assert r.status_code == 200
    log = db.adds[0][1]
    assert log["weather"] is None
    assert log["photoUrl"] is None
    assert (log["product"], log["quantity"], log["notes"]) == ("", "", None)


def test_liste_des_journaux_filtree_par_utilisateur_et_verger(load):
    db = _FakeDb({
        "treatment_logs/l1": {"userId": "u1", "groveId": "g1", "date": "2026-12-01", "createdAt": _jour(1)},
        "treatment_logs/l2": {"userId": "u1", "groveId": "g2", "date": "2026-12-09"},
        "treatment_logs/l3": {"userId": "u1", "groveId": "g1", "date": "2026-12-05"},
        "treatment_logs/l4": {"userId": "u2", "groveId": "g1", "date": "2026-12-07"},
    })
    client, _ = load(db)

    tous = client.get("/treatment-logs", params={"userId": "u1"}).json()["logs"]
    verger = client.get("/treatment-logs", params={"userId": "u1", "groveId": "g1"}).json()["logs"]

    assert [l["id"] for l in tous] == ["l2", "l3", "l1"]
    assert [l["id"] for l in verger] == ["l3", "l1"]
    assert verger[1]["createdAt"] == _jour(1).isoformat()


# ---------------------------------------------------------------------------
# ai_generate_treatment_plan : branche Gemini (faux module google.genai, sans réseau)
# ---------------------------------------------------------------------------

def _installer_gemini(monkeypatch, treatments, texte=None, erreur=None):
    """Remplace google.genai par un faux client et donne une clé Gemini au routeur.

    Renvoie la liste des appels (clé, modèle, prompt) faits au faux client.
    """
    import google

    appels = []

    class _Modeles:
        def __init__(self, cle):
            self._cle = cle

        def generate_content(self, model, contents):
            appels.append({"cle": self._cle, "modele": model, "prompt": contents})
            if erreur is not None:
                raise erreur
            return types.SimpleNamespace(text=texte)

    faux = types.ModuleType("google.genai")
    faux.Client = lambda api_key: types.SimpleNamespace(models=_Modeles(api_key))
    monkeypatch.setitem(sys.modules, "google.genai", faux)
    monkeypatch.setattr(google, "genai", faux, raising=False)
    monkeypatch.setattr(treatments, "GEMINI_API_KEY", "cle-gemini-de-test")
    return appels


ETAPES_GEMINI = '[{"title": "Cuivre", "description": "Pulvériser", "dayOffset": 0, "priority": "low"}]'
FORM_PLAN = {"userId": "u1", "groveId": "g1", "diseaseName": "Peacock Spot", "confidence": "0.87", "severity": "High"}


@pytest.mark.parametrize(
    "texte",
    [f"Voici le plan :\n```json\n{ETAPES_GEMINI}\n```\nBonne récolte.", f"```\n{ETAPES_GEMINI}\n```", f"  {ETAPES_GEMINI}  "],
    ids=["bloc-json", "bloc-simple", "json-brut"],
)
def test_gemini_reponse_valide_renvoyee_telle_quelle(load, monkeypatch, texte):
    client, treatments = load(_FakeDb({"groves/g1": {"name": "Oliveraie Nord", "areaHectares": 2.5}}))
    appels = _installer_gemini(monkeypatch, treatments, texte=texte)

    r = client.post("/treatment-plans/ai-generate", data=FORM_PLAN)

    assert r.status_code == 200
    # Étapes de Gemini sans modification : ni priorité recalculée, ni notes, ni surface ajoutée.
    assert r.json()["steps"] == [{"title": "Cuivre", "description": "Pulvériser", "dayOffset": 0, "priority": "low"}]
    assert r.json()["context"]["groveName"] == "Oliveraie Nord"
    assert len(appels) == 1
    assert appels[0]["cle"] == "cle-gemini-de-test"
    assert appels[0]["modele"] == "gemini-2.0-flash"


def test_gemini_prompt_contient_le_contexte_du_verger(load, monkeypatch):
    docs = {"groves/g1": {"name": "Oliveraie Nord", "areaHectares": 2.5}}
    for i in range(1, 7):  # 6 analyses : seules les 5 plus récentes doivent figurer
        docs[f"analysis_history/a{i}"] = {"groveId": "g1", "diseaseName": f"Maladie{i}", "timestamp": f"2026-12-0{i}T08:00:00"}
    docs["analysis_history/autre"] = {"groveId": "g2", "diseaseName": "HorsVerger", "timestamp": "2026-12-09"}
    docs["treatment_logs/l1"] = {"groveId": "g1", "product": "Cuivre", "date": "2026-12-03T10:00:00"}
    docs["groves/g1/vi_timeseries/v1"] = {"date": "2026-12-01", "ndvi": {"mean": 0.58}}
    docs["groves/g1/vi_timeseries/v2"] = {"date": "2026-12-05", "ndvi": {"mean": 0.61234}}
    client, treatments = load(_FakeDb(docs), openweather_key="cle-meteo")
    monkeypatch.setattr(treatments.http_requests, "get", lambda url, timeout: _WeatherResponse({
        "main": {"temp": 38, "humidity": 85}, "wind": {"speed": 3}, "weather": [{"description": "clear sky"}]}))
    appels = _installer_gemini(monkeypatch, treatments, texte=ETAPES_GEMINI)

    r = client.post("/treatment-plans/ai-generate", data=dict(FORM_PLAN, latitude="36.8", longitude="10.1"))

    assert r.status_code == 200
    prompt = appels[0]["prompt"]
    assert "Disease: Peacock Spot (87% confidence, High severity)" in prompt
    assert "Location: Oliveraie Nord (2.5 ha)" in prompt
    assert "Weather: 38\u00b0C, 85% humidity, 3 m/s wind, clear sky" in prompt
    assert ("Recent scans: Maladie6 (2026-12-06), Maladie5 (2026-12-05), Maladie4 (2026-12-04), "
            "Maladie3 (2026-12-03), Maladie2 (2026-12-02)") in prompt
    assert "Maladie1" not in prompt and "HorsVerger" not in prompt
    assert "Recent treatments: Cuivre on 2026-12-03" in prompt
    assert "NDVI trend (recent\u2192old): 0.612 \u2192 0.580" in prompt
    assert "Include product quantities appropriate for 2.5 hectares" in prompt


@pytest.mark.parametrize(
    "texte, erreur",
    [("ceci n'est pas du JSON", None), (None, RuntimeError("quota dépassé")), ("[]", None)],
    ids=["json-invalide", "erreur-api", "liste-vide"],
)
def test_gemini_en_echec_repli_sur_le_calendrier(load, monkeypatch, texte, erreur):
    client, treatments = load(_FakeDb({"groves/g1": {"name": "Oliveraie Nord"}}))
    appels = _installer_gemini(monkeypatch, treatments, texte=texte, erreur=erreur)

    r = client.post("/treatment-plans/ai-generate", data=FORM_PLAN)

    assert r.status_code == 200
    assert len(appels) == 1  # Gemini a bien été sollicité avant le repli
    modele = treatments.TREATMENT_SCHEDULES["Peacock Spot"]
    assert [s["title"] for s in r.json()["steps"]] == [s["title"] for s in modele]
    assert [s["priority"] for s in r.json()["steps"]] == ["high" if s["dayOffset"] == 0 else "medium" for s in modele]


def test_historique_et_meteo_en_erreur_toleres(load, monkeypatch):
    db = _FakeDb({"groves/g1": {"name": "Oliveraie Nord"}}, failing={"analysis_history", "treatment_logs", "vi_timeseries"})
    client, treatments = load(db, openweather_key="cle-meteo")

    def meteo_en_panne(url, timeout):
        raise ConnectionError("OpenWeather indisponible")

    monkeypatch.setattr(treatments.http_requests, "get", meteo_en_panne)
    appels = _installer_gemini(monkeypatch, treatments, texte=ETAPES_GEMINI)

    r = client.post("/treatment-plans/ai-generate", data=dict(FORM_PLAN, latitude="36.8", longitude="10.1"))

    assert r.status_code == 200
    assert r.json()["context"]["weather"] is None
    prompt = appels[0]["prompt"]
    assert "- No previous scans" in prompt
    assert "- No previous treatments" in prompt
    assert "- No NDVI data available" in prompt
    assert "Weather:" not in prompt


def test_lecture_du_verger_en_erreur_renvoie_500(load):
    class _DbVergerEnPanne(_FakeDb):
        def collection(self, name):
            if name == "groves":
                raise RuntimeError("Firestore indisponible")
            return super().collection(name)

    client, _ = load(_DbVergerEnPanne())

    r = client.post("/treatment-plans/ai-generate", data=FORM_PLAN)

    assert r.status_code == 500


# ---------------------------------------------------------------------------
# grove_timeline : branches restantes (formats de date, valeurs par défaut, NDVI mal formé)
# ---------------------------------------------------------------------------

def test_chronologie_valeurs_par_defaut_et_formats_de_date(load):
    db = _FakeDb({
        "analysis_history/a1": {"groveId": "g1"},  # ni nom, ni confiance, ni date
        "analysis_history/a2": {"groveId": "g1", "timestamp": "2026-12-10 08:00"},  # date en chaîne
        "treatment_logs/l1": {"groveId": "g1", "date": "2026-12-08"},
        "alerts/al1": {"groveId": "g1", "date": "2026-12-07"},
        "treatment_plans/p1": {"groveId": "g1"},
        "treatment_plans/p1/steps/s0": {"completed": True, "dueDate": "2026-12-06"},  # sans completedAt
        "groves/g1/vi_timeseries/v1": {"date": "2026-12-09", "ndvi": 0.5},  # nombre brut
        "groves/g1/vi_timeseries/v2": {"date": "2026-12-05"},  # sans NDVI
    })
    client, _ = load(db)

    events = client.get("/groves/g1/timeline").json()["events"]

    assert [(e["type"], e["date"]) for e in events] == [
        ("detection", "2026-12-10 08:00"), ("ndvi", "2026-12-09"), ("treatment", "2026-12-08"),
        ("alert", "2026-12-07"), ("plan_step", "2026-12-06"), ("ndvi", "2026-12-05"), ("detection", ""),
    ]
    par_type = {(e["type"], e["date"]): e for e in events}
    assert par_type[("detection", "")]["title"] == "Unknown"
    assert par_type[("detection", "")]["description"] == "Detected with 0% confidence. Severity: N/A"
    assert par_type[("treatment", "2026-12-08")]["title"] == "Treatment"
    assert par_type[("treatment", "2026-12-08")]["description"] == " \u2014 "
    assert par_type[("alert", "2026-12-07")]["title"] == "Grove alert"
    assert par_type[("alert", "2026-12-07")]["description"] == ""
    assert par_type[("plan_step", "2026-12-06")]["title"] == "Plan step"
    assert par_type[("plan_step", "2026-12-06")]["description"] == "Plan:  \u2014 "
    assert par_type[("ndvi", "2026-12-09")]["description"] == "NDVI value: 0.5000"
    assert par_type[("ndvi", "2026-12-05")]["description"] == "NDVI value: N/A"


def test_chronologie_ndvi_mal_forme_garde_les_lectures_precedentes(load):
    db = _FakeDb({
        "groves/g1/vi_timeseries/v1": {"date": "2026-12-09", "ndvi": {"mean": 0.6}},
        "groves/g1/vi_timeseries/v2": {"date": "2026-12-08", "ndvi": {"mean": "illisible"}},
        "groves/g1/vi_timeseries/v3": {"date": "2026-12-07", "ndvi": 0.4},
    })
    client, _ = load(db)

    r = client.get("/groves/g1/timeline")

    # Comportement actuel : la 2e lecture interrompt la boucle, la 1re reste, la 3e n'est pas lue.
    assert r.status_code == 200
    assert [(e["date"], e["description"]) for e in r.json()["events"]] == [("2026-12-09", "NDVI value: 0.6000")]


def test_chronologie_source_principale_en_erreur_renvoie_500(load):
    client, _ = load(_FakeDb(failing={"analysis_history"}))

    assert client.get("/groves/g1/timeline").status_code == 500


# ---------------------------------------------------------------------------
# create_treatment_log : branches restantes (verger, géométrie, météo en panne)
# ---------------------------------------------------------------------------

class _DbSansVerger(_FakeDb):
    """Faux Firestore dont la collection des vergers est illisible."""

    def collection(self, name):
        if name == "groves":
            raise RuntimeError("Firestore indisponible")
        return super().collection(name)


FORM_JOURNAL = {"userId": "u1", "groveId": "g1", "date": "2026-12-20", "treatmentType": "spray"}


def _meteo_interdite(*args, **kwargs):
    raise AssertionError("aucun appel météo attendu")


@pytest.mark.parametrize(
    "docs",
    [{}, {"groves/g1": {"name": "Petit", "geometry": {"coordinates": [[[10.0, 36.0], [11.0, 36.0]]]}}}],
    ids=["verger-absent", "moins-de-3-sommets"],
)
def test_journal_sans_centre_calculable_pas_de_meteo(load, monkeypatch, docs):
    db = _FakeDb(docs)
    client, treatments = load(db, openweather_key="cle-meteo")
    monkeypatch.setattr(treatments.http_requests, "get", _meteo_interdite)

    r = client.post("/treatment-logs", data=FORM_JOURNAL)

    assert r.status_code == 200
    assert db.adds[0][1]["weather"] is None
    assert db.adds[0][1]["groveName"] == ("Unknown Grove" if not docs else "Petit")


def test_journal_geometrie_en_objets_lng_lat(load, monkeypatch):
    points = [{"lng": 10, "lat": 36}, {"lng": 11, "lat": 36}, {"lng": 11, "lat": 37}, {"lng": 10, "lat": 37}]
    db = _FakeDb({"groves/g1": {"name": "N", "geometry": {"coordinates": points}}})
    client, treatments = load(db, openweather_key="cle-meteo")
    appels = []

    def fake_get(url, timeout):
        appels.append(url)
        return _WeatherResponse({"main": {"temp": 21, "humidity": 40}, "wind": {"speed": 2},
                                 "weather": [{"description": "clear sky"}]})

    monkeypatch.setattr(treatments.http_requests, "get", fake_get)

    client.post("/treatment-logs", data=FORM_JOURNAL)

    assert len(appels) == 1 and "lat=36.5" in appels[0] and "lon=10.5" in appels[0]


def test_journal_meteo_en_panne_journal_tout_de_meme_cree(load, monkeypatch):
    anneau = [[10.0, 36.0], [11.0, 36.0], [11.0, 37.0], [10.0, 37.0]]
    db = _FakeDb({"groves/g1": {"name": "N", "geometry": {"coordinates": [anneau]}}})
    client, treatments = load(db, openweather_key="cle-meteo")

    def panne(url, timeout):
        raise ConnectionError("OpenWeather indisponible")

    monkeypatch.setattr(treatments.http_requests, "get", panne)

    r = client.post("/treatment-logs", data=FORM_JOURNAL)

    assert r.status_code == 200
    assert len(db.adds) == 1
    assert db.adds[0][1]["weather"] is None


def test_journal_verger_illisible_renvoie_500(load):
    db = _DbSansVerger()
    client, _ = load(db)

    r = client.post("/treatment-logs", data=FORM_JOURNAL)

    assert r.status_code == 500
    assert db.adds == []
