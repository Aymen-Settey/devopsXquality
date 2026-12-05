#!/usr/bin/env bash
# Point d'entrée du conteneur d'analyse (K).
# Lance scripts/mesurer.sh SANS LE MODIFIER, puis scripts/metriques_oo.py, puis la comparaison avec v0.
#
#   analyser.sh mesurer   (défaut) mesures du tag $TAG dans /resultats/$TAG, puis comparaison si TAG=v0-baseline
#   analyser.sh comparer  comparaison seule, sur des résultats déjà produits
#
# Variables : TAG (défaut v0-baseline) · ETAPES (défaut backend)
#             REFERENCE (défaut /depot/docs/mesures/v0/backend) · METRIQUES_OO (chemin du script, pour un test)
set -euo pipefail

MODE="${1:-mesurer}"
TAG="${TAG:-v0-baseline}"
ETAPES="${ETAPES:-backend}"
DEPOT=/depot                          # dépôt de l'hôte, monté en lecture seule
TRAVAIL=/travail                      # clone de travail : mesurer.sh y trouve sa RACINE
SORTIE="/resultats/$TAG"
REFERENCE="${REFERENCE:-$DEPOT/docs/mesures/v0/backend}"
METRIQUES_OO="${METRIQUES_OO:-$TRAVAIL/scripts/metriques_oo.py}"
PYTHON_OUTILS=/opt/venv-analyse/bin/python

titre()  { printf '\n=== %s ===\n' "$*"; }
erreur() { echo "ERREUR : $*" >&2; exit 1; }

# Étape 1 du conteneur : seule l'étape backend est disponible (pas de Node, de Chrome ni de CLI Docker dans l'image).
verifier_etapes() {
  for e in $ETAPES; do
    [[ "$e" = backend ]] || erreur "étape « $e » pas encore disponible dans ce conteneur (disponible : backend)."
  done
}

# Ne jamais écrire dans un dossier de mesures archivé (docs/mesures/v0 contient un README.md ; nos sorties jamais).
proteger_sortie() {
  for d in /resultats "$SORTIE"; do
    [[ ! -f "$d/README.md" ]] || erreur "$d ressemble à un dossier de mesures archivé (README.md présent) : choisir un autre SORTIE."
  done
  # Le conteneur tourne en utilisateur non-root : un dossier créé par une ancienne image (root) n'est pas modifiable
  [[ ! -e "$SORTIE" || -w "$SORTIE" ]] \
    || erreur "$SORTIE n'est pas modifiable (créé par une ancienne version de l'image, en root ?) : le supprimer sur l'hôte ou choisir un autre SORTIE."
}

preparer_clone() {
  [[ -d "$DEPOT/.git" ]] || erreur "$DEPOT n'est pas un dépôt Git : lancer compose depuis la racine du clone."
  titre "Clone de travail de $DEPOT (aucune écriture dans le dépôt de l'hôte)"
  # --shared : réutilise les objets du dépôt monté au lieu de les copier (rapide, lecture seule)
  git clone --quiet --shared "$DEPOT" "$TRAVAIL"
  # mesurer.sh cherche ses outils dans $RACINE/.venv-analyse/bin : on y place un lien vers ceux de l'image
  ln -sfn /opt/venv-analyse "$TRAVAIL/.venv-analyse"
  git -C "$TRAVAIL" rev-parse --verify --quiet "$TAG^{commit}" >/dev/null \
    || erreur "tag « $TAG » introuvable (git fetch --tags sur l'hôte ?)."
  echo "Branche du clone : $(git -C "$TRAVAIL" rev-parse --abbrev-ref HEAD) · tag mesuré : $TAG ($(git -C "$TRAVAIL" rev-parse --short "$TAG^{commit}"))"
}

lancer_mesurer() {
  titre "scripts/mesurer.sh (non modifié) : $TAG → $SORTIE (étapes : $ETAPES)"
  ( cd "$TRAVAIL" && bash scripts/mesurer.sh "$TAG" "$SORTIE" $ETAPES )
  {
    echo "- Exécuté dans le conteneur d'analyse (infra/analyse/Dockerfile) ; Node absent de l'image à l'étape 1 (ligne Node vide)"
    echo "- Dépendances Python des outils : outils-python.txt"
  } >> "$SORTIE/contexte.md"
  cp /opt/analyse/outils-python.txt "$SORTIE/outils-python.txt"
}

# Même méthode qu'en v0 : extraction du tag par git archive, commande lancée depuis la racine extraite.
mesurer_oo() {
  if [[ ! -f "$METRIQUES_OO" ]]; then
    echo "AVERTISSEMENT : $METRIQUES_OO absent de la branche clonée (PR « métriques OO » pas encore fusionnée ?) : étape sautée."
    return 0
  fi
  titre "Métriques orientées objet : scripts/metriques_oo.py sur $TAG"
  local src court
  src="$(mktemp -d)/oliveguard-$TAG"
  mkdir -p "$src/scripts" "$SORTIE/backend"
  git -C "$TRAVAIL" archive "$TAG" | tar -x -C "$src"
  cp "$METRIQUES_OO" "$src/scripts/metriques_oo.py"
  court="$(git -C "$TRAVAIL" rev-parse --short "$TAG^{commit}")"
  ( cd "$src" && "$PYTHON_OUTILS" -I scripts/metriques_oo.py server --etiquette "$TAG ($court)" \
      --csv "$SORTIE/backend/oo-metriques.csv" --txt "$SORTIE/backend/oo-metriques.txt" > /dev/null )
  rm -rf "$src"
  echo "→ $SORTIE/backend/oo-metriques.csv, oo-metriques.txt"
}

comparer() {
  if [[ "$TAG" != v0-baseline ]]; then
    echo "Comparaison prévue avec les mesures archivées de v0 uniquement (TAG=$TAG) : sautée."
    return 0
  fi
  titre "Comparaison des rapports backend avec $REFERENCE"
  "$PYTHON_OUTILS" -I /opt/analyse/comparer_backend.py "$REFERENCE" "$SORTIE/backend"
}

case "$MODE" in
  mesurer)
    verifier_etapes
    proteger_sortie
    preparer_clone
    lancer_mesurer
    mesurer_oo
    comparer
    ;;
  comparer)
    comparer
    ;;
  *)
    erreur "mode inconnu « $MODE » (mesurer ou comparer)."
    ;;
esac
