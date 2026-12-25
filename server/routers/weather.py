"""Weather API and weather alert endpoints."""

import logging

from fastapi import APIRouter, HTTPException, Form, Request

from utils import normalize_geometry
from auth import (
    enforce_rate_limit, resolve_request_user_id,
    require_operator_role, get_grove_and_authorize,
)
from config import RATE_LIMIT_ALERTS_PER_WINDOW
from services.notifications import check_weather_alerts
from services import openweather
from services.openweather import WeatherUnavailable

router = APIRouter()
logger = logging.getLogger("oliveguard.weather")

# Neutral message for the client when OpenWeather is down (the cause is logged server-side).
WEATHER_UNAVAILABLE = "Service météo indisponible. Réessayez plus tard."

# An answer without the expected fields is treated like an outage, not as a server bug.
_MALFORMED_ANSWER = (KeyError, IndexError, TypeError)


def _weather_unavailable(route: str, exc: Exception) -> HTTPException:
    cause = str(exc) if isinstance(exc, WeatherUnavailable) else f"malformed answer: {type(exc).__name__}"
    logger.warning("OpenWeather unavailable on %s (%s)", route, cause)
    return HTTPException(status_code=503, detail=WEATHER_UNAVAILABLE)


# Plain def (not async): the OpenWeather calls are blocking (requests); FastAPI runs the route
# in a worker thread instead of freezing the whole API (Sonar python:S7499 in v0).
@router.get("/weather")
def get_weather(lat: float, lon: float):
    """Fetch current weather + 5-day forecast for a location."""
    try:
        current = openweather.fetch("weather", lat, lon)
        forecast = openweather.fetch("forecast", lat, lon, cnt=40)

        daily = {}
        for item in forecast.get("list", []):
            date = item["dt_txt"][:10]
            if date not in daily:
                daily[date] = {
                    "date": date,
                    "tempMin": item["main"]["temp_min"],
                    "tempMax": item["main"]["temp_max"],
                    "humidity": item["main"]["humidity"],
                    "description": item["weather"][0]["description"],
                    "icon": item["weather"][0]["icon"],
                    "rain": 0,
                }
            else:
                daily[date]["tempMin"] = min(daily[date]["tempMin"], item["main"]["temp_min"])
                daily[date]["tempMax"] = max(daily[date]["tempMax"], item["main"]["temp_max"])
            daily[date]["rain"] += item.get("rain", {}).get("3h", 0)

        return {
            "current": {
                "temp": current["main"]["temp"],
                "feelsLike": current["main"]["feels_like"],
                "humidity": current["main"]["humidity"],
                "windSpeed": current["wind"]["speed"],
                "description": current["weather"][0]["description"],
                "icon": current["weather"][0]["icon"],
            },
            "forecast": list(daily.values())[:5],
        }
    except (WeatherUnavailable, *_MALFORMED_ANSWER) as exc:
        raise _weather_unavailable("weather", exc) from exc
    except Exception as e:
        print(f"Weather API error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/weather/check-alerts")
def check_weather_alerts_endpoint(request: Request, userId: str = Form(...), groveId: str = Form(...)):
    """Check weather at a grove and create alerts for extreme conditions."""
    try:
        from config import API_REQUIRE_AUTH
        effective_user_id = resolve_request_user_id(request, claimed_user_id=userId, required=API_REQUIRE_AUTH)
        require_operator_role(request, effective_user_id)
        enforce_rate_limit("weather-check", f"{effective_user_id}:{groveId}", RATE_LIMIT_ALERTS_PER_WINDOW)

        _, grove, _ = get_grove_and_authorize(request, groveId)
        if grove.get("userId") and grove.get("userId") != effective_user_id:
            raise HTTPException(status_code=403, detail="Grove does not belong to userId.")

        grove_name = grove.get("name", "Unknown")
        geom = normalize_geometry(grove.get("geometry", {}))
        ring = geom.get("coordinates", [[]])[0]
        if not ring or len(ring) < 3:
            raise HTTPException(status_code=400, detail="Grove has no coordinates")
        lat = sum(c[1] for c in ring) / len(ring)
        lon = sum(c[0] for c in ring) / len(ring)

        try:
            weather = openweather.fetch("weather", lat, lon)
            temp, humidity = weather["main"]["temp"], weather["main"]["humidity"]
        except (WeatherUnavailable, *_MALFORMED_ANSWER) as exc:
            raise _weather_unavailable("weather/check-alerts", exc) from exc
        check_weather_alerts(effective_user_id, groveId, grove_name, weather)
        return {"checked": True, "temp": temp, "humidity": humidity}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Weather alert check error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
