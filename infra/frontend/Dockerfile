# Frontend OliveGuard (React + Vite) pour compose.yaml : serveur Vite en mode « emulator ».
#
# Le mode emulator charge .env.emulator : le navigateur utilise la Firebase Emulator Suite
# (localhost:9099 et localhost:8080) au lieu du projet cloud. La configuration web Firebase de
# démonstration est passée par compose.yaml. Aucun .env n'est copié (voir .dockerignore).
#
# Contexte de build : la racine du dépôt.
FROM node:20-bookworm-slim

WORKDIR /app

# Dépendances avant le code : cette couche reste en cache tant que package-lock.json ne change pas.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

EXPOSE 3000
CMD ["npx", "vite", "--mode", "emulator", "--host", "0.0.0.0", "--port", "3000", "--strictPort"]
