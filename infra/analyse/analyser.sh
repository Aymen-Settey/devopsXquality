#!/usr/bin/env bash
# Point d'entrée du conteneur d'analyse (K).
# Lance scripts/mesurer.sh SANS LE MODIFIER, puis scripts/metriques_oo.py, puis la comparaison avec v0.
#
#   analyser.sh mesurer   (défaut) mesures du tag $TAG dans /resultats/$TAG, puis comparaison si TAG=v0-baseline
#   analyser.sh comparer  comparaison seule, sur des résultats déjà produits
#
# Variables : TAG (défaut v0-baseline) · ETAPES (défaut backend frontend securite)
#             REFERENCE (défaut /depot/docs/mesures/v0/backend) · METRIQUES_OO (chemin du script, pour un test)
#             PARTAGE (fixé par l'image) : dossier partagé avec les conteneurs frères
set -euo pipefail

MODE="${1:-mesurer}"
TAG="${TAG:-v0-baseline}"
ETAPES="${ETAPES:-backend frontend securite}"
DEPOT=/depot                          # dépôt de l'hôte, monté en lecture seule
TRAVAIL=/travail                      # clone de travail : mesurer.sh y trouve sa RACINE
SORTIE="/resultats/$TAG"
REFERENCE="${REFERENCE:-$DEPOT/docs/mesures/v0/backend}"
METRIQUES_OO="${METRIQUES_OO:-$TRAVAIL/scripts/metriques_oo.py}"
PYTHON_OUTILS=/opt/venv-analyse/bin/python
VOLUME_PARTAGE=oliveguard-analyse-partage
export TAG

titre()  { printf '\n=== %s ===\n' "$*"; }
erreur() { echo "ERREUR : $*" >&2; exit 1; }

# Étapes disponibles dans ce conteneur. gitleaks et sonar ne sont pas encore prises en charge.
verifier_etapes() {
  for e in $ETAPES; do
    case "$e" in
      backend|frontend|lizard-ts|securite) ;;
      *) erreur "étape « $e » pas disponible dans ce conteneur (disponibles : backend frontend lizard-ts securite)." ;;
    esac
  done
}

contient_etape() { [[ " $ETAPES " == *" $1 "* ]]; }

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

# Blocage B5 : mesurer.sh lance Trivy par « docker run -v <dossier créé par mktemp>:/src ». Ce chemin est lu
# par le démon Docker de l'hôte, pas par ce conteneur. Les fichiers temporaires vont donc dans un volume
# monté au chemin même où le démon le range ($PARTAGE). Chaque exécution a son sous-dossier, supprimé à la fin.
preparer_partage() {
  [[ -d "$PARTAGE" && -w "$PARTAGE" ]] \
    || erreur "dossier partagé $PARTAGE absent ou non modifiable (lancer avec compose.analyse.yaml)."
  EXECUTION="$(mktemp -d -p "$PARTAGE" execution-XXXXXX)"
  trap 'rm -rf "$EXECUTION"' EXIT
  export TMPDIR="$EXECUTION"
}

# Contrôle préalable, avant toute étape qui lance un conteneur frère : sans lui, Trivy pourrait analyser
# un dossier vide et annoncer « 0 vulnérabilité » sans erreur (mesurer.sh termine Trivy par « || true »).
controle_prealable_docker() {
  titre "Contrôle préalable : socket Docker et dossier partagé"
  docker version --format 'Démon Docker {{.Server.Version}} joignable' \
    || erreur "démon Docker injoignable depuis le conteneur : socket non monté, ou groupe du socket absent (variable DOCKER_GID, voir README)."
  local point_montage
  point_montage="$(docker volume inspect -f '{{.Mountpoint}}' "$VOLUME_PARTAGE")" \
    || erreur "volume $VOLUME_PARTAGE introuvable (lancer avec compose.analyse.yaml)."
  [[ "$point_montage" == "$PARTAGE" ]] \
    || erreur "le démon range $VOLUME_PARTAGE dans $point_montage, pas dans $PARTAGE : les conteneurs frères ne verraient pas les fichiers."
  # Même image que Trivy (figée dans mesurer.sh) : un fichier témoin doit être lisible depuis un conteneur frère
  local image_trivy temoin lu
  image_trivy="$(sed -n 's/^TRIVY_IMAGE="\(.*\)".*/\1/p' "$TRAVAIL/scripts/mesurer.sh")"
  [[ -n "$image_trivy" ]] || erreur "image Trivy introuvable dans scripts/mesurer.sh."
  temoin="témoin $(date +%s) $$"
  printf '%s\n' "$temoin" > "$EXECUTION/temoin.txt"
  lu="$(docker run --rm --entrypoint cat -v "$EXECUTION:/partage:ro" "$image_trivy" /partage/temoin.txt)" \
    || erreur "conteneur frère impossible à lancer avec $image_trivy."
  [[ "$lu" == "$temoin" ]] || erreur "le conteneur frère ne voit pas le dossier partagé (lu : « $lu »)."
  rm -f "$EXECUTION/temoin.txt"
  echo "Dossier partagé vu par les conteneurs frères : OK ($PARTAGE)"
}

