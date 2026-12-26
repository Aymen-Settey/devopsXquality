"""Tests of GET /health (routers/health.py).

They run without Firebase: a fake ``config`` module replaces the real one, which needs a
service account key at import time. The fake Firestore client either answers or raises.
"""

from __future__ import annotations

import importlib
import sys
import types
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))


class _FakeQuery:
    def __init__(self, error: Exception | None):
        self._error = error
        self.calls: list[dict] = []

    def limit(self, _count):
        return self

    def get(self, **kwargs):
        self.calls.append(kwargs)
        if self._error is not None:
            raise self._error
        return []


class _FakeDb:
    def __init__(self, error: Exception | None = None):
        self.query = _FakeQuery(error)

    def collection(self, _name):
        return self.query


def _client(monkeypatch, db: _FakeDb) -> TestClient:
    monkeypatch.setitem(sys.modules, "config", types.SimpleNamespace(db=db))
    monkeypatch.delitem(sys.modules, "routers.health", raising=False)
    health = importlib.import_module("routers.health")

    app = FastAPI()
    app.include_router(health.router)
    return TestClient(app)


def test_health_ok_when_firestore_answers(monkeypatch):
    db = _FakeDb()
    response = _client(monkeypatch, db).get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "firestore": "ok"}
    # Short delay, no retry: the check must answer fast.
    assert db.query.calls == [{"retry": None, "timeout": 2.0}]


def test_health_503_without_exception_text_when_firestore_fails(monkeypatch):
    secret = "api_key=SECRET-should-not-leak"
    db = _FakeDb(error=RuntimeError(secret))
    response = _client(monkeypatch, db).get("/health")

    assert response.status_code == 503
    assert response.json() == {"status": "indisponible", "firestore": "injoignable"}
    assert secret not in response.text


@pytest.fixture(autouse=True)
def _restore_health_module():
    yield
    sys.modules.pop("routers.health", None)
