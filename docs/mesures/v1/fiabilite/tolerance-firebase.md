# Tolérance à une panne de Firebase — mesure v1 (intermédiaire)

> Mesure de L (Ala Eddine Guidara), 24/12/2026, branche `fix/tolerance-firebase`. Ligne du plan d'action Fiabilité : *Une panne d'un service externe atteint l'utilisateur* (`docs/analyse/plan-action-fiabilite.md`). Contrat qualité : *Tolérance aux pannes*, 1/5 en v0, seuil **5/5** (`docs/contrat-qualite.md`, § 1). Mesure v0 : `docs/mesures/v0/fiabilite/tolerance-pannes.md` (Firebase : **500 après 290 s**). La mesure officielle se refera avec `infra/mesure-v0/tolerance-pannes.sh` sur l'image v1.

## 1. Résultat

Route mesurée en v0 : `GET /treatment-plans?userId=<compte de démonstration>`.

| Version | Firebase disponible | **Firebase coupé** | Message au client |
|---|---|---|---|
| Avant (image `v1-test`, code de `develop` `2336e0b`) | 200 en 0,06 s | **500 en 254 s** | texte interne de la bibliothèque, adresse IP du serveur comprise |
| **Après** (image `v1-firebase`, cette branche) | 200 en 0,05 s | **503 en 10,0 s · 10,0 s · 9,1 s** (3 essais) | « Base de données indisponible. Réessayez plus tard. » |

- **Firebase est toléré au sens du contrat** : plus aucune erreur 500, une réponse neutre en 10 s au plus, et l'API reste vivante.
- **Le détail de la panne reste dans le journal du serveur** : `Firebase unreachable: GET /treatment-plans`, puis `RetryError: Timeout of 10.0s exceeded, last exception: 503 failed to connect…`.
- `/health` répond 503 pendant la panne, comme avant (délai de 2 s, `routers/health.py`).

## 2. Ce qui a changé

`server/services/firestore_tolerance.py`, branché dans `config.py` et `main.py`. Aucun router n'est modifié.

1. **Délais courts.** La bibliothèque Firestore réessayait jusqu'à 60 s (lecture d'un document) ou 300 s (requête). Le délai et les nouvelles tentatives de chaque appel sont maintenant plafonnés à `FIRESTORE_TIMEOUT_SECONDS` (10 s par défaut, variable d'environnement).
2. **503 neutre.** Une erreur qui signifie « Firebase injoignable » (`RetryError`, `ServiceUnavailable`, `DeadlineExceeded` de Google, `UnavailableError`, `DeadlineExceededError` de Firebase) devient une réponse 503 avec un message neutre. C'est vrai même quand la route l'a enveloppée dans `HTTPException(500, detail=str(e))`, comme le font la plupart des routers. Les autres erreurs ne changent pas.

## 3. Limite trouvée par la mesure

Pendant les 10 s d'attente de `GET /treatment-plans`, `/health` a mis **7,7 s** à répondre (un essai). La route est déclarée `async def` mais fait des appels Firestore bloquants. Ces appels bloquent toute l'API, pas seulement la requête en cours. Avant la correction, ce blocage durait jusqu'à 254 s.

- C'est la même cause que les bugs Sonar `python:S7499`.
- La correction consiste à passer la route en `def`, comme pour `routers/weather.py` et `routers/satellite.py`. Elle touche `routers/treatments.py`, point chaud n° 1 de K : elle sera faite avec K, dans la PR de son refactoring ou juste après.

## 4. Protocole

1. Pile `infra/compose.staging.yaml`, déployée avec `scripts/deploy.sh <tag>`. Le tag `v1-test` contient le code de `develop` ; le tag `v1-firebase` contient le code de cette branche, construit avec le `server/Dockerfile` multi-stage (#54).
2. Connexion au compte de démonstration (émulateur Auth) pour obtenir son identifiant, puis appel de référence.
3. Coupure : `docker compose -f infra/compose.staging.yaml stop firebase-emulator`. L'API ne joint plus l'émulateur (« No route to host »), comme lors d'une panne franche.
4. `curl --max-time 400 http://localhost:8000/treatment-plans?userId=<id>` : code et durée (`%{http_code} %{time_total}`).
5. Pour la limite du § 3 : le même appel est lancé en arrière-plan, puis `curl /health` 1 s plus tard.

## 5. Limites

- **Émulateur, pas le Firebase réel.** En v0, la coupure portait sur `firestore.googleapis.com` et `oauth2.googleapis.com` d'un vrai projet. Ici, c'est l'émulateur qui est coupé. La bibliothèque et ses délais sont les mêmes, mais la valeur officielle viendra du script v0 rejoué sur l'image v1.
- **Une seule route mesurée**, comme en v0. Les autres routes qui appellent Firestore passent par le même plafond de délai et le même gestionnaire d'erreurs, mais elles n'ont pas été appelées une par une.
- **Firebase Auth** (vérification des jetons) : ses erreurs d'indisponibilité sont traitées par le même gestionnaire, mais une coupure d'Auth seule n'a pas été provoquée.
- Mesure intermédiaire, sur le poste de L ; à refaire sur `v1-final`.