lancer_mesurer() {
  titre "scripts/mesurer.sh (non modifié) : $TAG → $SORTIE (étapes : $ETAPES)"
  ( cd "$TRAVAIL" && bash scripts/mesurer.sh "$TAG" "$SORTIE" $ETAPES )
  {
    echo "- Exécuté dans le conteneur d'analyse (infra/analyse/Dockerfile) : $("$CHROME_PATH" --version)"
    if contient_etape securite; then
      if [[ "$TAG" == v0-baseline ]]; then
        echo "- pip-audit : liste figée = docs/mesures/v0/securite/pip-freeze.txt (APP_PYTHON=python-liste-figee)"
      else
        echo "- pip-audit : liste figée = server/requirements.txt de $TAG (APP_PYTHON=python-liste-figee)"
      fi
    fi
    echo "- Dépendances Python des outils : outils-python.txt"
  } >> "$SORTIE/contexte.md"
  cp /opt/analyse/outils-python.txt "$SORTIE/outils-python.txt"
}

# Même méthode qu'en v0 : extraction du tag par git archive, commande lancée depuis la racine extraite.
mesurer_oo() {
  if [[ ! -f "$METRIQUES_OO" ]]; then
    echo "AVERTISSEMENT : $METRIQUES_OO absent de la branche clonée : étape sautée."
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

# --- Contrôles anti-silence -------------------------------------------------------------------------------
# mesurer.sh termine pa11y, npm audit, pip-audit et Trivy par « || true » : un outil en échec laisse un
# rapport vide ou un message d'erreur, sans arrêter la mesure. On vérifie donc le contenu des rapports.
ECHECS=0
controle() {   # controle <description> <commande...>
  local description="$1"; shift
  if "$@" > /dev/null 2>&1; then
    echo "  OK     $description"
  else
    echo "  ÉCHEC  $description"
    ECHECS=$((ECHECS + 1))
  fi
}

# json_verifie <fichier> <expression JavaScript sur d> : le fichier est du JSON et l'expression est vraie
json_verifie() {
  node -e 'const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
           if (!eval(process.argv[2])) process.exit(1);' "$1" "$2"
}

lignes_au_moins() { [[ "$(grep -c . "$1")" -ge "$2" ]]; }

controler_frontend() {
  local d="$SORTIE/frontend" page i
  controle "lizard-ts-total.txt contient le total" grep -q "Total nloc" "$d/lizard-ts-total.txt"
  controle "build réussi (dossier dist produit)" lignes_au_moins "$d/bundle.csv" 2
  controle "bundle.csv contient au moins un fichier .js" grep -q '\.js;' "$d/bundle.csv"
  controle "cle-gemini-dans-bundle.txt produit" grep -q "Fichiers JS" "$d/cle-gemini-dans-bundle.txt"
  for page in login signup; do
    for i in 1 2 3; do
      controle "lighthouse-$page-$i.json : 4 scores, sans erreur d'exécution" json_verifie "$d/lighthouse-$page-$i.json" \
        '!d.runtimeError && ["performance","accessibility","best-practices","seo"].every(c => typeof d.categories[c].score === "number")'
    done
    controle "axe-$page.json est une liste de résultats pa11y" json_verifie "$d/axe-$page.json" 'Array.isArray(d)'
  done
  controle "lighthouse-mediane.csv : aucune valeur « ? »" bash -c '! grep -q "?" "$1"' _ "$d/lighthouse-mediane.csv"
}

controler_securite() {
  local d="$SORTIE/securite"
  controle "npm-audit.json : rapport npm audit valide" json_verifie "$d/npm-audit.json" '!d.error && typeof d.metadata === "object"'
  controle "pip-freeze.txt : liste de dépendances non vide" lignes_au_moins "$d/pip-freeze.txt" 1
  controle "pip-audit.json : toutes les dépendances de la liste auditées" json_verifie "$d/pip-audit.json" \
    "Array.isArray(d.dependencies) && d.dependencies.length === $(grep -c . "$d/pip-freeze.txt")"
  controle "trivy-fs.txt : package-lock.json analysé" grep -q "package-lock.json" "$d/trivy-fs.txt"
  controle "trivy-fs.txt : aucune erreur fatale" bash -c '! grep -q "FATAL" "$1"' _ "$d/trivy-fs.txt"
}

controles_anti_silence() {
  titre "Contrôles anti-silence des rapports"
  ! contient_etape frontend || controler_frontend
  ! contient_etape securite || controler_securite
  [[ "$ECHECS" -eq 0 ]] || erreur "$ECHECS contrôle(s) en échec : un outil a échoué en silence, voir les rapports dans $SORTIE."
  echo "Tous les contrôles sont passés."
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
    preparer_partage
    ! contient_etape securite || controle_prealable_docker
    lancer_mesurer
    if contient_etape backend; then
      mesurer_oo
    fi
    controles_anti_silence
    if contient_etape backend; then
      comparer
    fi
    ;;
  comparer)
    comparer
    ;;
  *)
    erreur "mode inconnu « $MODE » (mesurer ou comparer)."
    ;;
esac
