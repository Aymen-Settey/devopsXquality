# Frontend OliveGuard (React + Vite) pour compose.yaml.
#
# Dockerfile multi-stage (énoncé § 4.4, plan d'action Fiabilité) :
#   - étape « build » : Node installe les dépendances et compile l'application (vite build) ;
#   - étape d'exécution : nginx, sans Node ni node_modules, sert seulement les fichiers compilés.
#
# Mode emulator : .env.emulator fait utiliser au navigateur la Firebase Emulator Suite
# (localhost:9099 et localhost:8080) au lieu du projet cloud. La configuration web Firebase de
# démonstration vient de .env.emulator et de compose.yaml (build.args) : Vite l'écrit dans les
# fichiers au build.
#
# Contexte de build : la racine du dépôt.

# ---- Étape 1 : compilation ----
FROM node:20-bookworm-slim AS build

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

# Configuration web Firebase de démonstration (aucune valeur réelle). La clé d'API de démonstration
# est dans .env.emulator et non dans un ARG : un ARG reste lisible dans l'historique de l'image.
ARG VITE_FIREBASE_AUTH_DOMAIN=demo-oliveguard.firebaseapp.com
ARG VITE_FIREBASE_PROJECT_ID=demo-oliveguard
ARG VITE_FIREBASE_STORAGE_BUCKET=demo-oliveguard.appspot.com
ARG VITE_FIREBASE_MESSAGING_SENDER_ID=0
ARG VITE_FIREBASE_APP_ID=demo-app-id

# Vite installé par npm ci (pas npx, qui pourrait télécharger un autre paquet).
RUN ./node_modules/.bin/vite build --mode emulator

# ---- Étape 2 : exécution ----
# nginx-unprivileged : tourne sous l'utilisateur nginx (uid 101), non root. Version figée.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine

COPY infra/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 3000
