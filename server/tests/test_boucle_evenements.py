"""Un appel lent ne bloque plus toute l'API (PA-16).

En v0, les routes de routers/treatments.py et routers/analysis.py étaient « async def » et
appelaient Firestore, OpenWeather, Gemini et Cloudinary par des clients bloquants : pendant un
appel lent, la boucle d'événements était bloquée et toutes les autres requêtes attendaient
(mesure PA-14 : /health a mis 7,7 s pendant qu'une route attendait Firestore).

Ici, une lecture Firestore de GET /treatment-plans dure PAUSE secondes ; pendant ce temps, on
mesure la durée de GET /health. Application complète (charger_application), sans réseau.
"""

import asyncio
import sys
import time
import types
from pathlib import Path

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_integration import charger_application  # noqa: E402

PAUSE = 1.5  # durée de la lecture Firestore lente, en secondes


@pytest.fixture
def application(monkeypatch):
    with charger_application(monkeypatch, api_require_auth="false") as resultat:
        yield resultat


class _LectureLente:
    """Requête Firestore dont la lecture bloque PAUSE secondes, comme un serveur lent."""

    def __init__(self, requete):
        self._requete = requete

    def where(self, *args):
        return _LectureLente(self._requete.where(*args))

    def get(self):
        time.sleep(PAUSE)  # appel bloquant, comme le client Firestore
        return self._requete.get()


async def _duree_de_health_pendant_un_appel_lent(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://api") as client:
        appel_lent = asyncio.create_task(client.get("/treatment-plans", params={"userId": "u1"}))
        # /health part 0,2 s après : la route lente a commencé sa lecture. Le chronomètre part de
        # l'heure prévue, car une boucle bloquée retarde aussi la fin de cette attente.
        debut = time.perf_counter() + 0.2
        await asyncio.sleep(0.2)
        sante = await client.get("/health")
        duree = time.perf_counter() - debut
        lent = await appel_lent
    return sante, duree, lent


def test_route_lente_ne_bloque_pas_health(application, monkeypatch):
    app, db = application
    collection = db.collection
    monkeypatch.setattr(db, "collection", lambda nom: _LectureLente(collection(nom))
                        if nom == "treatment_plans" else collection(nom))
    # /health lit Firestore avec des options (retry, timeout) : réponse immédiate.
    rapide = types.SimpleNamespace(limit=lambda n: types.SimpleNamespace(get=lambda **options: []))
    monkeypatch.setattr(sys.modules["routers.health"], "db",
                        types.SimpleNamespace(collection=lambda nom: rapide))

    sante, duree, lent = asyncio.run(_duree_de_health_pendant_un_appel_lent(app))

    print(f"\nGET /health pendant une lecture Firestore de {PAUSE} s : {duree:.3f} s")
    assert lent.status_code == 200 and sante.status_code == 200
    assert duree < 0.5, f"/health a attendu la route lente : {duree:.2f} s"
