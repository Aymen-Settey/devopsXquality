# Mesures v0 — état initial d'OliveGuard

**Version mesurée :** tag `v0-baseline` (commit `86d6ff5`) · **Date :** 01/12/2026 · **Exécution :** A (Aymen Settey)
**Interprétation détaillée :** backend → K (`backend/interpretation.md`) · frontend et sécurité → M (`frontend/interpretation.md`, `securite/interpretation.md`)

Ces chiffres sont le « avant » du tableau de bord. La mesure v1 (tag `v1-final`) refera **exactement** les mêmes commandes, avec les mêmes versions d'outils (`contexte.md`).

## Reproduire

Code mesuré = export du tag (`git archive`) : aucun fichier local (`.env`, clés) n'y entre. Sous Windows, lancer avec **Git Bash**.

```bash
python -m venv .venv-analyse && .venv-analyse/Scripts/pip install -r infra/analyse/requirements.txt
bash scripts/mesurer.sh v0-baseline docs/mesures/v0                       # backend, frontend, sécurité
ANCIEN_DEPOT=<copie de l'ancien dépôt> bash scripts/mesurer.sh v0-baseline docs/mesures/v0 gitleaks
docker compose -f infra/analyse/compose.sonarqube.yaml up -d              # SonarQube 26.11 local
SONAR_TOKEN=<jeton> bash scripts/mesurer.sh v0-baseline docs/mesures/v0 sonar
```

## Synthèse par caractéristique ISO/IEC 25010:2023

Seuils : proposition du contrat qualité (`docs/PLAN_EQUIPE.md` §4), à confirmer dans `docs/contrat-qualite.md`.

| Caractéristique | Mesure | Outil | v0 | Seuil visé | Respecté |
|---|---|---|---|---|---|
| Maintenabilité | Note de maintenabilité (dette) | SonarQube | **A** (119 min, ratio ≈ 0 %) | A | oui |
| Maintenabilité | Complexité cyclomatique max par fonction (Python) | Radon | **53** (`update_treatment_step`) | ≤ 15 | **non** : 22 fonctions > 10, 9 > 20 |
| Maintenabilité | Complexité cyclomatique max par fonction (TS) | Lizard | **48** (`Settings`) | ≤ 15 | **non** : 12 fonctions > 15 |
| Maintenabilité | Duplication | SonarQube | **0,9 %** (10 blocs) | ≤ 3 % | oui |
| Maintenabilité | Couverture de tests | SonarQube | **0 %** (aucun test) | ≥ 60 % (points chauds) | **non** |
| Fiabilité | Note de fiabilité · bugs | SonarQube | **C** · 16 bugs | 0 bug bloquant/critique | **non** |
| Sécurité | Note de sécurité · vulnérabilités | SonarQube | **E** · 12 vulnérabilités | — | **non** |
| Sécurité | Secrets dans l'historique (ancien dépôt) | Gitleaks | **4** | 0 | **non** |
| Sécurité | Dépendances npm vulnérables (HIGH + CRITICAL) | npm audit | **19** (16 high, 3 critical) | 0 | **non** |
| Sécurité | Vulnérabilités connues, paquets Python installés | pip-audit | **316** dans 32 paquets | 0 HIGH/CRITICAL | **non** |
| Capacité d'interaction | Score Lighthouse accessibilité (médiane) | Lighthouse | `/login` **95** · `/signup` **100** | ≥ 90 | oui |
| Capacité d'interaction | Violations axe-core | pa11y + axe | `/login` **1** · `/signup` 0 | 0 | **non** |
| *Indicateur DevOps (hors ISO)* | Taille du JS livré | build Vite | **1,6 Mo** (429 Ko gzip), un seul fichier | — | — |
| *Processus (DORA)* | Fréquence de déploiement · délai de mise en production · taux d'échec · temps de rétablissement | `git log`, ancien dépôt | **0** déploiement · non défini (lot de 28 309 lignes après 60 jours) · 2 changements sur 8 ont provoqué un incident · **284 jours** (fuite → révocation) | niveau *High* en v1 (à fixer) | **non** — détail : `dora.md` |

