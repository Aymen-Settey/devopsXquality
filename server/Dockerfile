# Image de l'API OliveGuard (FastAPI), utilisée par compose.yaml.
#
# Première version, mono-stage. Par rapport à l'image naïve de mesure (infra/mesure-v0/Dockerfile.naif) :
#   - image python:3.12-slim au lieu de python:3.12 (pas d'outils de compilation) ;
#   - pip --no-cache-dir : pas de cache pip dans l'image (3,8 Go dans l'image naïve) ;
#   - PyTorch CPU (tiré par deepforest) : pas de bibliothèques NVIDIA ni de triton, inutiles sans GPU ;
#   - .dockerignore : ni secret, ni fichier inutile dans l'image.
# Le multi-stage et l'utilisateur non-root viendront ensuite (plan d'action Fiabilité) ;
# la taille avant/après sera mesurée à ce moment-là.
#
# Python 3.12 : v0 ne démarre pas en 3.11 (docs/mesures/v0/conteneurs/demarrage-manuel.md).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# PyTorch CPU d'abord : pip ne télécharge plus ensuite la version CUDA pour deepforest.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu

# Dépendances avant le code : cette couche reste en cache tant que requirements.txt ne change pas.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Bibliothèque système absente de l'image slim, nécessaire à rasterio (module drone) :
# sans elle, l'API s'arrête au démarrage (ImportError: libexpat.so.1).
RUN apt-get update \
 && apt-get install -y --no-install-recommends libexpat1 \
 && rm -rf /var/lib/apt/lists/*

COPY . .
RUN chmod +x docker-entrypoint.sh

EXPOSE 8000
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["python", "main.py"]
