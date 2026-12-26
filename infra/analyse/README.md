# Conteneur d'analyse — mesures reproductibles

Produit les rapports de `scripts/mesurer.sh` et de `scripts/metriques_oo.py` pour un tag donné, **sur un poste vierge** : il suffit de Docker et d'un clone Git. `mesurer.sh` est lancé **sans modification**, avec les versions d'outils figées de `docs/mesures/v0/contexte.md`.

> **État : étape 2.** Étapes disponibles : `backend`, `frontend` (inclut `lizard-ts`), `lizard-ts`, `securite`. Les étapes `gitleaks` et `sonar` ne sont pas encore prises en charge : le conteneur les refuse avec un message.

## Prérequis

- Docker avec Compose v2 (Docker Desktop sous Windows ou macOS, ou Docker Engine sous Linux).
- Un clone du dépôt **avec ses tags** (`git fetch --tags`).
- Un accès réseau pour le build et pour les mesures : `npm ci`, npm audit, pip-audit et la base de Trivy.
- Sous Linux uniquement : `export DOCKER_GID=$(stat -c %g /var/run/docker.sock)` (voir « Socket Docker »).

## Commande

Depuis la racine du dépôt :

```bash
docker compose -f compose.analyse.yaml build                       # une fois (≈ 6 min, image ≈ 2,1 Go)
docker compose -f compose.analyse.yaml run --rm analyse            # mesure TAG (défaut v0-baseline) + contrôles + comparaison avec v0
docker compose -f compose.analyse.yaml run --rm analyse comparer   # comparaison seule, sur des résultats déjà produits
```

Autre tag, autres étapes :

```bash
TAG=v1-final ETAPES="backend securite" docker compose -f compose.analyse.yaml run --rm analyse              # Git Bash / Linux / macOS
$env:TAG="v1-final"; $env:ETAPES="backend securite"; docker compose -f compose.analyse.yaml run --rm analyse  # PowerShell
```

## Variables

| Variable | Défaut | Rôle |
|---|---|---|
| `TAG` | `v0-baseline` | Version mesurée (tag ou commit) |
| `ETAPES` | `backend frontend securite` | Étapes de `mesurer.sh` (même défaut que le script) |
| `SORTIE` | `./docs/mesures/conteneur` | Dossier de résultats sur l'hôte ; les rapports vont dans `SORTIE/<TAG>/` |
| `DOCKER_GID` | `0` | Groupe propriétaire de `/var/run/docker.sock` (`0` sous Docker Desktop) |
| `SONAR_TOKEN` | — | Étape `sonar`, pas encore prise en charge : **uniquement par l'environnement**, jamais écrit dans un fichier |

## Résultats

`SORTIE/<TAG>/`
- `backend/` : `radon-cc.txt/.json`, `radon-mi.txt`, `radon-raw.txt`, `lizard.csv`, `lizard-alertes.txt`, `lizard-total.txt`, `cohesion.txt`, `oo-metriques.csv/.txt` ;
- `frontend/` : Lizard TS, `bundle.csv`, `cle-gemini-dans-bundle.txt`, Lighthouse (3 passages par page et médiane), `axe-*.json` (pa11y) ;
- `securite/` : `npm-audit.json/.txt`, `pip-freeze.txt`, `pip-audit.json/.txt`, `trivy-fs.txt` ;
- `contexte.md` : versions (Node, npm, Python, outils, Chrome) et système, plus la source de la liste auditée par pip-audit ;
- `outils-python.txt` : versions exactes de toutes les dépendances Python des outils.

**`docs/mesures/v0/` n'est jamais modifié.** Le dépôt est monté en lecture seule, et le conteneur refuse un dossier de sortie qui contient un `README.md`, ce qui est le cas des dossiers de mesures archivés.

## Contrôles anti-silence

