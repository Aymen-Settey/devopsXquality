# Frontend OliveGuard (React + Vite) pour compose.yaml : serveur Vite en mode « emulator ».
#
# Le mode emulator charge .env.emulator : le navigateur utilise la Firebase Emulator Suite
# (localhost:9099 et localhost:8080) au lieu du projet cloud. La configuration web Firebase de
# démonstration est passée par compose.yaml.
#
# Contexte de build : la racine du dépôt.
FROM node:20-bookworm-slim

WORKDIR /app
RUN chown node:node /app

# Utilisateur non root, fourni par l'image node.
USER node

# Dépendances avant le code : cette couche reste en cache tant que package-lock.json ne change pas.
# Versions figées par package-lock.json (npm ci). --ignore-scripts : aucun script d'installation
# des paquets n'est exécuté.
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

# Seulement les fichiers du frontend, nommés un par un : aucun fichier local (.env, clés) ne peut
# entrer dans l'image par erreur.
COPY --chown=node:node index.html index.tsx App.tsx types.ts firebaseConfig.ts vite.config.ts tsconfig.json .env.emulator ./
COPY --chown=node:node components ./components
COPY --chown=node:node pages ./pages
COPY --chown=node:node services ./services
COPY --chown=node:node utils ./utils

EXPOSE 3000
# Vite installé par npm ci (pas npx, qui pourrait télécharger un autre paquet).
CMD ["./node_modules/.bin/vite", "--mode", "emulator", "--host", "0.0.0.0", "--port", "3000", "--strictPort"]
