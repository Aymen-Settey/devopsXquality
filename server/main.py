"""OliveGuard API — FastAPI application bootstrap.

All endpoints are defined in ``routers/`` sub-modules.
Shared configuration lives in ``config.py``; helpers in ``utils.py``,
``auth.py``, and the ``services/`` and ``ml/`` packages.
"""

from config import app

from routers import analysis, weather, satellite, alerts, operations, users, treatments, uav, bench, health

app.include_router(health.router)
app.include_router(analysis.router)
app.include_router(weather.router)
app.include_router(satellite.router)
app.include_router(alerts.router)
app.include_router(operations.router)
app.include_router(users.router)
app.include_router(treatments.router)
app.include_router(uav.router)
app.include_router(bench.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
