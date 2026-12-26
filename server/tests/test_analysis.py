"""Tests de routers/analysis.py : analyse d'image et recommandation intelligente.

Chaque test appelle une vraie route FastAPI par TestClient. Firestore, Cloudinary, le modèle de
deep learning (ml.model), les notifications, OpenWeather et Gemini sont remplacés par des faux en
mémoire, avec la même méthode que tests/test_treatments.py (sys.modules + monkeypatch), dont le
faux Firestore et le faux Gemini sont réutilisés. ml.constants, numpy et shapely sont les vrais
modules. Aucun réseau ni aucune base réelle.
"""

import importlib
import logging
import sys
import types
from pathlib import Path

import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
TESTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
sys.path.insert(0, str(TESTS_DIR))

from test_treatments import _FakeDb, _WeatherResponse, _installer_gemini  # noqa: E402


@pytest.fixture
def load(monkeypatch):
    """Charge routers.analysis avec des faux ; renvoie (client, module, traces)."""

    def _load(db, probas=(0.9, 0.05, 0.05), modele_present=True, openweather_key="", upload_erreur=None):
        traces = types.SimpleNamespace(envois=[], pretraitements=[], notifications=[])
        monkeypatch.setitem(
            sys.modules, "config",
            types.SimpleNamespace(db=db, GEMINI_API_KEY="", OPENWEATHER_API_KEY=openweather_key),
        )

        def upload(contenu, folder, **options):
            traces.envois.append((contenu, folder))
            traces.options_envoi = options
            if upload_erreur is not None:
                raise upload_erreur
            return {"secure_url": "https://images.test/scan.jpg"}

        uploader = types.ModuleType("cloudinary.uploader")
        uploader.upload = upload
        cloudinary = types.ModuleType("cloudinary")
        cloudinary.uploader = uploader
        monkeypatch.setitem(sys.modules, "cloudinary", cloudinary)
        monkeypatch.setitem(sys.modules, "cloudinary.uploader", uploader)

        faux_modele = types.ModuleType("ml.model")
        faux_modele.model = (
            types.SimpleNamespace(predict=lambda image: np.array([list(probas)])) if modele_present else None
        )

        def preprocess_image(contenu):
            traces.pretraitements.append(contenu)
            return "image-pretraitee"

        faux_modele.preprocess_image = preprocess_image
        monkeypatch.setitem(sys.modules, "ml.model", faux_modele)

        notifications = types.ModuleType("services.notifications")
        notifications.send_push_if_allowed = lambda *args: traces.notifications.append(args)
        monkeypatch.setitem(sys.modules, "services.notifications", notifications)

        monkeypatch.delitem(sys.modules, "routers.analysis", raising=False)
        analysis = importlib.import_module("routers.analysis")
        app = FastAPI()
        app.include_router(analysis.router)
        return TestClient(app), analysis, traces

    yield _load
    sys.modules.pop("routers.analysis", None)


IMAGE = {"file": ("feuille.jpg", b"octets-image", "image/jpeg")}
# Indices de CLASS_NAMES : 0 Healthy, 1 Aculus olearius, 2 Peacock Spot.
SAIN, ACULUS, PAON = (0.9, 0.05, 0.05), (0.1, 0.8, 0.1), (0.1, 0.03, 0.87)


# ---------------------------------------------------------------------------
# analyze_image
# ---------------------------------------------------------------------------

def test_analyse_sans_modele_renvoie_500(load):
    db = _FakeDb()
    client, _, traces = load(db, modele_present=False)

    r = client.post("/analyze", files=IMAGE, data={"userId": "u1"})

    assert r.status_code == 500
    assert r.json()["detail"] == "Inference model is not loaded."
    assert traces.envois == [] and db.adds == []


