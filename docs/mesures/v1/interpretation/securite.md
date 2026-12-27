# Mesures v1 — Sécurité et maintenabilité du frontend

**Responsable :** M (Malek Fitouri) · **Date :** 26/12/2026 · **Contrat :** § 3
**Version mesurée :** commit `642c47e` de `develop`, validé par A comme version finale mesurée. Mesures du 26/12/2026 au soir sur le poste de M ; SonarQube sur le poste de L.

## 1. Résultats

| Mesure | v0 (01/12) | v1 (26/12) | Seuil | Atteint |
|---|---|---|---|---|
| Secrets dans l'historique (Gitleaks 8.24.2) | **4** | **0** | 0 | oui |
| Paquets npm vulnérables, HIGH et CRITICAL (`npm audit`) | **19** | **0** (0 toutes gravités) | 0 | oui |
| Failles des dépendances, CRITICAL / HIGH (Trivy 0.58.2) | **3 / 27** | **0 / 0** | 0 / 0 corrigeable | oui |
| Failles des paquets Python (pip-audit 2.10.1) | **316** dans 32 paquets | **2** dans 2 paquets, dont **1** corrigeable | 0 corrigeable | **non** (§ 3) |
| Vulnérabilités dans notre code (SonarQube local 26.11) | **12**, note E | **0** | 0 | oui |
| Erreurs de typage (`tsc --noEmit`) | **10** | **0** | 0 | oui |
| Fonctions TypeScript de CCN > 15 (Lizard 1.26.1) | **12**, maximum 48 | **3**, maximum 29 | ≤ 4, maximum ≤ 30 | oui |
| Couverture des trois modules du contrat (Vitest) | **0 %** | **74,4 %** des lignes | ≥ 60 % | oui |

**En une phrase.** Sept seuils sur huit sont atteints ; il reste une faille Python corrigeable, dans `transformers`.

## 2. v0 et v1 mesurées le même jour

Les bases de failles changent chaque jour. v0 a donc été mesurée de nouveau le 26/12, avec les mêmes outils (résultats bruts : `docs/mesures/reproductibilite/securite-v0-2026-12-26/`) :

| Outil | v0, le 01/12 | v0, le 26/12 | v1, le 26/12 |
|---|---|---|---|
| `npm audit`, HIGH et CRITICAL | 19 | 20 | **0** |
| Trivy, CRITICAL / HIGH | 3 / 27 | 4 / 39 | **0 / 0** |
| pip-audit | 316 | 346 | **2** |

Sans rien changer au code, v0 a gagné 30 failles Python en 25 jours. C'est pourquoi les contrôles sont dans la CI : une seule mise à jour des dépendances ne suffit pas.

## 3. Ce qui reste

- **1 faille Python corrigeable : la cible est manquée.** Le correctif de `transformers` (5.25.0) ne peut pas être installé avec `deepforest` 2.1.0, qui détecte les arbres. `pip` répond `ResolutionImpossible` : `transformers` 5.25.0 demande `safetensors>=0.8.0`, `deepforest` 2.1.0 demande `safetensors<0.6.0`. C'est la dernière version de `deepforest` publiée au 26/12/2026. Il faudrait donc revenir à `deepforest` 1.5.2, sans jeu d'images pour vérifier ses résultats. Nous gardons la faille et comptons un échec, car un correctif existe. Le risque est faible, car la faille touche la commande `transformers serve`, que l'application ne lance pas.
- **1 faille Python sans correctif** : `pillow` 13.0.0. Détail des deux : `docs/mesures/v1/securite/dependances.md`.
- **Pour vérifier le conflit :** `pip install --dry-run deepforest==2.1.0 transformers==5.25.0`.
- **3 fonctions au-dessus de 15** : `Analysis` (29), `Dashboard` (25) et une fonction de `History` (16).

## 4. Limites

- **Trivy affiche 1 secret CRITICAL et 1 MEDIUM : deux faux positifs.** `server/docker-entrypoint.sh` fabrique à chaque démarrage une clé jetable pour l'émulateur, sans l'écrire dans Git. L'autre est un jeton d'exemple cité dans l'avis de faille de `docs/mesures/v0/securite/pip-audit.json`. Le contrat ne compte que les failles des dépendances ; pour les secrets, c'est Gitleaks qui fait foi.
- **Trivy signale aussi des réglages de Dockerfile**, dont 1 HIGH sur `infra/mesure-v0/Dockerfile.naif`. Ce fichier sert de témoin de v0 et n'est pas livré.
- **SonarQube.** v0 et v1 viennent du même serveur local, version 26.11. Il compte 4 vulnérabilités en v1, toutes dans `infra/`, d'où une note générale D (4.0 dans `docs/mesures/v1/sonar/mesures.txt`). Le contrat exclut ce dossier, absent de v0 : ce sont des outils de mesure, pas l'application.
- **Gitleaks.** v0 vient de l'ancien dépôt, v1 du nouveau (tout l'historique de `642c47e`, 155 commits analysés), avec 5 faux positifs déclarés dans `.gitleaksignore`.
- **`torch` et `torchvision`** (versions CPU, hors PyPI) ne sont pas audités par pip-audit. Ils ont été vérifiés à part le 25/12 (`dependances.md`).
- **La couverture ne prouve pas que les tests sont bons.** Elle indique seulement les lignes exécutées.
- **Quelques tests de `Settings` échouent parfois sans raison.** Sur le poste de M : 1 ou 2 sur 166 selon les essais. Dans la CI : 1 test, deux fois le 26/12. La cause principale est dans le test, pas dans l'application : il vérifie parfois la page juste avant le chargement des planifications. En ralentissant React exprès, on obtient 6 échecs sur 25. L'autre cause est un test long, qui dépasse son délai de 5 s sur un poste chargé. La mesure a donc été faite avec moins de fichiers en parallèle et un délai plus long : les 166 tests passent, et la couverture est la même que dans la CI. La cause principale est corrigée dans la #99, qui ne touche que ce fichier de test.

## 5. Commandes

```bash
APP_PYTHON=<script> scripts/mesurer.sh 642c47e <dossier> lizard-ts securite   # Lizard, npm audit, pip-audit, Trivy
docker run --rm -v "$PWD:/repo:ro" zricethezav/gitleaks:v8.24.2 git /repo --redact --log-opts=642c47e
npx tsc --noEmit
npx vitest run --coverage --maxWorkers=2 --testTimeout=30000
```

`APP_PYTHON` doit répondre à `-m pip freeze` avec la liste à auditer. En v1, c'est `server/requirements.lock` sans ses empreintes, soit 160 paquets. **Toujours vérifier ce nombre :** au premier essai, la liste était vide et pip-audit annonçait « 0 faille ».

Résultats bruts : `docs/mesures/v1/frontend/` et `docs/mesures/v1/securite/`. Dans `trivy-fs.txt`, les lignes de progression et les erreurs internes de Trivy (une règle AWS, sans lien avec le projet) ont été retirées.
