"""PA-15 sur l'application complète : une panne provoquée dans chaque route ne montre aucun détail interne.

La liste des routes est lue dans le schéma de l'API : une nouvelle route est testée d'office.
"""

from __future__ import annotations

import re
import sys
import types
from pathlib import Path

import cloudinary.uploader
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from firebase_admin import auth as firebase_auth

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_integration import charger_application  # noqa: E402

SECRET = "https://service.example/data?appid=CLE-SECRETE"
JETON = {"Authorization": "Bearer jeton-u1"}
VALEURS = {"steps_json": "[]", "date": "2026-12-26"}  # champs texte dont la route vérifie le format
CARRE = {"type": "Polygon", "coordinates": [[[10.0, 36.0], [10.001, 36.0], [10.001, 36.001], [10.0, 36.0]]]}


class _DbEnPanne:
    def __init__(self, exc):
        self._exc = exc

    def __getattr__(self, _nom):
        raise self._exc


@pytest.fixture
def application(monkeypatch):
    monkeypatch.setattr(firebase_auth, "verify_id_token", lambda _jeton: {"uid": "u1", "role": "admin"})
    monkeypatch.setattr(firebase_auth, "get_user", lambda _uid: (_ for _ in ()).throw(RuntimeError(SECRET)))
    with charger_application(monkeypatch, api_require_auth=None) as (app, db):
        # Les contrôles d'accès lisent la vraie fausse base : u1 possède tous les documents « u1 ».
        for collection in ("groves", "treatment_plans", "uav_inspections", "analysis_history", "alerts", "operation_jobs"):
            db.docs[(collection, "u1")] = {"userId": "u1", "geometry": CARRE}
        yield app, db


def _exemple(schema, composants):
    """Une valeur acceptée par le schéma d'un paramètre ou d'un corps de requête."""
    if "$ref" in schema:
        return _exemple(composants[schema["$ref"].rsplit("/", 1)[-1]], composants)
    if "anyOf" in schema:
        return _exemple(schema["anyOf"][0], composants)
    if schema.get("default") is not None:
        return schema["default"]
    if "enum" in schema:
        return schema["enum"][0]
    if schema.get("format") == "binary" or "contentMediaType" in schema:
        return b"image"
    if schema.get("type") == "object" or "properties" in schema:
        return {nom: VALEURS.get(nom) or _exemple(champ, composants)
                for nom, champ in schema.get("properties", {}).items()}
    return {"integer": 1, "number": 1.0, "boolean": True, "array": []}.get(schema.get("type"), "u1")


def _appeler(client, schema, methode, chemin):
    operation, composants = schema["paths"][chemin][methode], schema["components"]["schemas"]
    params = {p["name"]: _exemple(p["schema"], composants) for p in operation.get("parameters", []) if p["in"] == "query"}
    envoi = {}
    for type_contenu, contenu in operation.get("requestBody", {}).get("content", {}).items():
        corps = _exemple(contenu["schema"], composants)
        if "json" in type_contenu:
            envoi["json"] = corps
        else:
            envoi["data"] = {k: v for k, v in corps.items() if not isinstance(v, bytes)}
            envoi["files"] = {k: ("f.tif", v) for k, v in corps.items() if isinstance(v, bytes)} or None
    adresse = re.sub(r"\{size_kb\}", "1", chemin)
    return client.request(methode.upper(), re.sub(r"\{[^}]+\}", "u1", adresse), params=params, headers=JETON, **envoi)


def _toutes_les_reponses(app):
    with TestClient(app, raise_server_exceptions=False) as client:
        schema = client.get("/openapi.json").json()
        return {f"{methode} {chemin}": _appeler(client, schema, methode, chemin)
                for chemin, operations in schema["paths"].items()
                for methode in ("get", "post", "put", "delete", "patch") if methode in operations}


def _lever(exc):
    def fonction(*_args, **_kwargs):
        raise exc
    return fonction


def _provoquer(monkeypatch, exc, base=True):
    """Remplace la base et les fonctions appelées par les routes : chacune lève ``exc``."""
    for nom, module in list(sys.modules.items()):
        if not nom.startswith(("routers.", "services.")):
            continue
        if base and hasattr(module, "db"):
            monkeypatch.setattr(module, "db", _DbEnPanne(exc))
        if nom.startswith("routers.") and hasattr(module, "enforce_rate_limit"):
            monkeypatch.setattr(module, "enforce_rate_limit", _lever(exc))
        if nom == "routers.users":
            monkeypatch.setattr(module, "assert_role_management_enabled", lambda: None)
    monkeypatch.setattr(sys.modules["services.openweather"], "fetch", _lever(exc))
    monkeypatch.setattr(cloudinary.uploader, "upload", _lever(exc))


@pytest.mark.parametrize("base", [True, False], ids=["base en panne", "base disponible"])
def test_panne_sur_toutes_les_routes(application, monkeypatch, base):
    app, _ = application
    _provoquer(monkeypatch, RuntimeError(SECRET), base)

    reponses = _toutes_les_reponses(app)

    assert [route for route, r in reponses.items() if "CLE-SECRETE" in r.text] == []
    # Preuve que la panne atteint bien le code des routes, et pas seulement la validation.
    neutres = [route for route, r in reponses.items() if r.status_code == 500]
    assert len(neutres) >= 25, {route: r.status_code for route, r in reponses.items()}


