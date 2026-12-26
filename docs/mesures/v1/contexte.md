## Exécution du 2026-12-26 19:13

- Version mesurée : `642c47e` (commit `642c47ed60f07d6790d6e01f2502ab15b7d2d833`)
- Date : 2026-12-26 19:13 +0000
- Étapes : backend frontend
- Système : Linux 6.6.87.2-microsoft-standard-WSL2
- Node : v22.12.0 · npm : 10.8.3
- Python (outils) : Python 3.12.4
- radon 6.0.1 · lizard 1.26.1 · cohesion 1.2.0 · pip-audit 2.10.1
- Lighthouse 12.8.2 · pa11y 9.1.1 (axe-core) · aquasec/trivy:0.58.2 · zricethezav/gitleaks:v8.24.2 · sonarsource/sonar-scanner-cli:11.3
- Exécuté dans le conteneur d'analyse (infra/analyse/Dockerfile) : Google Chrome for Testing 158.0.8127.107 
- Dépendances Python des outils : outils-python.txt

## Étapes faites sur le poste, hors du conteneur d'analyse (26/12/2026, 20:18 +0100)

- Version mesurée : `642c47e` (même commit). Poste de L, Windows 11, Git Bash (MINGW64_NT-10.0-26300).
- **SonarQube** : `scripts/mesurer.sh 642c47e <sortie> sonar`, serveur local 26.11.0.134175 (`infra/analyse/compose.sonarqube.yaml`), scanner `sonarsource/sonar-scanner-cli:11.3`. Résultats : `sonar/`.
  - Écart : Node n'est pas installé sur ce poste. Le script s'en sert seulement pour écrire `sonar/mesures.txt` à partir de `sonar/mesures.json`. Les données de SonarQube (`mesures.json`, `problemes-facettes.json`) sont complètes ; `mesures.txt` a été écrit avec Python, au même format (nom de la métrique sur 26 caractères, puis valeur). Les lignes « Node » et « npm » du contexte de cette étape sont donc vides.
- **pip-audit 2.10.1** (`.venv-analyse`) sur les 160 versions figées de `server/requirements.lock` au commit `642c47e`, avec la commande du plan de mesure (`--no-deps --disable-pip`). Résultats : `securite/pip-freeze.txt`, `securite/pip-audit.json`.
- **v0 remesurée le même jour, sur le même poste** (frontend, conteneur d'analyse, 19:16 UTC, juste après v1 à 19:13 UTC) : `docs/mesures/reproductibilite/perf-v0-mesure-finale/`.
