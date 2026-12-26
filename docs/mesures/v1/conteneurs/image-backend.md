# Image Docker du backend v1 — taille mesurée (mesure intermédiaire)

> Mesure de L (Ala Eddine Guidara), 23/12/2026, au commit `f664f0e` (`server/Dockerfile`, `server/requirements.lock` et `server/.dockerignore` identiques à ceux de `build/compose`, PR #41). Ligne du contrat qualité : *Indicateur DevOps hors ISO — Taille de l'image Docker du backend* (`docs/contrat-qualite.md`, §1). Protocole **identique** à la mesure v0 (`docs/mesures/v0/conteneurs/image-naive.md`, PR #31). À refaire sur le tag `v1-final`.

## 1. Résultat

| Mesure | v0 (image naïve) | **v1 (`server/Dockerfile`)** | Écart |
|---|---|---|---|
| **Taille de l'image (`docker image ls`, colonne CONTENT SIZE)** | 8,69 Go (8 694 291 696 octets) | **1,49 Go (1 487 469 317 octets)** | **−82,9 %** |
| Seuil du contrat (baisse ≥ 40 %) | ≤ 5,21 Go (5 216 575 017 octets) | **atteint** | |
| DISK USAGE (`docker image ls`) | 8,69 Go après le build, 23,5 Go après le premier `docker run` | 6,44 Go (6 438 517 509 octets), après le build et après un `docker run` | non comparable (voir § 5) |
| Durée du `pip install` dans le build | 3 617 s | 641 s | dépend du réseau (voir § 5) |

**Lecture.** La cible de taille est atteinte : les trois causes trouvées en v0 sont supprimées par l'image `slim`, PyTorch CPU et `pip --no-cache-dir`. Le `server/Dockerfile` mesuré ici est encore **mono-stage**. Le Dockerfile multi-stage, exigé par l'énoncé (§ 4.4) et prévu dans le plan d'action (ligne « Image backend trop lourde »), suit dans une PR dédiée, pour `server/Dockerfile` et `infra/frontend/Dockerfile`, avec une nouvelle mesure de la taille selon le même protocole. La valeur de ce document reste la mesure intermédiaire.

## 2. D'où vient le poids, et ce qui a disparu

Mesuré dans le conteneur (`du -sh`), à comparer au § 3 de la mesure v0 :

| Contenu | v0 | v1 | Pourquoi |
|---|---|---|---|
| `site-packages` (paquets Python) | 8,8 Go | 4,5 Go | |
| ↳ bibliothèques NVIDIA (`nvidia/`) | 3,0 Go | **absentes** | PyTorch CPU (`torch==2.16.0+cpu`, index `download.pytorch.org/whl/cpu`) |
| ↳ `triton` | 1,0 Go | **absent** | idem |
| ↳ `tensorflow` | 2,1 Go | 2,1 Go | inchangé |
| ↳ `torch` | 1,2 Go (version CUDA) | 862 Mo (version CPU) | |
| Cache pip | 3,8 Go | **absent** | `pip install --no-cache-dir` |
| Image de base | `python:3.12` (≈ 1,2 Go, outils de compilation) | `python:3.12-slim` | |
| Code (`/app`), dont le modèle de 51,7 Mo | 50 Mo | 50 Mo | inchangé |

160 paquets installés, versions figées avec leurs empreintes par `server/requirements.lock` : `pip-freeze-image-v1.txt`. Versions principales : tensorflow 2.22.1, torch 2.16.0+cpu, deepforest 2.1.0, fastapi 0.168.4.

## 3. Autres constats

- **Utilisateur :** l'API tourne sous `uid=10001` (`oliveguard`), non root.
- **Démarrage :** `/health` répond 200 **10,0 s** après `docker run` (sondage toutes les 3 s, conteneur relié à l'émulateur Firebase de `compose.yaml`). En v0, le démarrage était vérifié sur `/docs` avec des secrets réels : les deux valeurs ne sont pas comparées.

## 4. Protocole

1. Code exact du commit, sans secret : `git archive f664f0e server | tar -x -C <dossier>` (aucun `.env` ni `adminsdk.json`).
2. Construction sans cache de build :
   `docker build --progress=plain --no-cache -t oliveguard-backend:mesure-v1 <dossier>/server`
3. Taille : `docker image ls oliveguard-backend:mesure-v1` (colonne CONTENT SIZE). Valeur exacte en octets : API du moteur Docker, `GET /images/json?manifests=1`, champ `Manifests[].Size.Content` (même source que la colonne CONTENT SIZE ; `docker image inspect --format '{{.Size}}'` donne DISK USAGE).
4. Contenu : `docker run --rm --entrypoint sh oliveguard-backend:mesure-v1 -c 'du -sh …'` et `pip freeze` → `pip-freeze-image-v1.txt`.
5. Démarrage : `docker run -d --network oliveguard_default -e FIRESTORE_EMULATOR_HOST=firebase-emulator:8080 -e FIREBASE_AUTH_EMULATOR_HOST=firebase-emulator:9099 …`, puis `curl` sur `/health` toutes les 3 s.

## 5. Environnement et limites

| Élément | Valeur |
|---|---|
| Poste | Windows 11, Intel Core i7-12650H, 24 Go de RAM (le poste de la mesure v0) |
| Docker Desktop | moteur 29.8.0, stockage d'images containerd |
| Image de base | `python:3.12-slim` (Python 3.12) |

- **Quelle colonne.** Comme en v0, seule **CONTENT SIZE** (couches compressées, ce qui est poussé et téléchargé) est retenue. DISK USAGE dépend de l'état de décompression de l'image : ici, le build l'a décompressée (étape « unpacking », 98,5 s), d'où 6,44 Go dès la fin du build.
- **Durée du `pip install`.** 641 s contre 3 617 s, mais la durée dépend du débit réseau (non mesuré ici) ; comme en v0, ce n'est pas une mesure du contrat. Durée totale du build sans cache : 845 s.
- **Analyse HTTPS de l'antivirus désactivée** le temps du build (sinon `CERTIFICATE_VERIFY_FAILED`, `docs/installation.md`) ; sans effet sur la taille.
- **Mesure intermédiaire.** Elle porte sur le commit `f664f0e`, pas sur `v1-final`. Le Dockerfile et les dépendances étant figés, la re-mesure sur `v1-final` devrait donner la même taille, à vérifier.
