"""Tests de sécurité : l'API exige un jeton Firebase par défaut.

Application complète (main.py), comme dans test_integration.py. Seule la vérification du jeton par
Firebase est remplacée : « jeton-u1 » désigne l'utilisateur u1, tout autre jeton est refusé.
"""

import re
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from firebase_admin import auth as firebase_auth

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_integration import charger_application  # noqa: E402

JETON_U1 = {"Authorization": "Bearer jeton-u1"}
RUN_DUE = "/jobs/operations/schedules/run-due"
METHODES = {"get", "post", "put", "delete", "patch"}


def _verifier_jeton(jeton):
    if jeton != "jeton-u1":
        raise ValueError("jeton invalide")
    return {"uid": "u1"}


@pytest.fixture
def application(monkeypatch):
    """Variable API_REQUIRE_AUTH absente : on teste la valeur par défaut du code."""
    monkeypatch.setattr(firebase_auth, "verify_id_token", _verifier_jeton)
    with charger_application(monkeypatch, api_require_auth=None) as resultat:
        yield resultat


def test_toutes_les_routes_sauf_health_refusent_une_requete_sans_jeton(application):
    app, _ = application
    ouvertes = []

    with TestClient(app) as client:
        chemins = client.get("/openapi.json").json()["paths"]
        for chemin, operations in chemins.items():
            for methode in METHODES & operations.keys():
                # Un nombre convient à tous les paramètres de chemin (texte ou entier).
                adresse = re.sub(r"\{[^}]+\}", "1", chemin)
                if client.request(methode.upper(), adresse).status_code != 401:
                    ouvertes.append((methode, chemin))

    assert ouvertes == [("get", "/health")]


def test_jeton_invalide_refuse(application):
    app, _ = application
    with TestClient(app) as client:
        reponse = client.get("/treatment-plans", params={"userId": "u1"},
                             headers={"Authorization": "Bearer faux"})
    assert reponse.status_code == 401


def test_jeton_valide_accepte_pour_ses_propres_donnees(application):
    app, _ = application
    with TestClient(app) as client:
        reponse = client.get("/treatment-plans", params={"userId": "u1"}, headers=JETON_U1)
    assert reponse.status_code == 200
    assert reponse.json() == {"plans": []}


def test_jeton_valide_refuse_pour_les_donnees_d_un_autre(application):
    app, _ = application
    with TestClient(app) as client:
        reponse = client.get("/treatment-plans", params={"userId": "u2"}, headers=JETON_U1)
    assert reponse.status_code == 403


@pytest.mark.parametrize("secret_exige, secret_envoye, attendu", [
    (True, "mauvais", 403),   # la route vérifie elle-même le secret du planificateur
    (False, "peu-importe", 401),  # secret non configuré : le jeton reste obligatoire
])
def test_planificateur_sans_jeton(application, monkeypatch, secret_exige, secret_envoye, attendu):
    app, _ = application
    module_auth = sys.modules["auth"]
    monkeypatch.setattr(module_auth, "API_SCHEDULE_RUN_DUE_REQUIRE_SECRET", secret_exige)
    monkeypatch.setattr(module_auth, "API_SCHEDULE_RUN_DUE_SECRET", "bon-secret")

    with TestClient(app) as client:
        reponse = client.post(RUN_DUE, json={"userId": "u1", "trigger": "scheduler"},
                              headers={"x-operation-scheduler-secret": secret_envoye})
    assert reponse.status_code == attendu


def test_en_tete_du_planificateur_ne_contourne_pas_les_autres_controles(application, monkeypatch):
    """L'en-tête seul, sans trigger « scheduler », ne donne pas accès : la route exige le jeton."""
    app, _ = application
    monkeypatch.setattr(sys.modules["auth"], "API_SCHEDULE_RUN_DUE_REQUIRE_SECRET", True)
    with TestClient(app) as client:
        reponse = client.post(RUN_DUE, json={"userId": "u1", "trigger": "manual"},
                              headers={"x-operation-scheduler-secret": "x"})
    assert reponse.status_code == 401


# --- Données d'un autre utilisateur -----------------------------------------------------------

def _formulaires_avec_user_id(schema):
    """(méthode, chemin) des routes dont le formulaire a un champ userId, lues dans le schéma de l'API."""
    routes = []
    for chemin, operations in schema["paths"].items():
        for methode in METHODES & operations.keys():
            contenus = operations[methode].get("requestBody", {}).get("content", {})
            for type_contenu, contenu in contenus.items():
                nom = contenu["schema"].get("$ref", "").rsplit("/", 1)[-1]
                champs = schema["components"]["schemas"].get(nom, {}).get("properties", {})
                if "form" in type_contenu and "userId" in champs:
                    routes.append((methode, chemin))
    return routes


