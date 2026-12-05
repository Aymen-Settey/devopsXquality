# Conteneur d'analyse — mesures reproductibles

Produit les rapports de `scripts/mesurer.sh` et de `scripts/metriques_oo.py` pour un tag donné, **sur un poste vierge** : il suffit de Docker et d'un clone Git. `mesurer.sh` est lancé **sans modification**, avec les versions d'outils figées de `docs/mesures/v0/contexte.md`.

> **État : étape 1 — backend seulement** (Radon, Lizard, cohesion, métriques orientées objet). Les étapes frontend, securite, gitleaks et sonar arriveront à l'étape 2 ; d'ici là, le conteneur les refuse avec un message.

## Prérequis

- Docker avec Compose v2 (Docker Desktop sous Windows ou macOS).
- Un clone du dépôt **avec ses tags** (`git fetch --tags`).
- Un accès réseau pour le premier build (image Python et outils d'analyse).

## Commande

Depuis la racine du dépôt :

```bash
docker compose -f compose.analyse.yaml build                       # une fois (≈ 2 min, image ≈ 410 Mo)
docker compose -f compose.analyse.yaml run --rm analyse            # mesure TAG (défaut v0-baseline) + comparaison avec v0
docker compose -f compose.analyse.yaml run --rm analyse comparer   # comparaison seule, sur des résultats déjà produits
```

Autre tag ou autre dossier de sortie :

```bash
TAG=v1-final docker compose -f compose.analyse.yaml run --rm analyse                   # Git Bash / Linux / macOS
$env:TAG="v1-final"; docker compose -f compose.analyse.yaml run --rm analyse           # PowerShell
```

## Variables

| Variable | Défaut | Rôle |
|---|---|---|
| `TAG` | `v0-baseline` | Version mesurée (tag ou commit) |
| `ETAPES` | `backend` | Étapes de `mesurer.sh`. Étape 1 : `backend` seulement ; étape 2 : `frontend`, `securite`, `gitleaks`, `sonar` |
| `SORTIE` | `./docs/mesures/conteneur` | Dossier de résultats sur l'hôte ; les rapports vont dans `SORTIE/<TAG>/` |
| `SONAR_TOKEN` | — | Étape 2, étape `sonar` : **uniquement par l'environnement**, jamais écrit dans un fichier |

## Résultats

`SORTIE/<TAG>/`
- `backend/` : `radon-cc.txt/.json`, `radon-mi.txt`, `radon-raw.txt`, `lizard.csv`, `lizard-alertes.txt`, `lizard-total.txt`, `cohesion.txt`, `oo-metriques.csv/.txt` ;
- `contexte.md` : versions et système. La ligne Node est vide à l'étape 1, car Node n'est pas dans l'image. La ligne Lighthouse/Trivy est écrite par `mesurer.sh` même quand ces outils ne tournent pas ;
- `outils-python.txt` : versions exactes de toutes les dépendances Python des outils.

**`docs/mesures/v0/` n'est jamais modifié.** Le dépôt est monté en lecture seule, et le conteneur refuse un dossier de sortie qui contient un `README.md`, ce qui est le cas des dossiers de mesures archivés.

## Comparaison avec v0

Avec `TAG=v0-baseline`, le conteneur compare les rapports backend produits avec `docs/mesures/v0/backend/` (`comparer_backend.py`). Pour chaque rapport, il affiche `IDENTIQUE`, `DIFFÉRENT` (avec les lignes en cause) ou `MANQUANT`. Le code de sortie vaut 1 en cas d'écart ou si rien n'a pu être comparé.

Avant de comparer, il normalise ce qui dépend du système et non de la mesure : `\` et `/` dans les chemins (v0 a été mesuré sous Windows), les fins de ligne, et l'ordre des fichiers (`os.walk` ne parcourt pas les fichiers dans le même ordre sous Windows et sous Linux). Les **valeurs**, elles, doivent être strictement identiques.

Résultat du 04/12/2026 : **les 9 rapports backend (Radon, Lizard, cohesion, `oo-metriques.csv`) sont identiques à v0**.

## Comment ça marche

1. Le dépôt de l'hôte est monté en lecture seule sur `/depot`. Le conteneur en fait un clone de travail (`git clone --shared`), dans lequel `mesurer.sh` retrouve sa racine Git.
2. Un lien `.venv-analyse → /opt/venv-analyse` permet à `mesurer.sh` de trouver les outils de l'image sans modification.
3. `metriques_oo.py` est lancé selon la même méthode qu'en v0 : extraction du tag par `git archive`, puis la même commande.
4. Le clone utilise la branche actuellement extraite sur l'hôte, **dans son dernier commit**. Les modifications non commitées des scripts ne sont pas prises en compte.
5. Le conteneur tourne en **utilisateur non-root** (`analyse`, UID 1000). Un dossier de sortie créé par une ancienne version de l'image (en root) est refusé avec un message : le supprimer et relancer.

## Limites

- **Socket Docker (étape 2).** Trivy, Gitleaks et sonar-scanner sont lancés par `mesurer.sh` avec `docker run`. Le conteneur devra donc accéder au démon Docker de l'hôte (`/var/run/docker.sock`), ce qui revient à avoir des droits root sur l'hôte. C'est acceptable pour un outil local qui n'exécute que notre code, mais pas pour du code inconnu.
- **Lighthouse non comparable (étape 2).** En v0, Lighthouse a été mesuré avec le Chrome de Windows du poste de A. Les scores, surtout de performance, dépendent de la machine et du navigateur. Pour comparer v0 et v1 de façon équitable, il faudra mesurer les deux **avec ce conteneur**.
- **Les bases de vulnérabilités évoluent (étape 2).** npm audit, pip-audit et Trivy interrogent des bases mises à jour chaque jour. Relancer la mesure de v0 plus tard peut donner d'autres chiffres sans que le code ait changé. Ces rapports ne sont donc pas comparés automatiquement à v0.
- **Dépendances indirectes des outils** : `requirements.txt` fige radon, lizard, cohesion et pip-audit, mais pas leurs propres dépendances. Les versions installées sont enregistrées dans `outils-python.txt` à chaque exécution.
- **Hôte Linux** : le dossier `SORTIE` doit être modifiable par l'UID 1000. À l'étape 2, l'accès au socket Docker demandera en plus d'ajouter le groupe du socket (`group_add`).
- **Alertes SonarQube Cloud « Path Traversal » (règle `pythonsecurity:S8707`)** sur `comparer_backend.py` et `scripts/metriques_oo.py` : faux positif assumé. Ce sont des outils en ligne de commande lancés par le développeur sur son propre poste ; les chemins passés en argument sont justement ceux qu'il veut lire ou écrire, et aucune frontière de droits n'est franchie.
- **Git Bash sous Windows** : pour passer un chemin du conteneur avec `-e` (par ex. `-e REFERENCE=/ref`), préfixer la commande par `MSYS_NO_PATHCONV=1`. Sinon, Git Bash convertit `/ref` en chemin Windows.
