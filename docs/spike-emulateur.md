# Spike S1 — Firebase Emulator Suite comme base de données locale

**Responsable :** A — Aymen Settey · **Échéance :** mardi S1
**Question :** OliveGuard peut-il fonctionner sur Firestore et Firebase Auth exécutés **en conteneur**, sans base cloud ?
**Décision attendue :** GO (on garde l'application, la persistance est l'émulateur) ou NO-GO (on change d'application avant la fiche de cadrage).

## Ce que le spike ajoute

| Fichier | Rôle |
|---|---|
| `infra/firebase-emulator/Dockerfile` | Image Node 20 + Java 17 + `firebase-tools` |
| `infra/firebase-emulator/firebase.json` | Ports et hôtes des émulateurs (Auth 9099, Firestore 8080, UI 4000) |
| `infra/firebase-emulator/entrypoint.sh` | Démarrage avec import et export automatiques du volume `/data` |
| `compose.emulator.yaml` | Service `firebase-emulator` avec volume de persistance et healthcheck |
| `firebaseConfig.ts` | Connexion aux émulateurs **seulement si** `VITE_USE_EMULATOR=true` ; comportement d'origine inchangé sinon |

Côté backend : **aucune modification**. `firebase-admin` lit `FIRESTORE_EMULATOR_HOST` et `FIREBASE_AUTH_EMULATOR_HOST`.

> Le changement de `firebaseConfig.ts` touche le code applicatif. Il reste sur la branche `spike/firebase-emulator` et ne sera fusionné qu'**après** l'archivage des mesures v0.

## Prérequis

- Docker Desktop démarré (`docker info` répond).
- `.env` (racine) et `server/.env` remplis, et `server/adminsdk.json` remplacé par la **nouvelle** clé (même projet Firebase). L'émulateur utilise le même identifiant de projet (`VITE_FIREBASE_PROJECT_ID`) ; aucune donnée cloud n'est lue ni écrite.

## Déroulé (PowerShell, depuis la racine du dépôt)

**1. Démarrer la base locale** (terminal 1)
```powershell
docker compose -f compose.emulator.yaml up --build
```
Attendre `All emulators ready!`, puis ouvrir http://localhost:4000 (Emulator UI).

**2. Démarrer l'API sur la base locale** (terminal 2)
```powershell
cd server
$env:FIRESTORE_EMULATOR_HOST = "localhost:8080"
$env:FIREBASE_AUTH_EMULATOR_HOST = "localhost:9099"
..\.venv\Scripts\python main.py
```

**3. Démarrer le frontend sur la base locale** (terminal 3)
```powershell
npx vite --mode emulator
```
Le mode `emulator` charge `.env.emulator` (`VITE_USE_EMULATOR=true`), sans dépendre d'une variable de terminal.

**Vérifier qu'on est bien sur l'émulateur, avant toute saisie :**
- bandeau « Running in emulator mode » en bas de la page http://localhost:3000 ;
- DevTools → Network : les requêtes partent vers `localhost:9099` et `localhost:8080`, jamais vers `identitytoolkit.googleapis.com` ni `firestore.googleapis.com` ;
- après inscription, l'utilisateur apparaît dans l'onglet Authentication de http://localhost:4000.

**4. Créer un compte et des données.** S'inscrire avec `aymen@gmail.tn` : c'est l'e-mail attendu par `server/seed.py`. Puis, dans le terminal 2 (API arrêtée, mêmes variables) :
```powershell
..\.venv\Scripts\python seed.py
```

**5. Tester la persistance.**
```powershell
docker compose -f compose.emulator.yaml stop
docker compose -f compose.emulator.yaml up
```
Le compte et les données doivent toujours être là : ils ont été exportés dans le volume `emulator-data` à l'arrêt.

## Résultats

| # | Critère | Attendu | Résultat | Remarque |
|---|---|---|---|---|
| 1 | Image construite, émulateurs prêts | `All emulators ready!` | OK | Image : 1,07 Go · `firebase-tools` 13.35.1 · prêt en ~20 s |
| 2 | Inscription | Utilisateur visible dans l'onglet Authentication de l'UI | OK | |
| 3 | Connexion | Accès au tableau de bord | OK | |
| 4 | Écriture Firestore depuis le frontend | Document visible dans l'onglet Firestore | OK | |
| 5 | Appel authentifié à l'API (ex. historique, traitements) | Pas de 401 ; jeton de l'émulateur accepté | OK | Aucune modification du backend |
| 6 | `seed.py` sur l'émulateur | Parcelles et analyses visibles dans l'application | OK | |
| 7 | Persistance après redémarrage | Données conservées | OK | Après la correction de l'export (voir « Problèmes rencontrés ») |
| 8 | Aucune donnée écrite dans le projet cloud | Console Firebase inchangée | OK | Vérifier qu'aucune parcelle de test n'a été écrite par le premier essai |

**Décision : GO** — le 01/12/2026 — A (Aymen Settey). La persistance de l'application est assurée en local par la Firebase Emulator Suite ; ce choix figure dans la fiche de cadrage.

## Problèmes rencontrés

| Problème | Cause | Correction |
|---|---|---|
| Données perdues après redémarrage (critère 7) | L'export à l'arrêt visait `/data`, le point de montage du volume. `firebase-tools` supprime puis recrée le dossier d'export, ce qui échoue sur un point de montage : `Export failed: EBUSY: resource busy or locked, rmdir '/data'` | Export et import dans le sous-dossier `/data/export` (`entrypoint.sh`) |
| L'application affichait des données alors que l'émulateur était vide (0 utilisateur, 0 document) | Le serveur de développement avait été lancé sans `VITE_USE_EMULATOR` : il utilisait toujours le projet Firebase **cloud**. Une variable `$env:` ne vaut que pour le terminal qui l'a définie. | Mode Vite dédié (`.env.emulator`, `npx vite --mode emulator`) et vérifications explicites avant toute saisie |

## Limites connues (à traiter en S2, par L)

- Le backend charge encore un fichier de compte de service (`credentials.Certificate`) au démarrage, même contre l'émulateur. Pour un poste vierge sans identifiants, il faudra une clé jetable générée au démarrage du conteneur (jamais commitée), ou une initialisation sans clé en mode émulateur.
- L'analyse d'image envoie toujours les fichiers à Cloudinary (cloud). Il faudra un stockage local derrière une variable d'environnement.
- Sentinel Hub, OpenWeather et Gemini restent des appels cloud : prévoir des simulations pour la CI et la démo.
