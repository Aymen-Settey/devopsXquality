# Analyze — Ishikawa : fiabilité

**Responsable :** L (Ala Eddine Guidara) · **Version analysée :** tag `v0-baseline` (commit `86d6ff5`) · **Phase DMAIC :** Analyze (§3.2)

Deux défauts dominants dans mon périmètre :
1. **L'application ne démarre pas sur un poste vierge** (défaut D-02 de `docs/audit-devops.md`). En suivant le README, il a fallu **16 étapes manuelles, dont 5 absentes du README**, et **1 h 28 min 44 s** (sans la pause « disque plein »). La mesure a rencontré **9 obstacles**, dont 4 dus à v0 (`docs/mesures/v0/conteneurs/demarrage-manuel.md`). Aucun conteneur n'existe : **0 service sur 3** est déclaré « healthy ».
2. **Une panne d'un service externe se propage à l'utilisateur.** **1 service sur 5** est toléré (`docs/mesures/v0/fiabilite/tolerance-pannes.md`). Firebase coupé donne une erreur 500 après **290 s** ; Sentinel Hub coupé, une 500 après **66 s** ; Cloudinary coupé fait perdre le diagnostic ; OpenWeather coupé renvoie la clé d'API dans l'erreur. Seul Gemini a un repli.

**Catégories (6M adaptés au logiciel, les mêmes que `ishikawa-backend.md`) :**
- **Méthodes** : façon de travailler, processus ;
- **Main-d'œuvre** : équipe, compétences, organisation ;
- **Matière** : le code, ses dépendances et sa configuration ;
- **Milieu** : contexte du projet, services externes et postes de travail ;
- **Moyens** : outils ;
- **Mesure** : ce qui était mesuré ou surveillé, ou non.

Chaque cause est reliée à un **fait vérifiable** et, pour les causes organisationnelles, à la **pratique DevOps** qui la corrige.

---