**Lecture.** La dette mesurée par SonarQube est faible et la duplication basse. Le problème de maintenabilité est **concentré** : une vingtaine de fonctions très longues et très complexes, et aucun test. La sécurité est le point le plus faible : historique avec secrets, dépendances vulnérables non figées. L'accessibilité des deux pages publiques est déjà bonne, mais une seule page à 95 laisse peu de marge de gain mesurable : il faudra élargir les mesures au parcours connecté (staging, S5).

## Détail

### Backend Python — `backend/`

| Mesure | Valeur | Fichier |
|---|---|---|
| Taille | 6 088 LOC · 4 649 SLOC · 206 lignes de commentaires | `radon-raw.txt` |
| Blocs analysés (classes, fonctions, méthodes) | 161 · complexité moyenne **B (6,0)** | `radon-cc.txt` |
| Répartition des rangs Radon | A 100 · B 39 · C 13 · D 5 · E 3 · **F 1** | `radon-cc.txt` |
| Indice de maintenabilité le plus bas | `routers/treatments.py` **C (5,7)** · `routers/operations.py` B (9,9) · `services/operations.py` B (19,0) | `radon-mi.txt` |
| Lizard | 4 664 NLOC · 153 fonctions · CCN moyen 6,1 · **12 fonctions avec CCN > 15** (14 alertes en comptant aussi les fonctions de plus de 100 lignes) | `lizard-total.txt`, `lizard-alertes.txt` |
| Cohésion des classes | 19 classes : 16 à 0 %, 2 à 100 %, 1 à 125 % | `cohesion.txt` |

Fonctions les plus complexes (Lizard, CCN / NLOC) : `routers/treatments.py` `update_treatment_step` 53 / 104 · `ai_generate_treatment_plan` 40 / 135 · `grove_timeline` 28 / 82 — `routers/analysis.py` `smart_recommendation` 39 / 134 · `analyze_image` 24 / 95 — `services/operations.py` `compute_operation_metrics` 34 / 63 · `process_operation_job` 26 / 131 — `services/flight_planner.py` `generate_flight_plan` 23 / 107 — `ml/tree_segmentation.py` `segment_crowns` 23 / 92.

> **Pour K :** les 16 classes à 0 % de cohésion sont presque toutes des modèles Pydantic (requêtes/réponses) sans méthode : LCOM n'a pas de sens pour elles. À expliquer, pas à corriger. Les points chauds confirmés sont `treatments.py`, `operations.py` (router et service) et `analysis.py`.

### Frontend TypeScript — `frontend/`

| Mesure | Valeur | Fichier |
|---|---|---|
| Lizard (`.ts` + `.tsx`) | 7 555 NLOC · 545 fonctions · CCN moyen 3,0 · **12 fonctions avec CCN > 15** (21 alertes en comptant aussi les fonctions de plus de 100 lignes) | `lizard-ts-total.txt`, `lizard-ts-alertes.txt` |
| Build de production | 9,1 s · avertissement Vite « chunk > 500 kB » | `build.log` |
| JS livré | **1 fichier, 1 615 000 octets** (429 339 gzip) : aucun découpage par page | `bundle.csv` |
| Lighthouse, médiane de 3 exécutions (mobile) | `/login` : perf **54** · a11y 95 · bonnes pratiques 96 · SEO 82 | `lighthouse-mediane.csv`, `lighthouse-*.json/html` |
| | `/signup` : perf **53** · a11y 100 · bonnes pratiques 96 · SEO 82 | |
| axe-core | `/login` : 1 violation `color-contrast` (texte « Protected by OliveGuard Security », `text-slate-400`) · `/signup` : 0 | `axe-*.json` |

Composants les plus complexes (CCN / NLOC) : `Settings` 48 / 484 · `SatelliteMap` 35 / 251 · `UAVInspections` 34 / 339 · `Treatments` 31 / 358 · `Analysis` 29 / 210 · `Dashboard` 26 / 158.

