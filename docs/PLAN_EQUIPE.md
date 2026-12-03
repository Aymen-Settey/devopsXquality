# Plan d'équipe — OliveGuard · DevOps & IaC × Qualité du Logiciel

**Équipe :** A — Aymen Settey (chef de projet) · L — Ala Eddine Guidara · K — Khouloud Hammadi · M — Malek Fitouri
**Périmètre :** application web React/Vite + API FastAPI.
**Hors périmètre (à écrire dans la fiche de cadrage) :** application mobile Expo, notebook d'entraînement du modèle, rapport/présentation du PFA.
**Persistance :** Firestore + Firebase Auth, exécutés localement via la **Firebase Emulator Suite** dans `compose.yaml` (à faire valider explicitement par les deux enseignants dans la fiche).

> Les semaines S1…S6 sont relatives : recaler sur le calendrier réel (date de mi-parcours, date de soutenance) dès que vous les connaissez.

---

## 0. Règles du jeu — valables dès le premier commit

| Règle | Détail |
|---|---|
| **Gel de la référence** | Aucune modification de code applicatif tant que les mesures v0 ne sont pas archivées dans `docs/mesures/v0/`. L'outillage (CI, Docker, scripts d'analyse) peut être ajouté, mais les mesures v0 portent **toujours** sur le tag `v0-baseline`. |
| **Zéro fonctionnalité** | Chaque PR cite l'ID d'une ligne du plan d'action (ex. `PA-07`). Pas d'ID = pas de fusion. Le préfixe `feat:` ne devrait quasiment jamais apparaître. |
| **Branches** | `main` (protégée, production) ← `develop` (intégration) ← `feature/*`, `refactor/*`, `test/*`, `ci/*`, `docs/*`, `chore/*`. |
| **Commits** | Conventionnels : `fix:`, `refactor:`, `test:`, `ci:`, `docs:`, `chore:`, `perf:`, `build:`. Un commit = une intention. |
| **Pull requests** | Toujours vers `develop`, relue **et commentée** par un autre membre. Objectif : ≥ 3 PR fusionnées par membre (≥ 12 au total) et ≥ 3 relectures par membre. Fusion `develop → main` uniquement par PR avec pipeline vert. |
| **Secrets** | `.env`, `.env.local`, `server/.env`, `server/adminsdk.json` restent **locaux** (déjà dans `.gitignore`). Identifiants partagés hors Git (gestionnaire de mots de passe / message privé), jamais dans une issue, une PR ou un commit. Secrets CI → *GitHub Actions secrets*. |
| **Régularité** | Commits répartis dans le temps (l'historique est noté). Pas de rafale la veille d'un rendu. |
| **Definition of Done** | PR relue par un autre membre · pipeline vert · ID du plan d'action cité · métrique témoin avant/après notée dans la PR · doc mise à jour si besoin. |

---

## 1. Jalons

| Sem. | Jalon (critère de sortie) | Phase |
|---|---|---|
| **S1** | Dépôt créé, `v0-baseline` poussé, protections actives · fiche de cadrage validée · questionnaire diffusé · contrat qualité v1 · **spike émulateur OK (mardi S1)** | Define |
| **S2** | Mesures v0 archivées · analyse reproductible `docker compose -f compose.analyse.yaml run --rm analyse` · pipeline CI squelette vert · `docker compose up` démarre front + API + émulateur | Measure — *la chaîne complète tourne, même imparfaite* |
| **S3** | Pareto, Ishikawa, points chauds, plan d'action complet · préparation de la validation mi-parcours | Analyze |
| **S4** | Tests, Dockerfiles multi-stage, DevSecOps dans la CI, health check | Improve |
| **S5** | Refactorings ciblés, CD vers staging, IaC, mesures de qualité à l'usage sur staging | Improve |
| **S6** | Quality Gate bloquant (vert + rouge), tag `v1-final`, re-mesure, `docs/tableau-de-bord.md`, vidéo, rapport | Control |

**Coupe-circuit :** si l'émulateur Firebase ne fonctionne pas dans compose (login compris) le **mardi de S1**, A alerte l'équipe et on change d'application avant la remise de la fiche de cadrage.

---

## 2. Répartition des périmètres

Define et Analyze sont **collectifs** (note de groupe). Measure, Improve et Control sont répartis par périmètre (note individuelle) : chaque membre mesure, corrige et re-mesure **son** périmètre.

| Membre | Périmètre | Caractéristiques ISO/IEC 25010:2023 servies | Outils principaux |
|---|---|---|---|
| **A** | Processus & pipeline : workflow Git, CI, Quality Gate, DORA, README | Qualité du processus (DORA) · transverse | GitHub Actions, SonarQube (Quality Gate), protections de branche |
| **L** | Conteneurs, IaC, déploiement, supervision | **Fiabilité** (disponibilité, tolérance aux fautes) · indicateurs DevOps hors modèle ISO : taille d'image, temps de démarrage | Docker, Compose, Firebase Emulator, `infra/`, `scripts/deploy.sh`, k6 (bonus) |
| **K** | Qualité du backend Python | **Maintenabilité** (modularité, analysabilité, testabilité, modifiabilité) · Fiabilité (maturité) | SonarQube, Radon, Lizard, `cohesion` (LCOM), pytest + pytest-cov, mutmut (bonus) |
| **M** | Qualité du frontend, sécurité, qualité à l'usage | **Sécurité** (confidentialité, intégrité) · Capacité d'interaction (accessibilité) · qualité à l'usage (efficacité, efficience, satisfaction) | Lighthouse (CI), axe-core, SonarQube TS, Vitest, Gitleaks, Trivy, npm audit, pip-audit, SUS |

---

## 3. Tâches détaillées

### A — Processus & pipeline (chef de projet)

**S1 — Define**
- [x] Créer le dépôt GitHub, pousser `main` + tag `v0-baseline`, créer `develop`, inviter L, K, M.
- [x] Protéger `main` : PR obligatoire, 1 approbation, checks verts requis, pas de push direct, pas de force-push. Protéger `develop` : PR obligatoire.
- [x] Ajouter `.github/pull_request_template.md` (ID plan d'action · défaut ciblé · métrique avant/après · comment tester).
- [ ] Rédiger la **fiche de cadrage** (1 page) avec toute l'équipe et la faire valider : nom, origine, auteur, stack, taille (≈ 9 k lignes front + 6,3 k lignes API), état DevOps initial, caractéristiques ISO retenues, équipe, chef de projet, **périmètre web + API, persistance via émulateur**.
- [x] **Spike émulateur (deadline mardi S1, repris de L)** : conteneur `firebase-tools` (Firestore + Auth), backend pointé via `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST` (déjà lus par `firebase-admin`), login fonctionnel. Guide et résultats : `docs/spike-emulateur.md`. **Décision : GO (01/12/2026).** Branche `spike/firebase-emulator` poussée ; PR #4 ouverte en brouillon, fusion après la PR #3 (mesures v0).
- [x] **Audit DevOps de l'existant** (une ligne par point : existe / manque / coût) : workflow Git, tests, conteneurisation, CI, déploiement, supervision, documentation, gestion des secrets.

**S2 — Measure**
- [x] **Mesures v0 complètes (reprises de K et M)** — PR #3, toutes sur le tag `v0-baseline`, avec un seul script réutilisable en v1 (`scripts/mesurer.sh`, outils aux versions figées) :
  - backend : Radon (`cc`, `mi`, `raw`), Lizard (CCN, NLOC), `cohesion` (LCOM par classe) → `docs/mesures/v0/backend/` ;
  - frontend : build et taille du bundle, Lighthouse et axe-core sur `npm run preview` (`/login`, `/signup`), Lizard sur le TypeScript → `docs/mesures/v0/frontend/` ;
  - sécurité : `npm audit`, `pip-audit`, Trivy `fs`, Gitleaks sur l'**ancien** dépôt (rapport **expurgé**) → `docs/mesures/v0/securite/` ;
  - SonarQube **local** (Community Build 26.11, figé dans `infra/analyse/compose.sonarqube.yaml`) : première analyse du projet = v0 (backend + TypeScript, couverture 0 %), chiffres exportés par l'API → `docs/mesures/v0/sonar/`. Même serveur, même version pour v1 ;
  - synthèse de tous les chiffres « avant » dans `docs/mesures/v0/README.md`.
  - Fusion de la PR = **fin du gel** : les PR de code applicatif (dont `spike/firebase-emulator`) peuvent alors être fusionnées (elles peuvent être ouvertes avant, en brouillon).
- [x] **DORA v0** à partir de l'historique de l'**ancien** dépôt (clone local `zitouni-pfa`, à côté du dépôt, 8 commits) : fréquence de déploiement, délai commit → livrable (`git log`), taux de déploiements problématiques, temps de rétablissement. Commandes + sorties dans `docs/mesures/v0/dora.md`.
- [ ] Pipeline squelette `.github/workflows/ci.yml`, déclenché sur push `develop`/`main` et sur chaque PR, en stages nommés : `build-frontend` · `build-backend` · `test-backend` · `test-frontend` · `analyse-statique` · `publish-artifact`.
- [ ] Choisir l'analyse Sonar **en CI** (Quality Gate bloquant de S6) : SonarQube en conteneur de service dans GitHub Actions (même version que les mesures) ou SonarCloud (secret `SONAR_TOKEN`). Les mesures v0/v1 restent sur le SonarQube local.

**S3 — Analyze (animation)**
- [ ] Animer la séance Pareto + Ishikawa. Fournir la fréquence de modification des fichiers depuis l'ancien dépôt (`zitouni-pfa` ; le nouveau dépôt part d'un seul commit) : `git log --format=format: --name-only | sort | uniq -c | sort -rn`.
- [ ] Consolider le **plan d'action** (Défaut · Métrique témoin · Cause racine · Action · Cible · Responsable) avec des ID `PA-xx`.

**S4–S5 — Improve**
- [ ] `.github/workflows/cd.yml` sur fusion vers `main` : build des images → tag versionné (`vX.Y.Z` + SHA court) → push sur GHCR → appel de `scripts/deploy.sh` (avec L) → smoke test.
- [ ] Mettre en cache les couches Docker en CI (buildx + cache GHA) : l'image TensorFlow est lourde.
- [ ] Mesurer DORA sur le nouveau dépôt (runs GitHub Actions, déploiements, échecs).

**S6 — Control**
- [ ] **Quality Gate personnalisé** dans Sonar (serveur choisi en S2) à partir du contrat (pas « Sonar way »), bloquant dans la CI (`sonarqube-quality-gate-action`, échec = job rouge).
- [ ] Démo : un pipeline vert, puis un **pipeline rouge provoqué** sur `demo/red-gate` (bloc dupliqué ou test retiré → couverture sous le seuil). **Jamais** de faux secret pour la démo.
- [ ] README final : présentation, technologies, prérequis, lancement local, tests, Docker Compose, pipeline, seuils du Quality Gate, contribution.
- [ ] Tag `v1-final`, DORA v1 dans le tableau de bord.

### L — Conteneurs, IaC, déploiement

**S1 — Define**
- [ ] Faire tourner l'application v0 en local en suivant le README, avec les identifiants régénérés. Chronométrer et noter chaque étape manuelle (preuve pour l'audit : « non reproductible »).
- [ ] Reprendre les résultats du spike émulateur de A (`docs/spike-emulateur.md`), qui servira de base au `compose.yaml` de S2.

