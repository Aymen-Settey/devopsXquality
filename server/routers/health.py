"""Health check: GET /health.

Answers whether the API can serve requests: the process is up and Firestore answers
within a short delay. Used by the Docker healthcheck (compose.yaml) and by deployment
smoke tests.

- 200 {"status": "ok", "firestore": "ok"}
- 503 {"status": "indisponible", "firestore": "injoignable"}

The response never contains the exception text: the cause is logged on the server only.
Plain ``def`` (not ``async``): FastAPI runs it in a worker thread, so the blocking Firestore
call cannot freeze the event loop.
"""

import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from config import db

router = APIRouter(tags=["health"])
logger = logging.getLogger("oliveguard.health")

# Short delay and no retry: a health check must answer fast, even when Firestore is down.
FIRESTORE_TIMEOUT_SECONDS = 2.0


@router.get("/health")
def health():
    try:
        db.collection("_health").limit(1).get(retry=None, timeout=FIRESTORE_TIMEOUT_SECONDS)
    except Exception:
        logger.exception("Health check failed: Firestore unreachable")
        return JSONResponse(
            status_code=503,
            content={"status": "indisponible", "firestore": "injoignable"},
        )
    return {"status": "ok", "firestore": "ok"}
