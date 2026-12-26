# Dépendances et vulnérabilités — mesure intermédiaire v1

**Date :** 25/12/2026 · **Responsable :** A (Aymen Settey) · **Lignes :** PA-24 à PA-28
**Version mesurée :** branche de correction, à partir de `develop` (`5d4b154`). La mesure finale sera refaite sur `v1-final` avec `scripts/mesurer.sh`.

| Mesure | v0 | 25/12/2026 | Seuil |
|---|---|---|---|
| Gitleaks 8.24.2, historique complet du nouveau dépôt | 4 (ancien dépôt) | **0** (100 commits) | 0 |
| `npm audit`, HIGH et CRITICAL | 19 | **0** (0 toutes gravités) | 0 |
| Trivy, CRITICAL / HIGH corrigeables | 3 / 27 | **0 / 0** | 0 / 0 |
| `pip-audit` sur `server/requirements.lock` | 316 dans 32 paquets | **2** dans 2 paquets | 0 corrigeable, hors exception |

Trivy : mesure faite sur le poste avec la version 0.77.0 ; la CI utilise la 0.58.2, celle de v0.

## Commandes

```bash
npm audit --package-lock-only --audit-level=high
pip-audit -r server/requirements.lock --disable-pip --no-deps                                  # pip-audit 2.10.1
trivy fs --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 .
gitleaks detect --source . --redact --exit-code 1
```

Les quatre commandes sont bloquantes dans la CI (jobs `secrets` et `dependances`).

## Ce qui a été fait

- **npm :** retrait de `pptxgenjs` et `@google/genai`, qu'aucun fichier n'importe, puis `npm audit fix`. 82 paquets de moins dans `package-lock.json`.
- **Python :** la CI installe et audite `server/requirements.lock`, les versions figées de l'image Docker (#41), au lieu de `requirements.txt`, qui n'en fige aucune.
- **`torch` et `torchvision`** (versions CPU, hors PyPI) ne sont pas audités par la commande ci-dessus. Vérifiés à part avec leurs versions PyPI (2.16.0 et 0.29.2) : aucune faille connue.

## Exceptions documentées

| Faille | Paquet | Pourquoi elle reste | Risque pour OliveGuard | À revoir quand |
|---|---|---|---|---|
| CVE-2026-137940 | `pillow` 13.0.0 | Aucune version corrigée publiée | Plantage par une division dans `ImageMath`, un module que `server/` n'utilise pas | un correctif paraît |
| CVE-2026-145808 | `transformers` 5.12.1 | Le correctif (5.25.0) fait passer `deepforest` de 2.1.0 à **1.5.2** lors de la résolution des versions | Faille de la commande `transformers serve`, qu'OliveGuard ne lance pas ; `transformers` n'est installé que pour `deepforest` | `deepforest` accepte `transformers` ≥ 5.25 |

La seconde exception a un correctif. Elle est acceptée parce que revenir à une ancienne version majeure de `deepforest` changerait la bibliothèque de détection des arbres, sans jeu d'images pour vérifier ses résultats.
