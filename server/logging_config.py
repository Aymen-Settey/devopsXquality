"""Journalisation commune de l'API (PA-17 : ``print()`` remplacés par ``logging``).

Chaque ligne du journal a le même format :

    2026-12-26T16:05:12+0000 WARNING oliveguard.firestore [req=3f9c2a1b7d40] Firebase unreachable: …

- heure, niveau et module : on sait quand, à quel point et d'où vient le message ;
- ``req=`` : l'identifiant de la requête HTTP en cours (``-`` hors requête, par exemple au démarrage).
  Il est aussi renvoyé au client dans l'en-tête ``X-Request-ID`` : un utilisateur qui reçoit
  « Erreur interne du serveur » peut donner cet identifiant, et on retrouve la cause dans le journal.

Usage dans un module : ``logger = logging.getLogger("oliveguard.<module>")``. Les messages vont sur la
sortie d'erreur, lue par ``docker compose logs``. Niveau : variable ``LOG_LEVEL`` (``INFO`` par défaut).
"""

from __future__ import annotations

import contextvars
import logging
import os
import re
import sys
import uuid

LOGGER_NAME = "oliveguard"
FORMAT = "%(asctime)s %(levelname)s %(name)s [req=%(request_id)s] %(message)s"
DATE_FORMAT = "%Y-%m-%dT%H:%M:%S%z"
REQUEST_ID_HEADER = "X-Request-ID"

REQUEST_ID: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")

# Identifiant reçu du client : repris seulement s'il est court et sans espace ni retour à la ligne,
# pour qu'il ne puisse pas fabriquer de fausses lignes dans le journal.
_VALID_REQUEST_ID = re.compile(r"[A-Za-z0-9._-]{1,64}")


class _RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = REQUEST_ID.get()
        return True


def configure(level: str | None = None, stream=None) -> logging.Logger:
    """Configure le journal « oliveguard » une seule fois ; renvoie ce journal."""
    logger = logging.getLogger(LOGGER_NAME)
    if not any(getattr(handler, "_oliveguard", False) for handler in logger.handlers):
        handler = logging.StreamHandler(stream or sys.stderr)
        handler._oliveguard = True
        handler.setFormatter(logging.Formatter(FORMAT, DATE_FORMAT))
        handler.addFilter(_RequestIdFilter())
        logger.addHandler(handler)
        # Les lignes remontent aussi au journal racine (propagation par défaut) : ni l'API ni uvicorn
        # n'y mettent de handler, donc pas de double affichage, et caplog (pytest) les voit.
    logger.setLevel((level or os.getenv("LOG_LEVEL", "INFO")).upper())
    return logger


def install_request_id(app) -> None:
    """Donne un identifiant à chaque requête, l'écrit dans le journal et dans la réponse."""

    @app.middleware("http")
    async def _request_id(request, call_next):
        received = request.headers.get(REQUEST_ID_HEADER, "")
        request_id = received if _VALID_REQUEST_ID.fullmatch(received) else uuid.uuid4().hex[:12]
        token = REQUEST_ID.set(request_id)
        try:
            response = await call_next(request)
        finally:
            REQUEST_ID.reset(token)
        response.headers[REQUEST_ID_HEADER] = request_id
        return response
