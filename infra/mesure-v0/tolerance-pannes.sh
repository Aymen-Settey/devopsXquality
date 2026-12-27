#!/usr/bin/env bash
# Mesure de la tolérance aux pannes des 5 services externes de l'API (contrat qualité, §1).
#
# Principe : l'API est lancée dans un conteneur ; pour couper UN service, ses noms d'hôte
# sont redirigés vers 127.0.0.1 (--add-host), où rien n'écoute : la connexion est refusée,
# comme lors d'une panne franche. Les 4 autres services restent joignables.
# Une exécution de référence (aucune coupure) appelle toutes les routes.
#
# Critère (fixé avant la mesure) : un service est « toléré » si toutes ses routes testées
# répondent sans code 500 et si l'API reste vivante. 200 en mode dégradé ou 503 = toléré.
#
# Usage :
#   infra/mesure-v0/tolerance-pannes.sh IMAGE ENV_FILE CLE_FIREBASE DOSSIER_SORTIE
#   ex. : oliveguard-backend:naif-v0 ~/oliveguard-v0/server/.env ~/oliveguard-v0/server/adminsdk.json /tmp/tp
# Options (variables) : CAS="firebase gemini" pour ne lancer que ces cas ; MAX_TIME=300 (s, défaut 90).
#   FIREBASE_WEB_API_KEY=<clé d'API web du projet> : API v1, qui exige une connexion (PA-33). Avant
#   chaque cas, un jeton de l'utilisateur « mesure-l » est créé (tolerance-pannes-donnees.py jeton) et
#   envoyé à chaque appel (en-tête Authorization). Sans cette variable : aucun jeton, comme pour v0.
#
# Prérequis : une parcelle de test « mesure-l-parcelle » (userId « mesure-l ») avec un
# contour, dans le Firestore du projet de la clé (voir docs/mesures/v0/fiabilite/tolerance-pannes.md).
# Les secrets ne sont ni copiés dans l'image ni écrits dans la sortie : toute valeur du
# fichier .env est masquée (***) dans les réponses enregistrées.

set -uo pipefail
export MSYS_NO_PATHCONV=1

