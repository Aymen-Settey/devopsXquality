"""OpenWeather client with fault tolerance (reliability action plan, L).

In v0 each route built its own URL with the API key inside, and returned ``str(e)`` on
error: when OpenWeather was down, the error 500 showed the key to the user
(docs/mesures/v0/fiabilite/tolerance-pannes.md). Here:

- the key is sent as a query parameter and never appears in an error message;
- any failure (network, timeout, HTTP error, unexpected answer) becomes
  ``WeatherUnavailable``, which only keeps the type of the original error;
- the delay is short, so an outage answers fast.
"""

import os

import requests

from config import OPENWEATHER_API_KEY

OPENWEATHER_BASE_URL = "https://api.openweathermap.org/data/2.5"
OPENWEATHER_TIMEOUT_SECONDS = float(os.getenv("OPENWEATHER_TIMEOUT_SECONDS", "5"))


class WeatherUnavailable(Exception):
    """OpenWeather could not answer. The message is the error type only, never its text."""


def fetch(endpoint: str, lat: float, lon: float, **extra_params) -> dict:
    """GET ``{base}/{endpoint}`` for a location (metric units) and return the JSON body."""
    if not OPENWEATHER_API_KEY:
        raise WeatherUnavailable("MissingApiKey")
    params = {"lat": lat, "lon": lon, "appid": OPENWEATHER_API_KEY, "units": "metric", **extra_params}
    try:
        response = requests.get(f"{OPENWEATHER_BASE_URL}/{endpoint}", params=params,
                                timeout=OPENWEATHER_TIMEOUT_SECONDS)
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as exc:
        raise WeatherUnavailable(type(exc).__name__) from exc
