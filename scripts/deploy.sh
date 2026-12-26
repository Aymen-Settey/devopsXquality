#!/usr/bin/env bash
# Déploiement d'OliveGuard en staging, avec smoke test et retour arrière automatique.
#
#   scripts/deploy.sh <tag>
#
# 1. démarre les images <tag> (infra/compose.staging.yaml), téléchargées si elles sont absentes ;
# 2. remplace les conteneurs, puis attend que tous les services soient « healthy » ;
# 3. smoke test : GET /health répond {"status":"ok"}, le frontend répond 200, le seed a réussi ;
# 4. succès : <tag> devient la dernière version saine ;
#    échec : retour à la dernière version saine, smoke test, puis code de sortie 1.
#
# Variables (facultatives) :
#   IMAGE_REGISTRY      préfixe des images, terminé par « / » (vide : images locales)
#   WAIT_TIMEOUT        délai d'attente de l'état « healthy », en secondes (défaut : 60 ; une
#                       version saine est « healthy » en 39 s, docs/mesures/v1/fiabilite/retour-arriere.md)
#   STAGING_STATE_DIR   dossier de la dernière version saine et de l'historique
#                       (défaut : ~/.oliveguard-staging)
#   API_URL, FRONTEND_URL  adresses du smoke test (défaut : http://localhost:8000 et :3000)
#
# Codes de sortie : 0 déployé et vérifié ; 1 déploiement en échec (retour arrière fait ou impossible) ;
# 2 mauvaise utilisation.
set -euo pipefail

RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$RACINE/infra/compose.staging.yaml"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-60}"
STATE_DIR="${STAGING_STATE_DIR:-$HOME/.oliveguard-staging}"
FICHIER_VERSION="$STATE_DIR/version-saine"
FICHIER_HISTORIQUE="$STATE_DIR/historique.tsv"
API_URL="${API_URL:-http://localhost:8000}"
FRONTEND_URL="${FRONTEND_URL:-http://localhost:3000}"

journal() {
  local message="$1"
  printf '[deploy %s] %s\n' "$(date '+%H:%M:%S')" "$message"
  return 0
}

erreur() {
  local message="$1"
  printf '[deploy %s] ERREUR : %s\n' "$(date '+%H:%M:%S')" "$message" >&2
  return 0
}

compose() {
  docker compose -f "$COMPOSE_FILE" "$@"
  return $?
}

# Démarre la version donnée et attend que tous les services soient « healthy ».
demarrer() {
  local tag="$1"
  export TAG="$tag"
  # pull_policy: missing (compose.staging.yaml) : une image absente de la machine est téléchargée.
  journal "démarrage de $tag (attente « healthy », au plus ${WAIT_TIMEOUT} s)"
  if ! compose up -d --wait --wait-timeout "$WAIT_TIMEOUT"; then
    erreur "les services de $tag ne sont pas tous « healthy »"
    return 1
  fi
  return 0
}

# Vérifie, après le démarrage, que l'application répond vraiment.
smoke_test() {
  local sante code_frontend conteneur_seed code_seed
  sante="$(curl -fsS --max-time 10 "$API_URL/health" || true)"
  if [[ "$sante" != *'"status":"ok"'* ]]; then
    erreur "smoke test : /health ne répond pas ok (réponse : ${sante:-aucune})"
    return 1
  fi
  code_frontend="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$FRONTEND_URL/" || true)"
  if [[ "$code_frontend" != "200" ]]; then
    erreur "smoke test : le frontend répond $code_frontend au lieu de 200"
    return 1
  fi
  conteneur_seed="$(compose ps -a -q seed)"
  code_seed="$(docker inspect -f '{{.State.ExitCode}}' "$conteneur_seed" 2>/dev/null || echo absent)"
  if [[ "$code_seed" != "0" ]]; then
    erreur "smoke test : le seed s'est terminé avec le code $code_seed"
    return 1
  fi
  journal "smoke test réussi : /health ok, frontend 200, seed 0"
  return 0
}

historique() {
  local tag="$1" resultat="$2" duree="$3"
  printf '%s\t%s\t%s\t%s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$tag" "$resultat" "$duree" >> "$FICHIER_HISTORIQUE"
  return 0
}

main() {
  if [[ $# -ne 1 || -z "$1" ]]; then
    erreur "usage : scripts/deploy.sh <tag>"
    return 2
  fi
  local tag="$1"
  local precedent="" debut fin debut_retour fin_retour
  mkdir -p "$STATE_DIR"
  if [[ -f "$FICHIER_VERSION" ]]; then
    precedent="$(cat "$FICHIER_VERSION")"
  fi
  journal "déploiement de $tag (dernière version saine : ${precedent:-aucune})"

  debut="$(date +%s)"
  if demarrer "$tag" && smoke_test; then
    fin="$(date +%s)"
    printf '%s\n' "$tag" > "$FICHIER_VERSION"
    historique "$tag" "succès" "$((fin - debut))"
    journal "$tag déployé et vérifié en $((fin - debut)) s"
    return 0
  fi

  fin="$(date +%s)"
  historique "$tag" "échec" "$((fin - debut))"
  erreur "déploiement de $tag en échec après $((fin - debut)) s"
  compose logs --tail 30 || true

  if [[ -z "$precedent" || "$precedent" == "$tag" ]]; then
    erreur "aucune version saine précédente : pas de retour arrière possible"
    return 1
  fi

  journal "retour arrière vers $precedent"
  debut_retour="$(date +%s)"
  if demarrer "$precedent" && smoke_test; then
    fin_retour="$(date +%s)"
    historique "$precedent" "retour arrière" "$((fin_retour - debut_retour))"
    journal "retour à l'état sain ($precedent) en $((fin_retour - debut_retour)) s ; $((fin_retour - debut)) s depuis le début du déploiement"
  else
    fin_retour="$(date +%s)"
    historique "$precedent" "retour arrière en échec" "$((fin_retour - debut_retour))"
    erreur "le retour arrière vers $precedent a aussi échoué"
  fi
  return 1
}

main "$@"
