# Mesure v0 — Installation manuelle d'OliveGuard en suivant le README

> Défaut ciblé : **D-02 — Environnement non reproductible** (`docs/audit-devops.md`).
> Cette mesure donne la valeur « avant » de la ligne « Temps d'installation » de l'audit.
> Elle sera comparée en v1 à `docker compose up`.

## 1. Résultats en bref

| Indicateur | Valeur v0 |
|---|---:|
| **T1 — durée jusqu'à la page de connexion** (`/login` affichée) | **1 min 44 s** |
| **T2 — durée jusqu'à l'application complète** (API sur `:8000/docs`), temps écoulé | **1 h 48 min 49 s** |
| T2 sans la pause « disque plein » (problème du poste, 20 min 05 s) | **1 h 28 min 44 s** |
| T2 en temps actif (somme des durées des étapes, §4) | **52 min 21 s** |
| Étapes manuelles | **16**, dont **5** absentes du README |
| Erreurs ou obstacles rencontrés | **9** : **4** dus à v0 (README ou configuration), **5** dus au poste |
| Comptes ou services externes | **2** annoncés par le README ; **5** dans la configuration transmise ; **1** indispensable pour démarrer (Firebase) |
| Fichiers de secrets à créer à la main | **3** (`.env`, `server/.env`, `server/adminsdk.json`) |
| Espace disque occupé par l'installation | **≈ 3,5 Go** (environnement Python 3,19 Go + `node_modules` 0,30 Go) |
| Paquets Python réellement installés | **161**, à partir de **16** lignes sans version dans `requirements.txt` |

## 2. Contexte de la mesure

| Élément | Valeur |
|---|---|
| Date | samedi 05/12/2026, de 13:34:29 à 15:23:18 (heure locale) |
| Exécution | Commandes lancées par Claude Code (VS Code) pour le compte d'Ala Eddine Guidara (L), sur son poste. Actions manuelles faites par L : libérer de l'espace disque, activer le MFA Google, créer le projet Firebase et la clé, accepter la fenêtre d'autorisation Windows. Usage déclaré dans `docs/IA.md`. |
| Machine | Windows 11 Famille, Intel Core i7-12650H, 24 Go de RAM |
| Node.js / npm | v22.19.0 / 10.9.3 |
| Python | 3.11.5 au départ, puis 3.12.10 installé pendant la mesure (étape 14) |
| Git | 2.53.0.windows.1 |
| Docker | non utilisé (le README v0 ne le demande pas) |
| Commit mesuré | tag `v0-baseline` = `86d6ff5`, cloné dans un dossier neuf hors du dépôt de travail |
| Antivirus | Avast, avec analyse HTTPS (Web/Mail Shield) active |
| Déjà installés avant la mesure | Node, Python 3.11, Git (leur installation n'est pas comptée) |

## 3. Protocole

1. **Point de départ.** Le chronomètre part au clonage du dépôt dans un dossier neuf (`Desktop\oliveguard-v0`), puis au passage sur `v0-baseline`.
2. **Règle.** Le README de v0 est suivi à la lettre. Le code et le README ne sont pas modifiés. Quand une étape échoue, l'erreur est notée, puis la correction minimale est appliquée et chronométrée.
3. **Identifiants.**
   - Frontend : configuration web Firebase de l'équipe (projet d'Aymen), reçue en privé.
   - Backend : fichier `server/.env` de l'équipe, reçu en privé.
   - Clé de compte de service : générée par L dans **son propre projet Firebase**, faute d'avoir reçu celle de l'équipe. C'est le parcours prévu par le README : *« Firebase project with Firestore enabled »*.
   - Aucun secret n'apparaît dans ce document ni dans Git.
   - Le guide d'installation interne d'Aymen (05/12/2026) n'est **pas** suivi : il décrit `develop` avec l'émulateur.
4. **Mesure du temps.** Les heures de début et de fin de chaque commande sont relevées par la commande elle-même. Les actions manuelles de L sont chronométrées par L.
5. **Points d'arrivée.**
   - **T1** : la page `/login` s'affiche, avec « Welcome Back », les champs e-mail et mot de passe et le bouton « Sign In ». Le rendu est vérifié avec Edge en mode headless. Aucun compte n'est créé.
   - **T2** : `python main.py` démarre, le modèle est chargé et `http://localhost:8000/docs` répond HTTP 200.

## 4. Étapes chronométrées

Colonne « Source » : **README** = étape demandée par le README ; **Hors README** = étape nécessaire mais non documentée.
Colonne « Cause » : **v0** = défaut du projet (README, code ou configuration transmise) ; **poste** = propre à cette machine.

