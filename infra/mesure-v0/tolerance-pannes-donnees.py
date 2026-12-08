"""Données de test de la mesure de tolérance aux pannes (infra/mesure-v0/tolerance-pannes.sh).

À exécuter DANS l'image du backend (elle contient firebase_admin et config.py) :
  docker run --rm --env-file server/.env -v adminsdk.json:/app/adminsdk.json:ro \
    -v infra/mesure-v0:/mesure:ro IMAGE python /mesure/tolerance-pannes-donnees.py creer|supprimer

creer     : une parcelle fictive « mesure-l-parcelle » (userId « mesure-l »), petit contour près de Sfax.
supprimer : la parcelle, sa sous-collection vi_timeseries, et les documents userId « mesure-l »
            créés par les routes testées (analysis_history, alerts, operation_logs),
            ainsi que les images envoyées à Cloudinary dans le dossier olive_analysis par ces analyses.
"""

import sys

sys.path.insert(0, "/app")

from config import db  # noqa: E402  (initialise Firebase avec la clé montée)

USER_ID = "mesure-l"
GROVE_ID = "mesure-l-parcelle"
# Firestore refuse les tableaux imbriqués : contour stocké en objets {lng, lat},
# format accepté par utils.normalize_geometry de v0.
CONTOUR = [
    {"lng": 10.7600, "lat": 34.7400},
    {"lng": 10.7620, "lat": 34.7400},
    {"lng": 10.7620, "lat": 34.7415},
    {"lng": 10.7600, "lat": 34.7415},
    {"lng": 10.7600, "lat": 34.7400},
]


def creer():
    db.collection("groves").document(GROVE_ID).set({
        "userId": USER_ID,
        "name": "Parcelle de mesure (L)",
        "area": 2.0,
        "geometry": {"type": "Polygon", "coordinates": CONTOUR},
    })
    print(f"créé : groves/{GROVE_ID}")


def supprimer():
    import cloudinary.uploader

    grove = db.collection("groves").document(GROVE_ID)
    for doc in grove.collection("vi_timeseries").stream():
        doc.reference.delete()
    grove.delete()
    print(f"supprimé : groves/{GROVE_ID} (et vi_timeseries)")
    for nom in ("analysis_history", "alerts", "operation_logs"):
        n = 0
        for doc in db.collection(nom).where("userId", "==", USER_ID).stream():
            url = (doc.to_dict() or {}).get("imageUrl", "")
            if nom == "analysis_history" and "/olive_analysis/" in url:
                public_id = "olive_analysis/" + url.rsplit("/olive_analysis/", 1)[1].rsplit(".", 1)[0]
                print(f"  Cloudinary {public_id} :", cloudinary.uploader.destroy(public_id).get("result"))
            doc.reference.delete()
            n += 1
        print(f"supprimé : {n} document(s) {nom}")


if __name__ == "__main__":
    action = sys.argv[1] if len(sys.argv) > 1 else ""
    if action == "creer":
        creer()
    elif action == "supprimer":
        supprimer()
    else:
        sys.exit("Usage : tolerance-pannes-donnees.py creer|supprimer")