def test_tous_les_formulaires_refusent_le_user_id_d_un_autre(application):
    app, db = application
    with TestClient(app) as client:
        routes = _formulaires_avec_user_id(client.get("/openapi.json").json())
        reponses = {
            (methode, chemin): client.request(
                methode.upper(), re.sub(r"\{[^}]+\}", "1", chemin), data={"userId": "u2"}, headers=JETON_U1).status_code
            for methode, chemin in routes
        }
    # Les 4 routes signalées à la relecture de la PR #74 en font partie.
    assert {("post", "/analyze"), ("post", "/treatment-logs"), ("post", "/treatment-plans/ai-generate"),
            ("post", "/treatment-plans/confirm")} <= set(routes)
    assert set(reponses.values()) == {403}, reponses
    assert db.adds == []


def test_formulaire_accepte_pour_soi_meme(application):
    app, db = application
    with TestClient(app) as client:
        reponse = client.post("/treatment-logs", headers=JETON_U1, files={"photo": ("", b"")}, data={
            "userId": "u1", "groveId": "g1", "date": "2026-12-26", "treatmentType": "spray"})
    assert reponse.status_code == 200, reponse.text
    assert db.adds[0][1]["userId"] == "u1"


ROUTES_D_UN_DOCUMENT = [
    ("PUT", "/treatment-plans/p1/steps/s0"),
    ("POST", "/treatment-plans/p1/steps/s0/upload-photo"),
    ("DELETE", "/treatment-plans/p1/steps/s0"),
    ("DELETE", "/treatment-plans/p1"),
    ("PUT", "/treatment-plans/p1/complete"),
    ("PUT", "/treatment-plans/p1/archive"),
    ("PUT", "/treatment-plans/p1/unarchive"),
    ("GET", "/groves/g1/timeline"),
]


def _documents(proprietaire):
    return {
        ("groves", "g1"): {"userId": proprietaire, "name": "Nord"},
        ("treatment_plans", "p1"): {"userId": proprietaire, "groveId": "g1", "status": "active"},
        ("treatment_plans", "p1", "steps", "s0"): {"order": 0, "title": "Taille", "completed": True},
    }


@pytest.mark.parametrize("methode, adresse", ROUTES_D_UN_DOCUMENT)
def test_plan_ou_parcelle_d_un_autre_refuse(application, methode, adresse):
    app, db = application
    db.docs.update(_documents("u2"))
    with TestClient(app) as client:
        reponse = client.request(methode, adresse, headers=JETON_U1)
    assert reponse.status_code == 403
    assert (db.updates, db.deletes, db.adds) == ([], [], [])


def test_son_propre_plan_reste_modifiable(application):
    app, db = application
    db.docs.update(_documents("u1"))
    with TestClient(app) as client:
        assert client.get("/groves/g1/timeline", headers=JETON_U1).status_code == 200
        assert client.put("/treatment-plans/p1/complete", headers=JETON_U1).json() == {"success": True, "status": "completed"}
        assert client.delete("/treatment-plans/inconnu", headers=JETON_U1).status_code == 404


def test_routes_d_un_document_toutes_testees(application):
    """Une nouvelle route de traitement avec {plan_id} ou {grove_id} doit être ajoutée à la liste ci-dessus."""
    app, _ = application
    with TestClient(app) as client:
        chemins = client.get("/openapi.json").json()["paths"]
    attendues = {(m.upper(), c) for c, ops in chemins.items() for m in METHODES & ops.keys()
                 if "{plan_id}" in c or c.endswith("/timeline")}
    modele = {(m, a.replace("p1", "{plan_id}").replace("s0", "{step_id}").replace("g1", "{grove_id}"))
              for m, a in ROUTES_D_UN_DOCUMENT}
    assert modele == attendues


FORMULAIRES_AVEC_PARCELLE = [
    ("/analyze", {"userId": "u1"}),
    ("/smart-recommendation", {"diseaseName": "Peacock Spot"}),
    ("/treatment-plans/ai-generate", {"userId": "u1", "diseaseName": "Peacock Spot"}),
    ("/treatment-plans/confirm", {"userId": "u1", "diseaseName": "Peacock Spot", "steps_json": "[]"}),
    ("/treatment-logs", {"userId": "u1", "date": "2026-12-26", "treatmentType": "spray"}),
    ("/weather/check-alerts", {"userId": "u1"}),
]


@pytest.mark.parametrize("adresse, champs", FORMULAIRES_AVEC_PARCELLE)
def test_formulaire_sur_la_parcelle_d_un_autre_refuse(application, adresse, champs):
    app, db = application
    db.docs.update(_documents("u2"))
    with TestClient(app) as client:
        reponse = client.post(adresse, headers=JETON_U1, data={**champs, "groveId": "g1"})
    assert reponse.status_code == 403
    assert db.adds == []


def test_plan_lie_a_l_analyse_d_un_autre_refuse(application):
    app, db = application
    db.docs.update({**_documents("u1"), ("analysis_history", "a2"): {"userId": "u2"}})
    champs = {"userId": "u1", "groveId": "g1", "diseaseName": "Peacock Spot", "steps_json": "[]"}
    with TestClient(app) as client:
        refuse = client.post("/treatment-plans/confirm", headers=JETON_U1, data={**champs, "analysisId": "a2"})
        accepte = client.post("/treatment-plans/confirm", headers=JETON_U1, data=champs)
    assert refuse.status_code == 403
    assert accepte.status_code == 200, accepte.text
    assert accepte.json()["groveName"] == "Nord"
