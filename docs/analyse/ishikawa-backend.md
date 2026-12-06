# Analyze — Ishikawa : maintenabilité du backend

**Responsable :** K (Khouloud Hammadi) · **Version analysée :** tag `v0-baseline` (commit `86d6ff5`) · **Phase DMAIC :** Analyze (§3.2)

Deux défauts dominants dans mon périmètre :
1. **Complexité excessive** : CC max **53** (`update_treatment_step`, `routers/treatments.py`, `docs/mesures/v0/backend/radon-cc.txt`). 12 fonctions ont un CCN > 15, et 3 fichiers portent 84,2 % de l'excès de complexité (`pareto-backend.md`).
2. **Absence de tests sur les points chauds** : couverture **0 %**. Sonar indique `coverage` 0,0 (`docs/mesures/v0/sonar/mesures.txt`), et aucun test v0 n'importe les modules points chauds : `git grep -e routers -e services.operations v0-baseline -- server/tests/` ne renvoie rien.

**Catégories (6M adaptés au logiciel) :**
- **Méthodes** : façon de travailler, processus ;
- **Main-d'œuvre** : équipe, compétences, organisation ;
- **Matière** : le code lui-même et sa structure ;
- **Milieu** : contexte du projet et dépendances externes ;
- **Moyens** : outils ;
- **Mesure** : ce qui était mesuré, ou non.

Chaque cause est reliée à un **fait vérifiable** et, pour les causes organisationnelles, à la **pratique DevOps** qui la corrige.

---

