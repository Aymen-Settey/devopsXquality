# Installer et lancer OliveGuard avec Docker Compose

**Responsable :** L (Ala Eddine Guidara) · **Phase DMAIC :** Improve · **Mesure visée :** nombre d'étapes d'installation (16 en v0, cible 3 : `docs/contrat-qualite.md`)

Ce guide remplace, pour une installation locale, les 16 étapes manuelles de v0 (`docs/mesures/v0/conteneurs/demarrage-manuel.md`). Il ne demande **aucun identifiant cloud** : la base de données et l'authentification sont la Firebase Emulator Suite, en conteneur.

## Prérequis

- Docker Desktop (ou Docker Engine) avec Docker Compose 2.24 ou plus, démarré (`docker info` répond).
- Environ 10 Go d'espace disque libre pour les images.
- Ports libres sur le poste : 3000 (frontend), 8000 (API), 4000, 4400, 4500, 8080 et 9099 (émulateurs).

## Les étapes

Le contrat qualité vise **≤ 3 étapes** : clone, `.env`, `docker compose up`. Avec l'émulateur, l'étape `.env` devient facultative (voir « Limites connues ») :

```bash
# 1. Récupérer le code
git clone https://github.com/Aymen-Settey/devopsXquality.git
cd devopsXquality

# 2. (facultatif) Clés des services cloud : copier server/.env.example en server/.env et le remplir

# 3. Construire et lancer
docker compose up --build
```

Puis ouvrir **http://localhost:3000** et se connecter avec le **compte de démonstration** :

| E-mail | Mot de passe |
|---|---|
| `aymen@gmail.tn` | `oliveguard-demo` |

Ce compte n'existe que dans l'émulateur local. Il est déjà rempli : 3 parcelles, 15 analyses, 30 jours d'indices de végétation par parcelle, 7 alertes, 3 plans de traitement, 8 journaux de traitement et 2 inspections drone. Les données viennent de `server/seed.py` (script de v0, inchangé), lancé par le service `seed` au premier démarrage. Aux démarrages suivants, il ne les duplique pas. On peut aussi créer son propre compte depuis la page d'inscription : il sera vide.

Le premier build est long, car il télécharge TensorFlow et PyTorch. Les lancements suivants réutilisent les images. Compose démarre les services dans l'ordre et attend que chacun soit prêt (`healthy`) avant le suivant : émulateur Firebase, puis API, puis frontend.

## Ce qui tourne

| Service | Adresse | Rôle |
|---|---|---|
| `frontend` | http://localhost:3000 | Application web (Vite, mode `emulator`) |
| `backend` | http://localhost:8000/docs | API FastAPI et documentation interactive ; état de santé : http://localhost:8000/health |
| `firebase-emulator` | http://localhost:4000 | Interface de l'émulateur : comptes (Authentication) et données (Firestore) |
| `seed` | — | Tâche ponctuelle : crée le compte de démonstration et ses données, puis s'arrête (`Exited (0)` dans `docker compose ps -a`) |

**Vérifier qu'on est bien sur l'émulateur :** le bandeau « Running in emulator mode » s'affiche en bas de l'application, et les comptes créés apparaissent dans l'onglet Authentication de http://localhost:4000.

## Commandes utiles

```bash
docker compose ps                 # état des services (healthy / starting / unhealthy)
curl http://localhost:8000/health # 200 {"status": "ok"} ; 503 si l'API ne joint pas Firestore
docker compose logs -f backend    # journaux de l'API
docker compose down               # arrêt ; les comptes et les données restent dans le volume
docker compose down -v            # arrêt et suppression des données ; le seed les recrée au prochain up
```

## Staging : déploiement d'une version taguée

La machine de staging ne construit rien : elle lance des images déjà construites et taguées (`infra/compose.staging.yaml`), avec le même compte de démonstration.

```bash
scripts/deploy.sh v1.2.0
```

- Le script démarre la version, attend que tous les services soient « healthy » (60 s au plus, variable `WAIT_TIMEOUT`), puis vérifie `/health`, le frontend et le seed.
- En cas d'échec, il revient seul à la dernière version saine et sort avec le code 1.
- Images : `oliveguard-backend`, `oliveguard-frontend` et `oliveguard-firebase-emulator`, au tag demandé. `IMAGE_REGISTRY` (vide par défaut) donne le préfixe d'un registre, terminé par « / ».
- La dernière version saine et l'historique des déploiements sont dans `~/.oliveguard-staging/` (variable `STAGING_STATE_DIR`).
- Arrêter d'abord la pile locale (`docker compose down`) : les deux publient les mêmes ports.

Mesure du retour arrière : `docs/mesures/v1/fiabilite/retour-arriere.md`.

## En cas d'échec du build

**`CERTIFICATE_VERIFY_FAILED` pendant `pip install` ou `npm ci`.** Un antivirus ou un proxy qui inspecte le HTTPS remplace les certificats des sites par les siens, et les conteneurs ne lui font pas confiance. C'est le cas d'Avast avec l'option « Analyse HTTPS » du Bouclier Web. Il faut désactiver cette option le temps du build, ou utiliser un réseau sans inspection. Vérification sous Windows : si l'émetteur du certificat de https://pypi.org dans le navigateur est l'antivirus et non une autorité publique, c'est cette cause.

## Limites connues

- **Services cloud.** Cloudinary (images analysées), Sentinel Hub (satellite), OpenWeather (météo) et Gemini (recommandations) restent des services cloud. Sans leurs clés, les fonctions qui les appellent échouent. Seul Gemini a une réponse de secours (mesure v0 de tolérance aux pannes : 1/5). Pour les activer, copier `server/.env.example` en `server/.env` et remplir les clés : Compose le lit s'il existe.
- **Clé jetable.** `server/config.py` exige une clé de compte de service, même avec l'émulateur. Le conteneur de l'API en génère une au démarrage (`server/docker-entrypoint.sh`) : une paire RSA aléatoire, sans lien avec un projet Firebase réel, dans `/tmp` du conteneur. Elle n'est jamais dans l'image ni dans Git.
