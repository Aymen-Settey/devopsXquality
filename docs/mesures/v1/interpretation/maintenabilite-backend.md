# Interprétation v1 — Maintenabilité du backend (API FastAPI, `server/`)

**Responsable :** K (Khouloud Hammadi) · **Version mesurée :** commit `642c47e` (`docs/mesures/v1/contexte.md`) · **Mesures exécutées le :** 26/12/2026, 19:13 UTC, dans le conteneur d'analyse
**Caractéristique ISO/IEC 25010:2023 :** maintenabilité. Sous-caractéristiques : modularité, réutilisabilité, analysabilité, modifiabilité, testabilité.

Ce document s'appuie **uniquement** sur les fichiers de `docs/mesures/v1/backend/`, comparés à ceux de `docs/mesures/v0/backend/`, et sur les cibles du contrat qualité (`docs/contrat-qualite.md`, § 2). Les outils et leurs versions sont les mêmes qu'en v0 : Radon 6.0.1, Lizard 1.26.1 et cohesion 1.2.0 (`contexte.md`).

---

## 0. Vérification préalable des mesures

Avant de les interpréter, j'ai relancé le conteneur d'analyse (`compose.analyse.yaml`, image `oliveguard-analyse:etape2`) sur le même commit, avec une sortie dans un dossier temporaire hors du dépôt :

```bash
SORTIE=<dossier temporaire> TAG=642c47e ETAPES=backend docker compose -f compose.analyse.yaml run --rm analyse
python -I infra/analyse/comparer_backend.py docs/mesures/v1/backend <dossier temporaire>/642c47e/backend
```

- **Résultat :** les 9 rapports comparés par `comparer_backend.py` sont **IDENTIQUES** : `radon-cc.txt`, `radon-cc.json`, `radon-mi.txt`, `radon-raw.txt`, `lizard.csv`, `lizard-alertes.txt`, `lizard-total.txt`, `cohesion.txt` et `oo-metriques.csv`. Le code de sortie vaut 0.
- **`oo-metriques.txt`** n'est pas dans la liste du script. Je l'ai vérifié à part avec `diff` : identique aussi.
- Le message final du script dit « IDENTIQUE à v0 ». Ce libellé est écrit en dur dans le script ; la référence comparée ici est bien `docs/mesures/v1/backend/`.

Les mesures archivées sont donc reproductibles, et l'interprétation peut s'appuyer dessus.

**Couverture.** Elle ne fait pas partie de ces rapports. Je l'ai mesurée sur le même commit : `docs/mesures/v1/backend/couverture.txt` (python:3.12-slim, `requirements.lock`, pytest 9.0.3, pytest-cov 7.1.0).

---

## 1. Synthèse : objectifs du contrat

Périmètre : les 5 points chauds du contrat, `routers/treatments.py`, `routers/operations.py`, `services/operations.py`, `routers/analysis.py` et `routers/uav.py`. Valeurs par fichier calculées à partir de `lizard.csv` et `radon-cc.json` de chaque version.

