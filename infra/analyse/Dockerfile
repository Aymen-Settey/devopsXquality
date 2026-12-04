# Conteneur d'analyse d'OliveGuard (K) — mesures reproductibles sur un poste vierge (Docker + clone Git).
# Lance scripts/mesurer.sh SANS LE MODIFIER, puis scripts/metriques_oo.py, puis la comparaison avec v0.
# Mode d'emploi : infra/analyse/README.md
#
# Étape 1 : backend seulement (Radon, Lizard, cohesion, métriques OO).
# Étape 2 (à venir) : Node, Chrome, CLI Docker pour les étapes frontend et securite.

# Même Python que les mesures v0 (docs/mesures/v0/contexte.md : Python 3.12.4). Jamais « latest ».
FROM python:3.12.4-slim-bookworm

# git : mesurer.sh extrait le tag avec `git archive` depuis un clone.
# safe.directory : le dépôt monté appartient à un autre utilisateur ; on l'autorise dans la configuration
# système de l'image (/etc/gitconfig), jamais dans le dépôt.
RUN apt-get update \
 && apt-get install -y --no-install-recommends git \
 && rm -rf /var/lib/apt/lists/* \
 && git config --system --add safe.directory '*'

# Outils d'analyse aux versions figées par A (radon 6.0.1, lizard 1.26.1, cohesion 1.2.0, pip-audit 2.10.1).
# Fichier copié tel quel, jamais modifié ici.
COPY requirements.txt /opt/analyse/requirements.txt
RUN python -m venv /opt/venv-analyse \
 && /opt/venv-analyse/bin/pip install --no-cache-dir -r /opt/analyse/requirements.txt \
 && /opt/venv-analyse/bin/pip freeze > /opt/analyse/outils-python.txt

COPY analyser.sh comparer_backend.py /opt/analyse/
RUN chmod +x /opt/analyse/analyser.sh

# PYTHONUTF8 : lecture des sources en UTF-8 (comme mesurer.sh).
ENV PYTHONUTF8=1

# Utilisateur non-root (UID 1000, celui du premier utilisateur d'un poste Linux) : le conteneur n'a pas
# besoin des droits root pour mesurer. /travail : dossier vide où analyser.sh clone le dépôt.
RUN useradd --create-home --uid 1000 analyse \
 && mkdir /travail && chown analyse:analyse /travail
USER analyse
WORKDIR /travail
ENTRYPOINT ["/opt/analyse/analyser.sh"]
CMD ["mesurer"]