**S2 — Measure / premiers conteneurs**
- [ ] Mesure v0 : image backend **naïve mono-stage** (taille, temps de build) = chiffre « avant » du tableau de bord.
- [ ] `compose.yaml` : `frontend`, `backend`, `firebase-emulator` (volume `emulator-data`, import/export du seed), healthchecks, `depends_on: condition: service_healthy`.
- [ ] `.env.example` complété + `server/.env.example` (noms des variables, aucune valeur).

**S3 — Analyze**
- [ ] Ishikawa du défaut « l'application ne démarre pas sur un poste vierge ».

**S4–S5 — Improve**
- [ ] `server/Dockerfile` **multi-stage** (builder : wheels ; runtime : `python:3.12-slim`, `tensorflow-cpu`, utilisateur non-root). Comparer la taille avant/après.
- [ ] `Dockerfile` frontend multi-stage (build Node → `nginx:alpine` servant `dist/`).
- [ ] Modèle hors Git : publier `olive_model_best.keras` comme asset de Release GitHub, téléchargé au build avec vérification SHA-256, puis le retirer du dépôt par PR.
- [ ] Câblage « infrastructure », activé par variables d'environnement et documenté dans la fiche :
  - frontend : `connectAuthEmulator` / `connectFirestoreEmulator` si `VITE_USE_EMULATOR=true` ;
  - Cloudinary : stockage local sur volume si `STORAGE_MODE=local` ;
  - Sentinel Hub, Gemini, météo : réponses figées si `EXTERNAL_APIS=mock` (avec K pour les tests).