def test_analyse_feuille_saine_enregistree_sans_alerte(load):
    db = _FakeDb()
    client, analysis, traces = load(db, probas=SAIN)

    r = client.post("/analyze", files=IMAGE, data={"userId": "u1", "latitude": "36.8", "longitude": "10.1", "groveId": "g1"})

    assert r.status_code == 200
    assert traces.envois == [(b"octets-image", "olive_analysis")]
    assert traces.pretraitements == [b"octets-image"]
    assert [a[0] for a in db.adds] == [("analysis_history",)]
    enregistrement = db.adds[0][1]
    assert enregistrement["userId"] == "u1"
    assert enregistrement["diseaseName"] == "Healthy"
    assert enregistrement["confidence"] == pytest.approx(0.9)
    assert enregistrement["severity"] == analysis.DISEASE_INFO["Healthy"]["severity"]
    assert enregistrement["imageUrl"] == "https://images.test/scan.jpg"
    assert enregistrement["location"] == {"lat": 36.8, "lng": 10.1}
    assert enregistrement["groveId"] == "g1"
    assert traces.notifications == []
    assert r.json() == {
        "analysisId": "auto-1", "diseaseName": "Healthy", "confidence": pytest.approx(0.9),
        "severity": analysis.DISEASE_INFO["Healthy"]["severity"],
        "description": analysis.DISEASE_INFO["Healthy"]["description"],
        "imageUrl": "https://images.test/scan.jpg",
    }


def test_analyse_maladie_cree_alerte_et_notification(load):
    db = _FakeDb({"groves/g1": {"name": "Oliveraie Nord"}})
    client, _, traces = load(db, probas=PAON)

    r = client.post("/analyze", files=IMAGE, data={"userId": "u1", "groveId": "g1"})

    assert r.status_code == 200
    assert [a[0] for a in db.adds] == [("analysis_history",), ("alerts",)]
    assert "location" not in db.adds[0][1]
    alerte = db.adds[1][1]
    assert alerte["type"] == "disease_detection"
    assert alerte["severity"] == "watch"  # gravité Medium
    assert alerte["groveId"] == "g1" and alerte["groveName"] == "Oliveraie Nord"
    assert alerte["message"] == "Peacock Spot detected with 87% confidence. Use AI recommendation for treatment guidance."
    assert alerte["metadata"]["imageUrl"] == "https://images.test/scan.jpg"
    assert alerte["read"] is False
    assert traces.notifications == [(
        "u1", "disease_detection", "watch", "Disease Detected: Peacock Spot",
        "87% confidence. Use AI recommendation for treatment guidance.",
    )]


def test_analyse_gravite_haute_alerte_anomalie(load, monkeypatch):
    db = _FakeDb()
    client, analysis, traces = load(db, probas=ACULUS)
    monkeypatch.setitem(analysis.DISEASE_INFO, "Aculus olearius", {"description": "d", "severity": "High"})

    client.post("/analyze", files=IMAGE, data={"userId": "u1"})

    alerte = db.adds[1][1]
    assert alerte["severity"] == "anomaly"
    assert alerte["groveId"] == "" and alerte["groveName"] == "Field scan"  # sans verger
    assert traces.notifications[0][2] == "anomaly"


def test_analyse_classe_hors_liste_maladie_inconnue(load):
    db = _FakeDb()
    client, _, _ = load(db, probas=(0.1, 0.1, 0.1, 0.7))  # indice 3 : hors CLASS_NAMES

    r = client.post("/analyze", files=IMAGE, data={"userId": "u1"})

    assert r.json()["diseaseName"] == "Unknown"
    assert r.json()["severity"] == "Low"
    assert r.json()["description"] == "Unknown disease or pest detected."
    assert db.adds[1][1]["severity"] == "watch"