## 1. Complexité excessive (CC max 53)

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["Aucune revue de code"]
        M2["Très gros lots : 158 fichiers en un commit"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Un seul auteur, une seule branche"]
    end
    subgraph Milieu["Milieu"]
        E1["Pression de la date de soutenance"]
        E2["5 services externes appelés depuis les routes"]
    end
    subgraph Matiere["Matière"]
        C1["Routes qui mêlent HTTP, règles métier et Firestore"]
        C2["routers/treatments.py : 733 lignes"]
    end
    subgraph Moyens["Moyens"]
        T1["Aucun outil d'analyse statique configuré"]
    end
    subgraph Mesure["Mesure"]
        X1["Complexité jamais mesurée, aucun seuil"]
        X2["La note Sonar A ne voit pas la complexité"]
    end
    Methodes --> D1
    MainOeuvre --> D1
    Milieu --> D1
    Matiere --> D1
    Moyens --> D1
    Mesure --> D1
    D1(["Complexité excessive<br/>CC max 53 · 12 fonctions CCN > 15"])
```

| Catégorie | Cause | Fait vérifiable | Pratique DevOps corrective |
|---|---|---|---|
| Méthodes *(organisationnelle)* | **Pas de revue de code** : personne ne relit une fonction qui grossit | 0 PR, 0 merge, 0 revue (`docs/mesures/v0/dora.md`) ; « Aucune pull request, aucune revue de code, aucune protection de branche » (`docs/audit-devops.md`, §1) | **Revue de code obligatoire** : PR et 1 approbation exigées sur `develop`/`main`, protection déjà en place (`audit-devops.md`, §3). Seuil CCN vérifié en relecture et en CI |
| Méthodes *(organisationnelle)* | **Très gros lots**, intégrés sans découpage | Commit `64833f4` : 158 fichiers, +28 309 lignes en une fois, après 60 jours sans commit (`dora.md`) | **Workflow Git à petites PR** : une PR par action, avec la métrique avant/après (`docs/PLAN_EQUIPE.md`, l. 153 et Definition of Done) |
| Main-d'œuvre *(organisationnelle)* | **Travail en solo sur une seule branche**, sans regard extérieur | 8 commits, un seul auteur (`dora.md`) ; défaut D-04 « Travail en solo sur une branche ; pas de convention ni de revue » (`audit-devops.md`, §2) | **Workflow Git en équipe** : branches `main`/`develop` protégées, branches de travail, modèle de PR (`audit-devops.md`, §3) |
| Milieu *(organisationnelle)* | **Pression de la date de soutenance** : on ajoute des fonctionnalités sans restructurer | Cause racine de D-03 : « Pression de la date de soutenance » (`audit-devops.md`, §2) ; projet de fin d'année (`docs/fiche-de-cadrage.md`) | **Definition of Done avec métrique** : chaque PR note la métrique témoin avant et après (`PLAN_EQUIPE.md`) ; la qualité devient une condition de fusion, pas une tâche de fin de projet |
| Milieu | **Services externes appelés directement depuis les routes** : chaque appel ajoute ses propres branches d'erreur | Gemini importé et appelé dans les routes : `routers/treatments.py` l. 140–141, `routers/analysis.py` l. 259 et 290 ; 5 services cloud (`audit-devops.md`, D-02) | Couche `services/` qui isole les appels externes (refactoring de la phase Improve) |
| Matière | **Les routes mélangent HTTP, règles métier et persistance** | `update_treatment_step` est une route `@router.put`. Ses lignes 290–409 contiennent 26 lignes `if`/`elif`, 3 `try`/`except` et 9 accès Firestore (`git show v0-baseline:server/routers/treatments.py`) | Extraire la logique des routes vers `services/`, une PR par fonction, avec métrique avant/après (`PLAN_EQUIPE.md`, K, Improve) |
| Matière | **Fichiers trop volumineux** | `routers/treatments.py` : 733 lignes (`fiche-de-cadrage.md`), MI C (5,68) (`radon-mi.txt`) | Découpage du fichier ; MI suivi en CI |
| Moyens | **Aucun outil d'analyse statique configuré** | `v0-baseline` ne contient ni configuration ruff/flake8/pylint, ni `pyproject.toml`, ni `.github/` (`git ls-tree -r v0-baseline`) | **Intégration continue** : analyse Sonar et Lizard à chaque PR |
| Mesure | **Complexité jamais mesurée, aucun seuil** | Aucune analyse automatique (`audit-devops.md`, §1, « Intégration continue : Rien ») | **Quality gate en CI** : CCN ≤ 15 bloquant, aligné sur le contrat qualité (§2) |
| Mesure | **La note globale masque le problème** | Note de maintenabilité Sonar A, dette 119 min, et aucune règle de complexité parmi les problèmes ouverts (`sonar/mesures.txt`, `sonar/problemes-facettes.json`) | Suivre les **maximums** (CC max, NLOC max) et non une note moyenne |

---

## 2. Absence de tests sur les points chauds (couverture 0 %)

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["Aucun test ni CI dans le processus"]
        M2["Tests repoussés à la feuille de route"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Pas de culture de test, travail en solo"]
    end
    subgraph Milieu["Milieu"]
        E1["Pression de la date de soutenance"]
        E2["Firestore et Auth seulement dans le cloud"]
    end
    subgraph Matiere["Matière"]
        C1["Routes couplées à Firestore et Gemini"]
    end
    subgraph Moyens["Moyens"]
        T1["Seul fichier de test non versionné, limité à l'UAV"]
    end
    subgraph Mesure["Mesure"]
        X1["Couverture jamais mesurée"]
    end
    Methodes --> D2
    MainOeuvre --> D2
    Milieu --> D2
    Matiere --> D2
    Moyens --> D2
    Mesure --> D2
    D2(["Aucun test sur les points chauds<br/>couverture 0 %"])
```

| Catégorie | Cause | Fait vérifiable | Pratique DevOps corrective |
|---|---|---|---|
| Méthodes *(organisationnelle)* | **Absence de tests et de CI** : rien n'exige un test avant de fusionner | « Tests automatisés : aucun test versionné » et « Intégration continue : Rien » (`audit-devops.md`, §1) ; défaut D-03 « 0 test versionné, 0 CI » (§2) ; aucun pipeline (`dora.md`) | **Tests en CI** : job `test-backend` (pytest 9.0.3, pytest-cov 7.1.0) en place (`.github/workflows/ci.yml`), à compléter par un seuil bloquant `--cov-fail-under` |
| Méthodes *(organisationnelle)* | **Les tests sont repoussés à plus tard** | Feuille de route du PRD : « ajouter des tests d'intégration de bout en bout » (`docs/PRD.fr.md`, l. 328) | **Definition of Done** : pas de fusion sans test qui couvre le changement (`PLAN_EQUIPE.md`) |
| Main-d'œuvre *(organisationnelle)* | **Pas de culture de test, travail en solo sans revue** : personne ne demande de test | Cause racine de D-03 : « pas de culture de test » (`audit-devops.md`, §2) ; un seul auteur, 0 revue (`dora.md`) | **Revue de code** : le relecteur vérifie qu'un test accompagne le changement |
| Milieu *(organisationnelle)* | **Pression de la date de soutenance** : vérification à la main dans le navigateur, plus rapide à court terme | Cause racine de D-03 (`audit-devops.md`, §2) ; « Chaque modification se vérifie à la main dans le navigateur » (§1) | **Automatisation des tests en CI** : le coût d'une vérification devient nul à chaque PR |
| Milieu | **Firestore et Firebase Auth n'existent que dans le cloud** : on ne peut pas tester sans compte cloud | « Aucune base de données locale : Firestore et Firebase Auth ne sont accessibles que dans le cloud » (`audit-devops.md`, §1) | **Conteneurs** : émulateur Firebase en conteneur (`docs/spike-emulateur.md`, `compose.emulator.yaml`), lancé comme service du job CI |
| Matière | **Les routes importent directement Firestore et Gemini** : impossible de les tester sans services réels | Les 5 fichiers points chauds importent `db` depuis `config` ou `firebase_admin` au chargement du module, et Gemini dans `treatments.py` et `analysis.py` (`git grep -n "^from config import" v0-baseline -- server/routers server/services`) | Dépendances simulées en test (`TestClient`, mode `EXTERNAL_APIS=mock` prévu dans le contrat qualité, §1) et logique métier isolée dans `services/` |
| Moyens | **Le seul fichier de test n'était pas versionné et ne vise que l'UAV** | `server/tests/test_uav_smoke.py` « non versionné dans l'ancien dépôt » (`audit-devops.md`, §1). Ses 9 tests importent `services.flight_planner`, `services.orthomosaic` et `ml.*`, aucun point chaud (`git show v0-baseline:server/tests/test_uav_smoke.py`) | Tests versionnés avec le code, exécutés en CI |
| Mesure | **Couverture jamais mesurée** : le 0 % ne venait d'aucun rapport | Le scanner Sonar ne reçoit aucun rapport de couverture et `mesurer.sh` ne lance pas pytest (`docs/mesures/v0/interpretation/maintenabilite-backend.md`, §2.8) | **Mesure continue** : `coverage.xml` transmis à Sonar à chaque PR (avec A) ; couverture par module point chaud suivie (contrat qualité, §2) |

---

## Causes racines retenues

1. **Organisation.** Travail en solo, sans revue, sans CI et sous la pression de la soutenance. Cette cause est commune aux deux défauts. C'est elle que corrigent les pratiques DevOps : revue de code, workflow Git à petites PR, tests et quality gate en CI.
2. **Conception.** Les routes portent la logique métier et appellent directement Firestore et Gemini. Le code est donc à la fois complexe (défaut 1) et difficile à tester (défaut 2). C'est la cause technique traitée en priorité dans les 3 fichiers des 80 % du Pareto.

Ces causes alimentent le plan d'action : `plan-action-backend.md`.
