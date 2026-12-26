# Image Docker « naïve » du backend v0 — taille de référence

> Mesure de L (Ala Eddine Guidara), 06-07/12/2026. Ligne du contrat qualité : *Indicateur DevOps hors ISO — Taille de l'image Docker du backend* (`docs/contrat-qualite.md`, §1).

## 1. Résultats en bref

| Mesure | Valeur |
|---|---|
| **Taille de l'image (`docker image ls`, colonne CONTENT SIZE)** | **8,69 Go** (8 694 291 696 octets) |
| Taille décompressée sur le disque (DISK USAGE − CONTENT SIZE, après un premier `docker run`) | 14,76 Go (23 454 862 576 − 8 694 291 696 octets) |
| Paquets Python installés (`pip freeze`) | 179 (pour 16 lignes de `requirements.txt`, aucune version figée) |
| Durée du `pip install` dans le build | 3 617 s ≈ **1 h 00 min** |
| Démarrage du conteneur → `GET /docs` = 200 | **13 s** |
| `GET /health` | **404** (aucun endpoint de santé en v0) |

**Seuil v1 du contrat :** baisse d'au moins 40 % → CONTENT SIZE **≤ 5,21 Go** (8 694 291 696 × 0,6 ≈ 5 216 575 017 octets).

## 2. Pourquoi une image « naïve »

v0 n'a **aucun Dockerfile** : il n'existe pas de taille « avant ». Pour mesurer le gain de l'image optimisée de v1, on construit l'image qu'écrirait un développeur qui suit le README v0 à la lettre (`cd server ; pip install -r requirements.txt ; python main.py`).

La recette (`infra/mesure-v0/Dockerfile.naif`, commentaires retirés) tient en 6 lignes :

```dockerfile
FROM python:3.12
WORKDIR /app
COPY . .
RUN pip install -r requirements.txt
EXPOSE 8000
CMD ["python", "main.py"]
```

Choix et justifications :

| Choix | Justification |
|---|---|
| `python:3.12` et non `3.10` | Le README dit « ≥ 3.10 », mais v0 ne démarre pas en 3.11 (`SyntaxError`, `routers/analysis.py` l. 251 — `demarrage-manuel.md`). 3.12 est la plus petite version qui fonctionne. |
| Image complète, pas `slim` | C'est l'image Python par défaut. `slim` est une optimisation à mesurer en v1. |
| `pip install` sans option | Ligne exacte du README. |
| `python main.py` | Ligne exacte du README ; `main.py` écoute déjà sur `0.0.0.0:8000`. |

**Rien n'a été ajouté pour gonfler l'image** : pas de paquet supplémentaire, pas d'outil de compilation, pas de couche inutile. Les optimisations absentes (image `slim`, multi-stage, `.dockerignore`, `pip --no-cache-dir`, index PyTorch CPU) sont celles que v1 doit mesurer.

## 3. D'où vient le poids

Mesuré dans le conteneur (`du -sh`) :

| Contenu | Taille | Remarque |
|---|---|---|
| `site-packages` (paquets Python) | 8,8 Go | dont le détail ci-dessous |
| ↳ bibliothèques NVIDIA (`nvidia/`) | **3,0 Go** | CUDA, cuDNN, NCCL… tirées par PyTorch (`deepforest`). **Inutiles** : le serveur n'a pas de GPU, le journal du conteneur affiche `failed call to cuInit: CUDA error` |
| ↳ `tensorflow` | 2,1 Go | |
| ↳ `torch` (version `2.15.0+cu132`, compilée pour CUDA) | 1,2 Go | |
| ↳ `triton` (compilateur GPU de PyTorch) | 1,0 Go | inutile sans GPU |
| **Cache pip (`/root/.cache/pip`)** | **3,8 Go** | laissé dans l'image faute de `--no-cache-dir` |
| Image de base `python:3.12` (Debian trixie + outils de compilation) | ≈ 1,2 Go | couches de `docker history` : 134 + 65 + 202 + 709 + 20 + 73 Mo |
| Code v0 (`/app`), dont le modèle `olive_model_best.keras` (51,7 Mo) | 50 Mo | |

