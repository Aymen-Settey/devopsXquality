# Interprétation v0 — Fiabilité de l'API (`server/`)

> Rédigé par L (Ala Eddine Guidara), 07/12/2026. Version mesurée : tag `v0-baseline` (commit `86d6ff5`).
> **Place dans la démarche DMAIC :** fin de la phase **Measure** (valeurs de référence v0) et ouverture de la phase **Analyze** (points chauds, §3).
> Les exigences de qualité (valeur cible, méthode de vérification) sont spécifiées dans `docs/contrat-qualite.md`, §1, au sens d'**ISO/IEC 25030**. Les valeurs viennent des mesures archivées dans `docs/mesures/v0/` ; chaque commande est donnée pour être rejouée.

Modèle de qualité : **ISO/IEC 25010:2023**. Sous-caractéristiques de la Fiabilité : **absence de défaillance** (appelée « maturité » dans la version 2011), **disponibilité**, **tolérance aux pannes**, **récupérabilité**.

Construction des mesures : **ISO/IEC 25020**. Chaque mesure part d'**éléments de mesure** (comptages, durées), combinés par une **fonction de mesure** (souvent un ratio X = A / B). Elle est rattachée à une **vue** de la qualité : **interne** (le code, sans l'exécuter), **externe** (le logiciel en fonctionnement) ou **à l'usage** (l'utilisateur réel ; aucune mesure de Fiabilité ici, voir la section de A).

## 1. Synthèse

**v0 fonctionne quand tout va bien, mais rien n'est prévu pour quand quelque chose va mal.** L'API ne plante pas (elle reste vivante dans tous les essais), mais :

- elle **ne se surveille pas** : aucun endpoint de santé, aucun conteneur ni healthcheck, aucune journalisation (75 `print()`, 0 `logging`) ;
- elle **transmet les pannes à l'utilisateur** : sur les 5 services externes dont elle dépend, la coupure de 4 d'entre eux renvoie une erreur 500, parfois après près de 5 minutes ; 45 des 47 erreurs 500 du code renvoient au client le message technique brut, clé d'API comprise dans un cas mesuré ;
- elle **ne se répare pas** : aucun mécanisme de retour arrière, aucun déploiement (DORA : 0 mise en production), et 16 étapes manuelles pour la remettre en route sur un poste.

| Sous-caractéristique (25010) | Mesure | Fonction de mesure (25020) | Vue | Échelle | v0 | Exigence v1 (25030) | |
|---|---|---|---|---|---|---|---|
| Absence de défaillance | Note de fiabilité SonarQube | note calculée par Sonar à partir des bugs | interne | ordinale (A > … > E) | **C** | A | ❌ |
| Absence de défaillance | Bugs Sonar dans `server/` | comptage | interne | absolue | **6** | 0 | ❌ |
| Disponibilité | Endpoint de santé ; démarrages vérifiés | comptage ; X = A/B | interne ; externe | absolue ; ratio | **0** ; **0 %** | `/health` 200 ; 100 % | ❌ |
| Disponibilité | Services « healthy » au démarrage | X = A/B | externe | ratio | **0/3** | 3/3 | ❌ |
| Tolérance aux pannes | Services externes tolérés | X = A/B | externe | ratio | **1/5** | 5/5 | ❌ |
| Récupérabilité | Temps de retour à l'état sain | durée | externe | ratio | **aucun mécanisme** | ≤ 2 min | ❌ |
| Récupérabilité | Lignes `print()` ; modules `logging` | comptages | interne | absolue | **75 ; 0** | 0 ; logging | ❌ |
| *Indicateur de processus* | Installation manuelle | comptage ; durée | processus | absolue ; ratio | **16 étapes, 1 h 29** | ≤ 3 étapes | ❌ |
| *Indicateur DevOps* | Taille de l'image naïve | taille | interne (produit livré) | ratio | **8,69 Go** | ≤ 5,21 Go | ❌ |

v0 rate les 9 exigences, conformément à la règle de l'équipe (une exigence que v0 respecte déjà ne prouverait rien).

### Familles de métriques

Classement demandé par l'énoncé (`PLAN_EQUIPE.md` §3) et la fiche de cadrage (`docs/fiche-de-cadrage.md`) :

