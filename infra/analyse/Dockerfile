# Conteneur d'analyse d'OliveGuard (K) — mesures reproductibles sur un poste vierge (Docker + clone Git).
# Lance scripts/mesurer.sh SANS LE MODIFIER, puis scripts/metriques_oo.py, puis la comparaison avec v0.
# Mode d'emploi : infra/analyse/README.md
#
# Étape 2 : backend, frontend (Lizard TS, build, Lighthouse, axe/pa11y) et securite (npm audit, pip-audit, Trivy).
# Toutes les versions sont figées : jamais « latest ».

# Sources des binaires copiés plus bas (versions de docs/mesures/v0/contexte.md : Node v22.12.0)
FROM node:22.12.0-bookworm-slim AS node
# Client Docker seulement (pas de démon) : Trivy est lancé dans un conteneur frère, via le socket de l'hôte
FROM docker:29.6.2-cli AS docker-cli

# Même Python que les mesures v0 (docs/mesures/v0/contexte.md : Python 3.12.4)
FROM python:3.12.4-slim-bookworm

# Chrome for Testing, même version majeure que v0 (lighthouse-login-1.json : HeadlessChrome/158).
# Build exact figé et vérifié par son empreinte SHA-256.
ARG CHROME_VERSION=158.0.8127.107
ARG CHROME_SHA256=6cd5523dce2a8fe69e1578f36602afcee2ddda3d89ca8030abe25d60929353f7

# - curl : mesurer.sh attend vite preview avec curl ; git : extraction du tag ; unzip : archive de Chrome ;
# - bibliothèques : dépendances de Chrome (chrome-linux64/deb.deps), sans les outils de bureau (wget, xdg-utils) ;
# - safe.directory : le dépôt monté appartient à un autre utilisateur ; autorisé dans /etc/gitconfig de l'image.
# - curl --proto/--proto-redir =https : HTTPS imposé, y compris après une redirection (SonarQube docker:S6506).
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl fonts-liberation git \
      libasound2 libatk-bridge2.0-0 libatk1.0-0 libatspi2.0-0 libcairo2 libcups2 libcurl4 libdbus-1-3 \
      libexpat1 libgbm1 libglib2.0-0 libgtk-3-0 libnspr4 libnss3 libpango-1.0-0 libudev1 libvulkan1 \
      libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxkbcommon0 libxrandr2 unzip \
 && rm -rf /var/lib/apt/lists/* \
 && git config --system --add safe.directory '*' \
 && curl --proto '=https' --proto-redir '=https' --tlsv1.2 -fsSL -o /tmp/chrome.zip \
      "https://storage.googleapis.com/chrome-for-testing-public/${CHROME_VERSION}/linux64/chrome-linux64.zip" \
 && echo "${CHROME_SHA256}  /tmp/chrome.zip" | sha256sum -c - \
 && unzip -q /tmp/chrome.zip -d /opt \
 && rm /tmp/chrome.zip

# Node et npm (npm figé à la version de v0 : 10.8.3), puis le client Docker
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && npm install -g --ignore-scripts --no-audit --no-fund npm@10.8.3

# Outils d'analyse Python aux versions figées par A (radon 6.0.1, lizard 1.26.1, cohesion 1.2.0, pip-audit 2.10.1).
# Fichier copié tel quel, jamais modifié ici.
COPY requirements.txt /opt/analyse/requirements.txt
RUN python -m venv /opt/venv-analyse \
 && /opt/venv-analyse/bin/pip install --no-cache-dir -r /opt/analyse/requirements.txt \
 && /opt/venv-analyse/bin/pip freeze > /opt/analyse/outils-python.txt

COPY analyser.sh comparer_backend.py python-liste-figee lanceur-chrome /opt/analyse/
RUN chmod +x /opt/analyse/analyser.sh /opt/analyse/python-liste-figee /opt/analyse/lanceur-chrome

# Dossier partagé avec les conteneurs frères (blocage B5, voir README) : un volume nommé monté au chemin
# où le démon Docker le range. Le dossier de l'image appartient à « analyse » : Docker recopie ce
# propriétaire dans le volume neuf, donc l'utilisateur non-root peut y écrire.
ENV PARTAGE=/var/lib/docker/volumes/oliveguard-analyse-partage/_data

# Utilisateur non-root (UID 1000, celui du premier utilisateur d'un poste Linux).
# /travail : dossier vide où analyser.sh clone le dépôt.
RUN useradd --create-home --uid 1000 analyse \
 && mkdir -p /travail "$PARTAGE" \
 && chown analyse:analyse /travail "$PARTAGE"

# - CHROME_PATH : Chrome de Lighthouse (variable prévue par mesurer.sh), par le lanceur-chrome ;
# - PUPPETEER_* : pa11y utilise le même lanceur et ne télécharge pas son propre Chrome ;
# - APP_PYTHON : liste figée des dépendances de l'API pour pip-audit (blocage B4, voir README) ;
# - PYTHONUTF8 : lecture des sources en UTF-8 (comme mesurer.sh).
ENV CHROME_PATH=/opt/analyse/lanceur-chrome \
    PUPPETEER_EXECUTABLE_PATH=/opt/analyse/lanceur-chrome \
    PUPPETEER_SKIP_DOWNLOAD=true \
    APP_PYTHON=/opt/analyse/python-liste-figee \
    PYTHONUTF8=1

USER analyse
# Préchauffage du cache npx : les appels « npx -y lighthouse@12.8.2 » et « npx -y pa11y@9.1.1 » de mesurer.sh
# retrouvent ces versions exactes sans les télécharger à chaque mesure.
RUN npx -y lighthouse@12.8.2 --version \
 && npx -y pa11y@9.1.1 --version

WORKDIR /travail
ENTRYPOINT ["/opt/analyse/analyser.sh"]
CMD ["mesurer"]
