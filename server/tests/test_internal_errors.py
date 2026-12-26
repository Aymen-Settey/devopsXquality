"""Erreurs internes : détail dans le journal du serveur, message neutre au client (PA-15)."""

from __future__ import annotations

import ast
import logging
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))
sys.path.insert(0, str(SERVER_DIR / "tests"))

from test_treatments import _FakeDb, load  # noqa: E402,F401  (load : fixture réutilisée)

SECRET = "https://service.example/data?appid=CLE-SECRETE"
SOURCES = sorted((SERVER_DIR / "routers").glob("*.py")) + [SERVER_DIR / "services" / "operations.py"]


def _textes_d_exception(tree: ast.AST) -> list[int]:
    """Lignes où une exception attrapée est transformée en texte par str() ou une f-string, hors print()."""
    lignes = []
    for handler in ast.walk(tree):
        if not isinstance(handler, ast.ExceptHandler) or not handler.name:
            continue
        affichages = {id(n) for appel in ast.walk(handler)
                      if isinstance(appel, ast.Call) and getattr(appel.func, "id", "") == "print"
                      for n in ast.walk(appel)}
        for node in ast.walk(handler):
            if id(node) in affichages:
                continue
            valeur = None
            if isinstance(node, ast.Call) and getattr(node.func, "id", "") in ("str", "repr") and node.args:
                valeur = node.args[0]
            elif isinstance(node, ast.FormattedValue):
                valeur = node.value
            if isinstance(valeur, ast.Name) and valeur.id == handler.name:
                lignes.append(node.lineno)
    return lignes


@pytest.mark.parametrize("fichier", SOURCES, ids=lambda f: f"{f.parent.name}/{f.name}")
def test_aucun_texte_d_exception_dans_une_reponse(fichier):
    """Contrôle permanent : un nouveau detail=str(e) fait échouer la CI."""
    assert _textes_d_exception(ast.parse(fichier.read_text(encoding="utf-8"))) == []


def _client(exc: Exception) -> TestClient:
    from services.errors import internal_error

    app = FastAPI()

    @app.get("/panne")
    def panne():
        try:
            raise exc
        except Exception as e:
            raise internal_error("reading data") from e

    @app.exception_handler(HTTPException)
    async def cause(_request, http_exc):
        # Même méthode que services/firestore_tolerance.py (PA-14) : la cause doit rester lisible.
        return JSONResponse({"detail": http_exc.detail, "cause": type(http_exc.__cause__).__name__},
                            status_code=http_exc.status_code)

    return TestClient(app)


def test_message_neutre_et_detail_dans_le_journal(caplog):
    from services.errors import INTERNAL_ERROR

    with caplog.at_level(logging.ERROR, logger="oliveguard.errors"):
        r = _client(RuntimeError(SECRET)).get("/panne")

    assert (r.status_code, r.json()["detail"]) == (500, INTERNAL_ERROR)
    assert "CLE-SECRETE" not in r.text
    assert "Error reading data" in caplog.text and SECRET in caplog.text


def test_la_cause_reste_attachee_pour_le_503_de_firebase():
    assert _client(ConnectionError("firestore injoignable")).get("/panne").json()["cause"] == "ConnectionError"


def test_seuls_les_textes_ecrits_pour_l_utilisateur_sont_montres():
    from services.errors import INTERNAL_ERROR, ClientMessageError, public_message

    assert public_message(ClientMessageError("Raster has no bands.")) == "Raster has no bands."
    assert public_message(HTTPException(404, "Grove not found")) == "404: Grove not found"
    assert public_message(ValueError(SECRET)) == INTERNAL_ERROR


class _DbEnPanne(_FakeDb):
    """Chaque lecture lève l'exception donnée."""

    def __init__(self, exc):
        super().__init__()
        self._exc = exc

    def collection(self, name):
        raise self._exc


ROUTES = [
    ("get", "/treatment-plans?userId=u1", None),
    ("get", "/treatment-logs?userId=u1", None),
    ("delete", "/treatment-plans/p1", None),
    ("put", "/treatment-plans/p1/complete", None),
    ("post", "/treatment-plans/confirm", {"userId": "u1", "groveId": "g1", "diseaseName": "X", "steps_json": "[]"}),
]


@pytest.mark.parametrize("methode, url, formulaire", ROUTES)
def test_une_vraie_route_ne_montre_plus_le_texte_interne(load, methode, url, formulaire):  # noqa: F811
    from services.errors import INTERNAL_ERROR

    client, _ = load(_DbEnPanne(RuntimeError(SECRET)))
    r = client.request(methode, url, data=formulaire)
    assert (r.status_code, r.json()) == (500, {"detail": INTERNAL_ERROR})


@pytest.mark.parametrize("methode, url, formulaire", ROUTES)
def test_un_refus_garde_son_code(load, methode, url, formulaire):  # noqa: F811
    client, _ = load(_DbEnPanne(HTTPException(429, "Too many requests")))
    r = client.request(methode, url, data=formulaire)
    assert (r.status_code, r.json()) == (429, {"detail": "Too many requests"})