| N° | Source | Commande ou action | Début → fin | Durée | Erreur rencontrée | Cause | Correction appliquée |
|---:|---|---|---|---:|---|---|---|
| 1 | Hors README | `git clone …devopsXquality.git oliveguard-v0` puis `git switch --detach v0-baseline` | 13:34:29 → 13:35:08 | 39 s | `SSL certificate … unable to get local issuer certificate` | poste | `git -c http.sslBackend=schannel clone …` (magasin de certificats Windows, pour cette commande seulement) |
| 2 | README | Lire le README (prérequis, commandes, variables) | — | non mesurée | — | — | — |
| 3 | README | `npm install` | 13:35:14 → 13:35:30 | 16 s | — | — | — |
| 4 | README | Créer `.env` à la racine (6 variables `VITE_FIREBASE_*`) | 13:35:30 → 13:35:41 | 11 s | — | — | — |
| 5 | README | `npm run dev` | 13:35:41 → 13:35:42 | < 1 s | `Port 3000 is in use` : Vite passe sur 3001 | poste | aucune (repli automatique de Vite) |
| 6 | README | Ouvrir l'URL annoncée `http://localhost:5173` | 13:35:42 → **13:36:13 (T1)** | 31 s | Rien n'écoute sur 5173 : `vite.config.ts` impose le port 3000 | v0 | utiliser l'URL affichée dans le terminal (`localhost:3001/login`) |
| 7 | Hors README | `py -3.11 -m venv .venv` (environnement virtuel, pour ne pas modifier le Python du poste) | 13:36:23 → 13:36:31 | 8 s | — | — | — |
| 8 | README | `pip install -r requirements.txt`, essai 1 | 13:36:31 → 13:36:42 | 11 s | `SSL: CERTIFICATE_VERIFY_FAILED` (certificat présenté par Avast) | poste | export des certificats racine Windows dans un fichier PEM, passé à pip par `PIP_CERT` (13:36:42 → 13:37:04, 22 s) |
| 8 b | README | `pip install`, essai 2 | 13:37:10 → 13:41:16 | 4 min 06 s | `OSError: [Errno 28] No space left on device` | poste | pause de 20 min 05 s (13:41:16 → 14:01:21) : L libère de l'espace disque. **Pause non comptée** dans le temps actif. |
| 8 c | README | `pip install`, essai 3 | 14:01:29 → 14:02:58 | 1 min 29 s | — (environnement Python 3.11 de 3,20 Go) | — | — |
| 9 | README | Créer `server/.env` (copie du fichier reçu) | → 13:36:38 | non mesurée séparément | — | — | — |
| 10 | README | `python main.py` | 14:03:18 → 14:03:22 | 4 s | `FileNotFoundError: … 'c:\Coding Projects\zitouni\server\adminsdk.json'` | v0 | voir 11 |
| 11 | Hors README | Remplacer `FIREBASE_SERVICE_ACCOUNT_PATH` par `adminsdk.json` (valeur du README) dans `server/.env` | 14:03 | non chronométrée (< 1 min) | — | — | — |
| 12 | README (prérequis sans procédure) | Activer le MFA Google (devenu obligatoire pour la console Firebase), créer un projet Firebase, activer Firestore, générer et placer la clé `adminsdk.json` | 14:26 → 14:42 | 4 min 32 s (chronométrée par L) | Clé de compte de service absente ; MFA exigé par la console | v0 | création d'un projet Firebase personnel |
| 13 | README | `python main.py` | 14:42:20 → 14:42:29 | 9 s | `SyntaxError: f-string expression part cannot include a backslash` (`routers/analysis.py`, l. 251) : syntaxe propre à Python 3.12, alors que le README annonce « Python ≥ 3.10 » | v0 | voir 14 et 15 |
| 14 | Hors README | `winget install --id Python.Python.3.12 --scope user` | 14:42:40 → 14:56:00 | 13 min 10 s | 1er essai refusé (source à préciser, 12 s) ; installeur téléchargé à 14:43:25, puis attente de la fenêtre d'autorisation Windows | poste | `--source winget` ; autorisation donnée par L |
| 15 | Hors README | Recréer `.venv` avec `py -3.12`, puis `pip install -r requirements.txt` | 14:55:49 → 15:20:53 | 25 min 05 s | — (pip seul : 14:57:32 → 15:20:53 ; environnement de 3,19 Go) | — | — |
| 16 | README | `python main.py` → `http://localhost:8000/docs` | 15:21:51 → **15:23:18 (T2)** | 1 min 27 s | — (« Model loaded successfully », HTTP 200) | — | — |

