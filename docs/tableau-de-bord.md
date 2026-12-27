# Tableau de bord qualité — OliveGuard, v0 → v1

> Phase **Control** de DMAIC. Une ligne par exigence du contrat qualité (`docs/contrat-qualite.md`), avec la même mesure, le même outil et la même version d'outil en v0 et en v1.
> **v0 :** tag `v0-baseline`. **v1 :** commit `642c47e` (develop, 26/12/2026), validé par A comme version mesurée ; mesures du 26/12/2026 sur le poste de L (`docs/mesures/v1/contexte.md`).
> Une cible manquée est notée telle quelle, avec son analyse dans la section du rapport du responsable.

Légende de la colonne « Atteint » : ✅ oui · ❌ non · ⚠️ non concluant.

## 1. Fiabilité — L (Ala Eddine Guidara)

| Sous-caractéristique (ISO/IEC 25010:2023) | Mesure | v0 | Cible v1 | v1 | Atteint | Source v1 |
|---|---|---|---|---|---|---|
| Absence de défaillance | Note de fiabilité SonarQube local 26.11 | C (16 bugs) | A (0 bug) | **A** (0 bug) | ✅ | `docs/mesures/v1/sonar/` |
| Absence de défaillance | Bugs Sonar dans `server/` | 6 | 0 | **0** (voir la limite de la règle `S7499`, `fiabilite/boucle-evenements.md`) | ✅ | `docs/mesures/v1/sonar/` |
| Disponibilité | `/health` ; démarrages vérifiés | 0 ; 0 % | 200 ; 100 % | **200** ; vérifiés à chaque PR (`conteneurs-smoke`) et à chaque déploiement (`deploy.sh`) | ✅ | `docs/mesures/v1/conteneurs/mesure-finale.md` |
| Disponibilité | Services « healthy » au démarrage | 0/3 | 3/3 | **3/3** | ✅ | `docs/mesures/v1/conteneurs/mesure-finale.md` |
| Tolérance aux pannes | Services externes tolérés | 1/5 | 5/5 | **5/5** | ✅ | `docs/mesures/v1/fiabilite/tolerance-pannes.md` |
| Tolérance aux pannes | `detail=str(e)` dans `server/` | 47 | 0 | **0** dans le code de l'application (la commande du contrat trouve 5 lignes : 2 commentaires qui décrivent v0, 3 dans des tests qui simulent v0) | ✅ | `git grep -n -E "detail=str\(e\)" 642c47e -- 'server/*.py'` |
| Récupérabilité | Temps de retour à l'état sain | aucun mécanisme | ≤ 2 min | ≤ 115 s (pire des 6 essais, mesure intermédiaire) | ✅ | `docs/mesures/v1/fiabilite/retour-arriere.md` |
| Récupérabilité | `print()` ; modules `logging` | 75 ; 0 | 0 ; logging | **0 ; 16** (21 avec les tests) | ✅ | `git grep` sur `642c47e` |
| *Indicateur DevOps* | Étapes et durée d'installation | 16 étapes, 1 h 29 | ≤ 3 étapes | **3 étapes** ; durée sur poste vierge non rechronométrée (`up --wait` : 28,7 s, images construites) | ✅ | `docs/mesures/v1/conteneurs/mesure-finale.md` |
| *Indicateur DevOps* | Taille de l'image backend (CONTENT SIZE) | 8,69 Go | ≤ 5,21 Go | **1,49 Go** (−82,9 %) | ✅ | `docs/mesures/v1/conteneurs/mesure-finale.md` |

## 2. Maintenabilité backend — K (Khouloud Hammadi)

| Sous-caractéristique | Mesure | v0 | Cible v1 | v1 | Atteint | Source v1 |
|---|---|---|---|---|---|---|
| Analysabilité, testabilité | CC maximale par fonction, 5 points chauds (Radon) | 53 | ≤ 15 | **15** (`update_treatment_step`, `_claim_due_schedule_transaction`) | ✅ | `docs/mesures/v1/backend/radon-cc.txt` |
| Analysabilité, testabilité | Fonctions de CCN > 15, points chauds (Lizard) | 9 | 0 | **0** | ✅ | `docs/mesures/v1/backend/lizard-alertes.txt` |
| Analysabilité, modifiabilité | Longueur maximale d'une fonction (NLOC), points chauds | 135 | ≤ 60 | **60** (`create_flight_plan`, `uav.py`) | ✅ | `docs/mesures/v1/backend/lizard.csv` |
| Testabilité | Couverture de lignes de chacun des 5 modules points chauds | 0 % | ≥ 60 % par module | **90,54 %** au minimum (`routers/analysis.py`) ; 99,40 à 100 % pour les 4 autres | ✅ | `docs/mesures/v1/backend/couverture.txt` |
| Analysabilité, modifiabilité | MI de `routers/treatments.py` | C (5,68) | ≥ B (MI > 9) | **A (22,88)** | ✅ | `docs/mesures/v1/backend/radon-mi.txt` |

## 3. Sécurité et maintenabilité frontend — M (Malek Fitouri)

| Sous-caractéristique | Mesure | v0 | Cible v1 | v1 | Atteint | Source v1 |
|---|---|---|---|---|---|---|
| Confidentialité | Secrets détectés dans l'historique (Gitleaks) | 4 | 0 | **0** | ✅ | `docs/mesures/v1/securite/gitleaks.txt` |
| Intégrité | Dépendances npm HIGH et CRITICAL (v0 remesurée le même jour) | 19 ; **20** le 26/12 | 0 | **0** | ✅ | `docs/mesures/v1/securite/npm-audit.txt`, `docs/mesures/reproductibilite/securite-v0-2026-12-26/` |
| Intégrité | Vulnérabilités critiques (Trivy ; v0 remesurée le même jour) | 3 critical ; **4** le 26/12 | 0 critical | **0** (et 0 high) | ✅ | `docs/mesures/v1/securite/trivy-fs.txt`, `docs/mesures/reproductibilite/securite-v0-2026-12-26/` |
| Intégrité | Failles des paquets Python (pip-audit) | 316 | 0 corrigeable | **2**, dont **1 corrigeable** : `transformers` 5.12.1 (CVE-2026-145808, corrigée en 5.25.0) ; `pillow` 13.0.0 sans correctif publié | ❌ | `docs/mesures/v1/securite/pip-audit.json` |
| Intégrité, résistance | Vulnérabilités SonarQube (hors `infra/`, `scripts/`, `.github/`) | 12 (E) | 0 | **0** dans l'application ; 4 dans `infra/` (outils de mesure, exclus par le contrat) | ✅ | `docs/mesures/v1/sonar/` |
| Analysabilité | Erreurs de typage (`tsc --noEmit`) | 10 | 0 | **0** | ✅ | `docs/mesures/v1/frontend/tsc.txt` |
| Modularité | Fonctions TS de complexité > 15 ; maximum | 12 ; 48 | ≤ 4 ; ≤ 30 | **3 ; 29** (`Analysis`) | ✅ | `docs/mesures/v1/frontend/lizard-ts-alertes.txt` |
| Testabilité | Couverture frontend (3 modules) | 0 % | ≥ 60 % | **74,4 %** des lignes (`geo.ts` 100 %, `schemas.ts` 100 %, `apiService.ts` 68,8 %) | ✅ | `docs/mesures/v1/frontend/couverture.txt` |

## 4. Accessibilité, performance web et qualité à l'usage — A (Aymen Settey)

| Sous-caractéristique | Mesure | v0 | Cible v1 | v1 | Atteint | Source v1 |
|---|---|---|---|---|---|---|
| Inclusivité | Lighthouse accessibilité `/login` · `/signup` | 95 · 100 | 100 · 100 | **100 · 100** | ✅ | `docs/mesures/v1/frontend/lighthouse-mediane.csv` |
| Inclusivité | Violations axe-core | 1 | 0 | **0** | ✅ | `docs/mesures/v1/frontend/lighthouse-mediane.csv` |
| Inclusivité | `typescript:S6853` (champs sans étiquette) | 16 | 0 | **0** | ✅ | `docs/mesures/v1/sonar/problemes-facettes.json` |
| Comportement temporel | Lighthouse performance `/login` · `/signup` (v0 remesurée le même jour) | 53 à 60 ; **70 · 70** le 26/12 sur le même poste | ≥ 80 | **98 · 99** | ✅ | `docs/mesures/v1/frontend/lighthouse-mediane.csv`, `docs/mesures/reproductibilite/perf-v0-mesure-finale/` |
| Utilisation des ressources | Plus gros fichier JS, gzip | 429 339 octets | ≤ 215 000 | **159 927** (`index-….js`) | ✅ | `docs/mesures/v1/frontend/bundle.csv` |
| Satisfaction | Score SUS moyen (vraies personnes) | 62,5 (5 participants) | ≥ 68 | **76,7** (3 participants, IC 95 % : 48,7 à 100 ; contrat : ≥ 5) | ⚠️ | `docs/usage/reponses-v1.csv`, `docs/usage/passations-v1.md` |
| Efficacité | Tâches T1 à T4 réussies | 18/20 (90 %) | ≥ 95 % (19/20 : 4 tâches × 5 participants) | **12/12** (100 %, 3 participants sur les 5 du contrat) | ⚠️ | `docs/usage/reponses-v1.csv` |
| Efficience | Temps médian de T3 | 150 s | ≤ 120 s | **51 s** (3 participants sur les 5 du contrat) | ⚠️ | `docs/usage/reponses-v1.csv` |

L'évaluation simulée par IA (`docs/usage/evaluation-simulee-ia-v1.md`) ne figure pas dans ce tableau : elle ne remplace aucune mesure d'usage.

## 5. Processus de livraison, hors ISO — A (Aymen Settey)

| Indicateur | Mesure | v0 | Cible v1 | v1 | Atteint | Source v1 |
|---|---|---|---|---|---|---|
| Revue de code | PR fusionnées après relecture commentée | 0 | ≥ 4 | **au moins 14** (sur 15 PR vérifiées une à une) ; 68 PR approuvées sur 85 | ✅ | `docs/mesures/v1/dora.md` |
| Déploiement | Fusions vers `main` déployées sur staging et vérifiées | 0 | 100 % | **1 sur 1**, au troisième essai (publication GHCR refusée deux fois) | ✅ | `docs/mesures/v1/dora.md` |
| Fréquence de déploiement | sans seuil | 0 en 61 jours | — | 1 en 30 jours | — | `docs/mesures/v1/dora.md` |
| Délai de mise en production | sans seuil ; médianes | non défini | — | commit → `develop` : **4,1 h** ; commit → staging : **77,8 h** | — | `docs/mesures/v1/dora.md` |
| Déploiements problématiques | sans seuil | non défini (0 déploiement) | — | 0 sur 1 | — | `docs/mesures/v1/dora.md` |
| Temps de rétablissement du service | sans seuil | 284 jours | — | non mesuré : aucun incident sur une version déployée | — | `docs/mesures/v1/dora.md` |
| Déblocage de la publication GHCR, hors DORA | sans seuil | — | — | 7 h 11 | — | `docs/mesures/v1/dora.md` |

## 6. Bilan

**31 exigences** dans les sections 1 à 4 : **27 atteintes, 1 manquée, 3 non concluantes**. Les 2 exigences de processus (section 5) sont atteintes.

- **Manquée : failles Python.** Le correctif de `transformers` est incompatible avec `deepforest` 2.1.0. Pour l'atteindre, il faudrait une version de `deepforest` compatible, ou un jeu d'images de référence pour vérifier une version plus ancienne.
- **Non concluantes : qualité à l'usage.** Les trois valeurs passent les seuils, mais avec 3 participants au lieu de 5, tous étudiants. Il faudrait au moins 2 passations de plus, avec des oléiculteurs.