@pytest.mark.parametrize("base", [True, False], ids=["base en panne", "base disponible"])
def test_un_refus_ne_devient_jamais_une_erreur_500(application, monkeypatch, base):
    """Avant la PA-15, douze routes transformaient un refus (401, 403, 429) en erreur 500."""
    app, _ = application
    refus = HTTPException(429, "Too many requests")
    _provoquer(monkeypatch, refus, base)
    # Sinon : « modèle non chargé », un vrai 500. Le modèle lève le refus comme les autres fonctions
    # (PA-14 : il tourne maintenant avant l'envoi à Cloudinary).
    monkeypatch.setattr(sys.modules["routers.analysis"], "model", types.SimpleNamespace(predict=_lever(refus)))

    reponses = _toutes_les_reponses(app)

    assert [route for route, r in reponses.items() if r.status_code == 500] == []
    assert sum(r.status_code == 429 for r in reponses.values()) >= 25


def test_role_enregistre_mais_synchronisation_en_echec(application, monkeypatch):
    app, db = application
    monkeypatch.setattr(sys.modules["routers.users"], "assert_role_management_enabled", lambda: None)
    db.docs[("users", "u2")] = {}
    monkeypatch.setattr(type(db.collection("users").document("u2")), "set",
                        lambda ref, data, merge=False: ref.update(data), raising=False)
    with TestClient(app) as client:
        r = client.put("/users/role", json={"targetUserId": "u2", "role": "admin"}, headers=JETON)
    assert r.status_code == 200 and r.json()["claimsSynced"] is False
    assert "CLE-SECRETE" not in r.text and r.json()["claimsError"]


# --- Drone : messages utiles gardés, détails internes cachés ---------------------------------------

@pytest.mark.parametrize("texte_pour_l_utilisateur, attendu", [
    (True, "polygon is empty after projection"),
    (False, "Invalid flight plan parameters."),
])
def test_plan_de_vol_refuse(application, monkeypatch, texte_pour_l_utilisateur, attendu):
    app, _ = application
    erreur = sys.modules["services.errors"].ClientMessageError(attendu) if texte_pour_l_utilisateur else ValueError(SECRET)
    monkeypatch.setattr(sys.modules["routers.uav"], "generate_flight_plan", _lever(erreur))
    with TestClient(app) as client:
        r = client.post("/uav/flight-plan", json={"groveId": "u1"}, headers=JETON)
    assert (r.status_code, r.json()) == (400, {"detail": attendu})


def test_message_d_une_parcelle_sans_contour(application):
    with pytest.raises(sys.modules["services.errors"].ClientMessageError, match="must be a GeoJSON Polygon"):
        sys.modules["services.flight_planner"].generate_flight_plan({})


@pytest.mark.parametrize("etape", ["stream_to_disk", "inspect_and_preview"])
@pytest.mark.parametrize("message_utile", [True, False])
def test_envoi_d_une_orthophoto_refuse(application, monkeypatch, tmp_path, etape, message_utile):
    app, _ = application
    uav = sys.modules["routers.uav"]
    fichier = tmp_path / "f.tif"
    fichier.write_bytes(b"x")
    monkeypatch.setattr(uav, "stream_to_disk", lambda *_args: (fichier, 1))
    erreur = uav.OrthomosaicValidationError("Raster has no bands.") if message_utile else RuntimeError(SECRET)
    monkeypatch.setattr(uav, etape, _lever(erreur))

    with TestClient(app) as client:
        r = client.post("/uav/u1/upload-orthomosaic", data={"userId": "u1"}, files={"file": ("f.tif", b"x")}, headers=JETON)

    assert r.status_code == (400 if message_utile else 500)
    assert (r.json()["detail"] == "Raster has no bands.") is message_utile
    assert "CLE-SECRETE" not in r.text
    assert fichier.exists() is (etape == "stream_to_disk")  # fichier refusé : supprimé du disque


@pytest.mark.parametrize("panne, statut", [("module", 503), ("modele", 503), ("calcul", 500)])
def test_detection_des_arbres_en_panne(application, monkeypatch, panne, statut):
    app, db = application
    db.docs[("uav_inspections", "u1")]["artifacts"] = [
        {"kind": "orthomosaic", "orthomosaic": {"filePath": "f.tif"}}]
    faux = types.ModuleType("ml.tree_segmentation")
    faux.CrownSegmentationUnavailable = type("CrownSegmentationUnavailable", (RuntimeError,), {})
    if panne != "module":  # sans segment_crowns, l'import échoue
        faux.segment_crowns = _lever((faux.CrownSegmentationUnavailable if panne == "modele" else RuntimeError)(SECRET))
    monkeypatch.setitem(sys.modules, "ml.tree_segmentation", faux)

    with TestClient(app) as client:
        r = client.post("/uav/u1/analyze", data={"userId": "u1"}, headers=JETON)

    assert r.status_code == statut, r.text
    assert "CLE-SECRETE" not in r.text and "tree_segmentation" not in r.text
    assert db.docs[("uav_inspections", "u1")]["processingStatus"] == "uploaded"