`mesurer.sh` termine pa11y, npm audit, pip-audit et Trivy par `|| true` : un outil en échec laisse un rapport vide ou un message d'erreur, sans arrêter la mesure. Après la mesure, le conteneur vérifie donc le **contenu** des rapports et s'arrête avec le code 1 si un contrôle échoue :
- frontend : total Lizard TS présent, build produit (`bundle.csv` avec un `.js`), 6 rapports Lighthouse avec leurs 4 scores et sans `runtimeError`, `axe-*.json` sous forme de liste pa11y, aucun `?` dans `lighthouse-mediane.csv` ;
- securite : `npm-audit.json` valide et sans `error`, `pip-freeze.txt` non vide, `pip-audit.json` qui couvre **toutes** les lignes de la liste, `trivy-fs.txt` qui cite `package-lock.json` et ne contient pas de `FATAL`.

## Comparaison avec v0

Avec `TAG=v0-baseline`, le conteneur compare les rapports backend produits avec `docs/mesures/v0/backend/` (`comparer_backend.py`). Pour chaque rapport, il affiche `IDENTIQUE`, `DIFFÉRENT` (avec les lignes en cause) ou `MANQUANT`. Le code de sortie vaut 1 en cas d'écart ou si rien n'a pu être comparé.

Avant de comparer, il normalise ce qui dépend du système et non de la mesure : `\` et `/` dans les chemins (v0 a été mesuré sous Windows), les fins de ligne, et l'ordre des fichiers (`os.walk` ne parcourt pas les fichiers dans le même ordre sous Windows et sous Linux). Les **valeurs**, elles, doivent être strictement identiques.

Résultat du 06/12/2026 (`ETAPES="backend frontend securite"`) :
- **backend : les 9 rapports sont identiques à v0** ;
- frontend, sans comparaison automatique : les rapports Lizard TS, `bundle.csv` et `cle-gemini-dans-bundle.txt` sont identiques à v0, après la même normalisation. Les scores Lighthouse diffèrent (voir « Limites ») ;
- securite : `pip-freeze.txt` est identique à v0, comme prévu (liste figée). Le nombre de vulnérabilités, lui, a changé (voir « Limites »).

## Comment ça marche

1. Le dépôt de l'hôte est monté en lecture seule sur `/depot`. Le conteneur en fait un clone de travail (`git clone --shared`), dans lequel `mesurer.sh` retrouve sa racine Git.
2. Un lien `.venv-analyse → /opt/venv-analyse` permet à `mesurer.sh` de trouver les outils de l'image sans modification.
3. **Chrome** : Chrome for Testing 158.0.8127.107, même version majeure qu'en v0, avec son empreinte SHA-256 vérifiée au build. `CHROME_PATH` (Lighthouse) et `PUPPETEER_EXECUTABLE_PATH` (pa11y) pointent vers `lanceur-chrome`, qui ajoute `--no-sandbox` et garde les fichiers temporaires de Chrome dans `/tmp`. Lighthouse 12.8.2 et pa11y 9.1.1 sont préchargés dans le cache `npx` au build.
4. **pip-audit, liste figée** : l'image n'installe pas l'API. `APP_PYTHON` pointe vers `python-liste-figee`, qui répond à `-m pip freeze`. Pour `v0-baseline`, il renvoie `docs/mesures/v0/securite/pip-freeze.txt`, soit les versions relevées en v0. Pour un autre tag, il renvoie le `server/requirements.txt` de ce tag ; si une ligne ne fixe pas sa version (`==`), il s'arrête, car l'audit serait faux.
5. **Conteneurs frères** : l'image contient seulement le client `docker`, branché sur le démon de l'hôte par `/var/run/docker.sock`. Trivy tourne donc dans un conteneur **frère** du conteneur d'analyse, et non dans un conteneur enfant. Or le chemin passé dans `docker run -v <chemin>:/src` est lu par le **démon**, sur l'hôte. Les fichiers temporaires vont donc dans le volume `oliveguard-analyse-partage`, monté dans le conteneur au chemin même où le démon le range (`/var/lib/docker/volumes/oliveguard-analyse-partage/_data`). Le conteneur et Trivy voient ainsi les mêmes fichiers au même chemin. Chaque exécution a son sous-dossier, supprimé à la fin.
6. **Contrôle préalable** (avant `securite`) : le démon doit être joignable, le volume doit être rangé à ce chemin, et un fichier témoin écrit par le conteneur doit être relu à l'identique par un conteneur frère (image Trivy). Sinon, le conteneur s'arrête avant de mesurer.
7. Le conteneur tourne en **utilisateur non-root** (`analyse`, UID 1000). Un dossier de sortie créé par une ancienne version de l'image (en root) est refusé avec un message : le supprimer et relancer.
8. Le clone utilise la branche actuellement extraite sur l'hôte, **dans son dernier commit**. Les modifications non commitées des scripts ne sont pas prises en compte.

## Limites

- **Socket Docker.** Accéder au socket revient à avoir les droits root sur l'hôte. L'utilisateur du conteneur reste non-root (UID 1000) : il reçoit seulement le groupe du socket (`group_add`, `0` sous Docker Desktop). C'est acceptable pour un outil local qui n'exécute que notre code, mais pas pour du code inconnu, ni sur un serveur partagé.
- **Lighthouse non comparable à v0.** En v0, Lighthouse a été mesuré avec le Chrome de Windows du poste de A. Les scores, surtout de performance, dépendent de la machine et du navigateur : le 06/12, le conteneur donne une performance de 63 sur `/login`, contre 54 en v0, alors que le code est le même. Pour comparer v0 et v1 de façon équitable, il faut mesurer les deux **avec ce conteneur**. Les scores d'accessibilité, de bonnes pratiques et de SEO, ainsi que les violations axe, sont restés les mêmes. Même dans le conteneur, la performance varie d'une exécution à l'autre : 63 puis 70 sur `/login`, avec la même image, le même jour.
- **Les bases de vulnérabilités évoluent.** npm audit, pip-audit et Trivy interrogent des bases mises à jour chaque jour. Relancer la mesure de v0 plus tard donne d'autres chiffres sans que le code ait changé. Le 06/12, pour le même code, pip-audit trouve 343 vulnérabilités contre 316 en v0, et Trivy 67 contre 51. npm audit reste à 25. Ces rapports ne sont donc pas comparés automatiquement à v0 : il faut mesurer v0 et v1 **le même jour**.
- **Paquets Debian et dépendances indirectes.** Les bibliothèques système de Chrome viennent de Debian bookworm sans version figée. `requirements.txt` fige radon, lizard, cohesion et pip-audit, mais pas leurs propres dépendances. Les versions des outils Python installés sont enregistrées dans `outils-python.txt` à chaque exécution.
- **Taille de l'image : 2,14 Go** (`docker image ls`), au-dessus de l'estimation du plan (1,2 à 1,5 Go). D'après `docker history`, les deux plus grosses couches sont Chrome avec ses bibliothèques système (699 Mo) et le cache `npx` de Lighthouse et pa11y (478 Mo).
- **Chemin du volume partagé.** Il suppose que le démon range ses volumes dans `/var/lib/docker/volumes`, ce qui est le cas de Docker Desktop et de Docker Engine par défaut, mais pas de Docker en mode rootless. Le contrôle préalable détecte ce cas et arrête la mesure.
- **Mac Apple Silicon** : Chrome for Testing n'existe pas pour Linux arm64. Il faudrait construire l'image en `linux/amd64`, sous émulation, donc lentement. Non testé.
- **Alertes SonarQube Cloud « Path Traversal » (règle `pythonsecurity:S8707`)** sur `comparer_backend.py` et `scripts/metriques_oo.py` : faux positif assumé. Ce sont des outils en ligne de commande lancés par le développeur sur son propre poste ; les chemins passés en argument sont justement ceux qu'il veut lire ou écrire, et aucune frontière de droits n'est franchie.
- **Git Bash sous Windows** : pour passer un chemin du conteneur avec `-e` (par ex. `-e REFERENCE=/ref`), préfixer la commande par `MSYS_NO_PATHCONV=1`. Sinon, Git Bash convertit `/ref` en chemin Windows.
