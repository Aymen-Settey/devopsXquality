"""Internal errors: details in the server log, neutral message for the client (PA-15).

In v0 the routers answered ``HTTPException(500, detail=str(e))``: the client received the raw
text of the exception, including the OpenWeather API key when that service was down
(``docs/mesures/v0/fiabilite/tolerance-pannes.md``).

Always use ``raise internal_error("...") from e``: ``from e`` keeps the cause, which
``services/firestore_tolerance.py`` (PA-14) reads to answer 503 when Firebase is unreachable.
"""

from __future__ import annotations

import logging

from fastapi import HTTPException

logger = logging.getLogger("oliveguard.errors")

INTERNAL_ERROR = "Erreur interne du serveur. Réessayez plus tard."


class ClientMessageError(ValueError):
    """An error whose text is written for the user, without any internal detail."""


def public_message(exc: Exception) -> str:
    """The text a client may read: a deliberate message, or the neutral one."""
    return str(exc) if isinstance(exc, (HTTPException, ClientMessageError)) else INTERNAL_ERROR


def log_error(action: str) -> None:
    """Log the exception being handled, with its traceback. Call it from an ``except`` block."""
    logger.exception("Error %s", action)


def internal_error(action: str) -> HTTPException:
    """Log the exception being handled and return the neutral 500 to raise."""
    log_error(action)
    return HTTPException(status_code=500, detail=INTERNAL_ERROR)
