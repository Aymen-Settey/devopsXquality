"""Fault tolerance when Firebase is unreachable (services/firestore_tolerance.py).

The delay tests use the real Firestore client, pointed at an address where nothing listens
(``localhost:1``): the connection is refused, as during an outage. They need no Firebase
project and no credentials.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from google.api_core import exceptions as google_exceptions

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

from services import firestore_tolerance  # noqa: E402

INTERNAL_TEXT = "Timeout of 300.0s exceeded, last exception: 503 failed to connect to firestore.googleapis.com"


@pytest.fixture
def unreachable_client(monkeypatch):
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "localhost:1")
    from google.cloud import firestore

    return firestore.Client(project="demo-test")


def test_default_delays_are_capped(unreachable_client):
    transport = unreachable_client._firestore_api._transport
    run_query = transport._wrapped_methods[transport.run_query]
    assert run_query._timeout == 300.0  # library default, before the cap

    capped = firestore_tolerance.limit_delays(unreachable_client, 2.0)

    assert capped == len(firestore_tolerance._RPC_NAMES)
    for name in firestore_tolerance._RPC_NAMES:
        wrapped = transport._wrapped_methods[getattr(transport, name)]
        assert wrapped._timeout <= 2.0
        if wrapped._retry is not None:
            assert wrapped._retry.timeout <= 2.0


def test_query_fails_fast_when_firestore_is_unreachable(unreachable_client):
    firestore_tolerance.limit_delays(unreachable_client, 1.0)

    start = time.monotonic()
    with pytest.raises(Exception) as raised:
        unreachable_client.collection("treatment_plans").where("userId", "==", "u1").get()
    elapsed = time.monotonic() - start

    assert elapsed < 5.0
    assert firestore_tolerance.is_unavailable(raised.value)


def _app():
    app = FastAPI()
    firestore_tolerance.register_handlers(app)

    @app.get("/wrapped")
    def wrapped():
        # Pattern of most routers: the Firestore error is wrapped in a 500 with its text.
        try:
            raise google_exceptions.RetryError(INTERNAL_TEXT, cause=None)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/raw")
    def raw():
        raise google_exceptions.ServiceUnavailable(INTERNAL_TEXT)

    @app.get("/other-500")
    def other_500():
        try:
            raise ValueError("bad value")
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/not-found")
    def not_found():
        raise HTTPException(status_code=404, detail="Grove not found")

    return TestClient(app)


@pytest.mark.parametrize("path", ["/wrapped", "/raw"])
def test_unreachable_firebase_gives_neutral_503(path):
    response = _app().get(path)

    assert response.status_code == 503
    assert response.json() == {"detail": firestore_tolerance.UNAVAILABLE_MESSAGE}
    assert "googleapis" not in response.text


def test_other_errors_are_unchanged():
    client = _app()

    assert client.get("/other-500").status_code == 500
    assert client.get("/not-found").json() == {"detail": "Grove not found"}