@pytest.mark.parametrize(
    "contour",
    [
        [[[10.0, 36.0], [11.0, 36.0], [11.0, 37.0], [10.0, 37.0]]],  # GeoJSON [[[lng, lat]]]
        [{"lng": 10.0, "lat": 36.0}, {"lng": 11.0, "lat": 36.0}, {"lng": 11.0, "lat": 37.0}],  # objets
    ],
    ids=["geojson", "objets-lng-lat"],
)
def test_analyse_associee_au_verger_qui_contient_le_point(load, contour):
    db = _FakeDb({
        "groves/sans-contour": {"userId": "u1", "name": "Vide"},
        "groves/loin": {"userId": "u1", "name": "Loin", "geometry": {"coordinates": [[[0, 0], [1, 0], [1, 1], [0, 1]]]}},
        "groves/autre-utilisateur": {"userId": "u2", "name": "Voisin", "geometry": {"coordinates": contour}},
        "groves/bon": {"userId": "u1", "name": "Oliveraie Nord", "geometry": {"coordinates": contour}},
    })
    client, _, _ = load(db, probas=PAON)

    r = client.post("/analyze", files=IMAGE, data={"userId": "u1", "latitude": "36.4", "longitude": "10.6"})

    assert r.status_code == 200
    assert db.adds[0][1]["groveId"] == "bon"
    assert db.adds[1][1]["groveName"] == "Oliveraie Nord"


def test_analyse_point_hors_de_tout_verger(load):
    db = _FakeDb({"groves/loin": {"userId": "u1", "geometry": {"coordinates": [[[0, 0], [1, 0], [1, 1]]]}}})
    client, _, _ = load(db, probas=SAIN)

    client.post("/analyze", files=IMAGE, data={"userId": "u1", "latitude": "36.4", "longitude": "10.6"})

    assert "groveId" not in db.adds[0][1]


def test_analyse_lecture_des_vergers_en_erreur_toleree(load):
    db = _FakeDb(failing={"groves"})
    client, _, _ = load(db, probas=SAIN)

    r = client.post("/analyze", files=IMAGE, data={"userId": "u1", "latitude": "36.4", "longitude": "10.6"})

    assert r.status_code == 200
    assert "groveId" not in db.adds[0][1]


def test_analyse_envoi_image_en_erreur_rend_le_diagnostic_sans_image(load, caplog):
    # PA-14 : en v0, une panne de Cloudinary donnait 500 sans diagnostic, alors que le modèle est local.
    db = _FakeDb()
    client, _, traces = load(db, probas=SAIN, upload_erreur=RuntimeError("Cloudinary indisponible"))

    with caplog.at_level(logging.WARNING, logger="oliveguard.analysis"):
        r = client.post("/analyze", files=IMAGE, data={"userId": "u1"})

    assert r.status_code == 200
    assert r.json()["diseaseName"] == "Healthy" and r.json()["imageUrl"] is None
    assert traces.pretraitements == [b"octets-image"]  # le modèle a tourné avant l'envoi
    assert db.adds[0][1]["imageUrl"] is None
    assert "Cloudinary upload failed" in caplog.text and "Cloudinary indisponible" in caplog.text


def test_analyse_envoi_image_avec_delai_court(load):
    client, analysis, traces = load(_FakeDb(), probas=SAIN)

    r = client.post("/analyze", files=IMAGE, data={"userId": "u1"})

    assert r.status_code == 200
    assert traces.options_envoi == {"timeout": analysis.CLOUDINARY_TIMEOUT_SECONDS}


# ---------------------------------------------------------------------------
# smart_recommendation
# ---------------------------------------------------------------------------

FORM_RECO = {"diseaseName": "Peacock Spot", "confidence": "0.87", "severity": "High"}
METEO_CHAUDE = {"main": {"temp": 38, "humidity": 85}, "wind": {"speed": 3}, "weather": [{"description": "clear sky"}]}
RECO_TEST = {
    "assessment": "Évaluation de test.",
    "actions": [
        "Spray copper \u2014 Bordeaux mixture 1%",
        "Prune canopy (dense areas)",
        "A" * 60,
        "Inspect leaves",
        "Collect fallen leaves",
        "Second spray",
        "Final check",
    ],
    "timeline": "Cette semaine.",
    "prevention": "Aérer la canopée.",
}


