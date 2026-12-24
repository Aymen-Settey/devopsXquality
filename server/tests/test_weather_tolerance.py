"""Fault tolerance of the weather routes when OpenWeather is down (routers/weather.py).

They run without Firebase or OpenWeather: fake ``config``, ``auth``, ``utils`` and
``services.notifications`` modules replace the real ones, and ``requests.get`` fails as
during an outage, with the API key in its message as the real requests error does.
"""

from __future__ import annotations

import importlib
import sys
import types
from pathlib import Path

import pytest
import requests
from fastapi import FastAPI
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

API_KEY = "SECRET-OPENWEATHER-KEY"
GROVE = {"userId": "user-1", "name": "Test grove",
         "geometry": {"coordinates": [[[10.0, 34.0], [10.1, 34.0], [10.1, 34.1], [10.0, 34.0]]]}}


def _refused(url, params=None, timeout=None):
    # The real ConnectionError message contains the full URL, API key included.
    raise requests.ConnectionError(f"Max retries exceeded with url: {url}?appid={params['appid']}")


@pytest.fixture
def load(monkeypatch):
    def _load(api_key=API_KEY):
        monkeypatch.setitem(sys.modules, "config", types.SimpleNamespace(
            OPENWEATHER_API_KEY=api_key, RATE_LIMIT_ALERTS_PER_WINDOW=5, API_REQUIRE_AUTH=False,
        ))
        monkeypatch.setitem(sys.modules, "auth", types.SimpleNamespace(
            enforce_rate_limit=lambda *a, **k: None,
            resolve_request_user_id=lambda request, claimed_user_id=None, required=False: claimed_user_id,
            require_operator_role=lambda *a, **k: None,
            get_grove_and_authorize=lambda request, grove_id: (None, GROVE, "user-1"),
        ))
        monkeypatch.setitem(sys.modules, "utils", types.SimpleNamespace(normalize_geometry=lambda g: g))
        monkeypatch.setitem(sys.modules, "services.notifications", types.SimpleNamespace(
            check_weather_alerts=lambda *a, **k: None,
        ))
        for name in ("services.openweather", "routers.weather"):
            monkeypatch.delitem(sys.modules, name, raising=False)
        openweather = importlib.import_module("services.openweather")
        weather = importlib.import_module("routers.weather")
        app = FastAPI()
        app.include_router(weather.router)
        return openweather, TestClient(app)

    yield _load
    for name in ("services.openweather", "routers.weather"):
        sys.modules.pop(name, None)


def test_fetch_hides_the_api_key(load, monkeypatch):
    openweather, _ = load()
    monkeypatch.setattr(openweather.requests, "get", _refused)

    with pytest.raises(openweather.WeatherUnavailable) as caught:
        openweather.fetch("weather", 34.0, 10.0)
    assert str(caught.value) == "ConnectionError"
    assert API_KEY not in str(caught.value)


def test_fetch_uses_a_short_timeout_and_params(load, monkeypatch):
    openweather, _ = load()
    seen = {}

    class _Answer:
        def raise_for_status(self):
            pass

        def json(self):
            return {"ok": True}

    def _get(url, params=None, timeout=None):
        seen.update(url=url, params=params, timeout=timeout)
        return _Answer()

    monkeypatch.setattr(openweather.requests, "get", _get)
    assert openweather.fetch("weather", 34.0, 10.0) == {"ok": True}
    assert API_KEY not in seen["url"]  # key sent as a parameter, not inside the URL
    assert seen["params"]["appid"] == API_KEY
    assert seen["timeout"] == 5.0


@pytest.mark.parametrize("call", [
    lambda c: c.get("/weather", params={"lat": 34.0, "lon": 10.0}),
    lambda c: c.post("/weather/check-alerts", data={"userId": "user-1", "groveId": "grove-1"}),
])
def test_routes_answer_503_without_the_key(load, monkeypatch, call):
    openweather, client = load()
    monkeypatch.setattr(openweather.requests, "get", _refused)

    response = call(client)
    assert response.status_code == 503
    assert response.json() == {"detail": "Service météo indisponible. Réessayez plus tard."}
    assert API_KEY not in response.text


def test_missing_key_is_an_outage_not_a_500(load):
    _, client = load(api_key="")
    response = client.get("/weather", params={"lat": 34.0, "lon": 10.0})
    assert response.status_code == 503


def test_unexpected_answer_is_an_outage_not_a_500(load, monkeypatch):
    openweather, client = load()

    class _Answer:
        def raise_for_status(self):
            pass

        def json(self):
            return {"cod": 429, "message": "rate limited"}  # no "main" field

    monkeypatch.setattr(openweather.requests, "get", lambda *a, **k: _Answer())
    response = client.get("/weather", params={"lat": 34.0, "lon": 10.0})
    assert response.status_code == 503
