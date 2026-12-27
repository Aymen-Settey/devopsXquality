# OliveGuard

[![ci](https://github.com/Aymen-Settey/devopsXquality/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/Aymen-Settey/devopsXquality/actions/workflows/ci.yml)
[![cd](https://github.com/Aymen-Settey/devopsXquality/actions/workflows/cd.yml/badge.svg?branch=main)](https://github.com/Aymen-Settey/devopsXquality/actions/workflows/cd.yml)
[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=Aymen-Settey_devopsXquality&metric=alert_status)](https://sonarcloud.io/summary/overall?id=Aymen-Settey_devopsXquality)

OliveGuard aide les oléiculteurs à surveiller leurs oliviers. L'application reconnaît deux maladies sur la photo d'une feuille (acariose *Aculus olearius* et œil de paon *Spilocaea oleagina*), suit la végétation des parcelles par satellite, analyse des images de drone et organise les traitements.

**Objectif de ce dépôt :** projet « DevOps & IaC × Qualité du Logiciel » (ISAMM, 3INLOG). L'application existait déjà : l'équipe n'ajoute **aucune fonctionnalité**. Elle mesure la qualité, l'améliore, puis empêche qu'elle se dégrade, selon la démarche DMAIC. L'état de départ est le tag `v0-baseline`, l'état final le tag `v1-final`.

| Je veux… | Section |
|---|---|
| essayer l'application en 3 étapes | [Lancer avec Docker Compose](#lancer-avec-docker-compose) |
| développer | [Lancer en local](#lancer-en-local-développement), puis [Lancer les tests](#lancer-les-tests) |
| comprendre pourquoi ma PR est bloquée | [Quality Gate](#quality-gate--ce-qui-bloque-une-fusion) |
| contribuer | [CONTRIBUTING.md](CONTRIBUTING.md) |

## Technologies

| Partie | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite 6, Tailwind CSS 3, React Router 7, Recharts, Leaflet |
| API | Python 3.12, FastAPI, Uvicorn |
| Modèle | TensorFlow / Keras : EfficientNetB0 + CBAM, 3 classes ; DeepForest pour les images de drone |
| Données et comptes | Firebase Firestore et Authentication ; Firebase Emulator Suite en local, en CI et en staging |
| Services externes (facultatifs) | Cloudinary (images), Sentinel Hub (satellite), OpenWeather (météo), Gemini (recommandations) |
| Livraison | Docker, Docker Compose, nginx, GitHub Actions, GHCR |
| Qualité et sécurité | SonarQube Cloud, pytest, Vitest, Lizard, Radon, Lighthouse, axe, Gitleaks, npm audit, pip-audit, Trivy |

```
navigateur ──► frontend (nginx, :3000) ──► API FastAPI (:8000) ──► Firestore
     │                                          ├──► modèle Keras (dans l'image de l'API)
     └──► Firebase Auth et Firestore            └──► services externes facultatifs
```

## Prérequis

- **Avec Docker (conseillé) :** Docker Desktop ou Docker Engine, avec Compose 2.24 ou plus ; environ 10 Go de disque ; ports libres 3000, 8000, 4000, 4400, 4500, 8080 et 9099.
- **Pour développer sans conteneur :** Node.js 22 et Python 3.12 en plus. Docker reste utile pour la base de données locale.

Aucun compte cloud n'est nécessaire.

## Lancer avec Docker Compose

```bash
git clone https://github.com/Aymen-Settey/devopsXquality.git
cd devopsXquality
docker compose up --build
```

Ouvrir **http://localhost:3000**, puis se connecter avec le compte de démonstration `aymen@gmail.tn` / `oliveguard-demo`. Ce compte n'existe que dans l'émulateur local et contient déjà des parcelles, des analyses, des alertes et des plans de traitement.

Le premier build est long (TensorFlow et PyTorch) ; les suivants réutilisent les images. Pour arrêter : `docker compose down` (les données sont gardées), ou `docker compose down -v` (les données sont recréées au prochain démarrage).

Services, commandes utiles, pannes connues et clés des services externes : [docs/installation.md](docs/installation.md).

## Lancer en local (développement)

Le plus simple : la base de données et l'API dans Docker, le frontend sur le poste, avec rechargement à chaque modification. Aucune clé n'est nécessaire.

```bash
docker compose up -d --build backend seed     # API : http://localhost:8000/docs
npm ci
npx vite --mode emulator                      # application : http://localhost:3000
```

Pour lancer aussi l'API sur le poste, sans conteneur :

```bash
docker compose up -d --build firebase-emulator
cd server
python -m venv .venv
source .venv/bin/activate                     # Windows : .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
export FIRESTORE_EMULATOR_HOST=localhost:8080 FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
python main.py
```

- L'API demande une clé de compte de service Firebase, même avec l'émulateur : placer le fichier dans `server/adminsdk.json` (console Firebase, « Comptes de service »). Dans Docker, une clé jetable est créée au démarrage.
- Pour utiliser un vrai projet Firebase, copier `.env.example` en `.env`, le remplir, puis lancer `npm run dev`.
- Réglages de l'API (rôles, limites de requêtes, tâches planifiées) : [docs/configuration-api.md](docs/configuration-api.md).
- Aucun fichier `.env` ni aucune clé ne doit être commité.

## Lancer les tests

```bash
npm test                             # frontend : Vitest et couverture
npx tsc --noEmit                     # types TypeScript

cd server                            # API : pytest et couverture
pip install pytest==9.0.3 pytest-cov==7.1.0
python -m pytest tests --cov=.
```

Toutes les mesures du projet se refont avec un seul script : `scripts/mesurer.sh <ref-git> <dossier-de-sortie> [backend|frontend|securite|sonar|gitleaks …]`. Le conteneur `compose.analyse.yaml` fournit les mêmes versions d'outils à tout le monde ([infra/analyse/README.md](infra/analyse/README.md)).

## Fonctionnement du pipeline

```
branche ──► PR vers develop ──► ci.yml ──► relecture ──► develop ──► PR vers main ──► cd.yml ──► staging
                                 │ un contrôle rouge = pas de fusion                    │
                                 └──────────────────────────────────                    └─ image vulnérable = pas de publication
```

**Intégration continue** ([ci.yml](.github/workflows/ci.yml)), sur chaque PR et chaque fusion dans `develop` ou `main` :

| Job | Rôle |
|---|---|
| `build-frontend`, `build-backend` | Construit le frontend, installe et compile l'API avec des versions figées |
| `test-frontend`, `test-backend` | Lance les tests et vérifie les seuils de couverture et de complexité |
| `analyse-statique` | Vérifie les types TypeScript ; publie la complexité |
| `qualite-frontend` | Vérifie l'accessibilité des pages publiques et la taille du JavaScript |
| `sonar` | Attend le verdict du Quality Gate de SonarQube Cloud |
| `secrets`, `dependances` | Cherche les secrets dans tout l'historique et les dépendances vulnérables |
| `conteneurs-smoke` | Construit les images, démarre toute la pile et lit des données par l'API |
| `publish-artifact` | Après fusion, archive le livrable et les rapports |

**Déploiement continu** ([cd.yml](.github/workflows/cd.yml)), à chaque fusion dans `main` : construction des trois images, analyse Trivy bloquante de celles de l'API et du frontend, publication dans GHCR avec un numéro de version et le SHA du commit, puis déploiement en staging par [`scripts/deploy.sh`](scripts/deploy.sh). Ce script attend que les services soient prêts, teste l'application et revient à la dernière version saine en cas d'échec.

Le staging est décrit par [`infra/compose.staging.yaml`](infra/compose.staging.yaml) et démarre sur la machine du pipeline, puis s'arrête. Chacun peut lancer la même version sur son poste avec la commande donnée dans le résumé du job `deploiement-staging`.

## Quality Gate : ce qui bloque une fusion

| Contrôle | Seuil | Job |
|---|---|---|
| Bugs, vulnérabilités et maintenabilité du nouveau code (SonarQube Cloud) | note **A** aux trois | `sonar` |
| Points sensibles de sécurité du nouveau code | **100 %** relus | `sonar` |
| Couverture du nouveau code | **≥ 80 %** | `sonar` |
| Duplication du nouveau code | **≤ 3 %** | `sonar` |
| Couverture de l'API | **≥ 71 %** au total, **≥ 60 %** par point chaud refondu | `test-backend` |
| Complexité des points chauds refondus | complexité cyclomatique **≤ 15** et **≤ 60** lignes de code par fonction | `test-backend` |
| Couverture des modules de calcul du frontend | **≥ 60 %** par module | `test-frontend` |
| Erreurs de typage | **0** | `analyse-statique` |
| Accessibilité de `/login` et `/signup` | Lighthouse **100**, **0** violation axe | `qualite-frontend` |
| Plus gros fichier JavaScript | **≤ 215 000** octets gzip | `qualite-frontend` |
| Secrets dans l'historique | **0** | `secrets` |
| Dépendances vulnérables | **0** faille élevée ou critique corrigeable (npm, Trivy), **0** faille Python corrigeable hors [exceptions écrites](docs/mesures/v1/securite/dependances.md) | `dependances` |
| Démarrage de la pile complète | tous les services prêts | `conteneurs-smoke` |

Les seuils viennent du [contrat qualité](docs/contrat-qualite.md), qui explique chaque choix. On ne baisse pas un seuil pour faire passer une PR : on corrige, ou on justifie le changement dans une PR à part.

## Règles et sécurité

- **Branches :** `main` et `develop` sont protégées. Toute modification passe par une PR, avec les contrôles au vert et l'accord d'un autre membre. `main` ne reçoit que `develop`.
- **Secrets :** ils restent hors de Git (`.env`, `server/.env`, `server/adminsdk.json`). Gitleaks relit tout l'historique à chaque PR.
- **Dépendances :** versions figées, avec empreintes pour l'API ; Dependabot propose les mises à jour ; npm audit, pip-audit et Trivy les contrôlent.
- **Images :** utilisateur non root, pas d'outil d'installation à l'exécution, analyse Trivy de l'API et du frontend avant publication.

## Contribuer

En bref : une branche depuis `develop`, une ligne du [plan d'action](docs/analyse/plan-action.md), une PR avec la mesure avant et après, les contrôles au vert, la relecture d'un autre membre. La procédure complète est dans [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

| Document | Contenu |
|---|---|
| [docs/fiche-de-cadrage.md](docs/fiche-de-cadrage.md) | Define : contexte, périmètre, équipe |
| [docs/contrat-qualite.md](docs/contrat-qualite.md) | Mesures, valeurs v0 et seuils v1 (ISO/IEC 25010:2023) |
| [docs/mesures/](docs/mesures/) | Mesures v0 et v1, avec les rapports bruts |
| [docs/analyse/plan-action.md](docs/analyse/plan-action.md) | Analyze : causes racines et actions `PA-xx` |
| [docs/IA.md](docs/IA.md) | Usage de l'intelligence artificielle, déclaré par chaque membre |