def test_recommandation_locale_etapes_construites_depuis_les_actions(load, monkeypatch):
    client, analysis, _ = load(_FakeDb())
    monkeypatch.setitem(analysis.LOCAL_RECOMMENDATIONS, "Peacock Spot", RECO_TEST)

    r = client.post("/smart-recommendation", data=FORM_RECO)

    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "local"
    assert body["recommendation"].startswith("**Assessment**\nÉvaluation de test.\n")
    assert "Confidence: 87.0% | Severity: High" in body["recommendation"]
    assert "**Current Conditions**" not in body["recommendation"]
    assert [s["title"] for s in body["steps"]] == [
        "Spray copper", "Prune canopy", "A" * 50, "Inspect leaves", "Collect fallen leaves", "Second spray", "Final check",
    ]
    assert [s["dayOffset"] for s in body["steps"]] == [0, 3, 7, 14, 21, 35, 42]  # au-delà de 5 : i × 7
    assert [s["priority"] for s in body["steps"]] == ["high", "medium", "medium", "low", "low", "low", "low"]
    assert body["steps"][0]["description"] == "Spray copper \u2014 Bordeaux mixture 1%"  # ni surface ni météo
    assert body["context"] == {"weather": None, "season": body["context"]["season"], "groveName": "", "groveArea": 0}
    assert body["context"]["season"] in {"Winter", "Spring", "Summer", "Autumn"}


def test_recommandation_maladie_inconnue_utilise_healthy(load):
    client, analysis, _ = load(_FakeDb())

    r = client.post("/smart-recommendation", data=dict(FORM_RECO, diseaseName="Maladie inconnue"))

    sain = analysis.LOCAL_RECOMMENDATIONS["Healthy"]
    assert r.json()["recommendation"].startswith(f"**Assessment**\n{sain['assessment']}\n")
    assert len(r.json()["steps"]) == len(sain["actions"])


def test_recommandation_locale_avec_surface_et_chaleur(load, monkeypatch):
    db = _FakeDb({"groves/g1": {"name": "Oliveraie Nord", "areaHectares": 2.5}})
    client, analysis, _ = load(db, openweather_key="cle-meteo")
    monkeypatch.setitem(analysis.LOCAL_RECOMMENDATIONS, "Peacock Spot", RECO_TEST)
    appels = []

    def fake_get(url, timeout):
        appels.append(url)
        return _WeatherResponse(METEO_CHAUDE)

    monkeypatch.setattr(analysis.http_requests, "get", fake_get)

    r = client.post("/smart-recommendation", data=dict(FORM_RECO, lat="36.8", lon="10.1", groveId="g1"))

    body = r.json()
    assert len(appels) == 1 and "lat=36.8" in appels[0] and "lon=10.1" in appels[0]
    assert ("**Current Conditions**\nTemperature: 38\u00b0C, Humidity: 85%, Wind: 3 m/s, Conditions: clear sky"
            in body["recommendation"])
    assert body["steps"][1]["description"] == (
        "Prune canopy (dense areas) Coverage: 2.5 hectares. Apply in early morning or evening due to high temperature.")
    assert body["context"]["weather"] == {"temp": 38, "humidity": 85, "wind": 3, "description": "clear sky"}
    assert (body["context"]["groveName"], body["context"]["groveArea"]) == ("Oliveraie Nord", 2.5)


def test_recommandation_gemini_valide_et_contenu_du_prompt(load, monkeypatch):
    docs = {
        "groves/g1": {"name": "Oliveraie Nord", "areaHectares": 2.5},
        "analysis_history/a1": {"groveId": "g1", "diseaseName": "Peacock Spot", "timestamp": "2026-12-02T08:00:00"},
        "treatment_logs/l1": {"groveId": "g1", "product": "Cuivre", "date": "2026-12-03T10:00:00"},
        "groves/g1/vi_timeseries/v1": {"date": "2026-12-01", "ndvi": {"mean": 0.58}},
        "groves/g1/vi_timeseries/v2": {"date": "2026-12-05", "ndvi": {"mean": 0.61234}},
    }
    client, analysis, _ = load(_FakeDb(docs), openweather_key="cle-meteo")
    monkeypatch.setattr(analysis.http_requests, "get", lambda url, timeout: _WeatherResponse(METEO_CHAUDE))
    reponse = '```json\n{"advice": "Traiter vite.", "steps": [{"title": "Cuivre", "dayOffset": 0}]}\n```'
    appels = _installer_gemini(monkeypatch, analysis, texte=reponse)

    r = client.post("/smart-recommendation", data=dict(FORM_RECO, lat="36.8", lon="10.1", groveId="g1"))

    body = r.json()
    assert body["source"] == "gemini"
    assert body["recommendation"] == "Traiter vite."
    assert body["steps"] == [{"title": "Cuivre", "dayOffset": 0}]
    assert body["context"]["groveName"] == "Oliveraie Nord"
    assert appels[0]["modele"] == "gemini-2.0-flash"
    prompt = appels[0]["prompt"]
    assert "Diagnosis: Peacock Spot (87.0% confidence, High severity)\nGrove: Oliveraie Nord (2.5 ha)\n" in prompt
    assert "Weather: Temperature: 38\u00b0C, Humidity: 85%, Wind: 3 m/s, Conditions: clear sky" in prompt
    assert "Recent scans: Peacock Spot (2026-12-02)" in prompt
    assert "Recent treatments: Cuivre (2026-12-03)" in prompt
    assert "NDVI trend: 0.612 \u2192 0.580" in prompt
    assert "Include product quantities for 2.5 ha if relevant." in prompt
    assert "- Product quantities for 2.5 hectares" in prompt


