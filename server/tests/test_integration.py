"""Tests d'intégration du backend (PA-22, énoncé § 4.2).

Ce sont des tests d'intégration, et non des tests unitaires, parce qu'ils chargent le contexte
applicatif réel : main.py, le vrai config.py (application FastAPI, CORS, lecture des variables
d'environnement), les 10 routers et leurs dépendances (auth, utils, services, ml.constants). Les
requêtes traversent ensuite toute la pile HTTP : routage, validation pydantic, route, service,
accès aux données. Aucune route n'est appelée directement.
Seules les frontières externes sont remplacées, avec la même méthode que les autres tests :
- Firestore : firebase_admin (certificat, initialisation, client) renvoie le faux Firestore en
  mémoire de test_treatments.py ;
- le modèle de deep learning (ml.model, qui télécharge des poids au chargement) : module factice.
Toute connexion réseau fait échouer le test. Le test contre l'émulateur Firebase viendra avec le
job CI qui le lance comme service.
"""

import contextlib
import importlib
import socket
import sys
import types
from pathlib import Path

import dotenv
import firebase_admin
import pytest
from fastapi.testclient import TestClient
from firebase_admin import credentials, firestore

SERVER_DIR = Path(__file__).resolve().parents[1]
TESTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
sys.path.insert(0, str(TESTS_DIR))

from test_treatments import _FakeDb  # noqa: E402  (même faux Firestore que les tests des routes)


def _modules_du_projet():
    """Modules importés depuis server/ (hors tests), à recharger pour chaque application."""
    noms = []
    for nom, module in list(sys.modules.items()):
        fichier = getattr(module, "__file__", None) or ""
        if nom == "main" or (fichier.startswith(str(SERVER_DIR)) and not fichier.startswith(str(TESTS_DIR))):
            noms.append(nom)
    return noms


@pytest.fixture
def application(monkeypatch):
    """Application complète, authentification désactivée : ces tests portent sur les parcours."""
    with charger_application(monkeypatch, api_require_auth="false") as resultat:
        yield resultat


@contextlib.contextmanager
def charger_application(monkeypatch, api_require_auth=None):
    """Charge l'application complète depuis main.py, branchée sur un faux Firestore neuf.

    api_require_auth=None : variable absente, donc valeur par défaut du code.
    """
    db = _FakeDb()
    # config.py plafonne les délais du client Firestore (firestore_tolerance.limit_delays).
    db._firestore_api = types.SimpleNamespace(_transport=types.SimpleNamespace(_wrapped_methods={}))

    # Le fichier server/.env d'un poste ne doit pas changer le résultat des tests.
    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: False)

    # Variables d'environnement maîtrisées : aucun service externe.
    for nom, valeur in {
        "FIREBASE_SERVICE_ACCOUNT_PATH": "compte-de-service-factice.json",
        "GEMINI_API_KEY": "",
        "OPENWEATHER_API_KEY": "",
        "CLOUDINARY_CLOUD_NAME": "test",
        "CLOUDINARY_API_KEY": "test",
        "CLOUDINARY_API_SECRET": "test",
    }.items():
        monkeypatch.setenv(nom, valeur)
    if api_require_auth is None:
        monkeypatch.delenv("API_REQUIRE_AUTH", raising=False)
    else:
        monkeypatch.setenv("API_REQUIRE_AUTH", api_require_auth)

    # Frontière Firestore : config.py s'exécute vraiment, mais obtient le faux client.
    monkeypatch.setattr(credentials, "Certificate", lambda chemin: object())
    monkeypatch.setattr(firebase_admin, "initialize_app", lambda cred: None)
    monkeypatch.setattr(firestore, "client", lambda: db)

    # Frontière du modèle ML : pas de chargement TensorFlow ni de téléchargement de poids.
    faux_modele = types.ModuleType("ml.model")
    faux_modele.model = None
    faux_modele.preprocess_image = lambda image_bytes: None
    monkeypatch.setitem(sys.modules, "ml.model", faux_modele)

    # Aucun réseau : toute tentative de connexion échoue. Seule exception, sous Windows : asyncio
    # relie deux sockets locales pour démarrer sa boucle d'événements.
    connexion_reelle = socket.socket.connect

    def connexion_interdite(*args, **kwargs):
        if sys.platform == "win32" and args[1][0] == "127.0.0.1":
            return connexion_reelle(*args, **kwargs)
        raise AssertionError(f"connexion réseau interdite pendant le test : {args}")

    monkeypatch.setattr(socket.socket, "connect", connexion_interdite)

    # Modules du projet déjà chargés (par d'autres tests) : mis de côté puis restaurés.
    sauvegarde = {nom: sys.modules.pop(nom) for nom in _modules_du_projet()}
    try:
        main = importlib.import_module("main")
        yield main.app, db
    finally:
        for nom in _modules_du_projet():
            sys.modules.pop(nom, None)
        sys.modules.update(sauvegarde)