- **ISO 5055 — mesures automatiques du code source** : note de fiabilité et bugs SonarQube (§2.1). Vue interne.
- **Application web** : endpoint de santé, services « healthy », tolérance aux pannes, mesurés par requêtes HTTP sur l'API en fonctionnement (§2.2 à 2.4). Vue externe : ce sont les seules mesures du projet faites sur le logiciel **qui tourne**.
- **Orientée objet** : aucune mesure de Fiabilité de v0 ne relève de cette famille (les métriques OO du backend sont dans `maintenabilite-backend.md`).
- **Métriques de produit directes** (comptages `git grep`) : `print()` / `logging`, erreurs brutes renvoyées au client (§2.5, §3). Elles ne relèvent ni d'ISO 5055 ni des familles OO ou web, et sont présentées comme telles.
- **Indicateurs de processus** (hors ISO 25010) : installation, taille d'image, et métriques **DORA** de A (`docs/mesures/v0/dora.md`), lues avec la grille de maturité de **CMMI** (§2.6).

---

## 2. Détail par métrique

### 2.1 SonarQube — note de fiabilité et bugs (absence de défaillance · ISO 5055)

- **Valeurs :** `reliability_rating` **3.0 = C** ; `bugs` **16** — `docs/mesures/v0/sonar/mesures.txt`.
- **Outil :** SonarQube local 26.11 (`infra/analyse/compose.sonarqube.yaml`), scanner `sonar-scanner-cli:11.3` (`contexte.md`).
- **Commande :** `bash scripts/mesurer.sh v0-baseline <sortie> sonar`, puis `api/issues/search?componentKeys=oliveguard&types=BUG&resolved=false&facets=rules`.
- **Construction (25020) :** élément de mesure = nombre de faiblesses de fiabilité détectées dans le code (vue interne) ; la note est une fonction de ce nombre et de leur gravité. **Échelle ordinale** : C est pire que A, mais « C » ne vaut pas « trois fois A » ; on compare des notes, on ne les additionne pas.
- **Rapport avec ISO 5055.** ISO 5055 mesure la fiabilité, la sécurité, l'efficacité et la maintenabilité en **comptant des faiblesses du code** (référencées CWE). SonarQube suit le même principe avec **ses propres règles** : sa note n'est **pas** le calcul officiel d'ISO 5055, mais une approximation outillée. C'est le classement retenu par la fiche de cadrage, avec cette réserve.
- **Origine des 16 bugs** (type de règle lu avec `api/rules/show`, PR #28) :

  | Règle | Partie | Nombre | Faiblesse |
  |---|---|---|---|
  | `typescript:S9383` | frontend | 9 | promesses non gérées |
  | `typescript:S3923` | frontend | 1 | branches identiques |
  | `python:S7499` | **backend** | **6** | appel HTTP **synchrone** (`requests.get`) dans une fonction `async` |

- **Lecture.** Les 6 bugs backend sont les 6 appels météo faits avec `requests` dans des routes `async` : `analysis.py` l. 202, `treatments.py` l. 59 et 570, `weather.py` l. 23, 26 et 84. Un appel synchrone bloque la boucle d'événements de FastAPI : **pendant qu'il attend OpenWeather, aucune autre requête n'est servie**. Cette faiblesse interne a donc une conséquence externe directe : elle aggrave la tolérance aux pannes (§2.4), puisque l'attente d'un service bloque toute l'API. Les 10 bugs frontend relèvent de M.

### 2.2 Endpoint de santé et smoke test (disponibilité · application web)

- **Valeurs :** **0** endpoint de santé (vue interne) ; **0 %** des démarrages vérifiés automatiquement (vue externe).
- **Construction (25020) :** démarrages vérifiés : X = A / B, A = démarrages suivis d'un contrôle automatique réussi, B = démarrages. En v0, aucun contrôle n'existe : A = 0.
- **Commandes :** `git grep -n '"/health"' v0-baseline -- 'server/*.py'` → aucun résultat ; image v0 démarrée : `GET /health` → **404** (`docs/mesures/v0/conteneurs/image-naive.md`).
- **Lecture.** Sans endpoint de santé, rien ne distingue une API « démarrée » d'une API « prête » : le modèle `.keras` se charge **après** le message `Application startup complete` (journal du conteneur, ~13 s pour que `/docs` réponde). Un orchestrateur, un script de déploiement ou un équilibreur de charge ne peuvent pas savoir si l'API sert correctement. Le seul indicateur en v0 est `/docs`, qui prouve que FastAPI tourne, pas que Firebase ou le modèle sont disponibles. Attention à un faux ami : `RATE_LIMIT_HEALTH_PER_WINDOW` (`config.py`) concerne la **santé des parcelles** (`GET /groves/{id}/health`), pas celle de l'API.

### 2.3 Services « healthy » au démarrage (disponibilité · application web)

- **Valeur :** **0/3** (API, frontend, base) : v0 n'a ni conteneur ni healthcheck.
- **Construction (25020) :** X = A / B, A = services déclarés « healthy » par leur healthcheck, B = services de l'application (3). Vue externe, échelle de ratio.
- **Commande v1 :** `docker compose up -d --wait` (échoue si un service n'est pas healthy).
- **Lecture.** Aujourd'hui, « démarrer OliveGuard » consiste à lancer à la main deux processus et à vérifier à l'œil qu'ils répondent (`docs/mesures/v0/conteneurs/demarrage-manuel.md`). Personne ne peut dire automatiquement si l'application complète est disponible.

### 2.4 Tolérance aux pannes des 5 services externes (application web)

- **Valeur :** **1/5** services tolérés — `docs/mesures/v0/fiabilite/tolerance-pannes.md`.
- **Construction (25020) :** éléments de mesure : A = nombre de services dont la coupure ne provoque ni erreur 500 ni arrêt de l'API ; B = nombre de services coupés (5). Fonction : **X = A / B = 1 / 5 = 0,2**. Vue externe, échelle de ratio (0 = aucune panne absorbée, 1 = toutes). C'est la forme des mesures de tolérance aux pannes de la série SQuaRE (patrons de pannes évités / patrons de pannes testés). Mesure complémentaire : la **durée avant réponse** pendant la panne (élément de mesure de base, en secondes).
- **Validité de la mesure :** protocole et critère fixés **avant** l'exécution ; outil automatisé (`infra/mesure-v0/tolerance-pannes.sh`, coupure par `docker run --add-host <hôte>:127.0.0.1`) ; exécution de référence sans coupure ; reproductible à l'identique en v1.

  | Service coupé | Réponse | Durée |
  |---|---|---|
  | Firebase | 500 | **290 s** |
  | Cloudinary | 500 | 0,05 s |
  | Sentinel Hub | 500 | **66 s** |
  | OpenWeather | 500 | 0,02 s |
  | Gemini | 200 (plan local) | 0,8 – 1,0 s |

- **Lecture.**
  - **Gemini est le seul service avec un repli** (`LOCAL_RECOMMENDATIONS`, `ml/constants.py`) : la conception tolérante existe déjà dans le code, mais n'a été appliquée qu'à un service sur cinq.
  - **Le cas le plus grave est Cloudinary** : `POST /analyze` envoie la photo à Cloudinary *avant* de lancer le modèle, qui est local. Une panne d'un service de **stockage** empêche donc le **diagnostic**, fonction principale de l'application.
  - **Les attentes sont pires que les erreurs.** Une erreur immédiate peut être affichée et réessayée ; une requête bloquée 4 min 50 s (Firebase) ou 66 s (Sentinel Hub) laisse l'utilisateur sans réponse. Avec les appels synchrones dans des routes `async` (§2.1), une seule attente peut bloquer les autres requêtes.
  - **Deux services étaient déjà défaillants sans coupure** dans l'exécution de référence : les identifiants Sentinel Hub ne sont plus valides (`invalid_client`), et le modèle `gemini-2.0-flash` appelé par v0 (`analysis.py` l. 291, `treatments.py` l. 142) a été retiré par Google (404). Pour Gemini, le repli masque donc une fonction morte : l'utilisateur ne reçoit plus jamais de recommandation générée par l'IA, sans le savoir.

### 2.5 Journalisation : `print()` et `logging` (récupérabilité · métrique de produit)

- **Valeurs :** **75** lignes avec `print()` dans 14 fichiers ; **0** module utilisant `logging`.
- **Construction (25020) :** deux éléments de mesure de base, comptés dans le code (vue interne, échelle absolue). Ce sont des **métriques de produit directes** : on compte, sans pondération.
- **Commandes :** `git grep -c "print(" v0-baseline -- 'server/*.py'` ; `git grep -l "import logging\|getLogger" v0-baseline -- 'server/*.py'` → aucun résultat.
- **Rattachement (25010) :** récupérabilité, pas analysabilité (sous-caractéristique de la Maintenabilité, section de K). Les journaux servent ici à **diagnostiquer une panne pour rétablir le service**. La section de K ne compte ni `print()` ni `logging` : pas de double comptage.
- **Lecture.** Un `print()` n'a ni niveau (information, avertissement, erreur), ni horodatage, ni identifiant de requête : dans le journal du conteneur, une erreur Firebase et un message de démarrage ont la même forme. Pour retrouver la cause d'une panne, il faut lire tout le journal. Exemple mesuré : la cause du 500 de Firebase (`Timeout of 300.0s exceeded … 503 failed to connect`) n'apparaît que comme une ligne `print` parmi les messages de TensorFlow. 16 des 75 `print()` sont dans `seed.py`, un script de données de démonstration qui ne tourne pas dans l'API ; **59** sont dans le code servi.

### 2.6 Indicateurs de processus (récupérabilité du service · CMMI)

Ces mesures ne portent pas sur le produit mais sur **le processus** qui le construit, l'installe et le remet en service.

| Indicateur | v0 | Source | Lecture |
|---|---|---|---|
| Installation manuelle | **16 étapes** (5 absentes du README), **1 h 29** écoulées dont 52 min actives, 9 obstacles | `conteneurs/demarrage-manuel.md` (D-02) | Remettre l'API en route sur un poste neuf demande plus d'une heure et des connaissances absentes de la documentation : c'est le temps de rétablissement minimal si le poste qui l'héberge est perdu. |
| Taille de l'image naïve | **8,69 Go** (CONTENT SIZE) | `conteneurs/image-naive.md` | Une image de cette taille met des dizaines de minutes à se télécharger : un redéploiement ou un retour arrière en est ralenti d'autant. 7,8 Go sur 14,8 Go décompressés sont inutiles (cache pip, bibliothèques NVIDIA, triton). |
| Retour arrière | **aucun mécanisme** | — (rien à mesurer en v0) | Un déploiement raté ne peut être annulé qu'à la main. |
| DORA — fréquence de déploiement | **0** en 61 jours | `dora.md` (mesure de A) | Aucune mise en production : la disponibilité « en production » de v0 n'a jamais existé. |
| DORA — temps de rétablissement | **284 jours** (fuite de la clé Firebase → révocation) | `dora.md` (mesure de A) | Le seul incident de l'historique a été rétabli au bout de 9 mois ; il montre l'absence de procédure de rétablissement. |

**Lecture avec CMMI.** Ces valeurs décrivent un processus de **niveau 1 (« Initial »)** : il n'est ni défini ni répétable, et dépend des connaissances d'une personne. Le README est inexact (port, version de Python), les secrets sont transmis à la main, aucune configuration n'est figée (`requirements.txt` sans versions : 161 paquets sous Windows, 179 sous Linux), aucune mise en production n'a eu lieu. Le travail v1 (conteneurs, `compose`, CI, script de déploiement avec retour arrière) vise les pratiques des niveaux **2 et 3** : un processus **géré** puis **défini**, en particulier la gestion de configuration et l'intégration du produit. Dans le vocabulaire de SPICE (ISO/IEC 33000), c'est faire monter le **niveau de capacité** du processus de déploiement de 0–1 vers 2–3.

---

## 3. Points chauds (entrée de la phase Analyze)

Croisement, par fichier du code servi, de **métriques de produit directes** (`git grep -c` sur `v0-baseline`) et des services appelés. Ce tableau prépare le **diagramme de Pareto** et l'**Ishikawa** de la phase Analyze.

| Fichier | `print()` | `detail=str(e)` | Bugs `S7499` | Services externes appelés |
|---|---|---|---|---|
| `routers/treatments.py` | 15 | 13 | 2 | Firebase, Cloudinary, OpenWeather, Gemini |
| `routers/operations.py` | 12 | 12 | 0 | Firebase |
| `routers/uav.py` | 3 | 7 | 0 | Firebase, Cloudinary |
| `routers/analysis.py` | 5 | 2 | 1 | Firebase, Cloudinary, OpenWeather, Gemini |
| `routers/weather.py` | 2 | 2 | 3 | Firebase, OpenWeather |
| `routers/alerts.py` | 5 | 4 | 0 | Firebase |
| `routers/users.py` | 3 | 4 | 0 | Firebase |
| `routers/satellite.py` | 3 | 3 | 0 | Firebase, Sentinel Hub |
| autres (`ml/model.py`, `auth.py`, `services/…`) | 11 | 0 | 0 | — |
| **Total code servi** | **59** | **47** | **6** | |

Commandes : `git grep -c "print(" …`, `git grep -c "detail=str(e)" …` (sur `server/*.py`) ; services : recherche par router de `db.` / `get_grove_and_authorize`, `cloudinary`, `from satellite`, `OPENWEATHER`, `genai`.

**Lecture.**

1. **`treatments.py` et `analysis.py` concentrent le risque** : ce sont les deux seuls fichiers qui appellent les 4 services Firebase, Cloudinary, OpenWeather et Gemini, et ils portent 3 des 6 bugs `S7499`. Ce sont aussi les routes du parcours principal (diagnostic → recommandation → plan de traitement). Ils recoupent les points chauds de complexité de K (`treatments.py` : CC 53, MI de rang C) : une même refonte peut traiter les deux caractéristiques.
2. **Les erreurs brutes sont systématiques.** 47 lignes renvoient `detail=str(e)` ; sur les 47 levées d'erreur 500 du code, **45** contiennent le texte de l'exception (43 `detail=str(e)` et 2 `f"…{e}"`), soit X = 45 / 47 ≈ 0,96. Le défaut n'est pas local : c'est un **patron copié** dans 8 routers sur 9, donc une cause racine unique pour la phase Analyze. Combiné aux URL qui contiennent la clé OpenWeather (`appid={OPENWEATHER_API_KEY}`, 6 occurrences), il produit la fuite mesurée sur `GET /weather`. **Ce point relève aussi de la Sécurité (M).**
3. **`weather.py` porte la moitié des bugs `S7499`** (3 sur 6) pour 2 routes : c'est la correction la plus rentable pour la note Sonar du backend.

**Pistes v1 (hypothèses à confirmer par la mesure v1, pas des résultats) :**

- **Améliorer l'existant (DMAIC, phase Improve)** : délais courts et repli explicite (503 ou mode dégradé) autour des 4 services sans repli, sur le modèle de Gemini ; lancer le modèle **avant** l'envoi à Cloudinary ; client HTTP asynchrone (`httpx.AsyncClient`) pour les appels météo ; message d'erreur générique côté client et détail dans `logging` côté serveur ; remplacer les `print()`.
- **Concevoir ce qui n'existe pas (DMADV)** : l'endpoint `GET /health` (vérifiant Firebase et le modèle), les healthchecks et le `compose.yaml`, le script de déploiement avec retour arrière. Ces mécanismes sont absents de v0 : il n'y a rien à améliorer, ils sont à **définir, concevoir et vérifier** contre les exigences du contrat.
- **Garder le gain (DMAIC, phase Control)** : Quality Gate Sonar et smoke test `/health` bloquants en CI ; le même script de tolérance aux pannes rejoué sur l'image v1.

---

## 4. Liens avec les autres caractéristiques

| Constat | Caractéristique concernée (25010) | Membre |
|---|---|---|
| Clé OpenWeather renvoyée au client dans les erreurs 500 ; 45 erreurs 500 sur 47 avec le texte de l'exception | Sécurité (confidentialité) | M |
| Mode `EXTERNAL_APIS=mock` pour tester les 5 pannes en CI ; fichiers `treatments.py` / `analysis.py` partagés avec la refonte | Maintenabilité (testabilité, modularité) | K |
| Les 10 bugs Sonar frontend (`S9383`, `S3923`) | Fiabilité du frontend | M |
| Identifiants Sentinel Hub invalides ; modèle Gemini retiré | Configuration de l'équipe (`.env`) | A (secrets) |

---

## 5. Limites de la mesure

- **Validité (25020).** Les mesures externes (§2.2 à 2.4) dépendent de l'environnement : une seule exécution par cas, un seul type de panne (connexion refusée), une route par service (deux pour Gemini), Firebase mesuré sur le projet personnel de L. Détail : `fiabilite/tolerance-pannes.md`, §5.
- **Comptages `git grep` :** ils comptent des **lignes** (une ligne avec deux `print()` compte pour un) et ne distinguent pas le code mort ; `seed.py` est exclu du total « code servi » parce qu'il n'est pas importé par l'API.
- **Sonar :** les 16 bugs couvrent tout le dépôt ; la répartition frontend / backend vient du type des règles (PR #28), pas d'une analyse séparée par dossier. La note est ordinale : son évolution v0 → v1 se lit comme un changement de rang, pas comme un pourcentage.
- **Indicateurs DORA :** calculés par A sur l'ancien dépôt `zitouni` ; ils décrivent le processus d'origine, pas le code du tag.
- **Pas de mesure de charge :** l'effet des appels synchrones (§2.1) sur plusieurs requêtes simultanées est déduit du code et de la règle Sonar, pas mesuré (k6 est prévu en bonus, `PLAN_EQUIPE.md`).
