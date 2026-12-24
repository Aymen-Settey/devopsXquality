"""Fault tolerance when Firebase (Firestore, Auth) is unreachable.

Two parts, applied once at start-up:

1. ``limit_delays(client, seconds)`` (called in ``config.py``). By default the Firestore
   library retries for up to 60 s (document reads) or 300 s (queries) before giving up: in v0,
   ``GET /treatment-plans`` answered 500 after 290 s with Firestore cut
   (``docs/mesures/v0/fiabilite/tolerance-pannes.md``). The default retry and timeout of each
   Firestore RPC are capped at ``seconds``. A caller that passes its own ``retry=`` or
   ``timeout=`` (as ``/health`` does) keeps it.
2. ``register_handlers(app)`` (called in ``main.py``). An error caused by Firebase being
   unreachable becomes a 503 with a neutral message, whether the route lets it through or wraps
   it in ``HTTPException(500, detail=str(e))``, the pattern used by most routers. The original
   text (host names, internal URLs) is logged on the server only. No router is modified.

``limit_delays`` sets two attributes of the wrapped RPCs of ``google-api-core``
(``_retry``, ``_timeout``): the library offers no public setting for a client-wide default.
The versions are pinned in ``requirements.lock``; ``tests/test_firestore_tolerance.py`` checks
the effect on the installed version.
"""

from __future__ import annotations

import logging

import firebase_admin.exceptions as firebase_exceptions
from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse
from google.api_core import exceptions as google_exceptions
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("oliveguard.firestore")

UNAVAILABLE_MESSAGE = "Base de données indisponible. Réessayez plus tard."

# Errors meaning "Firebase cannot be reached in time", not "the request is wrong".
UNAVAILABLE_ERRORS: tuple[type[BaseException], ...] = (
    google_exceptions.RetryError,
    google_exceptions.ServiceUnavailable,
    google_exceptions.DeadlineExceeded,
    firebase_exceptions.UnavailableError,
    firebase_exceptions.DeadlineExceededError,
)

# Firestore RPCs used by the client library for reads, queries and writes. The two
# long-lived streams (listen, write) are left as they are.
_RPC_NAMES = (
    "get_document",
    "list_documents",
    "create_document",
    "update_document",
    "delete_document",
    "batch_get_documents",
    "batch_write",
    "begin_transaction",
    "commit",
    "rollback",
    "run_query",
    "run_aggregation_query",
    "partition_query",
    "list_collection_ids",
)


def limit_delays(client, seconds: float) -> int:
    """Cap the default retry and timeout of the Firestore RPCs; return how many were capped."""
    transport = client._firestore_api._transport
    capped = 0
    for name in _RPC_NAMES:
        wrapped = transport._wrapped_methods.get(getattr(transport, name, None))
        if wrapped is None:
            continue
        if wrapped._retry is not None:
            wrapped._retry = wrapped._retry.with_timeout(seconds)
        if not isinstance(wrapped._timeout, (int, float)) or wrapped._timeout > seconds:
            wrapped._timeout = seconds
        capped += 1
    return capped


def is_unavailable(exc: BaseException | None) -> bool:
    """True if ``exc``, or an exception it was raised from, means Firebase is unreachable."""
    seen = 0
    while exc is not None and seen < 10:
        if isinstance(exc, UNAVAILABLE_ERRORS):
            return True
        exc = exc.__cause__ or exc.__context__
        seen += 1
    return False


def _unavailable_response(request: Request, exc: BaseException) -> JSONResponse:
    logger.error("Firebase unreachable: %s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(status_code=503, content={"detail": UNAVAILABLE_MESSAGE})


async def _on_http_exception(request: Request, exc: StarletteHTTPException):
    if exc.status_code >= 500 and is_unavailable(exc):
        return _unavailable_response(request, exc)
    return await http_exception_handler(request, exc)


async def _on_unavailable(request: Request, exc: Exception):
    return _unavailable_response(request, exc)


def register_handlers(app: FastAPI) -> None:
    app.add_exception_handler(StarletteHTTPException, _on_http_exception)
    for error in UNAVAILABLE_ERRORS:
        app.add_exception_handler(error, _on_unavailable)
