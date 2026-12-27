# Analyze — Plan d'action consolidé

**Consolidation :** A (Aymen Settey) · **Phase DMAIC :** Analyze (§3.4) · **État relevé le :** 25/12/2026, `develop` au commit `5d4b154`
**Entrées :** `plan-action-backend.md` (K), `plan-action-fiabilite.md` (L), contrat qualité (`docs/contrat-qualite.md`), audit (`docs/audit-devops.md`, défauts D-01 à D-06), DORA v0 (`docs/mesures/v0/dora.md`), interprétations v0 (`docs/mesures/v0/interpretation/`), Pareto et Ishikawa des quatre périmètres (`docs/analyse/`).

Ce tableau est la feuille de route de la phase Improve. **Chaque PR cite l'ID d'une ligne** (`PA-xx`) et donne la métrique témoin avant/après. Un ID attribué ne change plus ; une nouvelle ligne prend le numéro suivant.

**Lecture :**
- Les valeurs v0 portent sur le tag `v0-baseline`.
- Les cibles sont celles du contrat qualité, sauf PA-02, PA-03, PA-05 et PA-23 : ces actions répondent à une exigence de l'énoncé et n'ont pas de seuil chiffré.

---

## 1. Processus de livraison, interaction et usage — Aymen Settey

| ID | Défaut | Métrique témoin (valeur v0) | Cause racine | Action | Cible | Responsable |
|---|---|---|---|---|---|---|
| **PA-01** | Code intégré sans contrôle ni relecture (D-04) | **0** PR, **0** revue, 1 seul auteur ; plus gros lot : 158 fichiers en un commit (`dora.md`) | Travail en solo, sans revue (`ishikawa-backend.md`, défaut 1 ; `ishikawa-fiabilite.md`, cause racine 1) | **Workflow Git et revue de code** : `main` et `develop` protégées, administrateurs compris ; une branche et une PR par action ; PR relue **et commentée** par un autre membre ; commits conventionnels | **≥ 4** PR fusionnées dans `develop` après relecture commentée par un autre membre | Aymen Settey |
| **PA-02** | Aucune vérification automatique (D-03) | **0** pipeline, **0** test versionné (`audit-devops.md`, §1) | Ni CI ni culture de test dans le processus (`ishikawa-backend.md`, défaut 2) | **Intégration continue** : build, tests, analyse statique et publication de l'artefact, en jobs séparés, à chaque PR et à chaque push sur `develop` et `main` | Build, tests, analyse statique et artefact exécutés sur chaque PR (énoncé, 4.3) | Aymen Settey |
| **PA-03** | La qualité peut se dégrader sans bloquer | Quality Gate par défaut **vert** malgré 16 bugs et 12 vulnérabilités (`sonar/mesures.txt`) ; **0** seuil du contrat vérifié automatiquement | La note globale masque le problème, et aucun seuil n'est fixé (`ishikawa-backend.md`, défaut 1, Mesure) | **Quality Gate** construit à partir du contrat et bloquant : Sonar, couverture, sécurité, accessibilité (Lighthouse CI). Preuve : un pipeline vert et un rouge provoqué (`demo/red-gate`) | Fusion **refusée** dès qu'un seuil est franchi | Aymen Settey |
| **PA-04** | L'application n'est jamais livrée (D-05) | **0** déploiement en 61 jours ; délai de mise en production non défini (`dora.md`) | Application pensée pour une démonstration sur un seul poste (`ishikawa-fiabilite.md`, cause racine 1) | **Déploiement continu** : `cd.yml` sur fusion vers `main` : image taguée (version et SHA) → registre GHCR → `scripts/deploy.sh` (PA-18) → smoke test | **100 %** des fusions vers `main` déployées sur staging et vérifiées par un smoke test | Aymen Settey |
| **PA-05** | Documentation en désaccord avec le code (D-06) | **5** étapes d'installation sur 16 absentes du README ; port annoncé 5173 au lieu de 3000 (`demarrage-manuel.md`) | README écrit une fois, jamais revu avec le code (`ishikawa-fiabilite.md`, défaut 1, Méthodes) | README à jour (installation Docker, règles de branche, Quality Gate et ses seuils, contrôles de sécurité) ; `CONTRIBUTING.md` avec la Definition of Done | README et `CONTRIBUTING.md` couvrent les quatre sujets demandés par l'énoncé (5.4) | Aymen Settey |
| **PA-06** | Texte illisible sur `/login` | Contraste **2,56:1** (minimum 4,5:1) ; accessibilité Lighthouse **95** ; **1** violation axe (`interaction-usage.md`, § 2.1) | Aucun contrôle d'accessibilité (`ishikawa-interaction.md`, défaut 2, Moyens) | Couleur de texte plus foncée (`pages/Login.tsx`, l. 114) | Lighthouse **100** sur chaque page ; **0** violation axe | Aymen Settey |
| **PA-07** | Champs muets pour un lecteur d'écran | **16** champs sans étiquette (`typescript:S6853`) : `Treatments.tsx` 11, `Signup.tsx` 3, `Login.tsx` 2 | Étiquettes non reliées aux champs ; pages connectées jamais mesurées (`ishikawa-interaction.md`, défaut 2) | Associer chaque étiquette à son champ (`htmlFor` / `id`) | **0** | Aymen Settey |
| **PA-08** | Toute l'application est téléchargée dès la connexion | **429 339** octets gzip dans **un seul** fichier JS, inutile à 71 % sur `/login` (`bundle.csv`, `interaction-usage.md`, § 2.3) | Aucun découpage par page (`ishikawa-interaction.md`, défaut 1, Matière) | Pages chargées à la demande (`React.lazy`) ; carte et graphiques hors du fichier principal | Plus gros fichier **≤ 215 000** octets gzip | Aymen Settey |
| **PA-09** | Premier affichage trop lent | Performance Lighthouse : médianes **53 à 60** ; premier affichage ≈ **12 s** (`interaction-usage.md`, § 2.3) | Aucune étape de build pour la production : Tailwind compilé dans le navigateur (`ishikawa-interaction.md`, défaut 1) | Tailwind compilé au build ; CSS de Leaflet chargé avec la carte. À mesurer après PA-08 | **≥ 80** sur chaque page | Aymen Settey |
| **PA-10** | Application difficile à utiliser sans aide | SUS **62,5** (5 réponses) ; **18/20** tâches réussies ; temps médian de T3 : **150 s** (`interaction-usage.md`, § 2.6) | L'interface ne dit pas ce qu'elle attend ni ce qu'elle a fait (`ishikawa-interaction.md`, défaut 2) | Clarifier l'existant, **sans nouveau parcours** : champs obligatoires signalés, libellés explicites, texte sous les icônes. Avec PA-07 pour `Treatments.tsx` | SUS **≥ 68** ; tâches réussies **≥ 95 %** (19/20) ; temps médian de T3 **≤ 120 s** | Aymen Settey |

