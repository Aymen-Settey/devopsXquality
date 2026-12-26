# Image de l'API OliveGuard (FastAPI), utilisée par compose.yaml.
#
# Dockerfile multi-stage (énoncé § 4.4, plan d'action Fiabilité « Image backend trop lourde ») :
#   - étape « build » : installe les dépendances dans un environnement virtuel (/opt/venv) ;
#   - étape d'exécution : python:3.12-slim, qui ne reçoit que /opt/venv et les fichiers de l'API.
#     pip n'y est pas : aucun paquet ne peut être installé dans le conteneur qui tourne.
# Par rapport à l'image naïve de mesure (infra/mesure-v0/Dockerfile.naif) :
#   - image python:3.12-slim au lieu de python:3.12 (pas d'outils de compilation) ;
#   - pip --no-cache-dir : pas de cache pip dans l'image (3,8 Go dans l'image naïve) ;
#   - PyTorch CPU (tiré par deepforest) : pas de bibliothèques NVIDIA ni de triton, inutiles sans GPU ;
#   - dépendances figées avec leurs empreintes (requirements.lock), paquets binaires seulement ;
#   - utilisateur non root ; seuls les fichiers de l'API sont copiés.
#
# Python 3.12 : v0 ne démarre pas en 3.11 (docs/mesures/v0/conteneurs/demarrage-manuel.md).
# Les deux étapes partent de la même image : les chemins de Python dans /opt/venv restent valables.

# ---- Étape 1 : installation des dépendances ----
FROM python:3.12-slim AS build

ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH

# requirements.lock est produit depuis requirements.txt (voir son en-tête) : chaque paquet a une
# version exacte et son empreinte SHA-256 (--require-hashes) ; --only-binary : aucun script
# d'installation n'est exécuté. PyTorch vient de l'index CPU indiqué dans le fichier.
# Seule exception : antlr4-python3-runtime 4.9.3 (imposé par omegaconf, dépendance de deepforest)
# n'est publié qu'en sources ; son empreinte est vérifiée comme les autres, et il n'est construit
# que dans cette étape.
COPY requirements.lock .
RUN pip install --no-cache-dir --only-binary :all: --no-binary antlr4-python3-runtime \
    --require-hashes -r requirements.lock \
 && pip uninstall --yes pip

# ---- Étape 2 : exécution ----
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH=/opt/venv/bin:$PATH

# Bibliothèque système absente de l'image slim, nécessaire à rasterio (module drone) :
# sans elle, l'API s'arrête au démarrage (ImportError: libexpat.so.1).
# pip de l'image de base est retiré : l'API n'en a pas besoin pour tourner.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libexpat1 \
 && rm -rf /var/lib/apt/lists/* \
 && python -m pip uninstall --yes pip

# Utilisateur non root qui exécute l'API.
RUN useradd --create-home --uid 10001 oliveguard

# Dépendances installées à l'étape 1 ; elles appartiennent à root (lecture seule pour l'API).
COPY --from=build /opt/venv /opt/venv

WORKDIR /app

# Seulement les fichiers de l'API, nommés un par un : aucun fichier local (.env, clés) ne peut
# entrer dans l'image par erreur. Le code appartient à root : l'utilisateur de l'API ne peut
# que le lire.
COPY main.py config.py logging_config.py auth.py utils.py anomaly.py satellite.py seed.py docker-entrypoint.sh ./
COPY ml ./ml
COPY models ./models
COPY routers ./routers
COPY services ./services

# Seul dossier où l'API écrit : les fichiers envoyés du module drone (volume dans compose.yaml).
RUN mkdir -p /app/uploads && chown oliveguard:oliveguard /app/uploads

USER oliveguard

EXPOSE 8000
ENTRYPOINT ["sh", "./docker-entrypoint.sh"]
CMD ["python", "main.py"]