def test_recommandation_gemini_sans_verger_ni_meteo(load, monkeypatch):
    client, analysis, _ = load(_FakeDb())
    appels = _installer_gemini(monkeypatch, analysis, texte="{}")

    r = client.post("/smart-recommendation", data=FORM_RECO)

    # Objet JSON sans « advice » ni « steps » : valeurs vides, source Gemini conservée.
    assert (r.json()["source"], r.json()["recommendation"], r.json()["steps"]) == ("gemini", "", [])
    prompt = appels[0]["prompt"]
    assert "Grove:" not in prompt and "Weather:" not in prompt
    assert "- Practical quantities" in prompt


@pytest.mark.parametrize(
    "texte, erreur",
    [("pas du JSON", None), (None, RuntimeError("quota")), ("[1, 2]", None)],
    ids=["json-invalide", "erreur-api", "json-non-objet"],
)
def test_recommandation_gemini_en_echec_repli_local(load, monkeypatch, texte, erreur):
    client, analysis, _ = load(_FakeDb())
    appels = _installer_gemini(monkeypatch, analysis, texte=texte, erreur=erreur)

    r = client.post("/smart-recommendation", data=FORM_RECO)

    assert len(appels) == 1
    assert r.json()["source"] == "local"
    assert len(r.json()["steps"]) == len(analysis.LOCAL_RECOMMENDATIONS["Peacock Spot"]["actions"])


def test_recommandation_verger_inexistant(load):
    client, _, _ = load(_FakeDb())

    r = client.post("/smart-recommendation", data=dict(FORM_RECO, groveId="absent"))

    assert r.status_code == 200
    assert (r.json()["context"]["groveName"], r.json()["context"]["groveArea"]) == ("", 0)
    assert all("Coverage" not in s["description"] for s in r.json()["steps"])


def test_recommandation_historique_et_verger_en_erreur_toleres(load, monkeypatch):
    class _DbEnPanne(_FakeDb):
        def collection(self, name):  # verger, analyses, traitements et NDVI : toutes les lectures échouent
            raise RuntimeError("Firestore indisponible")

    client, analysis, _ = load(_DbEnPanne(), openweather_key="cle-meteo")

    def meteo_en_panne(url, timeout):
        raise ConnectionError("OpenWeather indisponible")

    monkeypatch.setattr(analysis.http_requests, "get", meteo_en_panne)
    appels = _installer_gemini(monkeypatch, analysis, texte='{"advice": "ok", "steps": []}')

    r = client.post("/smart-recommendation", data=dict(FORM_RECO, lat="36.8", lon="10.1", groveId="g1"))

    assert r.status_code == 200
    assert r.json()["context"] == {"weather": None, "season": r.json()["context"]["season"], "groveName": "", "groveArea": 0}
    prompt = appels[0]["prompt"]
    assert "Recent scans" not in prompt and "Recent treatments" not in prompt and "NDVI trend" not in prompt
