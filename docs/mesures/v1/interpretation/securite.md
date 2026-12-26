# Mesures v1 — Sécurité et maintenabilité du frontend

**Responsable :** M (Malek Fitouri) · **Date :** 26/12/2026 · **Contrat :** § 3
**Version mesurée :** commit `b0c472f`, soit `develop` plus les PR #75 à #80. À refaire sur `v1-final` avec les mêmes commandes.

## 1. Résultats

| Mesure | v0 (01/12) | v1 (26/12) | Seuil | Atteint |
|---|---|---|---|---|
| Secrets dans l'historique (Gitleaks 8.24.2) | **4** | **0** | 0 | oui |
| Paquets npm vulnérables, HIGH et CRITICAL (`npm audit`) | **19** | **0** (0 toutes gravités) | 0 | oui |
| Failles des dépendances, CRITICAL / HIGH (Trivy 0.58.2) | **3 / 27** | **0 / 0** | 0 / 0 corrigeable | oui |
| Failles des paquets Python (pip-audit 2.10.1) | **316** dans 32 paquets | **2** dans 2 paquets | 0 corrigeable, hors exception documentée | oui, avec 1 exception |
| Vulnérabilités dans notre code (SonarQube) | **12**, note E | **1**, note B | 0 | **non** |
| Erreurs de typage (`tsc --noEmit`) | **10** | **0** | 0 | oui |
| Fonctions TypeScript de CCN > 15 (Lizard 1.26.1) | **12**, maximum 48 | **3**, maximum 29 | ≤ 4, maximum ≤ 30 | oui |
| Couverture des trois modules du contrat (Vitest) | **0 %** | **74,4 %** des lignes | ≥ 60 % | oui |

**En une phrase.** Sept seuils sur huit sont atteints ; il reste une vulnérabilité Sonar dans `services/apiService.ts`.

## 2. v0 et v1 mesurées le même jour

Les bases de failles changent chaque jour. v0 a donc été mesurée de nouveau le 26/12, avec les mêmes outils :

| Outil | v0, le 01/12 | v0, le 26/12 | v1, le 26/12 |
|---|---|---|---|
| `npm audit`, HIGH et CRITICAL | 19 | 20 | **0** |
| Trivy, CRITICAL / HIGH | 3 / 27 | 4 / 39 | **0 / 0** |
| pip-audit | 316 | 346 | **2** |

Sans rien changer au code, v0 a gagné 30 failles Python en 25 jours. C'est pourquoi les contrôles sont dans la CI : une seule mise à jour des dépendances ne suffit pas.

## 3. Ce qui reste

- **1 vulnérabilité Sonar** (`tssecurity:S8476`, `services/apiService.ts:35`). L'identifiant d'une alerte, reçu de notre API, est placé dans l'adresse d'une requête. Risque faible : il faudrait que l'API réponde elle-même des données piégées.
- **2 failles Python.** `pillow` n'a pas de correctif. `transformers` en a un, incompatible avec `deepforest`. Les deux exceptions sont expliquées dans `docs/mesures/v1/securite/dependances.md`.
- **3 fonctions au-dessus de 15** : `Analysis` (29), `Dashboard` (25) et une fonction de `History` (16).

## 4. Limites

- **Trivy affiche 1 secret CRITICAL et 1 MEDIUM : deux faux positifs.** `server/docker-entrypoint.sh` fabrique à chaque démarrage une clé jetable pour l'émulateur, sans l'écrire dans Git. L'autre est un jeton d'exemple cité dans l'avis de faille de `docs/mesures/v0/securite/pip-audit.json`. Le contrat ne compte que les failles des dépendances ; pour les secrets, c'est Gitleaks qui fait foi.
- **Trivy signale aussi des réglages de Dockerfile**, dont 1 HIGH sur `infra/mesure-v0/Dockerfile.naif`. Ce fichier sert de témoin de v0 et n'est pas livré.
- **SonarQube.** v0 vient du serveur local, v1 de SonarQube Cloud sur `develop` (`c937cb9`) : les deux moteurs n'ont pas exactement les mêmes règles. Sur Cloud seul, on passe de 28 vulnérabilités le 04/12 à 1 le 26/12, mais le 04/12 l'analyse portait sur plus de fichiers.
- **Gitleaks.** v0 vient de l'ancien dépôt, v1 du nouveau (140 commits), avec 5 faux positifs déclarés dans `.gitleaksignore`.
- **`torch` et `torchvision`** (versions CPU, hors PyPI) ne sont pas audités par pip-audit. Ils ont été vérifiés à part le 25/12 (`dependances.md`).
- **La couverture ne prouve pas que les tests sont bons.** Elle indique seulement les lignes exécutées.

## 5. Commandes

```bash
APP_PYTHON=<script> scripts/mesurer.sh b0c472f <dossier> lizard-ts securite   # Lizard, npm audit, pip-audit, Trivy
docker run --rm -v "$PWD:/repo:ro" zricethezav/gitleaks:v8.24.2 git /repo --redact
npx tsc --noEmit
npx vitest run --coverage
```

`APP_PYTHON` doit répondre à `-m pip freeze` avec la liste à auditer. En v1, c'est `server/requirements.lock` sans ses empreintes, soit 160 paquets. **Toujours vérifier ce nombre :** au premier essai, la liste était vide et pip-audit annonçait « 0 faille ».

Résultats bruts : `docs/mesures/v1/frontend/` et `docs/mesures/v1/securite/`. Dans `trivy-fs.txt`, les lignes de progression et les erreurs internes de Trivy (une règle AWS, sans lien avec le projet) ont été retirées.