## 2. Fiabilité, conteneurs et infrastructure — Ala Eddine Guidara

Lignes reprises de `plan-action-fiabilite.md`, qui donne le détail.

| ID | Défaut | Métrique témoin (valeur v0) | Cause racine | Action | Cible | Responsable |
|---|---|---|---|---|---|---|
| **PA-11** | L'application ne démarre pas sur un poste vierge (D-02) | **16** étapes manuelles, **1 h 29 min** (`demarrage-manuel.md`) | Aucun environnement décrit par du code (`ishikawa-fiabilite.md`, défaut 1) | **Conteneurs et IaC** : `compose.yaml` (frontend, API, émulateur Firebase avec volume et données de démonstration) ; `.env.example` et `server/.env.example` | **≤ 3** étapes | Ala Eddine Guidara |
| **PA-12** | Démarrage jamais vérifié (D-05) | **0** endpoint de santé ; **0/3** services « healthy » | Rien ne surveillait le démarrage (`ishikawa-fiabilite.md`, défaut 1, Mesure) | `GET /health` ; healthchecks Compose ; job CI `conteneurs-smoke` bloquant | `/health` répond 200 ; **3/3** healthy ; **100 %** des démarrages vérifiés | Ala Eddine Guidara |
| **PA-13** | Image backend trop lourde | **8,69 Go** (`image-naive.md`) | Dépendances GPU et cache pip inutiles (`ishikawa-fiabilite.md`, défaut 1, Matière) | **Dockerfile multi-stage** (API et frontend) : PyTorch CPU, image `slim`, utilisateur non root, dépendances figées | **≤ 5,21 Go** (−40 %) | Ala Eddine Guidara |
| **PA-14** | La panne d'un service externe atteint l'utilisateur | **1/5** services tolérés (`tolerance-pannes.md`) | Aucune frontière autour des appels externes (`ishikawa-fiabilite.md`, défaut 2) | Délais courts et repli explicite pour Firebase, Cloudinary, Sentinel Hub et OpenWeather ; modèle exécuté **avant** l'envoi à Cloudinary ; mode `EXTERNAL_APIS=mock` (avec Khouloud) | **5/5** | Ala Eddine Guidara |
| **PA-15** | Erreurs internes renvoyées au client | **47** `detail=str(e)` dans 8 routers sur 9 ; 5 fichiers = 85,1 % (`pareto-fiabilite.md`) | Patron d'erreur copié sans revue (`ishikawa-fiabilite.md`, défaut 2, Méthodes) | Gestionnaire d'erreurs commun : exception journalisée, message neutre au client ; retrait dans l'ordre du Pareto | **0** | Malek Fitouri (repris avec l'accord d'Ala le 26/12) |
| **PA-16** | Un appel lent bloque toute l'API | **6** bugs `python:S7499`, sévérité HIGH (`pareto-fiabilite.md`) | Appels HTTP synchrones dans des routes `async` (`ishikawa-fiabilite.md`, défaut 2, Matière) | Client asynchrone, ou route exécutée hors de la boucle, dans `weather.py`, `treatments.py`, `analysis.py` | **0** bug dans `server/` ; note **A** avec PA-30 | Ala Eddine Guidara |
| **PA-17** | Cause d'une panne introuvable | **75** `print()`, **0** module `logging` | Journalisation par `print()` (`ishikawa-fiabilite.md`, défaut 2, Mesure) | `logging` structuré : niveau, horodatage, identifiant de requête | **0** `print()` | Ala Eddine Guidara |
| **PA-18** | Aucun retour arrière possible (D-05) | Aucun mécanisme, aucun environnement hors du poste de l'auteur | Aucun déploiement décrit par du code (`audit-devops.md`, D-05) | **IaC du staging** : `infra/compose.staging.yaml` et `scripts/deploy.sh` (image taguée → démarrage → smoke test → retour à l'image précédente en cas d'échec) | Retour à l'état sain **≤ 2 min** | Ala Eddine Guidara |

