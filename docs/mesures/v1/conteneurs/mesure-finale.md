# Démarrage de l'application — mesure v1 finale

> Mesure de L (Ala Eddine Guidara), 26/12/2026, sur le commit `642c47e` (develop, après les fusions de #88 et #89), validé comme version mesurée par A. Poste de L : Windows 11, Docker 29.8.0, Docker Compose 5.5.1. Contrat qualité, § 1 : lignes *Disponibilité* et *Indicateurs DevOps*.

## 1. Résultat

| Mesure | v0 | Cible v1 | **v1** | Atteint |
|---|---|---|---|---|
| Durée de `docker compose up -d --wait`, images déjà construites | (pas de conteneur : 16 étapes manuelles, 1 h 29) | — | **28,7 s** | — |
| Étapes pour démarrer | 16 | ≤ 3 | **3** : clone, `.env`, `docker compose up` | ✅ |
| Services « healthy » au démarrage | 0/3 | 3/3 | **3/3** : `backend`, `firebase-emulator`, `frontend` | ✅ |
| Réponse de `GET /health` | pas d'endpoint | 200 | **200** `{"status":"ok","firestore":"ok"}` | ✅ |
| Taille de l'image backend, colonne **CONTENT SIZE** | 8,69 Go (image naïve) | ≤ 5,21 Go | **1,49 Go** (`oliveguard-backend:local`), soit −82,9 % | ✅ |

- **La colonne lue est CONTENT SIZE**, comme en v0 (`docs/contrat-qualite.md`, notes). `docker image ls` affiche aussi DISK USAGE, à 6,44 Go pour la même image : cette valeur change selon que l'image a déjà été lancée, elle n'est pas comparable.
- Le service `seed` (données de démonstration) s'arrête après son travail (« Exited ») : c'est prévu, il ne compte pas parmi les 3 services.
- Autres images construites : frontend 34,9 Mo, émulateur Firebase 1,18 Go. Ces valeurs viennent de la colonne affichée par `--format {{.Size}}` et sont données à titre indicatif : seule l'image backend a une cible.

## 2. Commandes

Depuis la racine du dépôt, sur `develop` à `642c47e`. Le seul fichier non suivi présent, `docs/tableau-de-bord.md`, n'entre dans aucune image.

```bash
docker compose build              # 1 min 52 (couches en partie en cache)
time docker compose up -d --wait  # real 0m28.732s
docker compose ps
curl -s http://localhost:8000/health
docker image ls oliveguard-backend:local
```

Sortie de `docker compose ps` :

```
SERVICE             STATUS
backend             Up 16 seconds (healthy)
firebase-emulator   Up 27 seconds (healthy)
frontend            Up 5 seconds (healthy)
```

Sortie de `docker image ls oliveguard-backend:local` :

```
IMAGE                      ID             DISK USAGE   CONTENT SIZE   EXTRA
oliveguard-backend:local   9e21c9578866       6.44GB         1.49GB   U
```

## 3. Limites

- **Une seule exécution**, images déjà construites. La durée ne comprend ni le clone ni le premier build.
- **Ce n'est pas la mesure de la durée d'installation du contrat.** Celle-ci suit le protocole de `docs/mesures/v0/conteneurs/demarrage-manuel.md` (16 étapes, 1 h 29 en v0) et doit se faire sur un poste vierge, premier build compris. Elle n'a pas été rechronométrée : seul le nombre d'étapes (3) est vérifié ici.