ROUTES_TRAITEMENTS = {
    ("POST", "/treatment-plans/ai-generate"),
    ("POST", "/treatment-plans/confirm"),
    ("GET", "/treatment-plans"),
    ("PUT", "/treatment-plans/{plan_id}/steps/{step_id}"),
    ("POST", "/treatment-plans/{plan_id}/steps/{step_id}/upload-photo"),
    ("DELETE", "/treatment-plans/{plan_id}/steps/{step_id}"),
    ("DELETE", "/treatment-plans/{plan_id}"),
    ("PUT", "/treatment-plans/{plan_id}/complete"),
    ("PUT", "/treatment-plans/{plan_id}/archive"),
    ("PUT", "/treatment-plans/{plan_id}/unarchive"),
    ("POST", "/treatment-logs"),
    ("GET", "/treatment-logs"),
    ("GET", "/groves/{grove_id}/timeline"),
}


def test_application_complete_demarre_avec_les_routes_de_traitements(application):
    app, _ = application

    with TestClient(app) as client:
        schema = client.get("/openapi.json")
        vide = client.get("/treatment-plans", params={"userId": "personne"})

    # Le schéma OpenAPI de toute l'application se génère : l'application est construite et
    # toutes les routes enregistrées y figurent. (Avec FastAPI 0.168, app.routes ne liste plus
    # directement les routes ajoutées par include_router : le schéma public est la référence.)
    assert schema.status_code == 200
    assert schema.json()["info"]["title"] == "OliveGuard AI API"
    enregistrees = {
        (methode.upper(), chemin)
        for chemin, operations in schema.json()["paths"].items()
        for methode in operations
    }
    assert ROUTES_TRAITEMENTS <= enregistrees
    # Les autres routers sont aussi chargés (contexte complet, pas seulement treatments).
    chemins = {chemin for _, chemin in enregistrees}
    assert "/health" in chemins
    assert any(c.startswith("/bench") for c in chemins)
    # Une route de traitements répond à travers l'application complète.
    assert vide.status_code == 200
    assert vide.json() == {"plans": []}


def test_parcours_complet_plan_etape_journal(application):
    app, db = application
    db.docs[("groves", "g1")] = {"name": "Oliveraie Nord"}
    etapes = (
        '[{"title": "Apply copper fungicide", "description": "Bouillie bordelaise", "dayOffset": 0},'
        ' {"title": "Sanitation pruning", "description": "Taille", "dayOffset": 3}]'
    )

    with TestClient(app) as client:
        # 1. Création du plan et de ses étapes.
        cree = client.post(
            "/treatment-plans/confirm",
            data={"userId": "u1", "groveId": "g1", "diseaseName": "Peacock Spot",
                  "latitude": "36.8065", "longitude": "10.1815", "steps_json": etapes},
        )
        assert cree.status_code == 200
        plan_id = cree.json()["id"]
        s0, s1 = (s["id"] for s in cree.json()["steps"])

        # 2. L'ordre des étapes est imposé : la 2e ne peut pas être terminée avant la 1re.
        refus = client.put(f"/treatment-plans/{plan_id}/steps/{s1}", json={"completed": True})
        assert refus.status_code == 400

        # 3. Fin de la 1re étape, avec position GPS (0,01° au nord du scan, ≈ 1 112 m).
        fin = client.put(
            f"/treatment-plans/{plan_id}/steps/{s0}",
            json={"completed": True, "completionLat": 36.8165, "completionLng": 10.1815},
        )
        assert fin.status_code == 200
        assert fin.json()["completed"] is True
        assert fin.json()["distanceFromScan"] == pytest.approx(1112, abs=1)

        # 4. Relecture du plan.
        plans = client.get("/treatment-plans", params={"userId": "u1"}).json()["plans"]
        # 5. Relecture du journal créé automatiquement.
        journaux = client.get("/treatment-logs", params={"userId": "u1", "groveId": "g1"}).json()["logs"]
        # 6. La chronologie du verger agrège le tout.
        chronologie = client.get("/groves/g1/timeline").json()["events"]

    assert [p["id"] for p in plans] == [plan_id]
    plan = plans[0]
    assert plan["status"] == "active"
    assert plan["groveName"] == "Oliveraie Nord"
    assert [(s["id"], s["order"], s["completed"]) for s in plan["steps"]] == [(s0, 0, True), (s1, 1, False)]
    assert isinstance(plan["steps"][0]["completedAt"], str)

    assert len(journaux) == 1
    journal = journaux[0]
    assert (journal["planId"], journal["stepId"]) == (plan_id, s0)
    assert journal["treatmentType"] == "spray"
    assert journal["product"] == "Apply copper fungicide"
    assert journal["targetDisease"] == "Peacock Spot"
    assert journal["groveName"] == "Oliveraie Nord"

    assert sorted(e["type"] for e in chronologie) == ["plan_step", "treatment"]
