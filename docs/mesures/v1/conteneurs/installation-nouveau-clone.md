# Installation depuis un nouveau clone, sans cache — essai v1

> Essai de L (Ala Eddine Guidara), 26/12/2026, 23:20 → 23:38, sur le commit `1f6ace3` (develop). Poste de L : Windows 11, Intel Core i7-12650H, 24 Go de RAM, Docker 29.8.0, Docker Compose 5.5.1. Contrat qualité, § 1 : lignes *Disponibilité* et *Indicateurs DevOps*. Plan d'action : PA-11.

**Ce n'est pas un poste vierge.** C'est le poste des mesures, avec un nouveau clone dans un dossier vide et une construction sans cache. La répétition sur un poste vierge (PA-11) reste à faire.

## 1. Résultat

| Étape | Commande | Durée | Code de sortie |
|---|---|---|---|
| Clone | `git clone https://github.com/Aymen-Settey/devopsXquality.git` | 11,2 s | 0 |
| Construction des images | `docker compose -p essai-vierge build --no-cache --pull` | 1 048,7 s (17 min 29 s) | 0 |
| Démarrage | `docker compose -p essai-vierge up -d --wait` | 29,2 s | 0 |
| **Total** | | **1 089,2 s (18 min 9 s)** | |

- **Aucun fichier à créer.** Sans `server/.env` (`required: false` dans `compose.yaml`) ni `server/adminsdk.json`, l'application démarre sur l'émulateur Firebase avec ses données de démonstration.
- **Services :** `firebase-emulator`, `backend` et `frontend` sont « healthy ». `seed` se termine (« Exited ») après avoir rempli l'émulateur, comme prévu.
- **Vérifications :** `GET http://localhost:8000/health` → 200 ; `GET http://localhost:3000/` → 200.
- **Le démarrage seul** (29,2 s) est du même ordre que la mesure finale sur `642c47e` (28,7 s, `mesure-finale.md`).
- **La construction représente 96 % du total.** Elle est dominée par le backend (TensorFlow et PyTorch). Sur un autre poste, sa durée dépend surtout de la connexion et du processeur : la valeur n'est pas transposable telle quelle.

## 2. Protocole

1. Images de base retirées avant l'essai, pour qu'elles soient téléchargées : `python:3.12-slim` retirée ; `node:20-bookworm-slim` et `nginx:1.30.9-alpine-slim` n'étaient pas présentes sous ces noms. Elles ont été téléchargées pendant la construction (`--pull`).
2. Clone dans un dossier vide, hors du dépôt de travail.
3. `--no-cache` : aucune couche déjà construite n'est réutilisée.
4. `-p essai-vierge` : nom de projet séparé, donc des volumes neufs (base de l'émulateur vide au départ, remplie par `seed`).
5. Durées prises par le script (`date +%s.%N` avant et après chaque commande), à la décimale.
6. Après l'essai : `docker compose -p essai-vierge down -v`.

## 3. Limites

- **Même poste que les mesures.** Docker Desktop, Git et le moteur étaient déjà installés et configurés ; leur installation n'est pas comptée. Des couches d'images partagées avec d'autres images du poste ont pu ne pas être retéléchargées.
- **Un seul essai.** La durée de construction varie avec le réseau ; elle n'est pas comparée à un seuil.
- **La taille affichée en fin d'essai (6,44 Go) est la colonne DISK USAGE**, pas CONTENT SIZE : la valeur de référence de l'image backend reste 1,49 Go (`mesure-finale.md`, § 1).
- L'image `oliveguard-backend:local` porte un nom fixe dans `compose.yaml` : l'essai a remplacé l'image locale de même nom par celle construite à `1f6ace3`.