| Objectif (sous-caractéristique) | v0 | v1 | Cible du contrat | Résultat | Fichier source v1 |
|---|---|---|---|---|---|
| CC maximale par fonction, Radon (analysabilité, testabilité) | **53** (`update_treatment_step`) | **15** (`update_treatment_step` et `services/operations.py` `_claim_due_schedule_transaction`) | ≤ 15 | **Atteint** | `backend/radon-cc.json`, `radon-cc.txt` |
| Fonctions de CCN > 15, Lizard (analysabilité, testabilité) | **9** sur 47 fonctions | **0** sur 69 fonctions | 0 | **Atteint** | `backend/lizard.csv`, `lizard-alertes.txt` |
| NLOC maximale d'une fonction (analysabilité, modifiabilité) | **135** (`ai_generate_treatment_plan`, `analyze_inspection`) ; 11 fonctions > 60 | **60** (`routers/uav.py` `create_flight_plan`) ; 0 fonction > 60 | ≤ 60 | **Atteint**, à la limite | `backend/lizard.csv` |
| Couverture de lignes de **chaque** point chaud (testabilité) | **0 %** (aucun test n'importait ces modules, contrat § 2) | **90,54 %** au minimum (`routers/analysis.py`) ; 99,40 % à 100 % pour les 4 autres | ≥ 60 % par module | **Atteint** | `backend/couverture.txt` |
| MI de `routers/treatments.py`, Radon (analysabilité, modifiabilité) | **C (5,68)** | **A (22,88)** | ≥ B (MI > 9) | **Atteint**, et dépassé (rang A) | `backend/radon-mi.txt` |

**Les 5 objectifs sont atteints.**

**Lecture d'ensemble.** En v0, la complexité était **concentrée** dans quelques longues fonctions que rien ne testait. En v1, il ne reste dans les points chauds aucune fonction au-dessus des seuils de complexité et de longueur, chaque point chaud est couvert à plus de 90 %, et ces seuils sont contrôlés à chaque PR par la CI (§ 4). Deux maximums sont exactement à la limite (CC 15 et NLOC 60) : ils respectent la cible, sans marge.

---

## 2. Détail par objectif

### 2.1 CC maximale par fonction ≤ 15 (Radon) — atteint

- **v0 → v1 :** 53 → **15**. Dans les 5 points chauds, la CC maximale par fichier passe de 53 / 20 / 34 / 39 / 19 à 15 / 14 / 15 / 13 / 10 (`treatments`, `routers/operations`, `services/operations`, `analysis`, `uav`).
- **Justification :** la valeur la plus haute vaut 15, soit le seuil sans le dépasser. Elle est atteinte par 2 fonctions (rang C dans `radon-cc.txt`) : `update_treatment_step` (53 en v0) et `_claim_due_schedule_transaction`, une fonction de `services/operations.py` qui n'existait pas en v0.
- **Les 4 modules extraits** pendant la refonte (`services/treatments.py`, `services/analysis.py`, `services/operation_rules.py`, `services/uav_rules.py`) ne font pas partie des 5 points chauds du contrat. Je les ai vérifiés pour qu'on ne puisse pas dire que la complexité a seulement été déplacée : leur CC maximale vaut 11 (`operation_rules.py` `status_counts`) (`radon-cc.json`).
- **Même maximum avec les deux outils :** Lizard donne aussi 15 pour ces 2 fonctions (`lizard.csv`).

### 2.2 Fonctions de CCN > 15 dans les points chauds = 0 (Lizard) — atteint

- **v0 → v1 :** 9 → **0**. Par fichier, en v0 : `treatments.py` 3, `services/operations.py` 2, `analysis.py` 2, `routers/operations.py` 1, `uav.py` 1. En v1 : 0 partout.
- **Justification :** aucune fonction de ces 5 fichiers n'apparaît dans `lizard-alertes.txt`. Le nombre de fonctions passe de 47 à 69 : le code a été découpé, pas supprimé.
- **Hors périmètre :** `lizard-total.txt` compte encore **4** fonctions de CCN > 15 sur 788 dans tout `server/` (12 sur 153 en v0) :
  - `ml/tree_segmentation.py` `segment_crowns` (23) ;
  - `services/flight_planner.py` `generate_flight_plan` (23) ;
  - `anomaly.py` `compute_parcel_health` (16) ;
  - `tests/test_internal_errors.py` `_textes_d_exception` (16), du code de test.

  Les 3 premières avaient été écartées volontairement par le contrat (§ 2, « Périmètre »). Leur CCN n'a pas changé depuis v0.

### 2.3 NLOC maximale ≤ 60 (Lizard) — atteint, à la limite

- **v0 → v1 :** 135 → **60**, avec 11 fonctions au-dessus de 60 en v0 et 0 en v1. Par fichier, la NLOC maximale passe de 135 / 107 / 131 / 134 / 135 à 50 / 59 / 40 / 45 / 60.
- **Justification :** la valeur la plus haute est `routers/uav.py` `create_flight_plan`, avec 60 NLOC, soit exactement le seuil. Cette fonction n'a pas été refondue : elle comptait 58 NLOC en v0 (`v0/backend/lizard.csv`). Elle a gagné 2 lignes avec la correction `ec2fe83` (PA-15, message neutre pour les erreurs internes).
- **Risque :** la fonction n'a **aucune marge**. Une seule ligne de plus ferait échouer l'étape Lizard de la CI (§ 4), qui joue ainsi son rôle de garde-fou.
- Les 4 modules extraits ont une NLOC maximale de 32 (`services/analysis.py` `build_recommendation_prompt`).

### 2.4 Couverture ≥ 60 % par point chaud (pytest-cov) — atteint

- **v0 → v1 :** 0 % → au minimum **90,54 %**. En v0, aucun test n'importait ces modules (contrat, § 2) : le seul fichier de test, `test_uav_smoke.py`, ne testait que `services/flight_planner`, `services/orthomosaic` et `ml/tree_*`.
- **Valeurs v1** (`couverture.txt`, 513 tests réussis) :

  | Point chaud | Lignes | Non couvertes | Couverture |
  |---|---|---|---|
  | `routers/treatments.py` | 335 | 2 | 99,40 % |
  | `routers/operations.py` | 324 | 0 | 100,00 % |
  | `services/operations.py` | 148 | 0 | 100,00 % |
  | `routers/analysis.py` | 148 | 14 | **90,54 %** |
  | `routers/uav.py` | 204 | 0 | 100,00 % |

- **Justification :** le plus bas, `routers/analysis.py`, dépasse le seuil de 30,54 points. Les 4 modules extraits sont couverts à 100 %.
- **Couverture globale** de `server/` hors `tests/` : **84,17 %** (3 222 lignes, 510 non couvertes). Le contrat ne fixe pas de cible sur cette valeur ; la CI la bloque à 71 % (§ 4).

### 2.5 MI de `routers/treatments.py` ≥ B (Radon) — atteint et dépassé

- **v0 → v1 :** C (5,68) → **A (22,88)**.
- **Justification :** le fichier passe de C à A sans s'arrêter en B (A : MI > 19). Le fichier n'a pas seulement perdu une fonction : il a été vraiment découpé. Sa CC maximale passe de 53 à 15 et il compte 18 fonctions au lieu de 13 (`lizard.csv`). La logique pure est partie dans `services/treatments.py`, qui a lui-même un MI A (35,63).
- **Autres points chauds** (`radon-mi.txt`) :
  - `routers/operations.py` : B (9,89) → B (11,52), toujours en B, mais plus loin de la limite C ;
  - `services/operations.py` : B (18,98) → A (33,09) ;
  - `routers/analysis.py` : A (19,25) → A (40,30) ;
  - `routers/uav.py` : A (41,54) → A (44,54).

  Plus aucun fichier de l'application n'est en C. Les 2 fichiers en C de `radon-mi.txt` sont des tests : `tests/test_operations.py` (0,00) et `tests/test_treatments.py` (2,05). Voir § 6.

---

## 3. Bugs trouvés par les tests

Les tests écrits avant les refontes, sur le code non modifié, ont fait apparaître 2 bugs réels, corrigés chacun dans un commit `fix:` séparé. Numéros de PR vérifiés par `git ls-remote origin "refs/pull/60/*" "refs/pull/68/*"`.

| PR | Commit (tête de la PR) | Bug | Test qui l'a trouvé | Correction |
|---|---|---|---|---|
| **#60** | `657fab8` | Dans `update_treatment_step`, `if not body.completed:` est vrai pour `False`, mais aussi pour `None`. Modifier seulement le titre d'une étape d'un plan terminé repassait donc ce plan en « active ». | `test_modifier_seulement_le_titre_ne_change_pas_le_statut_du_plan` (`tests/test_treatments.py`), écrit d'abord avec `xfail(strict=True)` pour décrire le bug | `routers/treatments.py`, 1 ligne : `if body.completed is False:`. Le marqueur `xfail` est retiré dans le même commit. |
| **#68** | `9bf0d04` | `GET /jobs/operations/{job_id}` était déclaré avant `/jobs/operations/schedules` et `/jobs/operations/metrics`. FastAPI prenait « schedules » et « metrics » pour un `job_id` et répondait 404, alors que le front appelle ces 2 routes. | `test_routes_get_schedules_et_metrics_atteintes_avant_job_id` (`tests/test_operations.py`) | `routers/operations.py` : le bloc `get_operation_job` est déplacé après les 2 routes fixes. |

- Les 2 corrections sont dans `develop` depuis la fusion `75834ca` (PR #68). C'est le premier commit de `develop` qui contient `657fab8` (`git rev-list --first-parent`).
- Les 2 tests existent au commit mesuré `642c47e` et réussissent : 513 tests réussis, 0 échec (`couverture.txt`).
- Journal des deux corrections : `docs/IA.md`, entrées du 25/12/2026.
- **Ce que ça montre pour la testabilité :** ces 2 bugs existaient déjà en v0 et aucune mesure statique ne pouvait les révéler. Ni Radon, ni Lizard, ni Sonar ne les signale. Seuls les tests les ont fait apparaître.

---

## 4. Contrôles bloquants de la CI

Job `test-backend` de `.github/workflows/ci.yml` (PA-23). Chaque étape fait échouer la PR si son seuil n'est pas respecté. Je les ai rejouées sur `642c47e` avec les commandes du fichier à ce commit (`couverture.txt`) :

| Contrôle | Commande (depuis `server/`) | Code de sortie sur `642c47e` |
|---|---|---|
| Tests | `python -m pytest tests --cov=. …` | 0 (513 passed) |
| Seuil de couverture global | `python -m coverage report --omit="tests/*" --fail-under=71` | 0 (84,17 %) |
| Seuil par point chaud et par module extrait (9 fichiers) | `python -m coverage report --include=<fichier> --fail-under=60`, un `--include` par fichier | 0 pour chacun des 9 |
| Complexité et longueur des 9 fichiers | `lizard -l python -C 15 -T nloc=60 -w <9 fichiers>` | 0 (aucune alerte) |

- **Pourquoi un `--include` par fichier :** si on donne plusieurs fichiers ensemble, coverage vérifie leur total commun. Un fichier mal couvert pourrait alors être caché par les autres.
- **Pourquoi `-T nloc=60` et non `-L 60` :** `-L` limite la longueur d'une fonction, commentaires et lignes vides compris, alors que le contrat porte sur le NLOC (commentaire du fichier `ci.yml`).
- **Ce que ça change :** les 5 objectifs ne sont pas seulement atteints au commit `642c47e`. Une régression sur la couverture, la CCN ou la NLOC d'un point chaud bloque désormais la PR qui l'introduit.

---

## 5. Points chauds : v0 → v1 par fichier

Calculs par fichier à partir de `lizard.csv` (fonctions, CCN, NLOC) et de `radon-mi.txt` de chaque version ; couverture tirée de `couverture.txt`.

| Fichier | MI v0 → v1 | Fonctions v0 → v1 | CCN max v0 → v1 | CCN > 15 v0 → v1 | NLOC max v0 → v1 | Couverture v1 |
|---|---|---|---|---|---|---|
| `routers/treatments.py` | C (5,68) → **A (22,88)** | 13 → 18 | 53 → 15 | 3 → 0 | 135 → 50 | 99,40 % |
| `routers/operations.py` | B (9,89) → B (11,52) | 12 → 13 | 20 → 14 | 1 → 0 | 107 → 59 | 100 % |
| `services/operations.py` | B (18,98) → A (33,09) | 13 → 16 | 34 → 15 | 2 → 0 | 131 → 40 | 100 % |
| `routers/analysis.py` | A (19,25) → A (40,30) | 3 → 11 | 39 → 13 | 2 → 0 | 134 → 45 | 90,54 % |
| `routers/uav.py` | A (41,54) → A (44,54) | 6 → 11 | 19 → 10 | 1 → 0 | 135 → 60 | 100 % |
| *Total des 5 points chauds* | — | 47 → 69 | 53 → 15 | **9 → 0** | 135 → 60 | — |

Modules extraits pendant la refonte (absents en v0) :

| Fichier | MI v1 | Fonctions | CCN max | NLOC max | Couverture v1 |
|---|---|---|---|---|---|
| `services/treatments.py` | A (35,63) | 30 | 8 | 30 | 100 % |
| `services/analysis.py` | A (48,38) | 16 | 8 | 32 | 100 % |
| `services/operation_rules.py` | A (39,00) | 29 | 11 | 20 | 100 % |
| `services/uav_rules.py` | A (73,13) | 10 | 5 | 23 | 100 % |

---

## 6. Limites de la mesure

1. **Deux maximums sont exactement au seuil.** La CC max vaut 15 et la NLOC max vaut 60 : ces cibles sont atteintes sans marge. C'est pour cela que l'étape Lizard de la CI est bloquante (§ 4).
2. **Les totaux de tout `server/` ne se comparent pas à v0.** Les tests sont inclus dans les mesures Radon et Lizard (limite déjà signalée en v0, § 4.4). Entre v0 et v1, le NLOC total passe de 4 664 à 9 031 et le nombre de fonctions de 153 à 788 (`lizard-total.txt`), en grande partie à cause du code de test. La CC moyenne passe de B (6,0) à A (3,41) (`radon-cc.txt`), mais ce chiffre mélange l'application et les tests. **Seules les valeurs des 5 points chauds**, qui ne contiennent aucun test, servent à juger les objectifs.
3. **Deux fichiers de test ont un MI de rang C :** `tests/test_operations.py` (0,00) et `tests/test_treatments.py` (2,05) (`radon-mi.txt`). Ce sont de longs fichiers de cas et de fausses classes Firestore. Ils n'entrent pas dans les objectifs, qui portent sur le code de l'application. Je le signale toutefois : ce code de test sera lui-même difficile à faire évoluer.
4. **La couverture du Sonar local ne vaut que 0,0 en v1** (`sonar/mesures.txt`). Comme en v0, `scripts/mesurer.sh` ne lance pas pytest et ne transmet aucun rapport de couverture à Sonar. La valeur v1 de cet objectif vient donc de pytest-cov (`couverture.txt`), et non de Sonar.
5. **La couverture v1 a été mesurée à part.** Elle ne fait pas partie des rapports du conteneur d'analyse : je l'ai mesurée sur le même commit, avec les versions de pytest et pytest-cov figées dans la CI (`couverture.txt`). Elle n'a pas de valeur v0 mesurée de la même façon : le 0 % de v0 vient du contrat (aucun test n'importait ces modules), pas d'une exécution de pytest-cov.
6. **La couverture de lignes ne prouve pas que les tests sont bons.** Une ligne exécutée n'est pas forcément vérifiée par une assertion. Les 2 bugs trouvés (§ 3), ainsi que les contrôles d'équivalence et de mutation faits pendant les refontes (`docs/IA.md`), montrent que les tests vérifient bien le comportement, et pas seulement l'exécution.
7. **Hors périmètre, inchangé :** `segment_crowns`, `generate_flight_plan` et `compute_parcel_health` dépassent toujours CCN 15. `inspect_and_preview` (106 NLOC) reste aussi au-dessus de 60 (`lizard-alertes.txt`). C'était un choix du contrat (§ 2, « Périmètre ») : ces fichiers ont été re-mesurés, sans cible.
