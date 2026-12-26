# Plan d'équipe — OliveGuard · DevOps & IaC × Qualité du Logiciel

**Équipe :** A — Aymen Settey (chef de projet) · L — Ala Eddine Guidara · K — Khouloud Hammadi · M — Malek Fitouri
**Périmètre :** application web React/Vite + API FastAPI.
**Hors périmètre (à écrire dans la fiche de cadrage) :** application mobile Expo, notebook d'entraînement du modèle, rapport/présentation du PFA.
**Persistance :** Firestore + Firebase Auth, exécutés localement via la **Firebase Emulator Suite** dans `compose.yaml` (à faire valider explicitement par les deux enseignants dans la fiche).

> Semaines recalées le 03/12/2026 sur le calendrier réel (voir §1).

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

**Calendrier réel :** validation **mi-parcours le mercredi 09/12/2026** · **soutenance le jeudi 07/01/2027**. Define, Measure et Analyze doivent donc être bouclés avant le 09/12 ; Improve et Control tiennent en 4 semaines, vacances comprises.

| Sem. | Dates | Jalon (critère de sortie) | Phase |
|---|---|---|---|
| **S1** | 30/11 → 04/12 | Dépôt, `v0-baseline`, protections · spike émulateur GO (01/12) · **fiche de cadrage remise le 04/12** · questionnaire diffusé | Define |
| **S2** | 05/12 → 06/12 | Mesures v0 archivées et **interprétées** · contrat qualité · pipeline CI squelette vert · **conteneur d'analyse** (exigé à la mi-parcours : « mesures reproductibles » ; au plus tard **lundi 07/12**) · `docker compose up` (au plus tard le 13/12 s'il glisse) | Measure — *la chaîne complète tourne, même imparfaite* |
| **S3** | 07/12 → 08/12 | Pareto, Ishikawa, points chauds, plan d'action `PA-xx` complet · support de la mi-parcours · **répétition de la démo le 08/12** | Analyze |
| ★ | **09/12** | **Validation mi-parcours** (4 pts du module Qualité, questions **individuelles**) : présentation courte + démonstration avant/après sur un tableau de bord (tag `v0-baseline`, mesures reproductibles, plan d'action) | — |
| **S4** | 10/12 → 20/12 | Tests, Dockerfiles multi-stage, DevSecOps dans la CI, `/health`, Sonar en CI | Improve |
| **S5** | 21/12 → 31/12 | Refactorings ciblés, CD vers staging, IaC, tests utilisateurs sur staging | Improve |
| **S6** | 01/01 → 06/01 | Quality Gate bloquant (vert + rouge), tag `v1-final` (au plus tard le 03/01), re-mesure, `docs/tableau-de-bord.md`, vidéo, rapport | Control |
| ★ | **07/01** | **Soutenance** | — |

**Coupe-circuit :** si l'émulateur Firebase ne fonctionne pas dans compose (login compris) le **mardi de S1**, A alerte l'équipe et on change d'application avant la remise de la fiche de cadrage.

---

## 2. Répartition des périmètres

Define et Analyze sont **collectifs** (note de groupe). Measure, Improve et Control sont répartis par périmètre (note individuelle) : chaque membre mesure, corrige et re-mesure **son** périmètre.

**Principe (révisé le 03/12/2026) : chaque membre porte un pilier DevOps *et* une caractéristique de qualité.** Le pilier DevOps de chacun contient l'étape de CI qui contrôle sa propre caractéristique ; ces contrôles alimentent le Quality Gate de S6. Chacun peut ainsi présenter en soutenance une chaîne complète : mesure v0 → correction → contrôle automatique → mesure v1.

| Membre | Pilier DevOps | Qualité : caractéristique ISO/IEC 25010:2023 | Son contrôle en CI | Outils principaux |
|---|---|---|---|---|
| **A** (chef de projet) | Pipeline CI/CD, analyse Sonar en CI, Quality Gate, DORA, workflow Git | **Capacité d'interaction** (accessibilité) · **qualité à l'usage** (efficacité, efficience, satisfaction) · efficacité de performance web | Lighthouse CI (seuil a11y) | GitHub Actions, SonarQube/SonarCloud, Lighthouse, axe-core, questionnaire SUS |
| **L** | Conteneurs, IaC, déploiement, supervision | **Fiabilité** (maturité, disponibilité, tolérance aux fautes) | Build des images + `docker compose up` + smoke test `/health` | Docker, Compose, Firebase Emulator, `infra/`, `scripts/deploy.sh`, `logging`, k6 (bonus) |
| **K** | Analyse reproductible (conteneur d'analyse), tests d'intégration en CI | **Maintenabilité du backend** (modularité, analysabilité, testabilité, modifiabilité) | Couverture minimale (`--cov-fail-under`), tests contre l'émulateur | Radon, Lizard, `cohesion`, pytest + pytest-cov, SonarQube, mutmut (bonus) |
| **M** | DevSecOps dans la CI, mises à jour des dépendances | **Sécurité** (confidentialité, intégrité) · **maintenabilité du frontend** | Gitleaks, `npm audit`, `pip-audit`, Trivy, `tsc`, Vitest | Gitleaks, Trivy, npm audit, pip-audit, Dependabot, Vitest, SonarQube TS |

**Interprétation des mesures v0** : les mesures ont été exécutées par A (PR #3). Chacun rédige l'interprétation de **sa** caractéristique dans `docs/mesures/v0/interpretation/`, la présente en soutenance et exécute lui-même la mesure v1 avec `scripts/mesurer.sh`.

---

## 3. Tâches détaillées

### Tâches collectives

- [ ] **Fiche de cadrage** — rédigée et fusionnée (PR #2) ; relecture d'équipe jeudi 03/12, **remise vendredi 04/12**, puis validation des enseignants (dont l'émulateur).
- [ ] **Contrat qualité** `docs/contrat-qualite.md` (en retard, S1) : chacun rédige les lignes de sa caractéristique (sous-caractéristique, mesure, outil, seuil) en partant du §4 et des valeurs v0 ; A assemble et ouvre la PR. Règle : un seuil que v0 respecte déjà ne prouve rien.
- [ ] **S3** : séance Pareto + Ishikawa (animée par A), un Pareto et un Ishikawa par périmètre, puis plan d'action `PA-xx` consolidé.
- [ ] **`docs/IA.md`** (sanction automatique si usage non déclaré, dans les deux modules) : chacun y déclare, au fil de l'eau et depuis `v0-baseline`, l'outil, la tâche, ce qui a été conservé / modifié / rejeté, et surtout les **erreurs de l'IA rattrapées** (par une mesure, une relecture ou la CI). Code ou configuration repris d'ailleurs : citer la source en commentaire dans le fichier.
- [ ] **Interprétations v0** : typer chaque métrique selon les **trois familles** de l'énoncé (ISO 5055 · orientée objet · application web) ; donner valeur, outil, commande exacte et lecture.
- [ ] **Rapport DMAIC** : un seul document, structuré par phase, volets qualité et DevOps **intégrés dans chaque phase** (pas « Partie Qualité / Partie DevOps »). Define et Analyze : collectifs ; Measure, Improve, Control : chacun sa section, nommément.
- [ ] **Relectures** : chaque PR est relue **et commentée** (un commentaire de fond, pas seulement « approuvé ») ; ≥ 4 PR fusionnées vers `develop` exigées par l'énoncé.
- [ ] **Relectures croisées** : ≥ 3 PR par membre, ≥ 3 relectures par membre, au moins une PR de chaque autre périmètre.
- [ ] **À partir de S4, chaque vendredi** : répétition `docker compose up` sur un poste vierge (tournante).
- [ ] **S6** : vidéo (3–5 min, chacun ~1 min sur son pilier DevOps et sa caractéristique ; montage M), rapport, tableau de bord.

### A — Pipeline CI/CD, Quality Gate, DORA · Capacité d'interaction et qualité à l'usage

**Fait (S1–S2)**
- [x] Dépôt, `main` + tag `v0-baseline`, `develop`, protections de branche (PR, 1 approbation, checks requis), modèle de PR.
- [x] Audit DevOps de l'existant (`docs/audit-devops.md`).
- [x] **Spike émulateur (repris de L)** : GO le 01/12/2026, fusionné (PR #4) : `compose.emulator.yaml` + mode `vite --mode emulator`. Guide : `docs/spike-emulateur.md`.
- [x] **Mesures v0 complètes (reprises de K et M)** — PR #3, fusionnée le 03/12/2026 : backend, frontend, sécurité, SonarQube local, synthèse dans `docs/mesures/v0/README.md`, un seul script réutilisable en v1 (`scripts/mesurer.sh`, outils figés). **Gel levé le 03/12/2026.**
- [x] **DORA v0** sur l'ancien dépôt → `docs/mesures/v0/dora.md`.
- [x] Pipeline squelette `.github/workflows/ci.yml` (PR #5) : `build-frontend` · `build-backend` · `test-backend` · `test-frontend` · `analyse-statique` · `publish-artifact`. Les 5 premiers jobs sont des checks requis sur `develop` et `main`.

**S2 — Measure**
- [ ] **Questionnaire** (en retard, S1) : Google Forms — profil, tâches réelles (analyser une feuille, consulter l'historique, enregistrer un traitement, lire la carte), irritants, échelle **SUS** (10 items). ≥ 5 répondants (sinon étudiants d'une autre équipe mis en situation). Diffusé le 04/12, clôture le 08/12 au matin ; résultats et score SUS v0 présentés à la mi-parcours du 09/12. Rendu : questionnaire, résultats bruts, analyse, actions.
- [ ] `docs/mesures/v0/interpretation/interaction-usage.md` : Lighthouse (perf 53–54, a11y 95–100, SEO 82), axe (1 contraste sur `/login`), bundle (1,6 Mo en un seul fichier), rattachés aux sous-caractéristiques et au contrat.
- [ ] Support et **tableau de bord de la mi-parcours** (`docs/tableau-de-bord.md` amorcé : caractéristique · métrique · famille · v0 · cible · responsable ; la colonne v1 reste vide).
- [ ] **Definition of Done** et procédure de contribution versionnées (`CONTRIBUTING.md`, reprises dans le README) : côté DevOps de Define.
- [ ] Analyse Sonar **en CI** : SonarCloud (historique conservé → conditions « nouveau code » et décoration des PR) ou SonarQube en conteneur de service. Secret `SONAR_TOKEN`. Les mesures v0/v1 restent sur le SonarQube local.

**S3 — Analyze**
- [ ] Animer Pareto + Ishikawa ; fréquence de modification des fichiers depuis `zitouni-pfa` : `git log --format=format: --name-only | sort | uniq -c | sort -rn`.
- [ ] Consolider le **plan d'action** (Défaut · Métrique témoin · Cause racine · Action · Cible · Responsable) avec des ID `PA-xx`. Les 7 manœuvres DevOps de l'énoncé (workflow Git, tests, CI, conteneurs, CD, IaC, DevSecOps) doivent chacune y figurer, reliées à un défaut mesuré ; la revue de code y figure comme réponse à une cause racine.
- [ ] **Analyse du cycle de vie** (côté DevOps d'Analyze) : où le temps se perd entre commit et livraison, pourquoi un déploiement échoue (à partir de DORA v0 et de l'audit).

**S4–S5 — Improve**
- [ ] `.github/workflows/cd.yml` sur fusion vers `main` : images taguées (`vX.Y.Z` + SHA court) → GHCR → `scripts/deploy.sh` (de L) → smoke test. Cache des couches Docker (buildx + cache GHA).
- [ ] **Lighthouse CI** dans le pipeline avec seuil d'accessibilité bloquant (pages publiques, puis staging).
- [ ] Corrections sans changement fonctionnel : contraste de `/login`, découpage du bundle (routes chargées à la demande), Tailwind compilé au build au lieu du CDN, balises SEO manquantes.
- [ ] **Tests utilisateurs sur staging** (déployé par L) : 5 utilisateurs, temps par tâche, taux de réussite, SUS.
- [ ] DORA sur le nouveau dépôt (runs GitHub Actions, déploiements, échecs).

**S6 — Control**
- [ ] **Quality Gate personnalisé** à partir du contrat (pas « Sonar way »), bloquant (échec = job rouge), regroupant les contrôles de L, K et M.
- [ ] Démo : pipeline vert, puis **pipeline rouge provoqué** sur `demo/red-gate` (bloc dupliqué ou test retiré). **Jamais** de faux secret.
- [ ] Re-mesure Lighthouse, axe, bundle et SUS sur `v1-final` ; DORA v1 ; README final ; tag `v1-final`.

### L — Conteneurs, IaC, déploiement, supervision · Fiabilité

**S2 — Measure / premiers conteneurs**
- [ ] (en retard, S1) Faire tourner v0 en suivant le seul README, chronométrer chaque étape manuelle → valeur « temps d'installation » de l'audit.
- [ ] `docs/mesures/v0/interpretation/fiabilite.md` : 16 bugs Sonar (note de fiabilité C), aucun endpoint de santé, 75 `print()` sans journalisation, 5 services externes sans repli.
- [ ] Mesure v0 : image backend **naïve mono-stage** (taille, temps de build) = chiffre « avant ».
- [ ] `compose.yaml` à partir de `compose.emulator.yaml` : `frontend`, `backend`, `firebase-emulator` (volume, seed), healthchecks, `depends_on: condition: service_healthy`.
- [ ] `server/.env.example` + `.env.example` complété (noms des variables, aucune valeur).

**S3 — Analyze**
- [ ] Pareto des bugs de fiabilité Sonar ; Ishikawa du défaut « l'application ne démarre pas sur un poste vierge ».

**S4–S5 — Improve**
- [ ] Dockerfiles **multi-stage** : `server/Dockerfile` (wheels → `python:3.12-slim`, `tensorflow-cpu`, non-root) et frontend (Node → `nginx:alpine`). Taille avant/après.
- [ ] Modèle hors Git : asset de Release GitHub, téléchargé au build avec vérification SHA-256.
- [ ] Simulations activées par variables d'environnement : `STORAGE_MODE=local` (Cloudinary), `EXTERNAL_APIS=mock` (Sentinel Hub, Gemini, météo ; avec K pour les tests). Données de démo : `server/seed.py` → `infra/emulator-seed/`.
- [ ] **Qualité — fiabilité** : `GET /health` ; délais d'attente et gestion d'erreur sur les 5 appels externes (tolérance aux fautes) ; `print()` → `logging` structuré ; correction des bugs Sonar de fiabilité.
- [ ] **Contrôle en CI** : job qui construit les images, lance `docker compose up` et vérifie `/health` (bloquant).
- [ ] `infra/compose.staging.yaml` + `scripts/deploy.sh` (pull de l'image taguée → `up -d` → attente « healthy » → smoke test → `exit 1` sinon), appelé par le `cd.yml` de A.
- [ ] Bonus : k6 sur `/health` et l'endpoint d'analyse, seuil p95.

**S6 — Control**
- [ ] Re-mesure : bugs de fiabilité, taille d'image, temps de build et de démarrage, taux de déploiements vérifiés.
- [ ] Répétition générale sur poste vierge, sans identifiants cloud.

### K — Analyse reproductible, tests en CI · Maintenabilité du backend

**S2 — Measure**
- [ ] `docs/mesures/v0/interpretation/maintenabilite-backend.md` : Radon (CC moyenne B, max 53 dans `update_treatment_step`, MI la plus basse `treatments.py`), Lizard, `cohesion`, Sonar (dette 119 min, note A). Attention : la note A est déjà atteinte en v0 → viser complexité et couverture dans le contrat.
- [ ] Compléter la famille **orientée objet** : LCOM (`cohesion`, déjà mesuré), nombre de classes, profondeur d'héritage (DIT), éventuellement couplage ; outil et commande ajoutés à `scripts/mesurer.sh`, exécutés sur `v0-baseline`.
- [ ] Conteneur d'analyse `infra/analyse/Dockerfile` + `compose.analyse.yaml` qui exécute `scripts/mesurer.sh` → `docker compose -f compose.analyse.yaml run --rm analyse` produit tous les rapports sur un poste vierge. **Au plus tard lundi 07/12** ; répétition de la démo le 08/12, démonstration à la mi-parcours du 09/12.
- [x] ~~`pytest` + `pytest-cov` en CI~~ : fait par le job `test-backend` (PR #5).

**S3 — Analyze**
- [ ] Pareto des violations backend ; confirmer les points chauds (`routers/treatments.py`, `routers/operations.py`, `routers/uav.py`, `services/operations.py`) avec la fréquence de modification.

**S4–S5 — Improve**
- [ ] Figer les versions de `server/requirements.txt` (défaut D-02), avec M pour les montées de version de sécurité.
- [ ] **≥ 5 tests unitaires** sur la logique métier des points chauds, avec de vraies assertions.
- [ ] **≥ 2 tests d'intégration** : `TestClient` (modèle et API externes simulés), puis un endpoint de bout en bout contre l'émulateur lancé comme **service du job CI**.
- [ ] **Contrôle en CI** : `coverage.xml` envoyé à Sonar (avec A) et seuil de couverture bloquant (`--cov-fail-under`).
- [ ] Refactorings ciblés, une PR par action : logique des routers → `services/`, duplications, complexité > 15. Métrique avant/après dans chaque PR.
- [ ] Bonus : tests de mutation (`mutmut`) sur un module critique.

**S6 — Control**
- [ ] Re-mesure backend sur `v1-final` avec le conteneur d'analyse, **mêmes outils et paramètres** que v0 ; justification si une cible n'est pas atteinte.

### M — DevSecOps dans la CI · Sécurité et maintenabilité du frontend

**S2 — Measure**
- [ ] `docs/mesures/v0/interpretation/securite.md` : Gitleaks (4 fuites dans l'ancien dépôt), `npm audit` (25 dont 3 critiques et 16 élevées), `pip-audit` (316 dans 32 paquets), Trivy (51) ; clé Gemini absente du bundle (constat infirmé, risque de configuration restant).
- [ ] Même fichier, section frontend : Lizard TS (12 fonctions > 15, max 48 dans `Settings`), 10 erreurs `tsc`, problèmes Sonar TypeScript.
- [ ] Gitleaks sur le **nouveau** dépôt en CI dès maintenant (non bloquant en S2) + Dependabot (npm, pip, GitHub Actions). Le scan local du 03/12 trouve 4 **faux positifs** à déclarer dans `.gitleaksignore` : `curl -u "$SONAR_TOKEN:"` (×2, `scripts/mesurer.sh`), un identifiant de problème Sonar (`sonar/problemes-facettes.json`), un jeton d'exemple dans un avis de vulnérabilité (`securite/pip-audit.json`).

**S3 — Analyze**
- [ ] Pareto sécurité ; Ishikawa du défaut « secret commité dans l'historique ».

**S4–S5 — Improve**
- [ ] **Contrôles DevSecOps bloquants** : `gitleaks` · `npm audit --audit-level=high` · `pip-audit` · Trivy sur les images de L (`--severity HIGH,CRITICAL --exit-code 1`).
- [ ] **Qualité — sécurité** : corriger les vulnérabilités HIGH/CRITICAL corrigeables ; retirer de `vite.config.ts` l'injection déclarée de la clé Gemini ; retirer les dépendances inutilisées (`pptxgenjs`, `@google/genai`).
- [ ] **Qualité — maintenabilité frontend** : corriger les 10 erreurs `tsc` puis rendre `tsc` bloquant ; Vitest sur `utils/geo.ts`, `utils/schemas.ts` et le mapping de `services/apiService.ts`, branché dans `test-frontend` avec couverture vers Sonar ; découper `Settings.tsx` (CCN 48).

**S6 — Control**
- [ ] Re-mesure sécurité et frontend sur `v1-final`, mêmes outils, mêmes paramètres.
- [ ] Montage de la vidéo.

---

## 4. Contrat qualité — proposition de départ (`docs/contrat-qualite.md`)

Seuils **à confirmer** pendant Define. Toute modification ultérieure passe par un commit qui la justifie.

| Caractéristique | Sous-caractéristique | Mesure | Outil | Seuil visé | Responsable |
|---|---|---|---|---|---|
| Maintenabilité | Analysabilité / modifiabilité | Note de maintenabilité, dette technique | SonarQube | Note A sur le nouveau code · dette ↓ ≥ 30 % vs v0 | K, M |
| Maintenabilité | Modularité | Complexité cyclomatique max par fonction | Radon / Lizard | ≤ 15 | K, M |
| Maintenabilité | Réutilisabilité | Duplication | SonarQube | ≤ 3 % (nouveau code) | K, M |
| Maintenabilité | Testabilité | Couverture (backend critique / global) | pytest-cov, Vitest | ≥ 60 % sur les modules points chauds | K, M |
| Fiabilité | Maturité | Bugs Sonar | SonarQube | 0 bug bloquant/critique | L |
| Fiabilité | Disponibilité | Smoke test post-déploiement | `deploy.sh` + `/health` | 100 % des déploiements vérifiés | L |
| Sécurité | Confidentialité | Secrets détectés | Gitleaks | 0 | M |
| Sécurité | Intégrité | Vulnérabilités HIGH/CRITICAL corrigeables | Trivy, npm audit, pip-audit | 0 | M |
| Capacité d'interaction | Accessibilité | Score Lighthouse a11y · violations axe | Lighthouse / axe | 100 sur chaque page · 0 violation (v0 : 95–100 et 1 violation ; un seuil à 90 serait déjà atteint par v0, donc non probant) | A |
| Efficacité de performance | Comportement temporel | Score Lighthouse performance | Lighthouse | ≥ 80 (v0 : 53–54) | A |
| *(indicateur DevOps, hors modèle ISO)* | — | Taille de l'image backend | `docker image ls` | ↓ ≥ 40 % vs mono-stage | L |
| Qualité à l'usage | Satisfaction | Score SUS | Questionnaire | ≥ 68 | A |
| Qualité à l'usage | Efficience | Temps médian par tâche clé | Tests utilisateurs sur staging | à fixer après S1 | A |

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
| Mesures v0 faites par A alors que Measure est noté individuellement | Chacun rédige l'interprétation de sa caractéristique (`docs/mesures/v0/interpretation/`), la présente et exécute la mesure v1 avec le même script | tous |
| Mesures v0 et v1 non comparables | Un seul script (`scripts/mesurer.sh`), outils aux versions figées, versions et commit enregistrés dans chaque dossier de mesures | A |
| Historique du nouveau dépôt à un seul auteur (au 03/12 : 5 PR, toutes de A) | Dès S2, L, K et M ouvrent leurs propres PR (interprétations, `compose.yaml`, conteneur d'analyse, Gitleaks en CI) ; A relit plus qu'il n'écrit | A, tous |
| Historique v0 à un seul auteur | Points chauds et DORA v0 calculés sur l'ancien dépôt ; tout le travail neuf passe par des PR croisées | A |
| Un membre noté seulement sur le DevOps ou seulement sur la qualité | Répartition du 03/12 : chacun porte un pilier DevOps et une caractéristique ISO, avec le contrôle CI correspondant | A |
| Fins de ligne CRLF qui cassent les scripts dans les conteneurs | `.gitattributes` (LF) déjà en place | tous |
| Ajout involontaire d'une fonctionnalité | ID `PA-xx` obligatoire dans chaque PR, contrôle en relecture | relecteur |

---

## 7. Rituels

- **Point hebdomadaire (30 min)** : avancement des jalons, mise à jour du plan d'action, répartition des relectures.
- **Message asynchrone quotidien** : fait / à faire / bloqué.
- **À partir de S4, chaque vendredi** : répétition `docker compose up` sur un poste vierge, puis pipeline complet déclenché à la main.
- Chaque membre doit pouvoir expliquer **tout** le projet en soutenance : chacun relit au moins une PR de chaque autre périmètre.