## 1. L'application ne démarre pas sur un poste vierge

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["README seul, jamais revu avec le code"]
        M2["Secrets transmis à la main<br/>3 fichiers"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Un seul auteur : savoir non écrit"]
    end
    subgraph Milieu["Milieu"]
        E1["Firestore et Auth seulement dans le cloud"]
        E2["Pannes propres à chaque poste : 5 obstacles"]
    end
    subgraph Matiere["Matière"]
        C1["16 dépendances sans version"]
        C2["Dépendances lourdes : NVIDIA, cache pip"]
    end
    subgraph Moyens["Moyens"]
        T1["Aucun Dockerfile, aucun Compose"]
    end
    subgraph Mesure["Mesure"]
        X1["Démarrage jamais vérifié : ni /health ni healthcheck"]
    end
    Methodes --> D1
    MainOeuvre --> D1
    Milieu --> D1
    Matiere --> D1
    Moyens --> D1
    Mesure --> D1
    D1(["Ne démarre pas sur un poste vierge<br/>16 étapes · 1 h 28 min 44 s<br/>9 obstacles"])
```

| Catégorie | Cause | Fait vérifiable | Pratique DevOps corrective |
|---|---|---|---|
| Méthodes *(organisationnelle)* | **Le README est la seule procédure, et il a divergé du code** | Le README annonce « Python ≥ 3.10 », alors que `routers/analysis.py` l. 251 exige Python 3.12 : **38 min** perdues (étapes 13 à 15). Il annonce le port 5173, alors que `vite.config.ts` impose 3000 (étape 6). **5 étapes sur 16** sont absentes du README (`demarrage-manuel.md`, §4 et §5) ; défaut D-06 (`audit-devops.md`, §2) | **Infrastructure as Code** : `compose.yaml` remplace la procédure écrite par **une seule commande** exécutable, donc toujours à jour avec le code |
| Méthodes *(organisationnelle)* | **Les secrets se transmettent à la main**, sans modèle de configuration | **3 fichiers** à créer à la main (`.env`, `server/.env`, `server/adminsdk.json`). Le `server/.env` reçu contenait un chemin du poste de l'auteur (`c:\Coding Projects\zitouni\…`, étape 10), et la clé Firebase n'était pas fournie (étape 12) (`demarrage-manuel.md`). Aucun `server/.env.example` (`audit-devops.md`, §1) | **Configuration par variables d'environnement documentées** : `.env.example` et `server/.env.example` (noms seulement, aucune valeur) ; émulateur Firebase local, qui ne demande aucune clé |
| Main-d'œuvre *(organisationnelle)* | **Un seul auteur** : ce qu'il faut pour démarrer n'est écrit nulle part | 8 commits, un seul auteur, 0 revue (`docs/mesures/v0/dora.md`) ; « La connaissance reste dans la tête de l'auteur » (`audit-devops.md`, §1, Documentation) | **Revue de code et répétition sur poste vierge** : `docker compose up` rejoué chaque vendredi par un autre membre (`docs/PLAN_EQUIPE.md`, à partir de S4) |
| Milieu | **Firestore et Firebase Auth n'existent que dans le cloud** : démarrer exige un compte et une clé | Firebase est le service **indispensable** pour démarrer (`demarrage-manuel.md`, §1) ; création du projet et de la clé, MFA Google compris : 4 min 32 s (étape 12) ; « Aucune base de données locale » (`audit-devops.md`, §1) | **Conteneurs** : émulateur Firebase comme service de `compose.yaml` (`compose.emulator.yaml`, `docs/spike-emulateur.md`) |
| Milieu | **Chaque poste ajoute ses propres pannes** | **5 obstacles sur 9** dus au poste : certificat de l'antivirus pour git et pour pip (étapes 1 et 8), disque plein (étape 8 b, pause de 20 min 05 s), port 3000 occupé (étape 5), installation de Python 3.12 (étape 14) (`demarrage-manuel.md`, §4) | **Conteneurs** : un environnement identique sur tous les postes ; seul Docker reste à installer |
| Matière | **16 dépendances sans version** : chaque installation produit un environnement différent | `server/requirements.txt` : 16 paquets sans version, qui deviennent **161 paquets** et 3,2 Go aux versions du jour (`demarrage-manuel.md`, §5 ; `pip-freeze-installation-manuelle.txt`) | **Build reproductible** : dépendances figées, image construite une fois en CI puis réutilisée |
| Matière | **Dépendances lourdes et inutiles sur un serveur sans GPU** | Image naïve : **8,69 Go** compressés, `pip install` de **3 617 s**. Les bibliothèques NVIDIA (3,0 Go) et le cache pip (3,8 Go) ne servent à rien ; le conteneur affiche `failed call to cuInit: CUDA error` (`docs/mesures/v0/conteneurs/image-naive.md`) | **Dockerfile multi-stage** : PyTorch et TensorFlow CPU, `pip --no-cache-dir`, image `slim` (`PLAN_EQUIPE.md`, L, Improve) |
| Moyens | **Aucun outil de conteneurisation ni d'IaC** | « Aucun `Dockerfile`, aucun fichier Compose » (`audit-devops.md`, §1, Conteneurisation) ; cause probable de D-02 : « Pas d'Infrastructure as Code » (§2) | **Conteneurs et IaC** : Dockerfiles, `compose.yaml`, `infra/compose.staging.yaml` |
| Mesure | **Le démarrage n'était jamais vérifié** | Aucun endpoint de santé applicatif : la route `/groves/{grove_id}/health` est une route métier (`audit-devops.md`, §1, Supervision) ; 0 service « healthy » sur 3 ; le temps d'installation n'avait jamais été mesuré avant ce projet (`audit-devops.md`, « [à compléter] ») | **Smoke test bloquant en CI** : construire les images, lancer `docker compose up`, vérifier `/health` (`PLAN_EQUIPE.md`, L, Contrôle en CI) |

---

## 2. Une panne d'un service externe se propage à l'utilisateur

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["Patron d'erreur copié<br/>47 detail=str(e)"]
        M2["Aucune revue de code"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Application pensée pour la démonstration"]
    end
    subgraph Milieu["Milieu"]
        E1["5 services externes obligatoires"]
        E2["Services qui changent sans prévenir"]
    end
    subgraph Matiere["Matière"]
        C1["Bibliothèques avec leurs délais par défaut"]
        C2["6 appels HTTP bloquants dans des routes async"]
        C3["Envoi à Cloudinary avant le modèle"]
    end
    subgraph Moyens["Moyens"]
        T1["Aucun moyen de simuler une panne"]
    end
    subgraph Mesure["Mesure"]
        X1["75 print, 0 logging"]
        X2["Jamais testé en panne"]
    end
    Methodes --> D2
    MainOeuvre --> D2
    Milieu --> D2
    Matiere --> D2
    Moyens --> D2
    Mesure --> D2
    D2(["La panne d'un service externe atteint l'utilisateur<br/>1 service toléré sur 5"])
```

| Catégorie | Cause | Fait vérifiable | Pratique DevOps corrective |
|---|---|---|---|
| Méthodes *(organisationnelle)* | **Un patron d'erreur copié de route en route** : toute exception devient une erreur 500 avec son texte brut | **47** `detail=str(e)` dans **8 routers sur 9** ; 5 fichiers en portent 85,1 % (`pareto-fiabilite.md`, (b)). Effet mesuré : la clé OpenWeather apparaît dans l'erreur 500 renvoyée au client (`tolerance-pannes.md`) | **Revue de code** et **gestionnaire d'erreurs commun** : l'exception est journalisée côté serveur, le client reçoit un message neutre |
| Méthodes *(organisationnelle)* | **Aucune revue** : personne n'a demandé « que se passe-t-il si ce service tombe ? » | 0 PR, 0 revue (`dora.md`) ; défaut D-04 (`audit-devops.md`, §2) | **Revue de code obligatoire**, avec la tolérance aux pannes dans la Definition of Done (contrat qualité, §1 : seuil 5/5) |
| Main-d'œuvre *(organisationnelle)* | **L'application était pensée pour une démonstration**, où tous les services répondent | Cause probable de D-05 : « L'application n'était destinée qu'à la démonstration » (`audit-devops.md`, §2). Seul repli prévu dans v0 : la recommandation locale quand Gemini échoue (`routers/treatments.py` l. 150–151 : `Gemini treatment generation failed (using fallback)`) | **Exigence de fiabilité écrite** dans le contrat qualité (ISO/IEC 25030) et vérifiée à chaque version par le même script |
| Milieu | **5 services externes obligatoires** | Firebase, Cloudinary, Sentinel Hub, OpenWeather et Gemini dans la configuration transmise (`demarrage-manuel.md`, §1) ; 4 d'entre eux appelés par `routers/treatments.py` et `routers/analysis.py` (`pareto-fiabilite.md`, points chauds) | **Mode dégradé** par service, et mode `EXTERNAL_APIS=mock` pour la démonstration et les tests (`PLAN_EQUIPE.md`, L, Improve) |
| Milieu | **Les services externes changent sans que v0 le voie** | Exécution de référence du 07/12/2026 : identifiants Sentinel Hub de l'équipe refusés (`invalid_client`) ; modèle `gemini-2.0-flash` retiré par Google (404) (`tolerance-pannes.md`) | **`/health` qui signale l'état des dépendances**, pour voir une dépendance cassée avant l'utilisateur |
| Matière | **Les bibliothèques des services sont appelées avec leurs délais par défaut** | Firestore coupé : 500 après **290 s**, journal `Timeout of 300.0s exceeded` ; Sentinel Hub coupé : 500 après **66 s**, nouvelles tentatives de `sentinelhub` (`tolerance-pannes.md`). Les 7 appels HTTP directs ont déjà un `timeout=` de 5 à 10 s (`git grep -n "timeout=" v0-baseline -- 'server/*.py'`) : ce sont les bibliothèques qui attendent | **Délais courts et repli explicite** (réponse 503 ou mode dégradé) autour des appels à Firebase, Cloudinary et Sentinel Hub |
| Matière | **Appels HTTP synchrones dans des routes `async`** : un appel lent bloque toute l'API | **6** bugs `python:S7499`, les seuls de sévérité HIGH : `routers/weather.py` 3, `routers/treatments.py` 2, `routers/analysis.py` 1 (`pareto-fiabilite.md`, (a)) | **Client HTTP asynchrone** (`httpx.AsyncClient`) et Quality Gate Sonar bloquante en CI |
| Matière | **L'image est envoyée à Cloudinary avant le passage du modèle** | Cloudinary coupé : `POST /analyze` répond 500 en 0,05 s, et le diagnostic n'est jamais calculé, alors que le modèle tourne en local (`tolerance-pannes.md`) | Exécuter le modèle **avant** l'envoi, et garder le diagnostic même si l'envoi échoue |
| Moyens | **Aucun moyen de simuler une panne** : sans émulateur ni mode simulé, une panne ne se voit qu'en production | Firestore et Firebase Auth seulement dans le cloud (`audit-devops.md`, §1) ; aucun mode simulé dans v0. La mesure a dû couper les services avec `docker run --add-host` (`infra/mesure-v0/tolerance-pannes.sh`) | **Conteneurs et injection de pannes** : émulateur Firebase, `EXTERNAL_APIS=mock`, et `tolerance-pannes.sh` rejoué sur l'image v1 |
| Mesure | **Journalisation par `print()`** : la cause d'une panne se perd dans le journal | **75** `print()`, **0** `logging` (`git grep` sur `v0-baseline`). La cause de la 500 de Firebase n'apparaît que comme une ligne `print` parmi les messages de TensorFlow (`docs/mesures/v0/interpretation/fiabilite.md`, §2.5) | **Journalisation structurée** : `logging` avec niveau, horodatage et identifiant de requête |
| Mesure | **La tolérance aux pannes n'avait jamais été mesurée** | Aucun test versionné ni CI dans v0 (`audit-devops.md`, D-03) ; la première mesure est celle du 07/12/2026 (`tolerance-pannes.md`) | **Mesure continue** : le même script sur chaque version, avec le seuil 5/5 du contrat |

---

## Causes racines retenues

1. **Organisation : un seul auteur, une seule machine, une démonstration.** v0 a été écrit sans revue et pour tourner sur un seul poste, devant un public, avec tous les services disponibles. Rien n'obligeait donc à le faire démarrer ailleurs (défaut 1) ni à prévoir une panne (défaut 2). C'est la cause commune aux deux défauts, et la marque d'un processus de niveau 1 « Initial » au sens de CMMI. Les pratiques DevOps qui la corrigent sont la revue de code, l'Infrastructure as Code, le smoke test en CI et la mesure continue.
2. **Technique, défaut 1 : aucun environnement décrit par du code.** Ni conteneur, ni Compose, ni dépendances figées, ni modèle de configuration. La procédure de démarrage n'existe que dans un README devenu faux. On la corrige par `compose.yaml`, des Dockerfiles multi-stage et `.env.example`.
3. **Technique, défaut 2 : aucune frontière autour des appels externes.** Les erreurs remontent brutes, les délais sont ceux des bibliothèques, et les appels bloquent la boucle d'événements. C'est la cause traitée en priorité dans les fichiers des 80 % du Pareto (`pareto-fiabilite.md`).

Ces causes alimentent le plan d'action : `plan-action-fiabilite.md`.
