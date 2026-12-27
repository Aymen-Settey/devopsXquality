# Un appel lent ne bloque plus toute l'API — mesure v1 (intermédiaire)

> Mesure de L (Ala Eddine Guidara), 26/12/2026, branche `fix/routes-hors-boucle`. Ligne du plan d'action : **PA-16** *Un appel lent bloque toute l'API* (`docs/analyse/plan-action.md`). Métrique témoin v0 : **6** bugs `python:S7499`, sévérité HIGH (`docs/analyse/pareto-fiabilite.md`). Avec PA-14 : Cloudinary ne bloque plus le diagnostic.

## 1. Résultat

Test : `server/tests/test_boucle_evenements.py`. Application complète, sans réseau. Une lecture Firestore de `GET /treatment-plans` bloque 1,5 s ; `GET /health` est envoyé 0,2 s après le début de cette lecture, et on mesure sa durée.

| Version | `GET /health` pendant la lecture lente (3 essais) |
|---|---|
| Avant (routes `async def`, commit `c9095a2`) | **1,354 s · 1,368 s · 1,401 s** : `/health` attend la fin de la route lente |
| **Après** (routes `def`, cette branche) | **0,011 s · 0,081 s · 0,120 s** |

Le test échoue sur l'ancien code (`AssertionError: /health a attendu la route lente`) et passe sur le nouveau : il reste dans la CI comme test de non-régression.

Commande (depuis `server/`) : `python -m pytest -s tests/test_boucle_evenements.py`.

## 2. Pourquoi la métrique Sonar ne suffit plus

SonarQube Cloud marque les 6 `python:S7499` « corrigés » (`CLOSED FIXED`) : `weather.py` le 24/12 (#44), `treatments.py` et `analysis.py` le 26/12 à 10:22. Pour ces deux fichiers, aucun appel n'avait été rendu non bloquant : le refactoring de K (PA-19 à PA-22) a déplacé les `requests.get` dans des fonctions `def` (`_fetch_weather`, `_log_weather_at`, `_recommendation_weather`), toujours appelées par des routes `async def`. La règle ne suit pas l'appel d'une fonction à l'autre, et ne compte pas les appels Firestore, eux aussi bloquants.

La métrique témoin est donc passée à 0 sans que le défaut disparaisse. La mesure ci-dessus le montre : avant cette branche, `/health` attendait encore 1,4 s. Dans le tableau de bord, la ligne PA-16 doit citer cette mesure en plus du compte Sonar.

## 3. Ce qui a changé

- `server/routers/treatments.py` (13 routes) et `server/routers/analysis.py` (3 routes) : `async def` → `def`. FastAPI exécute une route `def` dans un thread : un appel bloquant n'arrête plus la boucle d'événements. `await file.read()` → `file.file.read()` (mêmes octets).
- `POST /analyze` (PA-14) : le modèle, local, tourne **avant** l'envoi à Cloudinary. Si Cloudinary échoue, le diagnostic est rendu avec `imageUrl: null`, et la cause est écrite dans le journal (`WARNING oliveguard.analysis … Cloudinary upload failed`). Délai d'envoi : `CLOUDINARY_TIMEOUT_SECONDS`, 10 s par défaut.
- OpenWeather dans ces deux fichiers : inchangé, car déjà toléré (délai de 5 s, repli `None` si l'appel échoue, la clé n'est jamais renvoyée au client).

## 4. Limites

- Restent en `async def` avec des appels bloquants : `routers/alerts.py` (4), `routers/operations.py` (12), `routers/uav.py` (4), `routers/users.py` (5). Même correction possible, avec l'accord de leurs auteurs. `routers/bench.py` (3) reste `async` : ses routes ne font que lire le corps de la requête (`await request.body()`).
- Une route `def` occupe un thread du pool de FastAPI (40 par défaut) pendant son appel lent : la limite passe de « une requête lente bloque tout » à « 40 requêtes lentes en même temps ».
- Sans image (`imageUrl: null`), `pages/History.tsx` affiche une image cassée ; `pages/ScanDetail.tsx` vérifie déjà que l'URL existe.
- La mesure utilise un faux Firestore qui dort 1,5 s : elle isole l'effet sur la boucle d'événements, sans réseau. La re-mesure de PA-14 sur l'image `v1-final` couvrira le cas réel.