SonarQube côté TS : 37 des 55 problèmes ouverts (règle la plus fréquente `typescript:S6853`, 16 occurrences : étiquette de formulaire non associée à son champ, donc un problème d'accessibilité que Lighthouse ne voit pas sur les pages publiques).

### Sécurité — `securite/`

| Mesure | Valeur | Fichier |
|---|---|---|
| Gitleaks, ancien dépôt (8 commits, toutes branches) | **4 fuites** : `private-key` ×2 (`server/adminsdk.json`), `gcp-api-key` ×1 (`firebaseConfig.ts`), `generic-api-key` ×1 (`server/.env`) | `gitleaks-resume.txt`, `gitleaks-ancien-depot.json` (**expurgé** : ni secret, ni extrait, ni auteur) |
| npm audit (344 dépendances) | **25** : 3 critical · 16 high · 5 moderate · 1 low. Directes concernées : `vite`, `react-router-dom`, `zod`, `pptxgenjs` | `npm-audit.json/.txt` |
| pip-audit (environnement installé, 209 paquets) | **316** vulnérabilités dans 32 paquets ; les plus touchés : `pillow`, `pypdf`, `aiohttp`, `pyjwt`, `keras` | `pip-freeze.txt`, `pip-audit.json/.txt` |
| Trivy `fs` | `package-lock.json` : **51** (3 critical · 27 high · 19 medium · 2 low) · aucun secret dans le code du tag · 0 fichier de configuration analysable (pas de Dockerfile en v0) · `server/requirements.txt` ignoré faute de versions figées | `trivy-fs.txt` |
| SonarQube | 12 vulnérabilités (note E) · 0 hotspot | `sonar/` |

> **Pour M :** `server/requirements.txt` ne fige aucune version. `pip-audit` sur ce fichier résoudrait les versions **du jour** et ne mesurerait pas v0 : on audite donc l'environnement réellement installé (`pip-freeze.txt`). En v1, avec des dépendances figées, l'audit portera directement sur `server/requirements.txt`. Un même problème peut avoir plusieurs identifiants (PYSEC, GHSA, CVE) : compter aussi par paquet.

### SonarQube — `sonar/`

SonarQube Community Build 26.11, profils par défaut (« Sonar way »). 13 585 lignes de code (Python + TS) · complexité 2 311 · complexité cognitive 2 081 · 55 problèmes ouverts (maintenabilité 11 · sécurité 12 · fiabilité 42 ; 2 BLOCKER, 6 HIGH).

Le Quality Gate par défaut est **vert** : il ne porte que sur le « nouveau code », vide lors d'une première analyse. C'est pourquoi le contrat prévoit un Quality Gate **personnalisé** (S6).

## Constats de l'audit : confirmés ou infirmés

| Constat (`docs/audit-devops.md`) | Résultat v0 |
|---|---|
| Clé de compte de service dans l'historique | **Confirmé** : Gitleaks la détecte deux fois, ainsi que deux autres clés |
| `GEMINI_API_KEY` injectée dans le bundle client | **Infirmé** : la clé factice du build se retrouve dans **0** fichier JS. `vite.config.ts` déclare bien l'injection, mais Vite ne remplace que les références présentes dans le code, et le frontend n'en contient aucune. Il reste un risque de configuration (toute future référence copierait la clé dans le bundle) |
| Un seul fichier JS d'environ 1,6 Mo | **Confirmé** : 1 615 000 octets |
| Aucun test | **Confirmé** : couverture 0 % |

## Limites

- Lighthouse et axe ne mesurent que les pages publiques (`/login`, `/signup`). Les pages connectées nécessitent l'émulateur et seront mesurées sur staging.
- Le build utilise des identifiants factices (`infra/analyse/env.mesures`) : les pages mesurées n'appellent pas Firebase avant une saisie.
- Les scores de performance Lighthouse varient d'une exécution à l'autre sur un poste local : on retient la médiane de 3 exécutions.
