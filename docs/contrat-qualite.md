# Contrat qualité — OliveGuard

> Modèle de référence : **ISO/IEC 25010:2023**.
> Chaque ligne donne une mesure reproductible, l'outil qui la produit, la valeur v0 (tag `v0-baseline`) et le seuil visé en v1.
> **Règle de l'équipe : v0 doit rater chaque seuil.** Un seuil que v0 respecte déjà ne prouve rien.
> Les valeurs v0 et v1 sont mesurées avec le même outil, à la même version (`scripts/mesurer.sh`).
> Toute modification d'un seuil passe par un commit qui la justifie.

Chaque membre rédige la section de sa caractéristique. A assemble et vérifie la cohérence de l'ensemble.

## 1. Fiabilité — L (Ala Eddine Guidara)

Pourquoi cette caractéristique : l'utilisateur s'appuie sur le diagnostic pour traiter ses arbres. Or l'API dépend de cinq services externes, et n'a ni contrôle de santé ni journalisation structurée (`docs/fiche-de-cadrage.md`).

Sous-caractéristiques de la Fiabilité dans ISO/IEC 25010:2023 : absence de défaillance, disponibilité, tolérance aux pannes, récupérabilité.

| Sous-caractéristique | Mesure | Outil / commande | v0 | Seuil v1 |
|---|---|---|---|---|
| Absence de défaillance | Note de fiabilité SonarQube | SonarQube local 26.11 (`infra/analyse/compose.sonarqube.yaml`), `scripts/mesurer.sh … sonar` | **C** (16 bugs : 10 frontend, 6 backend) — `docs/mesures/v0/sonar/mesures.txt` | **A** (0 bug) |
| Absence de défaillance | Bugs Sonar dans `server/` | SonarQube local 26.11 : `api/issues/search?componentKeys=oliveguard&types=BUG&languages=py&resolved=false` (tout le Python est dans `server/`) | **6** : `python:S7499` ×6, appels HTTP synchrones dans des fonctions `async` — `analysis.py` l. 202, `treatments.py` l. 59 et 570, `weather.py` l. 23, 26 et 84 (`problemes-facettes.json` ; liste vérifiée par `git grep -n "http_requests\." v0-baseline -- 'server/*.py'`) | **0** |
| Disponibilité | Endpoint de santé et smoke test après démarrage | `curl -f http://localhost:8000/health` dans le job CI `conteneurs-smoke` (à créer) et dans `scripts/deploy.sh` (à créer) | **0** endpoint ; **0 %** des démarrages vérifiés | `/health` répond 200 ; **100 %** des démarrages vérifiés |
| Disponibilité | Services « healthy » au démarrage | `docker compose up -d --wait` | **0/3** (aucun conteneur, aucun healthcheck) | **3/3** healthy |
| Tolérance aux pannes | Services externes (Firebase, Cloudinary, Sentinel Hub, OpenWeather, Gemini) dont la coupure ne provoque ni plantage ni erreur 500 | `infra/mesure-v0/tolerance-pannes.sh` : coupure réseau de chacun des 5 services (`docker run --add-host`), API en conteneur ; v1 : même script, et tests en mode `EXTERNAL_APIS=mock` (à créer, avec K) | **1/5** (seul Gemini a un plan de secours ; Firebase : 500 après 290 s, Sentinel Hub : 500 après 66 s, Cloudinary et OpenWeather : 500) — `docs/mesures/v0/fiabilite/tolerance-pannes.md` | **5/5** |
| Tolérance aux pannes | Erreurs internes renvoyées telles quelles au client (`detail=str(e)`) dans `server/` | `git grep -c -E "detail=str\(e\)" v0-baseline -- 'server/*.py'` | **47**, dans 8 routers sur 9 (`docs/analyse/pareto-fiabilite.md`) | **0** |
| Récupérabilité | Temps de retour à l'état sain après un déploiement en échec | `scripts/deploy.sh` (à créer, rollback), chronométré | aucun mécanisme de retour arrière | **≤ 2 min** |
| Récupérabilité | Appels `print()` dans le code serveur ; modules utilisant `logging` | `git grep -c "print(" v0-baseline -- 'server/*.py'` ; `git grep -l "import logging" v0-baseline -- 'server/*.py'` | **75** `print()` ; **0** module `logging` | **0** `print()` ; journalisation par `logging` (fichiers partagés avec K) |
| *Indicateur DevOps hors ISO* | Étapes manuelles et durée pour démarrer l'application | protocole de `docs/mesures/v0/conteneurs/demarrage-manuel.md` | **16 étapes** ; **1 h 29 min** (52 min de temps actif) | **≤ 3 étapes** (clone, `.env`, `docker compose up`) |
| *Indicateur DevOps hors ISO* | Taille de l'image Docker du backend | `docker image ls`, colonne **CONTENT SIZE** (Docker 29, stockage containerd) | **8,69 Go** : image naïve mono-stage (`infra/mesure-v0/Dockerfile.naif`) — `docs/mesures/v0/conteneurs/image-naive.md` | **↓ ≥ 40 %** par rapport à l'image naïve, soit **≤ 5,21 Go** |

