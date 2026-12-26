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
