"""Journal commun de l'API (logging_config.py, PA-17)."""

from __future__ import annotations

import io
import logging
import re
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

import logging_config  # noqa: E402

LINE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{4} (?P<level>[A-Z]+) (?P<name>\S+) "
    r"\[req=(?P<req>[^\]]+)\] (?P<message>.*)$"
)


@pytest.fixture
def journal():
    """Journal « oliveguard » neuf, écrit dans une chaîne ; remis à l'état initial ensuite."""
    logger = logging.getLogger(logging_config.LOGGER_NAME)
    saved = (list(logger.handlers), logger.level, logger.propagate)
    logger.handlers.clear()
    stream = io.StringIO()
    logging_config.configure("INFO", stream=stream)
    yield stream
    logger.handlers[:] = saved[0]
    logger.setLevel(saved[1])
    logger.propagate = saved[2]


def _lines(stream):
    return [LINE.match(line) for line in stream.getvalue().splitlines()]


def test_line_has_time_level_module_and_request_id(journal):
    logging.getLogger("oliveguard.seed").info("Created %d alerts", 6)

    (line,) = _lines(journal)
    assert line is not None
    assert line["level"] == "INFO"
    assert line["name"] == "oliveguard.seed"
    assert line["req"] == "-"  # hors requête HTTP
    assert line["message"] == "Created 6 alerts"


def test_configure_twice_adds_one_handler(journal):
    logging_config.configure("INFO", stream=journal)
    logging.getLogger("oliveguard.test").warning("une seule fois")

    assert len(_lines(journal)) == 1


def test_level_comes_from_log_level(journal, monkeypatch):
    monkeypatch.setenv("LOG_LEVEL", "warning")
    logging_config.configure(stream=journal)
    logging.getLogger("oliveguard.test").info("masqué")
    logging.getLogger("oliveguard.test").warning("visible")

    assert [line["message"] for line in _lines(journal)] == ["visible"]


def _app():
    app = FastAPI()
    logging_config.install_request_id(app)

    @app.get("/sync")
    def sync_route():  # exécutée dans un thread : l'identifiant doit suivre
        logging.getLogger("oliveguard.test").info("dans la route")
        return {}

    return TestClient(app)


def test_request_id_is_logged_and_returned(journal):
    response = _app().get("/sync")

    (line,) = _lines(journal)
    assert response.headers["X-Request-ID"] == line["req"]
    assert re.fullmatch(r"[0-9a-f]{12}", line["req"])


def test_valid_request_id_from_client_is_kept(journal):
    response = _app().get("/sync", headers={"X-Request-ID": "essai-42"})

    assert response.headers["X-Request-ID"] == "essai-42"
    assert _lines(journal)[0]["req"] == "essai-42"


@pytest.mark.parametrize("bad", ["deux mots", "a" * 65, "fin]", "a/b"])
def test_invalid_request_id_is_replaced(journal, bad):
    response = _app().get("/sync", headers={"X-Request-ID": bad})

    assert response.headers["X-Request-ID"] != bad
    assert re.fullmatch(r"[0-9a-f]{12}", _lines(journal)[0]["req"])
