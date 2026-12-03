# Firebase Emulator Suite (Firestore + Auth) — base de données locale d'OliveGuard.
# Remplace Firestore/Firebase Auth (services cloud) pour la CI, la démo et le poste vierge.
# Référence : https://firebase.google.com/docs/emulator-suite/install_and_configure
FROM node:20-bookworm-slim

# Les émulateurs Firestore/Auth tournent sur la JVM (Java 11+ requis par firebase-tools 13)
RUN apt-get update \
 && apt-get install -y --no-install-recommends openjdk-17-jre-headless \
 && rm -rf /var/lib/apt/lists/*

# Version figée pour un build reproductible (dernière 13.x, compatible Java 17)
RUN npm install -g firebase-tools@13.35.1

WORKDIR /app
COPY firebase.json entrypoint.sh ./
RUN chmod +x entrypoint.sh

# 4000 UI · 4400 hub · 4500 logs · 8080 Firestore · 9099 Auth
EXPOSE 4000 4400 4500 8080 9099
ENTRYPOINT ["./entrypoint.sh"]
