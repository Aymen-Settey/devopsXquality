# Mesures v1 — Fiabilité de l'API (`server/`)

**Responsable :** L (Ala Eddine Guidara) · **Date :** 26/12/2026 · **Contrat :** § 1 · **Interprétation v0 :** `docs/mesures/v0/interpretation/fiabilite.md`
**Version mesurée :** commit `642c47e` de `develop` (après les fusions des #88 et #89), validé par A comme version mesurée. Mesures du 26/12/2026 sur le poste de L avec les outils et versions de v0 : SonarQube local 26.11, conteneur d'analyse, script de tolérance (`docs/mesures/v1/contexte.md`). Seul le temps de retour arrière est une mesure intermédiaire, faite le 24/12 sur la branche `deploy/staging` (§ 2.3).

> **Place dans la démarche DMAIC :** fin de la phase **Improve** (effet de chaque action du plan, PA-11 à PA-18) et entrée dans la phase **Control** (ce qui empêche le retour en arrière, § 3).

## 1. Résultats

| Sous-caractéristique (ISO/IEC 25010:2023) | Mesure | v0 | v1 | Seuil v1 | Atteint | Action (plan) |
|---|---|---|---|---|---|---|
| Absence de défaillance | Note de fiabilité Sonar | **C** | **A** (SonarQube local 26.11, 0 bug ; SonarCloud donne aussi A) | A | oui | PA-16 (backend), PA-30 (frontend, A) |
| Absence de défaillance | Bugs Sonar dans `server/` | **6** `S7499` | **0** | 0 | oui, **mais** voir § 2.1 | PA-16 |
| Disponibilité | Endpoint de santé ; démarrages vérifiés | **0 ; 0 %** | `/health` 200 ; vérifiés à chaque PR (`conteneurs-smoke`) et à chaque déploiement (`deploy.sh`) | `/health` 200 ; 100 % | oui | PA-12 |
| Disponibilité | Services « healthy » au démarrage | **0/3** | **3/3** | 3/3 | oui | PA-11, PA-12 |
| Tolérance aux pannes | Services externes tolérés | **1/5** | **5/5** (script du contrat, image `642c47e`, § 2.2) | 5/5 | oui | PA-14 |
| Tolérance aux pannes | `detail=str(e)` dans `server/` | **47** | **0** dans le code de l'application (la commande du contrat trouve 5 lignes : 2 commentaires et 3 tests qui décrivent ou simulent v0) | 0 | oui | PA-15 (M) |
| Récupérabilité | Temps de retour à l'état sain | **aucun mécanisme** | **≤ 115 s** (pire des 6 essais) | ≤ 2 min | oui, marge de 5 s | PA-18 |
| Récupérabilité | Appels `print()` ; modules `logging` | **75 ; 0** | **0 ; 16** hors tests (21 avec les tests) | 0 ; logging | oui | PA-17 |
| *Indicateur de processus* | Installation | **16 étapes, 1 h 29** | **3 étapes** (clone, `.env`, `docker compose up`) ; `up --wait` en 28,7 s, images construites | ≤ 3 étapes | oui ; durée sur poste vierge non rechronométrée | PA-11 |
| *Indicateur DevOps* | Taille de l'image backend (CONTENT SIZE) | **8,69 Go** | **1,49 Go** (−82,9 %, `docs/mesures/v1/conteneurs/mesure-finale.md`) | ≤ 5,21 Go | oui | PA-13 |

Mesure ajoutée en v1, pour PA-16 (§ 2.1) :

| Mesure | Avant | Après |
|---|---|---|
| Durée de `GET /health` pendant une lecture Firestore de 1,5 s | **1,354 · 1,368 · 1,401 s** | **0,011 · 0,081 · 0,120 s** |

**En une phrase.** Les 10 exigences sont atteintes sur `642c47e`, mesurées avec les mêmes outils qu'en v0. Deux réserves : la durée d'installation n'a pas été rechronométrée sur un poste vierge (seul le nombre d'étapes est vérifié), et le retour arrière a été mesuré sur la pile locale : le CD ne peut pas le faire (§ 4).

## 2. Lecture des résultats

### 2.1 Bugs Sonar : la métrique témoin est passée à 0 avant le défaut

