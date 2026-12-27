"""Données de démonstration (seed.py) : ce qui est écrit dans Firestore et ce qui est journalisé (PA-17).

seed.py s'exécute à l'import : il est lancé avec runpy. Firebase (initialisation, client Firestore,
recherche de l'utilisateur) est remplacé par des faux en mémoire ; .env n'est pas lu.
Aucun réseau, aucune base réelle.
"""

from __future__ import annotations

import io
import logging
import re
import runpy
import sys
import types
from collections import Counter
from pathlib import Path

import dotenv
import firebase_admin
import pytest
from firebase_admin import auth, firestore

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

import logging_config  # noqa: E402

LINE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{4} (?P<level>[A-Z]+) (?P<name>\S+) "
    r"\[req=(?P<req>[^\]]+)\] (?P<message>.*)$"
)


class _Ref:
    def __init__(self, db, path):
        self._db = db
        self.path = path
        self.id = path[-1]

    def collection(self, name):
        return _Collection(self._db, self.path + (name,))

    def set(self, data):
        self._db.writes.append((self.path[:-1], data))


class _Collection:
    def __init__(self, db, path):
        self._db = db
        self._path = path

    def document(self, doc_id):
        return _Ref(self._db, self._path + (doc_id,))

    def add(self, data):
        self._db.writes.append((self._path, data))
        return None, _Ref(self._db, self._path + (f"id{len(self._db.writes)}",))


class _FakeDb:
    def __init__(self):
        self.writes = []

    def collection(self, name):
        return _Collection(self, (name,))

    def counts(self):
        """Nombre d'écritures par collection, sans les identifiants de documents."""
        return Counter("/".join(path[::2]) for path, _ in self.writes)


@pytest.fixture
def seeded(monkeypatch):
    """Exécute seed.py contre le faux Firestore ; renvoie (faux Firestore, lignes de journal)."""
    logger = logging.getLogger(logging_config.LOGGER_NAME)
    saved = (list(logger.handlers), logger.level, logger.propagate)
    logger.handlers.clear()
    stream = io.StringIO()
    logging_config.configure("INFO", stream=stream)  # seed.py rappelle configure() : sans effet

    db = _FakeDb()
    monkeypatch.setattr(dotenv, "load_dotenv", lambda *args, **kwargs: False)
    monkeypatch.setattr(firebase_admin, "_apps", {"[DEFAULT]": object()})
    monkeypatch.setattr(firestore, "client", lambda *args, **kwargs: db)
    monkeypatch.setattr(
        auth, "get_user_by_email", lambda email: types.SimpleNamespace(uid="uid-demo", email=email)
    )
    monkeypatch.setattr(sys, "path", list(sys.path))  # seed.py ajoute son dossier

    runpy.run_path(str(SERVER_DIR / "seed.py"), run_name="seed")
    yield db, [LINE.match(line) for line in stream.getvalue().splitlines()]

    logger.handlers[:] = saved[0]
    logger.setLevel(saved[1])
    logger.propagate = saved[2]


def test_seed_writes_demo_data_for_the_demo_user(seeded):
    db, _ = seeded

    assert db.counts() == {
        "groves": 3,
        "analysis_history": 15,
        "groves/vi_timeseries": 90,  # 30 jours × 3 vergers
        "alerts": 7,
        "treatment_plans": 3,
        "treatment_plans/steps": 12,
        "treatment_logs": 8,
        "uav_inspections": 2,
    }
    top_level = [data for path, data in db.writes if len(path) == 1]
    assert {data["userId"] for data in top_level} == {"uid-demo"}


def test_seed_logs_in_the_common_format(seeded):
    _, lines = seeded

    assert lines and all(line is not None for line in lines)
    assert {(line["level"], line["name"], line["req"]) for line in lines} == {("INFO", "oliveguard.seed", "-")}
    assert lines[0]["message"] == "Seeding data for user: aymen@gmail.tn (uid: uid-demo)"
    assert lines[-1]["message"] == "UAV inspections: 2"