Notes :

- **Ligne écartée : les « appels HTTP sans timeout ».** Les 7 appels HTTP directs du backend v0 (météo, notifications Expo) ont déjà un `timeout=` (`git grep -n "timeout=" v0-baseline -- 'server/*.py'`). v0 respecte donc ce seuil, et la ligne ne prouverait rien.
- **Origine des 16 bugs Sonar.** Ils viennent des règles de type BUG (type lu avec `api/rules/show` de SonarCloud, car `problemes-facettes.json` ne l'enregistre pas) : `typescript:S9383` ×9 (promesses non gérées) et `typescript:S3923` ×1 (branches identiques), soit 10 bugs frontend, corrigés par M ; `python:S7499` ×6, backend, corrigés par L (ligne ci-dessus). La version précédente de cette note attribuait les 16 bugs à `typescript:S6853`, une règle de type CODE_SMELL qui n'entre pas dans le compteur `bugs` : c'était une erreur, signalée par A en relecture de la PR #13.
- **Le 7ᵉ appel HTTP n'est pas un bug Sonar.** `services/notifications.py` l. 65 est dans une fonction synchrone (`def`), où un appel bloquant ne gêne pas la boucle `async`.
- **« Récupérabilité » et non « analysabilité » pour `print()` / `logging`.** L'analysabilité est une sous-caractéristique de la Maintenabilité (section de K). Ici, les journaux servent à diagnostiquer une panne et à remettre le service en état. La section de K ne mesure ni `print()` ni `logging` : pas de double comptage.
- **Valeurs mesurées après la rédaction.** La tolérance aux pannes (1/5) et la taille de l'image naïve (8,69 Go) de v0 ont été mesurées le 07/12/2026.
- **Erreurs renvoyées au client : 0** (ligne ajoutée le 25/12/2026, PA-15). Ce patron a une conséquence mesurée : OpenWeather coupé, l'API renvoie sa propre clé d'accès dans l'erreur 500 (`docs/mesures/v0/fiabilite/tolerance-pannes.md`). Une seule occurrence suffit à exposer un secret, donc aucune n'est tolérée.
- **Taille d'image : colonne CONTENT SIZE.** Avec Docker 29, `docker image ls` affiche aussi DISK USAGE, qui change selon que l'image a déjà été lancée (8,69 Go après le build, 23,5 Go après un premier `docker run`). Seule CONTENT SIZE (couches compressées) est stable ; v1 sera mesurée avec la même colonne.

## 2. Maintenabilité backend — K (Khouloud Hammadi)

Pourquoi cette caractéristique : il faut faire évoluer l'API (journalisation, santé, tests) sans casser le diagnostic. Or la complexité du backend est **concentrée** dans quelques longues fonctions de routers, qu'aucun test n'exécute (`docs/mesures/v0/interpretation/maintenabilite-backend.md`, §3).

Sous-caractéristiques de la Maintenabilité dans ISO/IEC 25010:2023 : modularité, réutilisabilité, analysabilité, modifiabilité, testabilité.

**Points chauds** : les 5 fichiers où se concentre la complexité en v0 (`interpretation/maintenabilite-backend.md`, §3, calculé depuis `lizard.csv`). Ce sont `routers/treatments.py`, `routers/operations.py`, `services/operations.py`, `routers/analysis.py` et `routers/uav.py`. Le Pareto le confirme (`docs/analyse/pareto-backend.md`) : 3 de ces fichiers portent à eux seuls 84,2 % de l'excès de complexité du backend. **Toutes les lignes ci-dessous portent sur ces 5 fichiers.**

| Sous-caractéristique | Mesure | Outil / commande | v0 | Seuil v1 |
|---|---|---|---|---|
| Analysabilité, testabilité | Complexité cyclomatique (CC) maximale par fonction, dans les 5 points chauds | Radon 6.0.1 : `radon cc server -s` (`scripts/mesurer.sh … backend`) ; confirmée par Lizard 1.26.1 | **53** (`update_treatment_step`, `routers/treatments.py`) — `docs/mesures/v0/backend/radon-cc.txt`, `radon-cc.json` ; Lizard : même valeur, `backend/lizard.csv` | **≤ 15** |
| Analysabilité, testabilité | Fonctions de CCN > 15 dans les 5 points chauds | Lizard 1.26.1 : `lizard -l python server -C 15 -L 100 -w` | **9** (`treatments.py` 3, `services/operations.py` 2, `analysis.py` 2, `routers/operations.py` 1, `uav.py` 1) — `backend/lizard.csv`, `backend/lizard-alertes.txt` | **0** |
| Analysabilité, modifiabilité | Longueur maximale d'une fonction en NLOC, dans les 5 points chauds | Lizard 1.26.1 : `lizard -l python server --csv` | **135** (`ai_generate_treatment_plan`, `treatments.py` ; `analyze_inspection`, `uav.py`) ; 11 fonctions au-dessus de 60 sur les 47 de ces fichiers — `backend/lizard.csv` | **≤ 60** |
| Testabilité | Couverture de lignes de **chacun** des 5 modules points chauds | pytest + pytest-cov, versions figées dans le job CI des tests backend : `pytest --cov=routers --cov=services --cov-report=xml` (depuis `server/`), rapport transmis à Sonar | **0 %** : aucun test v0 n'importe ces modules (`git grep -e routers -e services.operations v0-baseline -- server/tests/` ne renvoie rien) ; Sonar `coverage` 0,0 — `docs/mesures/v0/sonar/mesures.txt` | **≥ 60 %** par module |
| Analysabilité, modifiabilité | Indice de maintenabilité (MI) de `routers/treatments.py` | Radon 6.0.1 : `radon mi server -s` | **C (5,68)**, seul fichier de rang C sur 29 — `backend/radon-mi.txt` | **≥ B** (MI > 9) |

Justification des seuils :

- **CC max ≤ 15.** 15 est le seuil d'alerte déjà utilisé par l'équipe (`lizard -C 15` dans `scripts/mesurer.sh`). Une CC de 53 impose au moins 53 cas de test pour parcourir tous les chemins indépendants de la fonction. À 15 ou moins, chaque fonction devient testable une par une. On vise le **maximum**, pas la moyenne : la moyenne v0 (B, 6,0) paraît correcte parce que 100 blocs sur 161 sont simples, et elle cache les 9 fonctions au-dessus de 20 (`radon-cc.txt`).
- **0 fonction de CCN > 15 dans les points chauds.** Cette ligne découle de la précédente, mais elle sert à suivre l'avancement fichier par fichier : 9 des 12 fonctions au-dessus de 15 sont dans ces 5 fichiers. C'est aussi là que la refonte et les tests doivent commencer.
- **NLOC max ≤ 60 (seuil proposé par K, à valider en équipe).** En v0, les fonctions les plus complexes sont aussi les plus longues : complexité et longueur s'additionnent (`interpretation/…`, §2.2). Abaisser la CC ne suffit pas, car une fonction peut rester longue en enchaînant des étapes simples. 60 NLOC correspondent à une fonction qu'on peut lire d'un bloc. Dans les 5 points chauds, 11 fonctions v0 dépassent ce seuil, et le maximum (135) en vaut plus du double. Un seuil de 100 serait moins exigeant : seules 6 de ces fonctions dépassent 100 NLOC (`lizard.csv`).
- **Couverture ≥ 60 % par module point chaud.** C'est là que le risque de régression est le plus fort. Mesurer **par module** empêche une couverture globale correcte de cacher un point chaud non testé. 60 % est atteignable sur des routers qui appellent Firebase, Gemini et des API externes, à condition de les remplacer par des simulations (mode `EXTERNAL_APIS=mock`, partagé avec la tolérance aux pannes de L). 100 % ne l'est pas dans le temps du projet.
- **MI de `treatments.py` ≥ B.** Le MI confirme, par un calcul indépendant (volume, CC, lignes, commentaires), le point chaud principal : ce fichier concentre 20 % de la complexité du backend (186 sur 933). Le passer en B (MI > 9) exige de découper vraiment le fichier, pas seulement d'en déplacer une fonction.

Notes :

- **Ligne écartée : la note de maintenabilité Sonar.** En v0, elle vaut déjà **A** (`sqale_rating` 1,0 ; dette 119 min — `sonar/mesures.txt`). Un seuil « A » ne prouverait donc rien. De plus, aucune des 10 règles à l'origine des problèmes ouverts ne porte sur la complexité (`sonar/problemes-facettes.json`) : la note A ne « voit » pas les fonctions de CC 53.
- **Ligne écartée : la duplication ≤ 3 %.** En v0, elle vaut déjà **0,9 %** (`sonar/mesures.txt`) : v0 respecte le seuil, et la ligne ne prouverait rien. Cette valeur porte sur tout le dépôt (Python et TypeScript). Si la mesure limitée à `server/` dépasse 3 %, la ligne sera réintroduite.
- **Lignes écartées : les métriques orientées objet** (DIT, NOC, couplage CBO, cohésion). v0 est déjà au minimum : DIT max 1, aucun héritage interne, NOC 0, CBO max 2 (`backend/oo-metriques.txt`). Elles ne mesurent pas non plus la logique du backend, écrite en fonctions et non en classes (`backend/oo-metriques.md`). Un seuil sur ces métriques serait respecté par v0 sans rien améliorer. Elles restent mesurées à titre d'information.
- **Périmètre : les 5 points chauds, pas tout `server/`.** La CC max (53) et la NLOC max (135) de v0 sont dans les points chauds : la restriction ne change pas ces valeurs. Elle exclut seulement des fichiers qu'on décide de laisser en l'état (`docs/analyse/pareto-backend.md`, « Points chauds ») :
  - **`ml/tree_segmentation.py`** (`segment_crowns`, CCN 23, 92 NLOC) : traitement d'images du module de vision. Le modifier sans jeu d'images de référence risquerait de changer les résultats du modèle, hors du périmètre « zéro fonctionnalité » ;
  - **`services/flight_planner.py`** (`generate_flight_plan`, CCN 23, 107 NLOC) : seul fichier mal noté déjà couvert par des tests (3 tests `test_flight_planner_*`), MI en A (57,42) ;
  - **`anomaly.py`** (`compute_parcel_health`, CCN 16, 61 NLOC) : 1 point au-dessus du seuil de complexité, MI en A (72,31) ;
  - ensemble, ces 3 fichiers ne portent que 10,3 % de l'excès de complexité (17 sur 165, `pareto-backend.md`). Trois autres fonctions de plus de 60 NLOC, mais de CCN ≤ 15, restent aussi hors périmètre : `services/orthomosaic.py` `inspect_and_preview` (106), `routers/alerts.py` `check_alerts` (78) et `routers/users.py` `update_user_role` (68) (`lizard.csv`). Elles seront re-mesurées en v1, sans cible.
- **Mêmes outils, mêmes versions.** Radon 6.0.1 et Lizard 1.26.1 (`docs/mesures/v0/contexte.md`). La v1 sera mesurée avec le conteneur d'analyse (`compose.analyse.yaml`), qui reproduit à l'identique les 9 rapports backend de v0.
- **Les tests sont inclus dans les mesures** Radon et Lizard (tout `server/`), mais les seuils ne portent que sur les 5 points chauds, qui ne contiennent aucun test : les nouveaux tests de v1 ne peuvent pas faire baisser artificiellement les valeurs.

## 3. Sécurité et maintenabilité frontend — M (Malek Fitouri)

Pourquoi ces caractéristiques : OliveGuard manipule des comptes d'utilisateurs, des positions GPS de parcelles et des clés d'accès à cinq services cloud. Une clé exposée ou une dépendance vulnérable touche directement les données des agriculteurs (défaut D-01 de l'audit). Côté frontend, 12 fonctions dépassent une complexité de 15 et il n'existe aucun test : on ne peut pas modifier ce code sans risque.

Sous-caractéristiques de ISO/IEC 25010:2023 retenues :
- Sécurité : confidentialité, intégrité, résistance.
- Maintenabilité : modularité, analysabilité, testabilité.

| Sous-caractéristique | Mesure | Outil / commande | v0 | Seuil v1 |
|---|---|---|---|---|
| Confidentialité | Secrets détectés dans l'historique | Gitleaks v8.24.2 (`scripts/mesurer.sh … gitleaks`) | **4** (ancien dépôt) — `docs/mesures/v0/securite/gitleaks-resume.txt` | **0**, hors faux positifs déclarés dans `.gitleaksignore` |
| Intégrité | Dépendances npm de gravité HIGH et CRITICAL | `npm audit` | **19** (16 high, 3 critical) — `securite/npm-audit.json` | **0** |
| Intégrité | Vulnérabilités critiques des dépendances | Trivy v0.58.2 (`fs`) | **3 critical**, 27 high (51 au total) — `securite/trivy-fs.txt` | **0 critical**, 0 high corrigeable |
| Intégrité | Failles connues des paquets Python installés | `pip-audit` | **316** occurrences dans **32** paquets, dont 314 corrigeables — `securite/pip-audit.json` | **0 faille corrigeable** ; exception documentée seulement si une mise à jour empêche de charger le modèle |
| Intégrité, résistance | Vulnérabilités SonarQube dans le code de l'application | SonarQube local 26.11 (`scripts/mesurer.sh … sonar`), hors `infra/`, `scripts/` et `.github/` | **12**, note **E** (`python:S2245` ×10, `python:S8392` ×1, `Web:S5725` ×1) — `sonar/mesures.txt`, `sonar/problemes-facettes.json` | **0** ouverte |
| Analysabilité | Erreurs de typage | `npx tsc --noEmit` | **10** — `docs/mesures/v0/README.md` | **0**, vérifié et bloquant en CI |
| Modularité | Fonctions TypeScript de complexité cyclomatique > 15 | Lizard (`-C 15`) | **12** ; maximum **48** (`Settings`) — `frontend/lizard-ts-alertes.txt` | **≤ 4** fonctions > 15 ; maximum **≤ 30** |
| Testabilité | Couverture des tests frontend | Vitest (`utils/geo.ts`, `utils/schemas.ts`, mapping de `services/apiService.ts`) | **0 %** (aucun test) | **≥ 60 %** sur ces trois modules |

Pourquoi ces seuils :

- **Secrets, 0.** Une clé publiée l'est pour toujours, même effacée ensuite. Aucun secret n'est toléré.
- **npm, 0.** Ces 19 failles sont les plus graves et se corrigent en mettant à jour les paquets.
- **Trivy, 0 critical.** Une faille critique peut donner le contrôle de l'application. On corrige celles qui ont un correctif.
- **pip-audit, 0 corrigeable.** 314 failles sur 316 ont un correctif. Si une mise à jour (`keras` 3.15 ou `pillow` 13) empêche de charger le modèle d'IA, on garde l'ancienne version et on l'explique par écrit.
- **Vulnérabilités Sonar, 0** (ligne ajoutée le 25/12/2026, PA-28). C'est la seule mesure de sécurité qui porte sur **notre** code, et non sur celui des dépendances. Les 12 problèmes viennent de 3 règles : tous peuvent être corrigés ou justifiés un par un. Une exception justifiée s'écrit dans le code, à côté de la ligne (`NOSONAR`). Le périmètre exclut les outils du projet (`infra/`, `scripts/`, `.github/`), absents de v0 : les compter fausserait la comparaison.
- **tsc, 0 et bloquant.** Chaque erreur de typage est un bogue possible. Le robot doit les repérer avant qu'elles entrent dans le code.
- **Complexité, ≤ 4 et ≤ 30.** Une fonction trop complexe est difficile à comprendre et à modifier. On traite d'abord les pires cas, sans refactorer les douze à l'aveugle, faute de tests.
- **Couverture, ≥ 60 %.** Ces trois fichiers contiennent des calculs simples à tester. 60 % de code utile testé vaut mieux qu'un chiffre gonflé par des tests vides.

Notes :

- **Sonar.** La note de sécurité Sonar (E, 12 vulnérabilités) concerne surtout le backend : 11 des 12 problèmes s'y trouvent (10 dans le script de données `server/seed.py`, 1 dans `server/main.py`) et 1 dans `index.html`.
- **Gitleaks.** La valeur v0 vient de l'ancien dépôt. Sur le nouveau dépôt, la CI ne détecte que 5 faux positifs (commandes `curl` et jetons d'exemple).
- **tsc.** Le rapport v0 compte 10 erreurs ; `develop` en comptait 12 le 06/12/2026, avant la correction (#15).

## 4. Accessibilité, performance web et qualité à l'usage — A (Aymen Settey)

Pourquoi ces caractéristiques : le public visé (agriculteurs, oléiculteurs) n'est pas forcément à l'aise avec le numérique et utilise l'application sur le terrain (`docs/fiche-de-cadrage.md`). Une page lente ou un champ de formulaire mal étiqueté y coûte plus cher qu'ailleurs.

Caractéristiques retenues :
- **Capacité d'interaction** (ISO/IEC 25010:2023) : inclusivité, le nom que la version 2023 donne à l'ancienne accessibilité.
- **Efficacité de performance** (ISO/IEC 25010:2023) : comportement temporel, utilisation des ressources.
- **Qualité à l'usage** : efficacité, efficience et satisfaction, au sens de l'ISO 9241-11:2018. Dans la version 2023, ce modèle ne fait plus partie de l'ISO/IEC 25010 ; il est décrit dans une norme séparée, l'ISO/IEC 25019:2023.

| Sous-caractéristique | Mesure | Outil / commande | v0 | Seuil v1 |
|---|---|---|---|---|
| Inclusivité | Score Lighthouse « accessibilité » (médiane de 3 passages), **chaque** page publique | Lighthouse 12.8.2 (`scripts/mesurer.sh … frontend`) | `/login` **95** · `/signup` 100 — `docs/mesures/v0/frontend/lighthouse-mediane.csv` | **100** sur chaque page |
| Inclusivité | Violations axe-core | pa11y 9.1.1 (axe) | **1** (`color-contrast`, texte « Protected by OliveGuard Security », `/login`) — `frontend/axe-login.json` | **0** |
| Inclusivité | Champs de formulaire sans étiquette associée (règle `typescript:S6853`), tout le frontend | SonarQube local 26.11 (`scripts/mesurer.sh … sonar`) | **16** (`Treatments.tsx` 11, `Signup.tsx` 3, `Login.tsx` 2) — `docs/mesures/v0/sonar/problemes-facettes.json` ; répartition par fichier : SonarQube Cloud, branche `develop`, 06/12/2026 | **0** |
| Comportement temporel | Score Lighthouse « performance » (mobile, médiane de 3 passages), chaque page publique | Lighthouse 12.8.2 dans le conteneur d'analyse (`compose.analyse.yaml`, `ETAPES=frontend`) | médianes de **53 à 60** selon la mesure ; passages isolés de 46 à 69 (détail dans les notes) | **≥ 80** sur chaque page |
| Utilisation des ressources | Taille du plus gros fichier JavaScript livré, compressé (gzip) | `scripts/mesurer.sh … frontend` (`frontend/bundle.csv`) | **429 339 octets** : toute l'application dans **un seul** fichier (1 615 000 octets non compressés) — `frontend/bundle.csv` | **≤ 215 000 octets** (moitié de v0) |
| Satisfaction | Score SUS moyen (échelle française F-SUS, 10 items) | Questionnaire animé (`docs/usage/questionnaire.md`), ≥ 5 participants ; calcul : `scripts/analyser_usage.py` | **62,5** (5 participants) — `docs/usage/reponses-v0.csv` | **≥ 68** |
| Efficacité | Tâches T1 à T4 réussies (4 tâches × 5 participants) | Même questionnaire, section 2 (notée par l'animateur) | **18/20** (90 %) : un échec en T2, un en T3 | **≥ 95 %** (19/20) |
| Efficience | Temps médian de T3, « enregistrer un traitement » (échec compté 300 s) | Même questionnaire, section 2 (chronométrée par l'animateur) | **150 s** | **≤ 120 s** |

Pourquoi ces seuils :

- **Accessibilité 100 sur chaque page, et non ≥ 90.** v0 obtient déjà 95 et 100 : un seuil à 90 serait respecté par v0 et ne prouverait rien (`docs/PLAN_EQUIPE.md`). On exige le score sur **chaque** page, car une moyenne cacherait le 95 de `/login`.
- **0 violation axe.** axe-core est conçu pour ne signaler que des violations certaines (ici un contraste de texte insuffisant) : il n'y a pas de raison d'en tolérer.
- **0 champ sans étiquette (`S6853`).** Un champ sans étiquette associée n'est pas annoncé par un lecteur d'écran. 11 des 16 sont dans `Treatments.tsx`, une page connectée que Lighthouse ne peut pas mesurer sans compte (voir les notes) : cette ligne complète donc les deux premières.
- **Performance ≥ 80.** C'est le seuil du plan d'équipe. Il reste au-dessus du meilleur passage isolé de v0 (69), donc la variation d'un passage à l'autre ne suffit pas à le franchir : seule une vraie amélioration le peut. 90 (la zone verte de Lighthouse) a été écarté : avec un seul fichier JS de 429 Ko, l'écart à combler serait trop grand pour le temps du projet.
- **Plus gros fichier JS ≤ 215 000 octets gzip.** En v0, la page de connexion télécharge toute l'application, carte (Leaflet) et graphiques (Recharts) compris. Charger les pages à la demande (découpage par route, `docs/PLAN_EQUIPE.md`) doit au moins diviser par deux le plus gros fichier. La mesure est déterministe : le même code donne le même nombre d'octets sur tout poste.
- **SUS ≥ 68.** 68 est la moyenne de référence de l'échelle SUS (Sauro, 2011) : en dessous, l'utilisabilité perçue est inférieure à celle de la plupart des systèmes évalués. v0 obtient 62,5 : il rate ce seuil.
- **Tâches : 95 % et 120 s, fixés le 25/12/2026, avant toute mesure v1.** Le temps d'une tâche dépend du protocole : un seuil choisi avant de connaître v0 aurait été arbitraire. 95 % n'autorise qu'un échec sur 20, contre deux en v0. T3 est la seule tâche avec un temps cible : c'est là que les participants hésitent (une réussite sans difficulté sur 5, un abandon), et la page concernée, `Treatments.tsx`, est celle que PA-07 et PA-10 corrigent. 120 s représente 20 % de moins que v0. Les temps de T1, T2 et T4 sont mesurés à nouveau en v1, sans cible.

Notes :

- **Performance : même poste, même jour.** Le conteneur d'analyse fige les versions (Lighthouse 12.8.2, Chrome for Testing 158), mais pas la puissance du poste. Le 06/12, pour le même code v0, deux mesures dans le conteneur sur le poste de A donnent des médianes de **60 et 55** (`/login`) et **55 et 58** (`/signup`), avec des passages isolés de **46 à 69** (`docs/mesures/reproductibilite/perf-v0-poste-A-2026-12-06/`). Sur le poste de K, le conteneur donnait 63 puis 70 (`infra/analyse/README.md`, « Limites »), et la mesure archivée sous Windows 54 et 53. v0 et v1 sont donc mesurés **le même jour, sur le même poste, dans le conteneur**, et la comparaison porte sur la médiane de deux mesures de 3 passages. Les scores d'accessibilité, les violations axe et la taille du bundle, eux, sont identiques dans toutes ces mesures.
- **Lignes écartées.** SEO (82) : le référencement n'est pas une caractéristique de qualité de l'ISO/IEC 25010, et les pages utiles sont derrière la connexion. Bonnes pratiques Lighthouse (96) : un agrégat hétérogène, déjà élevé en v0.
- **Périmètre de Lighthouse et d'axe.** Ils ne mesurent que les pages publiques (`/login`, `/signup`). Les pages connectées le seront sur l'environnement de staging (S5), avec les mêmes seuils.
- **Qualité à l'usage, petit échantillon.** Avec 5 participants, l'intervalle de confiance du SUS est large : la comparaison v0/v1 sera donnée avec cet intervalle, et lue comme une tendance, pas comme une preuve statistique. La mesure v0 est faite sur `v0-baseline`, la mesure v1 sur staging, avec le même formulaire (`docs/usage/creer-formulaire.gs`).
- **SUS v0 : intervalle à 95 % de 34 à 91** (écart-type 22,8 ; calcul dans `docs/mesures/v0/interpretation/interaction-usage.md`, § 2.6). Le passage de 62,5 à 68 ne pourra donc pas être prouvé statistiquement avec 5 participants.

## 5. Processus de livraison, hors ISO — A (Aymen Settey)

Pourquoi cette section : l'ISO/IEC 25010 décrit le produit, pas la façon de le livrer. Or les défauts D-04 et D-05 de l'audit sont des défauts de processus, à l'origine de plusieurs défauts du produit (causes racines des quatre Ishikawa, `docs/analyse/`). Section ajoutée le 25/12/2026.

| Indicateur | Mesure | Outil / commande | v0 | Seuil v1 |
|---|---|---|---|---|
| Revue de code | PR fusionnées dans `develop` après relecture **commentée** par un autre membre | Historique des PR GitHub | **0** PR, 0 revue — `docs/mesures/v0/dora.md` | **≥ 4** |
| Déploiement | Fusions vers `main` déployées sur staging et vérifiées par un smoke test, depuis la mise en place de `cd.yml` | Exécutions de `cd.yml` (GitHub Actions) | **0** déploiement en 61 jours — `dora.md` | **100 %** |

Pourquoi ces seuils :

- **Revue, ≥ 4.** C'est le minimum de l'énoncé (4.1). On compte les PR commentées, pas les simples approbations : une approbation sans commentaire ne prouve pas une relecture.
- **Déploiement, 100 %.** Une livraison qui échoue ou qui n'est pas vérifiée doit se voir et être corrigée, pas être ignorée. Le nombre de fusions vers `main` étant faible, un pourcentage inférieur n'aurait pas de sens.
- **Fréquence de déploiement et délai de mise en production** sont mesurés en v1 et présentés dans le tableau de bord, sans seuil : le délai n'est pas défini en v0 (aucun commit n'a atteint une production), il n'y a donc rien à comparer.
