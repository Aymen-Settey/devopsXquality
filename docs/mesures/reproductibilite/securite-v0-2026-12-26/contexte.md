# Sécurité des dépendances : v0 remesurée le 26/12/2026

- **Pourquoi :** les bases de failles changent chaque jour. v0 et v1 sont donc comparées le même jour, avec les mêmes outils.
- **Version mesurée :** `v0-baseline` (`86d6ff5`), le 26/12/2026 à 14:45 (+0100), poste de M.
- **Commande :** `scripts/mesurer.sh v0-baseline <sortie> lizard-ts securite`
- **Outils :** npm 11.9.0, pip-audit 2.10.1, Trivy 0.58.2.
- **Paquets Python audités :** la liste d'origine de v0, `docs/mesures/v0/securite/pip-freeze.txt`.

| Outil | 01/12 | 26/12 |
|---|---|---|
| `npm audit`, HIGH et CRITICAL | 19 | 20 (16 HIGH, 4 CRITICAL) |
| Trivy, CRITICAL / HIGH | 3 / 27 | 4 / 39 |
| pip-audit | 316 | 346 |

Les fichiers `.json` ne sont pas ajoutés : celui de pip-audit contient un jeton d'exemple, cité dans un avis de faille, que Gitleaks signale à tort.