if [[ $# -ne 4 ]]; then
  echo "Usage : $0 IMAGE ENV_FILE CLE_FIREBASE DOSSIER_SORTIE" >&2
  exit 2
fi
IMAGE="$1"; ENV_FILE="$2"; CLE="$3"; OUT="$4"
PORT="${PORT:-8000}"
NOM="tolerance-pannes"
USER_ID="mesure-l"
GROVE_ID="mesure-l-parcelle"
LAT=34.74; LON=10.76
MAX_TIME="${MAX_TIME:-90}"
CAS_A_LANCER="${CAS:-reference firebase cloudinary sentinel openweather gemini}"

mkdir -p "$OUT/brut"
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# En-tête d'authentification : dans un fichier temporaire lisible par l'utilisateur seul,
# jamais dans la ligne de commande ni dans la sortie.
ENTETE="$(mktemp)"
# Git Bash (Windows) : /tmp/... n'existe pas pour curl et python, programmes Windows natifs ;
# cygpath -m donne le même fichier en C:/..., compris aussi par bash.
if command -v cygpath >/dev/null 2>&1; then
  ENTETE="$(cygpath -m "$ENTETE")"
fi
chmod 600 "$ENTETE"
trap 'rm -f "$ENTETE"' EXIT
AUTH_CURL=()
if [[ -n "${FIREBASE_WEB_API_KEY:-}" ]]; then
  AUTH_CURL=(-H "@$ENTETE")
  echo "Authentification : jeton de l'utilisateur $USER_ID, renouvelé avant chaque cas"
else
  echo "Authentification : aucune (FIREBASE_WEB_API_KEY absent)"
fi

# Crée un jeton neuf (il expire après 1 h) ; l'API n'est pas encore lancée, aucun hôte n'est coupé.
obtenir_jeton() {
  [[ -n "${FIREBASE_WEB_API_KEY:-}" ]] || return 0
  local jeton
  if ! jeton=$(docker run --rm --env-file "$ENV_FILE" -e FIREBASE_WEB_API_KEY \
      -v "$CLE:/app/adminsdk.json:ro" -v "$ICI:/mesure:ro" "$IMAGE" \
      python /mesure/tolerance-pannes-donnees.py jeton | tail -n 1) || [[ -z "$jeton" ]]; then
    echo "Impossible d'obtenir un jeton pour $USER_ID" >&2
    exit 1
  fi
  # Dernière ligne seulement : le démarrage de l'image peut écrire un message avant le jeton.
  printf 'Authorization: Bearer %s\n' "$jeton" > "$ENTETE"
}
RESULTATS="$OUT/resultats.tsv"
printf "cas\tservice_coupe\troute\tcode\tduree_s\tapi_vivante\textrait_reponse\n" > "$RESULTATS"

# Image de test : un carré vert 224×224 généré dans le conteneur (aucune vraie photo).
docker run --rm --entrypoint python -v "$OUT:/out" "$IMAGE" -c \
  "from PIL import Image; Image.new('RGB',(224,224),(60,120,40)).save('/out/image-test.jpg')" \
  || { echo "Impossible de générer l'image de test" >&2; exit 1; }

# Masque toutes les valeurs du .env (≥ 6 caractères) dans un texte lu sur l'entrée standard.
# masquer        -> extrait d'une ligne, 300 caractères au plus (pour le tableau)
# masquer complet -> texte entier, lignes conservées (pour les journaux)
masquer() {
  python -c '
import sys
vals = []
for ligne in open(sys.argv[1], encoding="utf-8"):
    ligne = ligne.strip()
    if ligne and not ligne.startswith("#") and "=" in ligne:
        v = ligne.split("=", 1)[1].strip().strip("\"'"'"'")
        if len(v) >= 6:
            vals.append(v)
for ligne in open(sys.argv[3], encoding="utf-8"):
    if ligne.startswith("Authorization: Bearer "):
        vals.append(ligne.split(" ", 2)[2].strip())
t = sys.stdin.read()
for v in sorted(vals, key=len, reverse=True):
    t = t.replace(v, "***")
print(t if sys.argv[2] == "complet" else " ".join(t.split())[:300].rstrip())
' "$ENV_FILE" "${1:-extrait}" "$ENTETE"
}

# Appelle une route et enregistre : code HTTP, durée, extrait masqué de la réponse.
appeler() {
  local cas="$1" service="$2" libelle="$3"; shift 3
  local corps="$OUT/brut/${cas}-$(echo "$libelle" | tr -c 'a-zA-Z0-9' '_').txt"
  local mesure
  : > "$corps"   # curl ne crée pas le fichier si aucune réponse n'arrive
  mesure=$(curl -s -o "$corps" -w '%{http_code} %{time_total}' --max-time "$MAX_TIME" "${AUTH_CURL[@]}" "$@")
  local code="${mesure%% *}" duree="${mesure##* }"
  local vivante="non"
  [[ "$(docker inspect -f '{{.State.Running}}' "$NOM" 2>/dev/null)" == "true" ]] && vivante="oui"
  local extrait
  extrait=$(masquer < "$corps")
  [[ -n "$extrait" ]] || extrait="(aucune réponse)"
  # Le corps brut peut contenir des secrets : il est remplacé par sa version masquée.
  printf '%s\n' "$extrait" > "$corps"
  printf "%s\t%s\t%s\t%s\t%s\t%s\t%s\n" "$cas" "$service" "$libelle" "$code" "$duree" "$vivante" "$extrait" >> "$RESULTATS"
  printf "  %-34s -> %s en %ss (API vivante : %s)\n" "$libelle" "$code" "$duree" "$vivante"
}

# Routes de chaque service (fixées avant la mesure).
routes_firebase()    { appeler "$1" "$2" "GET /treatment-plans" "http://localhost:$PORT/treatment-plans?userId=$USER_ID"; }
routes_cloudinary()  { appeler "$1" "$2" "POST /analyze" -X POST -F "file=@$OUT/image-test.jpg" -F "userId=$USER_ID" "http://localhost:$PORT/analyze"; }
routes_sentinel()    { appeler "$1" "$2" "GET /groves/{id}/ndvi-timeseries" "http://localhost:$PORT/groves/$GROVE_ID/ndvi-timeseries?start_date=2026-11-01&end_date=2026-11-30"; }
routes_openweather() { appeler "$1" "$2" "GET /weather" "http://localhost:$PORT/weather?lat=$LAT&lon=$LON"; }
routes_gemini() {
  appeler "$1" "$2" "POST /smart-recommendation" -X POST -F "diseaseName=Peacock Spot" -F "confidence=0.9" -F "severity=Medium" -F "lat=$LAT" -F "lon=$LON" "http://localhost:$PORT/smart-recommendation"
  appeler "$1" "$2" "POST /treatment-plans/ai-generate" -X POST -F "userId=$USER_ID" -F "groveId=$GROVE_ID" -F "diseaseName=Peacock Spot" -F "confidence=0.9" -F "severity=Medium" "http://localhost:$PORT/treatment-plans/ai-generate"
}

# Lance l'API avec les hôtes donnés coupés, attend /docs, exécute les routes, arrête l'API.
cas() {
  local cas="$1" service="$2" routes="$3"; shift 3
  local hotes=()
  for h in "$@"; do hotes+=(--add-host "$h:127.0.0.1"); done
  echo "== $cas (coupé : ${*:-aucun})"
  docker rm -f "$NOM" >/dev/null 2>&1
  obtenir_jeton
  local t0; t0=$(date +%s)
  docker run -d --name "$NOM" -p "$PORT:8000" "${hotes[@]}" \
    --env-file "$ENV_FILE" -v "$CLE:/app/adminsdk.json:ro" "$IMAGE" >/dev/null
  local pret="non"
  for _ in $(seq 1 60); do
    if [[ "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/docs")" == "200" ]]; then pret="oui"; break; fi
    [[ "$(docker inspect -f '{{.State.Running}}' "$NOM" 2>/dev/null)" == "true" ]] || break
    sleep 2
  done
  echo "  démarrage : $pret en $(( $(date +%s) - t0 )) s"
  if [[ "$pret" != "oui" ]]; then
    printf "%s\t%s\t%s\t%s\t%s\t%s\t%s\n" "$cas" "$service" "démarrage" "-" "-" "non" "API non démarrée" >> "$RESULTATS"
  else
    for r in $routes; do "routes_$r" "$cas" "$service"; done
  fi
  docker logs "$NOM" 2>&1 | masquer complet > "$OUT/brut/${cas}-journal.txt"
  docker rm -f "$NOM" >/dev/null 2>&1
}

TOUTES="firebase cloudinary sentinel openweather gemini"
for c in $CAS_A_LANCER; do
  case "$c" in
    reference)   cas reference   "aucun"        "$TOUTES" ;;
    firebase)    cas firebase    "Firebase"     "firebase"    firestore.googleapis.com oauth2.googleapis.com ;;
    cloudinary)  cas cloudinary  "Cloudinary"   "cloudinary"  api.cloudinary.com ;;
    sentinel)    cas sentinel    "Sentinel Hub" "sentinel"    sh.dataspace.copernicus.eu identity.dataspace.copernicus.eu ;;
    openweather) cas openweather "OpenWeather"  "openweather" api.openweathermap.org ;;
    gemini)      cas gemini      "Gemini"       "gemini"      generativelanguage.googleapis.com ;;
    *) echo "Cas inconnu : $c" >&2 ;;
  esac
done

echo
echo "Résultats : $RESULTATS"
