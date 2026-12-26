"""Fault tolerance of the satellite routes when Sentinel Hub is down (routers/satellite.py).

They run without Firebase or Sentinel Hub: fake ``config``, ``auth`` and ``utils`` modules
replace the real ones, and ``get_ndvi_timeseries`` / ``get_ndvi_map`` raise
SentinelHubUnavailable as during an outage.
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

import satellite  # noqa: E402  (real module: only sentinelhub and shapely, no credentials)

SECRET = "client_secret=SECRET-should-not-leak"
GROVE_ID = "grove-1"
CACHED = [
    {"date": "2026-12-02", "ndvi": {"mean": 0.61}},
    {"date": "2026-12-01", "ndvi": {"mean": 0.60}},
    {"date": "2026-11-01", "ndvi": {"mean": 0.55}},  # outside the requested range
]


class _Doc:
    def __init__(self, data):
        self._data = data

    def to_dict(self):
        return dict(self._data)


class _TimeseriesCollection:
    def __init__(self, entries):
        self._entries = entries
        self._filters = []
        self.written = []

    def where(self, *, filter):
        self._filters.append((filter.op_string, filter.value))
        return self

    def stream(self):
        def keep(entry):
            for op, value in self._filters:
                if op == ">=" and not entry["date"] >= value:
                    return False
                if op == "<=" and not entry["date"] <= value:
                    return False
            return True

        return [_Doc(e) for e in self._entries if keep(e)]

    def document(self, name):
        written = self.written

        class _Ref:
            def set(self, data, merge=False):
                written.append((name, data))

        return _Ref()


class _FakeDb:
    def __init__(self, cached):
        self.timeseries = _TimeseriesCollection(cached)

    def collection(self, _name):
        db = self

        class _Groves:
            def document(self, _grove_id):
                class _Grove:
                    def collection(self, _sub):
                        return db.timeseries

                    def update(self, _data):
                        pass

                return _Grove()

        return _Groves()


def _down(*_args, **_kwargs):
    raise satellite.SentinelHubUnavailable("ConnectionError")


@pytest.fixture
def make_client(monkeypatch):
    def _make(cached):
        db = _FakeDb(cached)
        monkeypatch.setitem(sys.modules, "config", types.SimpleNamespace(
            db=db, RATE_LIMIT_SYNC_PER_WINDOW=10, RATE_LIMIT_READ_PER_WINDOW=60,
        ))
        monkeypatch.setitem(sys.modules, "auth", types.SimpleNamespace(
            enforce_rate_limit=lambda *a, **k: None,
            require_operator_role=lambda *a, **k: None,
            get_grove_and_authorize=lambda request, grove_id: (None, {"geometry": {"type": "Polygon"}}, "user-1"),
            audit_operation=lambda *a, **k: None,
        ))
        monkeypatch.setitem(sys.modules, "utils", types.SimpleNamespace(normalize_geometry=lambda g: g))
        monkeypatch.setattr(satellite, "get_ndvi_timeseries", _down)
        monkeypatch.setattr(satellite, "get_ndvi_map", _down)
        monkeypatch.delitem(sys.modules, "routers.satellite", raising=False)
        module = importlib.import_module("routers.satellite")

        app = FastAPI()
        app.include_router(module.router)
        return TestClient(app), db

    yield _make
    sys.modules.pop("routers.satellite", None)


def test_timeseries_serves_cache_in_degraded_mode(make_client):
    client, db = make_client(CACHED)
    response = client.get(f"/groves/{GROVE_ID}/ndvi-timeseries",
                          params={"start_date": "2026-12-01", "end_date": "2026-12-31"})

    assert response.status_code == 200
    body = response.json()
    assert body["degraded"] is True and body["source"] == "cache"
    assert [e["date"] for e in body["timeseries"]] == ["2026-12-01", "2026-12-02"]
    assert db.timeseries.written == []  # nothing rewritten from the cache


def test_timeseries_503_when_no_cache(make_client):
    client, _ = make_client([])
    response = client.get(f"/groves/{GROVE_ID}/ndvi-timeseries",
                          params={"start_date": "2026-12-01", "end_date": "2026-12-31"})

    assert response.status_code == 503
    assert response.json() == {"detail": "Service satellite indisponible. Réessayez plus tard."}


@pytest.mark.parametrize("method, path", [
    ("get", f"/groves/{GROVE_ID}/ndvi-map?date=2026-12-01"),
    ("post", f"/groves/{GROVE_ID}/sync-satellite"),
])
def test_map_and_sync_503_without_500(make_client, method, path):
    client, _ = make_client(CACHED)
    response = getattr(client, method)(path)

    assert response.status_code == 503
    assert SECRET not in response.text


def test_fetch_hides_the_original_error_text():
    class _Request:
        def get_data(self):
            raise RuntimeError(SECRET)

    with pytest.raises(satellite.SentinelHubUnavailable) as caught:
        satellite._fetch(_Request())
    assert str(caught.value) == "RuntimeError"
    assert SECRET not in str(caught.value)


def test_config_uses_short_timeouts():
    config = satellite.get_config()
    assert config.max_download_attempts == satellite.SENTINEL_HUB_MAX_ATTEMPTS == 2
    assert config.download_timeout_seconds == satellite.SENTINEL_HUB_TIMEOUT_SECONDS == 20.0