- [ ] Données de démo : `server/seed.py` exécuté contre l'émulateur → export dans `infra/emulator-seed/`, importé au démarrage.
- [ ] Endpoint `GET /health` (supervision, autorisé par l'énoncé) + healthcheck compose.
- [ ] `infra/` : `compose.staging.yaml` (paramétrage par environnement). `scripts/deploy.sh` : pull de l'image taguée → `compose up -d` → attente « healthy » → smoke test `/health` → `exit 1` sinon.
- [ ] Bonus : k6 sur `/health` et sur l'endpoint d'analyse, seuil p95 bloquant (efficacité de performance).

**S6 — Control**
- [ ] Re-mesure : taille d'image, temps de build, temps de démarrage.
- [ ] **Répétition générale** : `docker compose up` sur un poste vierge, sans identifiants cloud. À refaire chaque semaine à partir de S4.

### K — Qualité du backend

**S1 — Define**
- [ ] Rédiger la partie **Maintenabilité / Fiabilité** du contrat qualité : sous-caractéristiques, mesure, outil, seuil.

**S2 — Measure (sur le tag `v0-baseline`)**
- [ ] Les mesures v0 sont **exécutées par A** (voir A, S2). K **relit** la PR des mesures et rédige `docs/mesures/v0/backend/interpretation.md` : chaque chiffre SonarQube, Radon, Lizard et `cohesion` du backend expliqué (ce qu'il mesure, sous-caractéristique ISO, écart au seuil du contrat). K présente ces chiffres en soutenance, et c'est **K** qui exécute la mesure v1 avec le même script.
- [ ] Avec M : conteneur d'analyse `infra/analyse/Dockerfile` + `compose.analyse.yaml` qui exécute `scripts/mesurer.sh` → un seul `docker compose -f compose.analyse.yaml run --rm analyse` produit tous les rapports sur un poste vierge.
- [ ] `pytest` + `pytest-cov` (`coverage.xml` pour Sonar). Faire passer le test existant `server/tests/test_uav_smoke.py` en CI.

**S3 — Analyze**
- [ ] Pareto des violations backend. Candidats points chauds à confirmer par les mesures : `server/routers/treatments.py` (733 l.), `server/routers/operations.py` (629 l.), `server/routers/uav.py` (465 l.), `server/services/operations.py` (446 l.).

**S4–S5 — Improve**
- [ ] **≥ 5 tests unitaires** sur la logique métier des points chauds (calculs d'indices satellite, `anomaly.py`, `flight_planner`, règles de traitements…), avec de vraies assertions. Aucun test tautologique.
- [ ] **≥ 2 tests d'intégration** : démarrage de l'app FastAPI via `TestClient` (modèle et API externes simulés), puis un endpoint de bout en bout contre l'émulateur (ex. créer puis relire un traitement).
- [ ] Refactorings ciblés, une PR par action du plan : extraire la logique des routers vers `services/`, supprimer les duplications, gérer les erreurs. Chaque PR montre la métrique avant/après.
- [ ] Bonus : tests de mutation (`mutmut`) sur un module critique.

**S6 — Control**
- [ ] Re-mesure backend sur `v1-final`, **mêmes outils et mêmes paramètres** que v0. Lignes Maintenabilité/Fiabilité du tableau de bord, avec justification si une cible n'est pas atteinte.

### M — Frontend, sécurité, qualité à l'usage

**S1 — Define**
- [ ] **Questionnaire** (Google Forms) : profil, tâches réelles (analyser une feuille, consulter l'historique, enregistrer un traitement, lire la carte), irritants, échelle **SUS** (10 items). ≥ 5 répondants (sinon étudiants d'une autre équipe mis en situation). Diffusion S1, clôture S2. Rendu : questionnaire, résultats bruts, analyse, actions.
- [ ] Parties **Sécurité**, **Capacité d'interaction** et **qualité à l'usage** du contrat qualité.

**S2 — Measure (sur `v0-baseline`)**
- [ ] Les mesures v0 (Lighthouse, axe-core, taille du bundle, SonarQube TypeScript, Gitleaks, `npm audit`, `pip-audit`, Trivy) sont **exécutées par A** (voir A, S2). M **relit** la PR des mesures et rédige `docs/mesures/v0/frontend/interpretation.md` et `docs/mesures/v0/securite/interpretation.md` : chaque chiffre expliqué, rattaché à sa sous-caractéristique ISO et comparé au seuil du contrat. M présente ces chiffres en soutenance, et c'est **M** qui exécute les mesures v1 avec le même script et les mêmes URL.
- [ ] Constats déjà repérés, à confirmer à partir des rapports v0 :
  - ~~`vite.config.ts` injecte `GEMINI_API_KEY` dans le bundle client~~ **infirmé par la mesure v0** (clé absente du JS livré) ; reste un risque de configuration à supprimer ;
  - Tailwind chargé depuis un CDN dans `index.html` ;
  - dépendances apparemment inutilisées par l'app (`pptxgenjs`, `@google/genai`).

**S3 — Analyze**
- [ ] Pareto sécurité/web. Ishikawa du défaut « secret commité dans l'historique ».

**S4–S5 — Improve**
- [ ] DevSecOps en CI, tous bloquants : `gitleaks` · `npm audit --audit-level=high` · `pip-audit` · Trivy sur les images de L (`--severity HIGH,CRITICAL --exit-code 1`).
- [ ] Corrections sans changement fonctionnel : retirer de `vite.config.ts` la déclaration d'injection de la clé Gemini, retirer les dépendances inutilisées, évaluer Tailwind au build plutôt qu'en CDN.
- [ ] Vitest : tests unitaires sur `utils/geo.ts`, `utils/schemas.ts` (zod) et le mapping de `services/apiService.ts`. Ils s'ajoutent aux ≥ 5 tests unitaires de l'équipe.
- [ ] Bonus : Lighthouse CI avec seuil d'accessibilité bloquant.
- [ ] **Qualité à l'usage sur staging** (déployé par L) : 5 utilisateurs, temps par tâche, taux de réussite, SUS.

**S6 — Control**
- [ ] Re-mesure frontend et sécurité sur `v1-final`, mêmes outils, mêmes paramètres, mêmes URL.
- [ ] Montage de la vidéo (3–5 min, chaque membre se présente et parle ~1 min de ses outils, pipeline de bout en bout vert → rouge).

---

## 4. Contrat qualité — proposition de départ (`docs/contrat-qualite.md`)

Seuils **à confirmer** pendant Define. Toute modification ultérieure passe par un commit qui la justifie.

| Caractéristique | Sous-caractéristique | Mesure | Outil | Seuil visé |
|---|---|---|---|---|
| Maintenabilité | Analysabilité / modifiabilité | Note de maintenabilité, dette technique | SonarQube | Note A sur le nouveau code · dette ↓ ≥ 30 % vs v0 |
| Maintenabilité | Modularité | Complexité cyclomatique max par fonction | Radon / Lizard | ≤ 15 |
| Maintenabilité | Réutilisabilité | Duplication | SonarQube | ≤ 3 % (nouveau code) |
| Maintenabilité | Testabilité | Couverture (backend critique / global) | pytest-cov, Vitest | ≥ 60 % sur les modules points chauds |
| Fiabilité | Maturité | Bugs Sonar | SonarQube | 0 bug bloquant/critique |
| Fiabilité | Disponibilité | Smoke test post-déploiement | `deploy.sh` + `/health` | 100 % des déploiements vérifiés |
| Sécurité | Confidentialité | Secrets détectés | Gitleaks | 0 |
| Sécurité | Intégrité | Vulnérabilités HIGH/CRITICAL corrigeables | Trivy, npm audit, pip-audit | 0 |
| Capacité d'interaction | Accessibilité | Score Lighthouse a11y | Lighthouse / axe | ≥ 90 |
| *(indicateur DevOps, hors modèle ISO)* | — | Taille de l'image backend | `docker image ls` | ↓ ≥ 40 % vs mono-stage |
| Qualité à l'usage | Satisfaction | Score SUS | Questionnaire | ≥ 68 |
| Qualité à l'usage | Efficience | Temps médian par tâche clé | Tests utilisateurs sur staging | à fixer après S1 |

**Quality Gate bloquant (S6)** = les lignes SonarQube (nouveau code) + couverture + Gitleaks + Trivy + Lighthouse a11y. Choisir des seuils que v0 **ne respecte pas** : le rouge de démonstration est alors naturel.

---

## 5. Arborescence cible (énoncé)

```
src/ …                       (code : pages/, components/, services/, utils/, server/)
Dockerfile, server/Dockerfile  multi-stage
compose.yaml                 front + API + émulateur Firebase (volume)
compose.analyse.yaml         analyse reproductible
.env.example, server/.env.example
.github/workflows/           ci.yml, cd.yml
infra/                       compose.staging.yaml, emulator-seed/, analyse/
scripts/deploy.sh
docs/
  contrat-qualite.md
  tableau-de-bord.md
  IA.md
  mesures/v0/  mesures/v1/
README.md
Tags : v0-baseline, v1-final
```

---

## 6. Risques et parades

| Risque | Parade | Responsable |
|---|---|---|
| L'émulateur est refusé ou ne fonctionne pas | Le faire valider dans la fiche ; coupe-circuit mardi S1 | A, L |
| Image TensorFlow lourde, CI lente | `tensorflow-cpu`, multi-stage, cache buildx | L, A |
| Démo sans Internet ni identifiants | Mode `mock` par défaut dans compose, images pré-téléchargées, seed embarqué | L |
| Mesures runtime v0 impossibles sans cloud | Mesures v0 statiques sur le tag ; Lighthouse sur `npm run preview` (pages publiques), build avec des identifiants factices, identique en v1 | A, K, M |
| Mesures v0 faites par A alors que Measure est noté individuellement | K et M relisent la PR, rédigent l'interprétation de leur périmètre, la présentent et exécutent la mesure v1 avec le même script | K, M |
| Mesures v0 et v1 non comparables | Un seul script (`scripts/mesurer.sh`), outils aux versions figées, versions et commit enregistrés dans chaque dossier de mesures | A |
| Historique v0 à un seul auteur | Points chauds et DORA v0 calculés sur l'ancien dépôt ; tout le travail neuf passe par des PR croisées | A |
| Fins de ligne CRLF qui cassent les scripts dans les conteneurs | `.gitattributes` (LF) déjà en place | tous |
| Ajout involontaire d'une fonctionnalité | ID `PA-xx` obligatoire dans chaque PR, contrôle en relecture | relecteur |

---

## 7. Rituels

- **Point hebdomadaire (30 min)** : avancement des jalons, mise à jour du plan d'action, répartition des relectures.
- **Message asynchrone quotidien** : fait / à faire / bloqué.
- **À partir de S4, chaque vendredi** : répétition `docker compose up` sur un poste vierge, puis pipeline complet déclenché à la main.
- Chaque membre doit pouvoir expliquer **tout** le projet en soutenance : chacun relit au moins une PR de chaque autre périmètre.