- SonarQube Cloud marque les 6 `python:S7499` « corrigés ». Pour `weather.py`, c'est vrai : la #44 a passé les routes en `def`.
- Pour `treatments.py` et `analysis.py`, le refactoring de maintenabilité a seulement déplacé les `requests.get` dans des fonctions `def`, toujours appelées par des routes `async def`. La règle ne suit pas l'appel d'une fonction à l'autre, et ne voit pas non plus les appels Firestore, eux aussi bloquants. Le compte est tombé à 0 alors que le défaut existait encore.
- **Ce qui le prouve :** le test `server/tests/test_boucle_evenements.py` échoue sur l'ancien code (`/health` attend 1,4 s) et passe après la #89 (0,1 s au plus). Détail : `docs/mesures/v1/fiabilite/boucle-evenements.md`.
- **Conséquence pour le tableau de bord :** la ligne PA-16 cite la durée mesurée, pas seulement le compte Sonar. Une règle statique est un indicateur du défaut, pas le défaut lui-même.

### 2.2 Tolérance aux pannes, service par service

Mesure officielle : `docs/mesures/v1/fiabilite/tolerance-pannes.md`, faite le 26/12 avec `infra/mesure-v0/tolerance-pannes.sh`. Elle utilise le même protocole qu'en v0 et coupe les 5 services un par un sur la même image (`develop` `642c47e`).

| Service | v0 | v1 (script du contrat) | Correction |
|---|---|---|---|
| Firebase | 500 après 290 s | **503 en 10,2 s**, message neutre | #56 ; mesure intermédiaire : 10,0 · 10,0 · 9,1 s (`tolerance-firebase.md`) |
| Cloudinary | 500, pas de diagnostic | **200 en 6,5 s** : diagnostic rendu sans image (`imageUrl: null`), cause dans le journal | #89 |
| Sentinel Hub | 500 après 66 s | **503 en 3,0 s**, message neutre | #43 |
| OpenWeather | 500, clé dans le message | **503 en 0,14 s**, clé absente de la réponse et du journal | #44 |
| Gemini | toléré (repli local) | **toléré** (repli local, 0,8 s et 2,8 s, cause dans le journal) | inchangé |

