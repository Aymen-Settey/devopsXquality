# Images Docker v1 multi-stage (backend et frontend) — taille mesurée

> Mesure de L (Ala Eddine Guidara), 24/12/2026, au commit `04d1d3d` (branche `build/multi-stage`). Ligne du plan d'action Fiabilité : *Image backend trop lourde* (`docs/analyse/plan-action-fiabilite.md`), exigence « Dockerfile multi-stage » de l'énoncé (§ 4.4). Indicateur du contrat qualité : *Indicateur DevOps hors ISO — Taille de l'image Docker du backend* (`docs/contrat-qualite.md`, § 1). Protocole **identique** aux mesures v0 (`docs/mesures/v0/conteneurs/image-naive.md`) et v1 intermédiaire (`image-backend.md`). À refaire sur le tag `v1-final`.

## 1. Résultat

**Backend (`server/Dockerfile`)**

| Mesure | v0 (image naïve) | v1 intermédiaire, mono-stage (`f664f0e`) | **v1 multi-stage (`04d1d3d`)** |
|---|---|---|---|
| **Taille (CONTENT SIZE)** | 8 694 291 696 octets (8,69 Go) | 1 487 469 317 octets (1,49 Go) | **1 486 385 953 octets (1,49 Go)** |
| Écart avec v0 | | −82,9 % | **−82,9 %** |
| Écart avec la v1 intermédiaire | | | −1 083 364 octets (−0,07 %) |
| Seuil du contrat (≤ 5,21 Go) | | atteint | **atteint** |

**Frontend (`infra/frontend/Dockerfile`)**

| Mesure | Avant : serveur Vite de développement (`2336e0b`, `develop`) | **Après : multi-stage, nginx (`04d1d3d`)** | Écart |
|---|---|---|---|
| **Taille (CONTENT SIZE)** | 208 833 968 octets (209 Mo) | **26 130 317 octets (26,1 Mo)** | **−87,5 %** |

Le contrat qualité n'a pas de seuil pour l'image frontend : cette valeur est donnée pour information.

**Lecture.**
- **Backend.** Le multi-stage ne change presque pas la taille. Les trois causes du poids trouvées en v0 (dépendances GPU, cache pip, image de base complète) étaient déjà supprimées dans la v1 intermédiaire, et l'étape de build n'ajoutait que `pip`. Ce qu'il apporte : `pip` est absent de l'image d'exécution (aucun paquet ne peut être installé dans le conteneur qui tourne), et le seul paquet compilé depuis ses sources (`antlr4-python3-runtime`) n'est construit que dans l'étape de build.
- **Frontend.** L'image d'avant contenait Node et `node_modules` (442 Mo décompressés) pour faire tourner le serveur de développement Vite. L'image multi-stage ne contient que nginx et les fichiers compilés (2,0 Mo).

## 2. Contenu des images

| Contrôle | Backend multi-stage | Frontend avant | Frontend multi-stage |
|---|---|---|---|
| Utilisateur | `oliveguard` (uid 10001) | `node` (uid 1000) | `nginx` (uid 101) |
| Outil d'installation de paquets | `pip` absent (« No module named pip ») | `npm` présent | Node et `npm` absents |
| Contenu principal | `/opt/venv` 4,5 Go, `/app` 50 Mo (décompressés) | `node_modules` 442 Mo | `/usr/share/nginx/html` 2,0 Mo |
| Paquets Python | 160 (comme la v1 intermédiaire, `requirements.lock`) | | |
| Image de base d'exécution | `python:3.12-slim` | `node:20-bookworm-slim` | `nginxinc/nginx-unprivileged:1.30.6-alpine` |

## 3. Fonctionnement vérifié

- **Démarrage du backend seul :** `/health` répond 200 (`{"status":"ok","firestore":"ok"}`) **14,0 s** après `docker run`. Un seul essai, avec un sondage toutes les 3 s : l'écart avec les 10,0 s de la v1 intermédiaire (même protocole) est de l'ordre d'un intervalle de sondage et n'est pas interprété.
- **Pile complète (`docker compose up`)**, avec les images construites depuis la branche :
  - 3 services healthy, seed terminé avec le code 0 ;
  - `/`, `/dashboard`, `/login` et les fichiers `/assets/` répondent 200 ;
  - connexion au compte de démonstration (émulateur Auth), puis `GET /alerts` : 7 alertes ;
  - tableau de bord ouvert dans le navigateur par L : 15 analyses, graphiques et 3 vergers affichés.

## 4. Protocole

1. Code exact du commit, sans secret : `git archive 04d1d3d | tar -x -C <dossier>` (aucun `.env` ni `adminsdk.json`). Pour le frontend d'avant : `git archive 2336e0b`.
2. Construction sans cache de build :
   - `docker build --progress=plain --no-cache -t oliveguard-backend:mesure-multistage <dossier>/server`
   - `docker build --progress=plain --no-cache -f <dossier>/infra/frontend/Dockerfile -t oliveguard-frontend:mesure-multistage <dossier>` (même commande pour `mesure-avant`, dans le dossier de `2336e0b`)
3. Taille : `docker image ls` (colonne CONTENT SIZE). Valeur exacte en octets : API du moteur Docker, `GET /images/json?manifests=1`, champ `Manifests[].Size.Content`.
4. Contenu : `docker run --rm --entrypoint sh <image> -c 'id; du -sh …'`.
5. Démarrage : `docker run -d --network oliveguard_default -e FIRESTORE_EMULATOR_HOST=firebase-emulator:8080 -e FIREBASE_AUTH_EMULATOR_HOST=firebase-emulator:9099 …`, puis `curl` sur `/health` toutes les 3 s.

## 5. Environnement et limites

| Élément | Valeur |
|---|---|
| Poste | Windows 11, Intel Core i7-12650H, 24 Go de RAM (le poste des mesures v0 et v1 intermédiaire) |
| Docker Desktop | moteur 29.8.0, stockage d'images containerd |

- **Quelle colonne.** Seule **CONTENT SIZE** (couches compressées, ce qui est poussé et téléchargé) est retenue, comme avant. DISK USAGE (backend 6,44 Go, frontend 92,7 Mo contre 965 Mo) dépend de l'état de décompression de l'image.
- **Durées de build** (sans cache) : backend 1 024 s, dont 522 s de `pip install` ; frontend 55 s (avant : 44 s). Elles dépendent du débit réseau, non mesuré : ce ne sont pas des mesures du contrat.
- **Analyse HTTPS de l'antivirus désactivée** le temps du build (`docs/installation.md`) ; sans effet sur la taille.
- **Premier démarrage de la pile.** Le seed a échoué une fois sur « Connection refused » (port 9099) : c'est le défaut du healthcheck de l'émulateur, déjà corrigé par la PR #46 et absent de `develop` au moment de la mesure. Il est sans lien avec le multi-stage.
- **À refaire sur `v1-final`.**