## 3. Maintenabilité du backend et tests — Khouloud Hammadi

Lignes reprises de `plan-action-backend.md`, qui donne le détail. Elles portent sur les **5 points chauds** du contrat (§ 2).

| ID | Défaut | Métrique témoin (valeur v0) | Cause racine | Action | Cible | Responsable |
|---|---|---|---|---|---|---|
| **PA-19** | Complexité excessive dans les routes | CC max **53** ; **9** fonctions de CCN > 15 ; 3 fichiers = 84,2 % de l'excès (`pareto-backend.md`) | Routes qui mêlent HTTP, règles métier et Firestore, sans revue (`ishikawa-backend.md`, défaut 1) | Extraire la logique vers `services/`, **une PR par fonction**, dans l'ordre : `routers/treatments.py`, `routers/analysis.py`, `services/operations.py` | CC max **≤ 15** ; **0** fonction de CCN > 15 | Khouloud Hammadi |
| **PA-20** | Fonctions trop longues | NLOC max **135** ; **11** fonctions au-dessus de 60 (`lizard.csv`) | Très gros lots, sans découpage ni revue (`ishikawa-backend.md`, défaut 1) | Découper en étapes nommées, dans les PR de PA-19 | NLOC max **≤ 60** | Khouloud Hammadi |
| **PA-21** | Fichier point chaud peu maintenable | MI de `routers/treatments.py` : **C (5,68)**, 733 lignes | Toute la gestion des traitements dans un seul fichier (`ishikawa-backend.md`, défaut 1) | Séparer routes, service et modèles, à comportement identique (vérifié par PA-22) | MI **≥ B** (> 9) | Khouloud Hammadi |
| **PA-22** | Aucun filet de sécurité sur les points chauds (D-03) | Couverture **0 %** des 5 modules | Routes couplées à Firestore et Gemini ; pas de culture de test (`ishikawa-backend.md`, défaut 2) | **Tests automatisés**, écrits avant chaque refactoring : ≥ 5 tests unitaires sur la logique métier ; ≥ 2 tests d'intégration, dont un contre l'émulateur Firebase | **≥ 60 %** par module | Khouloud Hammadi |
| **PA-23** | Du code backend dégradé peut être fusionné | **0** seuil backend bloquant (D-03) | Rien n'empêche la fusion (`ishikawa-backend.md`, défauts 1 et 2) | Dans la CI : `--cov-fail-under` et Lizard `-C 15` bloquants sur les points chauds ; repris par PA-03 | Pipeline **rouge** dès qu'un seuil du § 2 est franchi | Khouloud Hammadi |

