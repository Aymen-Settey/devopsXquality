# Firebase Emulator Suite (Firestore + Auth) — base de données locale d'OliveGuard.
# Remplace Firestore/Firebase Auth (services cloud) pour la CI, la démo et le poste vierge.
# Référence : https://firebase.google.com/docs/emulator-suite/install_and_configure
FROM node:20-bookworm-slim

# Les émulateurs Firestore/Auth tournent sur la JVM (Java 11+ requis par firebase-tools 13)
RUN apt-get update \
 && apt-get install -y --no-install-recommends openjdk-17-jre-headless \
 && rm -rf /var/lib/apt/lists/*

# Version figée pour un build reproductible (dernière 13.x, compatible Java 17)
# --ignore-scripts : aucun script d'installation des dépendances n'est exécuté.
RUN npm install -g --ignore-scripts firebase-tools@13.35.1

# /app : journaux des émulateurs. /data : volume des données, qui hérite de ce propriétaire à sa création.
WORKDIR /app
RUN mkdir -p /data && chown node:node /app /data
COPY --chmod=755 entrypoint.sh ./
COPY firebase.json ./

# Utilisateur non root de l'image node (uid 1000).
USER node

# Émulateurs Firestore et UI téléchargés au build, pas au démarrage : sinon chaque nouveau
# conteneur les retélécharge, et l'émulateur ne démarre pas sans accès à storage.googleapis.com
# (constaté le 23/12 : « Failed to make request to …/cloud-firestore-emulator-v1.19.8.jar »).
# L'émulateur Auth est intégré à firebase-tools : rien à télécharger.
# setup:emulators se termine sans erreur même si le téléchargement échoue (constaté le 26/12) : « ls » fait
# alors échouer le build, au lieu de livrer une image qui télécharge l'émulateur à chaque démarrage.
RUN firebase setup:emulators:firestore \
 && ls "$HOME"/.cache/firebase/emulators/cloud-firestore-emulator-*.jar \
 && firebase setup:emulators:ui \
 && ls "$HOME"/.cache/firebase/emulators/ui-*.zip

# 4000 UI · 4400 hub · 4500 logs · 8080 Firestore · 9099 Auth
EXPOSE 4000 4400 4500 8080 9099
ENTRYPOINT ["./entrypoint.sh"]
