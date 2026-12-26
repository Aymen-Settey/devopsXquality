"""OliveGuard API — FastAPI application bootstrap.

All endpoints are defined in ``routers/`` sub-modules.
Shared configuration lives in ``config.py``; helpers in ``utils.py``,
``auth.py``, and the ``services/`` and ``ml/`` packages.
"""

from fastapi import Depends

from auth import require_authentication, require_document_owner, require_own_form
from config import app
from services import firestore_tolerance

from routers import analysis, weather, satellite, alerts, operations, users, treatments, uav, bench, health

# Firebase unreachable: neutral 503 instead of a raw 500 (services/firestore_tolerance.py).
firestore_tolerance.register_handlers(app)

# Seule route publique : Docker et le déploiement l'appellent sans compte.
app.include_router(health.router)

# Toutes les autres routes exigent un jeton Firebase valide (API_REQUIRE_AUTH, true par défaut).
# Un formulaire envoyé avec le userId de quelqu'un d'autre est refusé.
PROTECTED = [Depends(require_authentication), Depends(require_own_form)]
app.include_router(analysis.router, dependencies=PROTECTED)
app.include_router(weather.router, dependencies=PROTECTED)
app.include_router(satellite.router, dependencies=PROTECTED)
app.include_router(alerts.router, dependencies=PROTECTED)
app.include_router(operations.router, dependencies=PROTECTED)
app.include_router(users.router, dependencies=PROTECTED)
# Plans de traitement et parcelles : seulement ceux de l'utilisateur connecté.
app.include_router(treatments.router, dependencies=[*PROTECTED, Depends(require_document_owner)])
app.include_router(uav.router, dependencies=PROTECTED)
app.include_router(bench.router, dependencies=PROTECTED)

if __name__ == "__main__":
    import uvicorn
    # L'image Docker lance ce fichier : dans un conteneur, l'API doit écouter sur toutes les interfaces
    # pour que Docker puisse publier le port 8000. Exception justifiée à python:S8392 (PA-28).
    uvicorn.run(app, host="0.0.0.0", port=8000)  # NOSONAR