**Calcul du temps actif.** C'est la somme des durées du tableau, correction des étapes 1 et 8 comprise : 39 + 16 + 11 + 32 + 19 + 22 + 246 + 89 + 4 + 272 + 9 + 790 + 1 505 + 87 = **3 141 s = 52 min 21 s**. L'étape 5-6 compte pour 32 s et l'étape 7-8 pour 19 s. Ce total surestime de 11 s le temps réel, car les étapes 14 et 15 se recouvrent entre 14:55:49 et 14:56:00. Il ne compte pas les étapes 2, 9 et 11 (non chronométrées), ni la pause disque.

## 5. Lecture : ce que cela coûte à l'équipe

1. **Le README ne suffit pas.** Démarrer l'API v0 a demandé **16 étapes manuelles, dont 5 absentes du README**, et **52 min de temps actif**. C'était sur un poste puissant, où Node, Python et Git étaient déjà installés.
2. **Le README est faux sur deux points bloquants.** Il annonce « Python ≥ 3.10 », alors que le code exige **3.12** : corriger cette erreur a coûté **38 min**, entre l'installation de Python et la réinstallation de 3,2 Go de paquets (étapes 14 et 15). Il annonce aussi le port **5173**, alors que l'application écoute sur **3000**.
3. **Démarrer dépend de secrets transmis à la main.** Il faut **3 fichiers** couvrant **5 services**. Le `server/.env` partagé contenait même un chemin propre au poste de l'auteur, et la clé Firebase n'était pas fournie. Sans une personne qui détient les accès, un nouveau membre est bloqué.
4. **L'environnement n'est pas reproductible.** **16 dépendances sans version** deviennent **161 paquets et 3,2 Go**, aux versions du jour (TensorFlow 2.22.0, torch 2.15.0 : voir `pip-freeze-installation-manuelle.txt`). Deux membres qui installent à des dates différentes n'ont pas le même environnement.
5. **Chaque poste ajoute ses propres pannes.** L'antivirus qui intercepte HTTPS, le disque plein et le port déjà occupé ont coûté autant que les défauts de v0. C'est l'argument de la cible v1 : **une seule commande** (`docker compose up`) et un environnement identique pour tous.

## 6. Limites de la mesure

- **Commandes exécutées par un agent.** Les commandes ont été lancées par Claude Code, et non tapées à la main. Les temps de lecture, de recherche d'erreur et de saisie d'un étudiant ne sont donc pas comptés : **52 min est une borne basse**. Seules les actions de l'étape 12 et l'autorisation Windows ont été faites par L.
- **Prérequis déjà présents.** Le poste n'est pas vierge : l'installation de Node, de Python 3.11 et de Git n'est pas comptée.
- **Comptes cloud.** La création du compte Google et du compte Cloudinary d'un vrai nouvel arrivant n'est pas comptée. Seul le projet Firebase l'est (étape 12).
- **Vitesse du réseau.** Les durées d'installation dépendent du débit. L'essai 3 de l'étape 8 a réutilisé des paquets déjà téléchargés à l'essai 2. L'étape 15, en Python 3.12, est en revanche un téléchargement complet.
- **Configuration mixte.** Le frontend utilise la configuration web du projet de l'équipe, et le backend une clé d'un projet personnel. Cela suffit pour atteindre T1 et T2, mais pas pour utiliser l'application de bout en bout. Les fonctions (connexion, analyse d'image, services externes) ne sont pas testées.

## 7. Comment refaire la mesure

1. Sur un poste Windows avec Node ≥ 18, Python et Git, clone le dépôt dans un dossier neuf et passe sur `v0-baseline` (`86d6ff5`).
2. Suis le README de ce tag. Relève l'heure de début et de fin de chaque commande avec `Get-Date -Format HH:mm:ss`.
3. Arrête-toi à T1 (`/login` affichée) et à T2 (`:8000/docs` répond).
4. Compare tes étapes et tes erreurs avec le tableau du §4 : les erreurs classées « v0 » doivent réapparaître, et celles classées « poste » peuvent ne pas se produire.

## 8. Historique

Une première tentative, les 04 et 05/12, avait été faite par un autre agent d'IA (Codex) dans un bac à sable. Elle s'était arrêtée à `npm install`, avec l'erreur `npm error Exit handler never called!`. La présente mesure montre que `npm install` réussit en 16 s sur le poste : l'erreur venait de l'environnement de l'agent, pas de v0. Cette tentative n'est pas retenue (voir `docs/IA.md`) ; elle reste dans l'historique Git (commits `856a002` et `e7a5d03`).
