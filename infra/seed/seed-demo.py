"""Données de démonstration dans la Firebase Emulator Suite (service « seed » de compose.yaml).

1. Crée le compte de démonstration attendu par server/seed.py, s'il n'existe pas.
2. Lance server/seed.py, sans le modifier, si ce compte n'a encore aucune parcelle.

Le script ne fait rien hors de l'émulateur : il s'arrête si FIRESTORE_EMULATOR_HOST ou
FIREBASE_AUTH_EMULATOR_HOST manque, pour ne jamais écrire dans un projet Firebase réel.
Relancé sur des données déjà présentes (volume emulator-data), il ne les duplique pas.
"""

import os
import runpy
import sys

import firebase_admin
from firebase_admin import auth, credentials, firestore

# Adresse attendue par server/seed.py (codée en dur dans le script v0).
EMAIL = "aymen@gmail.tn"
# Mot de passe du compte de démonstration : il n'existe que dans l'émulateur local.
MOT_DE_PASSE = "oliveguard-demo"
SEED_V0 = "/app/seed.py"

for variable in ("FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST"):
    if not os.environ.get(variable):
        sys.exit(f"Arrêt : {variable} n'est pas défini ; le seed ne s'exécute que sur l'émulateur.")

firebase_admin.initialize_app(credentials.Certificate(os.environ["FIREBASE_SERVICE_ACCOUNT_PATH"]))

try:
    utilisateur = auth.get_user_by_email(EMAIL)
    print(f"Compte de démonstration déjà présent : {EMAIL}")
except auth.UserNotFoundError:
    utilisateur = auth.create_user(email=EMAIL, password=MOT_DE_PASSE, display_name="Démo OliveGuard")
    print(f"Compte de démonstration créé : {EMAIL}")

parcelles = firestore.client().collection("groves").where("userId", "==", utilisateur.uid).limit(1).get()
if parcelles:
    print("Données de démonstration déjà présentes : rien à faire.")
    sys.exit(0)

# server/seed.py n'initialise pas Firebase si une application existe déjà (firebase_admin._apps).
runpy.run_path(SEED_V0, run_name="__main__")