## 4. Sécurité et maintenabilité du frontend — Malek Fitouri et Aymen Settey

Malek a rédigé le contrat (§ 3), mis en place Gitleaks et Dependabot (#16) et traité PA-29 (#15). Aymen reprend les autres lignes depuis le 25/12/2026, pour tenir le délai.

| ID | Défaut | Métrique témoin (valeur v0) | Cause racine | Action | Cible | Responsable |
|---|---|---|---|---|---|---|
| **PA-24** | Secrets exposés dans l'historique (D-01) | **4** fuites (`gitleaks-resume.txt`) | Aucune revue ni contrôle automatique (`ishikawa-securite-frontend.md`, défaut 1) | **DevSecOps** : historique abandonné et clés révoquées ; job Gitleaks **bloquant** ; injection de `GEMINI_API_KEY` retirée de `vite.config.ts` | **0** secret, hors faux positifs déclarés | Aymen Settey |
| **PA-25** | Dépendances npm vulnérables | **19** failles HIGH ou CRITICAL (`npm-audit.json`) | Dépendances ni triées ni suivies (`ishikawa-securite-frontend.md`, défaut 1, Matière) | **DevSecOps** : retirer `pptxgenjs` et `@google/genai`, qu'aucun code frontend n'importe ; `npm audit fix` ; Dependabot ; `npm audit --audit-level=high` **bloquant** | **0** HIGH ou CRITICAL | Aymen Settey |
| **PA-26** | Dépendances Python vulnérables | **316** failles dans **32** paquets, dont 314 corrigeables (`pip-audit.json`) ; 9 paquets en portent 82,6 % (`pareto-securite-frontend.md`) | Aucune version figée, donc rien à auditer (`ishikawa-securite-frontend.md`, défaut 1, Matière) | **DevSecOps** : versions figées et à jour dans `server/requirements.lock` ; CI installée et auditée depuis ce fichier ; `pip-audit` **bloquant** | **0** faille corrigeable, sauf exception documentée | Aymen Settey |
| **PA-27** | Vulnérabilités jamais recherchées avant livraison | Trivy : **3** critical, **27** high (`trivy-fs.txt`) | Aucun outil de contrôle (`ishikawa-securite-frontend.md`, défaut 1, Moyens) | **DevSecOps** : Trivy sur le dépôt et sur les images de PA-13, **bloquant** | **0** critical ; **0** high corrigeable | Aymen Settey |
| **PA-28** | Note de sécurité Sonar E | **12** vulnérabilités : `python:S2245` ×10 (`server/seed.py`), `python:S8392` (`server/main.py`), `Web:S5725` (`index.html`) | Failles jamais comptées avant ce projet (`ishikawa-securite-frontend.md`, défaut 1, Mesure) | Générateur aléatoire du système dans `seed.py` ; contrôle d'intégrité (SRI) sur la feuille de style de Leaflet ; `S8392` justifiée dans le code, car un conteneur doit écouter sur toutes ses interfaces | **0** vulnérabilité ouverte dans le code de l'application | Aymen Settey |
| **PA-29** | Erreurs de typage non détectées | **10** erreurs `tsc` | Aucune vérification avant fusion (`ishikawa-securite-frontend.md`, défaut 2, Mesure) | Corriger, puis rendre `tsc --noEmit` bloquant en CI | **0**, bloquant | Malek Fitouri |
| **PA-30** | Appels asynchrones ambigus dans l'interface | **10** bugs : `typescript:S9383` ×9 (promesse non gérée), `typescript:S3923` ×1 (`pareto-fiabilite.md`) | Aucun contrôle statique ni revue (`ishikawa-securite-frontend.md`, défaut 2) | Ces 9 fonctions attrapent déjà leurs erreurs : marquer l'appel `void` pour dire que ne pas attendre est voulu ; supprimer la condition aux branches identiques (`Dashboard.tsx`) | **0** ; note de fiabilité **A** avec PA-16 | Aymen Settey |
| **PA-31** | Composants trop complexes | **12** fonctions de CCN > 15 ; maximum **48** (`Settings`) (`lizard-ts-alertes.txt`) | Chaque page est un seul composant (`ishikawa-securite-frontend.md`, défaut 2, Méthodes) | Découper `Settings.tsx`, puis les composants au-dessus de 30 (`SatelliteMap`, `UAVInspections`, `Treatments`), après PA-32 | **≤ 4** fonctions > 15 ; maximum **≤ 30** | Malek Fitouri |
| **PA-32** | Frontend sans aucun test (D-03) | Couverture **0 %** | Pas de culture de test (`ishikawa-securite-frontend.md`, défaut 2, Main-d'œuvre) | **Tests automatisés** : Vitest sur `utils/geo.ts`, `utils/schemas.ts` et le mapping de `services/apiService.ts`, dans le job `test-frontend` | **≥ 60 %** sur ces trois modules | Aymen Settey |
| **PA-33** | L'API répond sans authentification | `API_REQUIRE_AUTH` à **false** par défaut ; même à `true`, les routes de `treatments.py` et `analysis.py` et `/bench` ne vérifiaient pas le jeton | Contrôle à écrire route par route, donc facile à oublier | **DevSecOps** : jeton exigé par défaut, contrôle posé sur tous les routeurs dans `main.py` ; test qui appelle chaque route sans jeton | **1** seule route publique (`GET /health`) | Malek Fitouri |
| **PA-34** | Aucun en-tête de sécurité sur le site | **0** en-tête sur 3 (`curl -I`, `infra/frontend/nginx.conf`) | Configuration nginx écrite pour servir les fichiers, sans revue de sécurité | **DevSecOps** : `X-Content-Type-Options`, `X-Frame-Options` et `Referrer-Policy` sur toutes les réponses, erreurs et `/assets/` compris ; présence vérifiée par le job `conteneurs-smoke` | **3** sur 3, bloquant en CI | Malek Fitouri |
| **PA-35** | Une étape terminée est écrite deux fois dans le journal | **2** lignes pour 1 traitement | L'API et la page écrivaient chacune la leur (vu pendant l'essai de PA-31) | Seule l'API écrit ; la page relit le journal. Test qui échoue si la page écrit | **1** ligne par étape | Malek Fitouri |
| **PA-36** | Une parcelle de la carte ne peut pas être choisie au clavier | **1** élément cliquable sans rôle (`GroveSidebar.tsx`, analyse Sonar de la #76) | Clic posé sur un `div`, sans contrôle au clavier | De vrais boutons, avec un nom pour la suppression ; test par rôle | **0** | Malek Fitouri |

---

## 5. Les sept manœuvres DevOps de l'énoncé

| Manœuvre (énoncé, phase 4) | Défaut mesuré en v0 | Lignes |
|---|---|---|
| 4.1 Workflow Git et revue de code | 0 PR, 0 revue, 1 auteur | PA-01 |
| 4.2 Tests automatisés | 0 % de couverture sur les points chauds | PA-22, PA-32 |
| 4.3 Intégration continue | 0 pipeline | PA-02, PA-23 |
| 4.4 Conteneurisation | 16 étapes d'installation ; image de 8,69 Go | PA-11, PA-13 |
| 4.5 Déploiement continu | 0 déploiement en 61 jours | PA-04 |
| 4.6 Infrastructure as Code | aucun environnement décrit par du code | PA-11, PA-18 |
| 4.7 DevSecOps | 4 secrets ; 19 failles npm ; 316 failles Python | PA-24, PA-25, PA-26, PA-27 |

La phase Control (énoncé, phase 5) s'appuie sur PA-03 (Quality Gate), PA-12 (smoke test) et PA-05 (documentation).

## 6. Suivi au 27/12/2026

État final. Les valeurs viennent des mesures v1 faites sur `642c47e` (`docs/tableau-de-bord.md`).

**Priorité 1 :** exigé explicitement par l'énoncé. **Priorité 2 :** nécessaire pour atteindre un seuil du contrat.

| ID | Priorité | État | Valeur actuelle, PR et reste à faire |
|---|---|---|---|
| PA-01 | 1 | **Fait** | 85 PR fusionnées dans `develop` au 27/12, 68 approuvées par un autre membre. `main` : règles appliquées à tous. Limite : sur `develop`, un administrateur peut encore passer outre (#39, fusionnée en échec, a dû être annulée par #47) |
| PA-02 | 1 | **Fait** | 11 jobs, dont 10 obligatoires pour fusionner dans `develop` et `main` |
| PA-03 | 1 | **Fait** | Quality Gate SonarQube Cloud bloquant (`sonar.qualitygate.wait`) ; seuils du contrat (§ 4) vérifiés par `qualite-frontend` ; les deux jobs sont obligatoires. Preuve du rouge : #98, une fonction de 61 lignes pour un seuil de 60, fermée sans fusion |
| PA-04 | 1 | **Fait** | Première fusion vers `main` (#90) : `v1.0.1` publiée dans GHCR, déployée en staging et vérifiée le 27/12, au troisième essai (`docs/mesures/v1/dora.md`) |
| PA-05 | 1 | **Fait** | README réécrit (rubriques de l'énoncé, § 5.4 et IX), `CONTRIBUTING.md` avec la Definition of Done |
| PA-06 | 2 | **Corrigé** | Accessibilité Lighthouse 100 sur `/login` et `/signup`, 0 violation axe (`642c47e`) |
| PA-07 | 2 | **Corrigé** | 16 → **0** champ sans étiquette (SonarQube local, `642c47e`) |
| PA-08 | 2 | **Corrigé** | Plus gros fichier : 429 339 → **159 927** octets gzip (`642c47e`) |
| PA-09 | 2 | **Corrigé** | Tailwind et police compilés avec l'application ; performance **98** et **99**, contre 70 et 70 pour v0 le même jour sur le même poste |
| PA-10 | 2 | **Corrigé**, effet non concluant | Champs obligatoires signalés, messages de succès ajoutés. SUS 76,7, 12/12 tâches, T3 en 51 s, mais avec 3 participants sur les 5 prévus (`docs/usage/passations-v1.md`) |
| PA-11 | 1 | **Fait** | 3 étapes au plus (#36, #41) ; `up --wait` en 28,7 s, images construites (`docs/mesures/v1/conteneurs/mesure-finale.md`). Durée sur poste vierge non rechronométrée |
| PA-12 | 1 | **Fait** | `/health` répond 200 (#42) ; 3/3 services « healthy » (#41) ; `conteneurs-smoke` contrôle requis sur `develop` (#46) |
| PA-13 | 1 | **Fait** | Multi-stage (#54) : image backend 1,49 Go (CONTENT SIZE), contre 8,69 Go, soit −82,9 % (mesure finale sur `642c47e`) |
| PA-14 | 2 | **Corrigé** | **5/5** services tolérés, contre 1/5 en v0 (script du contrat, image `642c47e` : `docs/mesures/v1/fiabilite/tolerance-pannes.md`, #91). Corrections : #43, #44, #56, #89 |
| PA-15 | 2 | **Corrigé** | **0**. `services/errors.py` journalise l'exception et répond un message neutre ; un test parcourt toutes les routes de l'API avec une panne provoquée. Un refus (401, 403, 429) garde son code au lieu de devenir un 500 |
| PA-16 | 2 | **Corrigé** | 0 bug Sonar, note de fiabilité A (SonarQube local, `642c47e`). `/health` pendant une lecture lente : 1,4 s → 0,1 s au plus (#89, `docs/mesures/v1/fiabilite/boucle-evenements.md`). Limite : 25 routes encore `async` dans `alerts`, `operations`, `uav` et `users` |
| PA-17 | 2 | **Corrigé** | `print()` : **75 → 0** ; 16 modules utilisent `logging`, avec un identifiant de requête (#88) |
| PA-18 | 1 | **Fait** | `deploy.sh` et staging (#55) : retour à l'état sain en 115 s au plus, sur la pile locale. Pas de retour arrière dans le CD : sa machine est neuve à chaque exécution, sans version saine précédente |
| PA-19, PA-20, PA-21 | 2 | **Corrigé** | CC max **53 → 15** ; **0** fonction de CCN > 15 ; NLOC max **135 → 60** ; MI de `treatments.py` **C (5,68) → A (22,88)** (`docs/mesures/v1/interpretation/maintenabilite-backend.md`) |
| PA-22 | 1 | **Corrigé** | 0 % → **90,54 %** au moins sur chacun des 5 modules ; 513 tests, dont des tests d'intégration ; 2 bugs trouvés et corrigés (#60, #68) |
| PA-23 | 2 | **Fait** | Bloquants dans `test-backend` : couverture ≥ 71 % au total et ≥ 60 % par point chaud, complexité ≤ 15, fonctions ≤ 60 lignes. Preuve : #98 |
| PA-24 | 1 | **Corrigé** | 0 secret sur les 155 commits de `642c47e` ; job `secrets` bloquant ; injection de `GEMINI_API_KEY` retirée |
| PA-25 | 1 | **Corrigé** | 0 (`npm audit`, toutes gravités) ; 2 paquets inutilisés retirés ; contrôle bloquant |
| PA-26 | 2 | **Cible manquée** | **316 → 2** failles, dont **1 corrigeable** : `transformers`, dont le correctif ne peut pas être installé avec `deepforest` 2.1.0 (`docs/mesures/v1/interpretation/securite.md`). `pillow` n'a pas de correctif publié. La CI installe `requirements.lock` (#57) |
| PA-27 | 2 | **Fait** | Trivy bloquant sur le dépôt et, avant publication, sur les images de l'API et du frontend : 0 faille élevée ou critique corrigeable, sauf `transformers` dans l'image de l'API : cible manquée (voir PA-26) |
| PA-28 | 2 | **Corrigé** | Les 12 sont traitées. SonarQube Cloud en signalait 1 autre le 26/12 (`services/apiService.ts`, identifiant d'alerte dans une adresse) : l'identifiant est maintenant vérifié avant l'appel (#82). Confirmé : 0 dans l'application sur `642c47e` |
| PA-29 | 2 | **Fait** | 0 erreur, bloquant (#15) |
| PA-30 | 2 | **Corrigé** | 10 → **0** bug dans l'interface ; note de fiabilité **A** (SonarQube local, `642c47e`) |
| PA-31 | 2 | **Corrigé** | `Settings` : CCN **48 → 10** au plus ; `SatelliteMap` : **35 → 6** ; `UAVInspections` : **34 → 10** ; `Treatments` : **31 → 8**. 85 tests écrits avant les découpages. Il reste **3** fonctions au-dessus de 15, maximum **29** (`Analysis`) : objectif atteint |
| PA-32 | 2 | **Corrigé** | 166 tests d'interface ; lignes couvertes : `geo.ts` 100 %, `schemas.ts` 100 %, `apiService.ts` 68,8 %, soit 74,4 % sur les trois ; seuil de 60 % par fichier vérifié en CI |
| PA-33 | 2 | **Corrigé** | 1 seule route publique, vérifiée par `test_authentication.py` et par `conteneurs-smoke`. Un formulaire au nom d'un autre, ou sur le plan, la parcelle ou l'analyse d'un autre : 403 |
| PA-34 | 2 | **Corrigé** | 3 en-têtes sur 3, sur les pages, `/assets/` et les erreurs 404. Pas de CSP : elle peut bloquer Firebase ou la carte, et demande un essai de chaque page |
| PA-35 | 2 | **Corrigé** | 1 ligne par étape terminée |
| PA-36 | 2 | **Corrigé** | La parcelle et sa suppression sont deux boutons, avec un nom lu par les lecteurs d'écran |

Sources : `docs/tableau-de-bord.md` et les fichiers bruts de `docs/mesures/v1/`.

**Ordre de traitement suivi (décidé le 25/12) :**
1. **PA-18 (#54 puis #55), puis PA-04** : tout le déploiement en dépend, ainsi que les tests utilisateurs de PA-10 et la mesure des pages connectées.
2. **PA-22, puis PA-19 à PA-21** : pas de refactoring sans test. Les corrections PA-14, PA-15 et PA-16 dans `treatments.py` et `analysis.py` passent dans les mêmes PR, ou juste après.
3. **PA-24 à PA-28, PA-30 et PA-32** : corrigées, à fusionner. Ajouter ensuite `secrets` et `dependances` aux checks requis : sans cela, un échec s'affiche mais n'empêche pas la fusion.
4. **PA-06 à PA-09** : indépendantes du backend, à faire en parallèle.
5. **PA-03 en dernier** : rendre un seuil bloquant avant de l'atteindre arrêterait toutes les fusions.

## 7. Laissé en l'état, volontairement

- **`ml/tree_segmentation.py`, `services/flight_planner.py`, `anomaly.py`** : 10,3 % de l'excès de complexité à eux trois. Les modifier risquerait de changer les résultats sans gain notable (`pareto-backend.md`).
- **SEO (82) et bonnes pratiques (96) de Lighthouse** : hors du contrat qualité (`interaction-usage.md`, § 2.5).
- **Dette technique et duplication Sonar** : note A et 0,9 % dès v0. Un objectif sur ces valeurs ne prouverait rien.
- **Règles Sonar `typescript:S6848` (×5), `typescript:S7773` (×5) et `typescript:S3516` (×1)** : absentes du contrat ; elles seront re-mesurées en v1, sans cible.
- **Vite 8** : une mise à jour majeure changerait l'outil de build entre v0 et v1 et fausserait la comparaison de PA-08. Vite 6.4.6 corrige déjà la faille critique (#48).
