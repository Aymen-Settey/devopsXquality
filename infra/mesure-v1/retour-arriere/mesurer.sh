#!/usr/bin/env bash
# Mesure du retour arrière de scripts/deploy.sh (docs/mesures/v1/fiabilite/retour-arriere.md).
#
#   infra/mesure-v1/retour-arriere/mesurer.sh <tag-sain> [répétitions]
#
# Les 3 images <tag-sain> (backend, frontend, émulateur) doivent exister sur la machine.
# Construit deux versions de test à partir du backend sain (casse, bloque), déploie <tag-sain>,
# puis alterne les deux versions de test ; deploy.sh doit revenir chaque fois à <tag-sain>.
# Résultat : historique.tsv dans un dossier d'état temporaire, affiché à la fin.
set -euo pipefail

main() {
  if [[ $# -lt 1 || $# -gt 2 ]]; then
    printf 'usage : %s <tag-sain> [répétitions]\n' "$0" >&2
    return 2
  fi
  local sain="$1" repetitions="${2:-3}" ici racine etat version i
  ici="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  racine="$(cd "$ici/../../.." && pwd)"
  etat="$(mktemp -d)"
  export STAGING_STATE_DIR="$etat"

  for version in casse bloque; do
    docker build -q --build-arg "VERSION_SAINE=oliveguard-backend:$sain" \
      -f "$ici/Dockerfile.$version" -t "oliveguard-backend:$sain-$version" "$ici" > /dev/null
    docker tag "oliveguard-frontend:$sain" "oliveguard-frontend:$sain-$version"
    docker tag "oliveguard-firebase-emulator:$sain" "oliveguard-firebase-emulator:$sain-$version"
  done

  "$racine/scripts/deploy.sh" "$sain"
  for ((i = 1; i <= repetitions; i++)); do
    for version in casse bloque; do
      "$racine/scripts/deploy.sh" "$sain-$version" || true
    done
  done

  printf '\nhistorique (%s) :\n' "$etat/historique.tsv"
  cat "$etat/historique.tsv"
  return 0
}

main "$@"
