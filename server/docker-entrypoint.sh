#!/bin/sh
# Démarrage de l'API en conteneur.
#
# server/config.py charge une clé de compte de service (credentials.Certificate) même quand
# l'API utilise la Firebase Emulator Suite. Pour démarrer sur un poste sans identifiants cloud,
# on génère ici une clé JETABLE : une paire RSA créée à chaque démarrage, sans lien avec aucun
# projet Firebase réel, écrite dans /tmp (jamais dans l'image ni dans Git).
# Elle n'est utilisée qu'avec l'émulateur, qui ne vérifie pas les identifiants.
set -e

if [ -n "$FIREBASE_SERVICE_ACCOUNT_PATH" ] && [ -f "$FIREBASE_SERVICE_ACCOUNT_PATH" ]; then
  : # clé fournie (montée dans le conteneur) : on l'utilise telle quelle
elif [ -n "$FIRESTORE_EMULATOR_HOST" ]; then
  export FIREBASE_SERVICE_ACCOUNT_PATH=/tmp/cle-emulateur.json
  python - <<'EOF'
import json
import os

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

projet = os.environ.get("FIREBASE_PROJECT_ID", "demo-oliveguard")
cle = rsa.generate_private_key(public_exponent=65537, key_size=2048)
pem = cle.private_bytes(
    serialization.Encoding.PEM,
    serialization.PrivateFormat.PKCS8,
    serialization.NoEncryption(),
).decode()
compte = {
    "type": "service_account",
    "project_id": projet,
    "private_key_id": "cle-jetable-emulateur",
    "private_key": pem,
    "client_email": f"emulateur@{projet}.iam.gserviceaccount.com",
    "client_id": "0",
    "token_uri": "https://oauth2.googleapis.com/token",
}
chemin = os.environ["FIREBASE_SERVICE_ACCOUNT_PATH"]
with open(chemin, "w", encoding="utf-8") as f:
    json.dump(compte, f)
os.chmod(chemin, 0o600)
print(f"Clé jetable pour l'émulateur générée (projet {projet}).")
EOF
else
  echo "Erreur : aucune clé de compte de service (FIREBASE_SERVICE_ACCOUNT_PATH) et pas d'émulateur (FIRESTORE_EMULATOR_HOST)." >&2
  exit 1
fi

exec "$@"
