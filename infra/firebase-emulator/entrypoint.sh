#!/bin/sh
# Démarre Firestore + Auth en local.
# Les données sont importées depuis le volume si un export existe, et réexportées à l'arrêt.
# L'export se fait dans un SOUS-dossier du volume : firebase-tools supprime puis recrée le
# dossier cible, ce qui échoue sur le point de montage lui-même (EBUSY: rmdir '/data').
set -e

PROJECT="${FIREBASE_PROJECT_ID:-demo-oliveguard}"
EXPORT_DIR=/data/export

IMPORT=""
if [ -f "$EXPORT_DIR/firebase-export-metadata.json" ]; then
  IMPORT="--import=$EXPORT_DIR"
fi

exec firebase emulators:start \
  --only auth,firestore \
  --project "$PROJECT" \
  $IMPORT \
  --export-on-exit="$EXPORT_DIR"