**Lecture.** Environ 7,8 Go de la taille décompressée (cache pip 3,8 Go + NVIDIA 3,0 Go + triton 1,0 Go) ne servent à rien en production sur un serveur sans GPU. Ce sont les pistes de réduction pour v1, à confirmer par mesure : `--no-cache-dir`, PyTorch CPU, image `slim`, multi-stage.

## 4. Protocole

1. Code exact du tag, sans secret : `git archive v0-baseline server | tar -x -C <dossier>` (aucun `.env` ni `adminsdk.json` dans le tag).
2. Construction sans cache de build :
   `docker build --progress=plain --no-cache -f infra/mesure-v0/Dockerfile.naif -t oliveguard-backend:naif-v0 <dossier>/server`
3. Taille : `docker image ls oliveguard-backend` (colonnes DISK USAGE et CONTENT SIZE) et `docker image inspect --format '{{.Size}}'`.
4. Contenu : `docker run --rm oliveguard-backend:naif-v0 sh -c 'du -sh …'` et `pip freeze` → `pip-freeze-image-naive.txt`.
5. Démarrage : `docker run -d -p 8000:8000 --env-file server/.env -v adminsdk.json:/app/adminsdk.json:ro …`, puis `curl` sur `/docs` toutes les 3 s. Les secrets viennent du clone de mesure local et ne sont ni copiés dans l'image ni versionnés.

## 5. Environnement

| Élément | Version |
|---|---|
| Poste | Windows 11, i7, 24 Go de RAM |
| Docker Desktop | moteur 29.8.0, buildx 0.37.1, stockage d'images containerd (`overlayfs`, snapshotter containerd), noyau WSL2 6.6.87.2 |
| Image de base | `python:3.12@sha256:b6c8b3cdda79aab46623f5a2c4a2262cc0f01d430dd5aab7f704c6f39d4bb1ba` (Python 3.12.16) |
| Versions principales installées | tensorflow 2.22.0, torch 2.15.0, deepforest 2.1.0, fastapi 0.165.2, numpy 2.5.5 |

## 6. Limites

- **Quelle colonne mesurer.** Avec le stockage containerd de Docker 29, `docker image ls` affiche deux tailles. **DISK USAGE** varie selon que l'image a déjà été décompressée ou non (8,69 Go juste après le build, 23,5 Go après le premier `docker run`) : elle n'est pas comparable. **CONTENT SIZE** (couches compressées, ce qui est poussé et téléchargé) est stable : c'est la valeur retenue. v1 doit être mesurée avec la même colonne.
- **Dépendances non figées.** `requirements.txt` v0 ne fixe aucune version : un nouveau build installera d'autres versions, et la taille changera. Les versions de cette mesure sont dans `pip-freeze-image-naive.txt`. Ce n'est pas le même ensemble que l'installation manuelle sous Windows (161 paquets, `pip-freeze-installation-manuelle.txt`), car les paquets NVIDIA ne s'installent que sous Linux.
- **Durée totale du build non retenue.** Le `pip install` a pris 3 617 s et l'export des couches 807 s. La décompression finale de l'image a été ralentie par le manque d'espace disque du poste ; la durée de bout en bout n'est donc pas représentative. La durée de build n'est pas une mesure du contrat.
- **Débit réseau.** Les téléchargements se sont faits entre 0,4 et 1,6 Mo/s : la durée du `pip install` dépend fortement de la connexion.

## 7. Comment refaire la mesure

```bash
git archive v0-baseline server | tar -x -C /tmp/naif
docker build --no-cache -f infra/mesure-v0/Dockerfile.naif -t oliveguard-backend:naif-v0 /tmp/naif/server
docker image ls oliveguard-backend        # lire CONTENT SIZE
```

Prévoir environ 25 Go libres (cache de build + image compressée + image décompressée) et une heure de téléchargement à 1 Mo/s.