- **Chaque coupure a été vérifiée dans le journal de l'API**, par exemple `RetryError … Connection refused` pour Firebase et `Cloudinary upload failed` pour Cloudinary. Chaque ligne porte l'identifiant `[req=…]`.
- **Deux défauts de v0 existent toujours, même sans coupure :** les identifiants Sentinel Hub de l'équipe sont invalides, et le modèle `gemini-2.0-flash` n'existe plus. Ils ne changent pas le verdict, mais la v1 les traite mieux : l'erreur Sentinel Hub de la référence est un 503 neutre, contre un 500 en v0.
- Le script envoie maintenant un jeton de connexion (#86) : depuis la #74 de M, l'API refuse les requêtes sans jeton. Sans ce changement, la re-mesure aurait mesuré des 401, et non des pannes.
- **Limite connue (relevée sur la #56) :** si Firebase Auth est injoignable, `auth.py` répond 401 (« reconnectez-vous ») au lieu de 503. Ce n'est pas un 500, donc le contrat est respecté, mais le message trompe l'utilisateur.

### 2.3 Récupérabilité

- **Retour arrière** (`docs/mesures/v1/fiabilite/retour-arriere.md`). Temps d'indisponibilité totale, de la commande de déploiement au retour à l'état sain : version qui ne démarre pas, 66 · 48 · 47 s ; version bloquée au démarrage, 115 · 108 · 108 s. Le pire cas (115 s) laisse 5 s de marge sous le seuil de 2 min. Ce cas est dominé par le délai d'attente du healthcheck (`WAIT_TIMEOUT=60`). La mesure reste celle du poste : le CD ne peut pas la refaire (§ 4).
- **Journal** (#88). Chaque ligne porte l'heure, le niveau, le module et l'identifiant de requête `[req=…]`, renvoyé au client dans `X-Request-ID`. Pendant une panne de Firebase sur la pile de staging, la ligne `ERROR oliveguard.health [req=…]` permet de retrouver la requête. Les erreurs non bloquantes (Gemini, plan de vol, journal d'audit) sont journalisées avec leur trace au lieu d'un `print()`.

### 2.4 Disponibilité et image

- `/health` vérifie Firestore avec un délai de 2 s, et répond 503 sans détail interne si Firestore est injoignable. Le job `conteneurs-smoke` démarre les 3 services à chaque PR et fait échouer le pipeline si l'un d'eux n'est pas « healthy ». `deploy.sh` revient à la version saine dans le même cas.
- Image backend en multi-stage (#54) : 1 486 385 953 octets, contre 8 694 291 696 pour l'image naïve v0. L'essentiel du gain vient de la #45 : image `slim`, PyTorch CPU au lieu de CUDA (3,0 Go de bibliothèques NVIDIA en moins) et `pip --no-cache-dir` (`docs/mesures/v1/conteneurs/image-backend.md`). Le multi-stage n'ajoute que −0,07 %, mais retire pip et les outils de build de l'image livrée. Image frontend : 26,1 Mo au lieu de 208,8 Mo (−87,5 %).

## 3. Control : ce qui empêche le retour en arrière

| Acquis | Verrou | Où |
|---|---|---|
| Démarrage vérifié | job `conteneurs-smoke` : le pipeline échoue si un service n'est pas « healthy » ou si `/health` ne répond pas 200 | `.github/workflows/ci.yml` ; contrôle requis sur `develop` (protection de branche) |
| Pas de bug de fiabilité | Quality Gate SonarCloud bloquant (note de fiabilité A sur le nouveau code) | `sonar-project.properties`, PA-03 (A) |
| Pas d'erreur interne renvoyée au client | test qui parcourt toutes les routes avec une panne provoquée | `server/tests/test_internal_errors_routes.py` (M) |
| Firebase, Cloudinary, OpenWeather, Sentinel Hub tolérés | tests de panne de chaque service | `test_firestore_tolerance.py`, `test_analysis.py`, `test_weather_tolerance.py`, `test_satellite_tolerance.py` |
| Un appel lent ne bloque plus l'API | test de non-régression (échoue sur l'ancien code) | `server/tests/test_boucle_evenements.py` |
| Journal au format commun | tests du format et de l'identifiant de requête ; plus aucun `print()` | `server/tests/test_logging_config.py`, `test_journal_erreurs.py` |
| Retour à l'état sain | `deploy.sh` revient seul à la dernière version saine (code de sortie 1) | `scripts/deploy.sh` |

## 4. Reste à mesurer

La note Sonar locale, la tolérance aux pannes, les services « healthy », `/health` et la taille de l'image ont été mesurés sur `642c47e` le 26/12. Restent :

1. **Installation rechronométrée sur un poste vierge** (protocole de `docs/mesures/v0/conteneurs/demarrage-manuel.md`). Seul le nombre d'étapes (3) est vérifié.
2. **Retour arrière dans le CD : non mesurable tel quel.** La machine du CD (`ubuntu-latest`) est neuve à chaque exécution et la pile est arrêtée à la fin (`down -v`) : il n'y a jamais de version saine précédente vers laquelle revenir. Il faudrait une machine de staging persistante. Les 115 s restent la mesure de référence, sur la pile locale.
3. Si du code de `server/` change avant le tag `v1-final`, relancer les mesures de ce document avec les mêmes commandes.

## 5. Limites

- **Prévu dans `docs/PLAN_EQUIPE.md`, non fait :** les modes simulés `STORAGE_MODE=local` (Cloudinary) et `EXTERNAL_APIS=mock` (Sentinel Hub, Gemini, météo), le modèle sorti de Git et vérifié par SHA-256 au build, et le test de charge k6, qui était un bonus. Ce sont des changements de code, arrêtés par le gel du 26/12. Conséquence : la mesure de tolérance aux pannes demande les vrais services et les secrets du poste de L, et ne tourne donc pas en CI.
- 25 routes restent en `async def` avec des appels bloquants (`alerts.py`, `operations.py`, `uav.py`, `users.py`) : le défaut de PA-16 y existe encore, et la règle Sonar ne le voit pas.
- Sentinel Hub et Gemini ne fonctionnent pas même sans coupure : identifiants invalides, nom de modèle obsolète. La mesure prouve que l'API tolère leur panne, pas qu'elle rend ces services. La correction (secrets, nom du modèle) est à faire après le gel du code.
- Le temps de retour arrière (≤ 115 s) vient d'une mesure intermédiaire sur la pile locale ; les autres chiffres du § 1 portent tous sur `642c47e`.
