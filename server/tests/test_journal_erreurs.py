"""Erreurs non bloquantes : écrites dans le journal (PA-17).

Application complète chargée par charger_application (test_integration.py), authentification
désactivée. Chaque test provoque une panne qui ne doit pas interrompre la requête, puis vérifie
que la ligne de journal existe, avec la trace de l'exception.
"""

import logging
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_integration import charger_application  # noqa: E402


@pytest.fixture
def application(monkeypatch):
    monkeypatch.setenv("API_ENFORCE_OPERATOR_ROLE", "false")
    with charger_application(monkeypatch, api_require_auth="false") as resultat:
        yield resultat


def _panne(*args, **kwargs):
    raise RuntimeError("panne provoquée")


def _collection_en_panne(db, monkeypatch, nom):
    """La collection « nom » du faux Firestore lève une exception ; les autres répondent."""
    collection = db.collection
    monkeypatch.setattr(db, "collection", lambda n: _panne() if n == nom else collection(n))


def _ligne(caplog, logger, message):
    """L'enregistrement du journal « logger » qui contient « message », avec sa trace."""
    lignes = [r for r in caplog.records if r.name == logger and message in r.getMessage()]
    assert len(lignes) == 1, caplog.text
    assert lignes[0].exc_info and "panne provoquée" in str(lignes[0].exc_info[1])
    return lignes[0]


def test_lecture_des_roles_en_panne_journalisee(application, monkeypatch, caplog):
    _, db = application
    auth = sys.modules["auth"]
    _collection_en_panne(db, monkeypatch, "users")

    with caplog.at_level(logging.WARNING, logger="oliveguard.auth"):
        roles = auth.get_user_roles("u1", token_claims={"role": "operator"})

    assert roles == {"operator"}  # les rôles du jeton restent utilisés
    assert _ligne(caplog, "oliveguard.auth", "Role lookup failed").levelno == logging.WARNING


def test_journal_d_audit_en_panne_journalise(application, monkeypatch, caplog):
    _, db = application
    auth = sys.modules["auth"]
    _collection_en_panne(db, monkeypatch, "operation_logs")

    with caplog.at_level(logging.ERROR, logger="oliveguard.auth"):
        auth.audit_operation("alerts-check", "u1", "success")

    assert _ligne(caplog, "oliveguard.auth", "Audit log write failed (alerts-check)").levelno == logging.ERROR


def test_inspection_automatique_en_panne_journalisee(application, monkeypatch, caplog):
    app, db = application
    alerts = sys.modules["routers.alerts"]
    db.docs[("groves", "g1")] = {"userId": "u1", "name": "Oliveraie Nord", "geometry": {"type": "Polygon"}}
    monkeypatch.setattr(alerts, "compute_parcel_health", lambda timeseries: {
        "healthStatus": "anomaly", "lastNdvi": 0.3, "baselineNdvi": 0.6, "deviation": 2.5,
        "message": "Chute du NDVI",
    })
    monkeypatch.setattr(alerts, "send_push_if_allowed", lambda *args: None)
    monkeypatch.setattr(alerts, "generate_flight_plan", _panne)
    _collection_en_panne(db, monkeypatch, "uav_inspections")

    with caplog.at_level(logging.WARNING, logger="oliveguard.alerts"), TestClient(app) as client:
        reponse = client.post("/alerts/check", data={"userId": "u1"})

    assert reponse.status_code == 200  # l'alerte est créée malgré les deux pannes
    assert [chemin for chemin, _ in db.adds if chemin == ("alerts",)] == [("alerts",)]
    _ligne(caplog, "oliveguard.alerts", "Auto flight plan failed for grove g1")
    _ligne(caplog, "oliveguard.alerts", "Auto inspection creation failed for grove g1")
