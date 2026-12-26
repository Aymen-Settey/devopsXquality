#!/usr/bin/env bash
# Mesures qualité d'une version figée d'OliveGuard (v0 puis v1, mêmes outils, mêmes paramètres).
#
#   scripts/mesurer.sh <tag> <dossier_sortie> [étapes...]
#   ex. : scripts/mesurer.sh v0-baseline docs/mesures/v0
#         scripts/mesurer.sh v0-baseline docs/mesures/v0 backend securite
#
# Étapes : backend · frontend (inclut lizard-ts) · lizard-ts · securite · gitleaks · sonar (défaut : backend frontend securite)
#
# Prérequis (Git Bash sous Windows, ou Linux) :
#   - Node 22 + npm, Docker démarré, Google Chrome (Lighthouse) ;
#   - outils Python figés : python -m venv .venv-analyse
#                           .venv-analyse/Scripts/pip install -r infra/analyse/requirements.txt
#   - étape securite : APP_PYTHON = Python de l'environnement de l'API (défaut .venv/Scripts/python),
#     car les dépendances v0 ne sont pas figées : on audite les versions réellement installées ;
#   - étape gitleaks : ANCIEN_DEPOT = chemin de la copie locale de l'ancien dépôt (historique complet) ;
#   - étape sonar : SonarQube démarré (docker compose -f infra/analyse/compose.sonarqube.yaml up -d)
#     et SONAR_TOKEN défini (jeton créé dans l'interface, jamais commité).
#
# Le code mesuré est extrait du tag par `git archive` : aucun fichier local (.env, clés) n'y entre.
set -euo pipefail

REF="${1:?usage: scripts/mesurer.sh <tag> <dossier_sortie> [étapes...]}"
OUT_ARG="${2:?usage: scripts/mesurer.sh <tag> <dossier_sortie> [étapes...]}"
shift 2
ETAPES="${*:-backend frontend securite}"

# --- Versions figées des outils hors Python (ne pas modifier entre v0 et v1) ---
LIGHTHOUSE_VERSION="12.8.2"
PA11Y_VERSION="9.1.1"          # exécute axe-core (--runner axe)
TRIVY_IMAGE="aquasec/trivy:0.58.2"
SCANNER_IMAGE="sonarsource/sonar-scanner-cli:11.3"
GITLEAKS_IMAGE="zricethezav/gitleaks:v8.24.2"
URLS=("/login" "/signup")      # pages publiques : même liste en v0 et v1
LIGHTHOUSE_RUNS=3              # on retient la médiane

RACINE="$(git rev-parse --show-toplevel)"
mkdir -p "$OUT_ARG"
OUT="$(cd "$OUT_ARG" && pwd)"
SRC="$(mktemp -d)/oliveguard-$REF"
mkdir -p "$SRC"

if [ -x "$RACINE/.venv-analyse/Scripts/python" ]; then
  TOOLS="$RACINE/.venv-analyse/Scripts"
else
  TOOLS="$RACINE/.venv-analyse/bin"
fi
if [ ! -x "$TOOLS/radon" ] && [ ! -x "$TOOLS/radon.exe" ]; then
  echo "Outils d'analyse introuvables dans $TOOLS." >&2
  echo "Sous Windows, lancer ce script avec Git Bash (pas le bash de WSL) :" >&2
  echo '  & "C:\Program Files\Git\bin\bash.exe" scripts/mesurer.sh <tag> <dossier>' >&2
  exit 1
fi
APP_PYTHON="${APP_PYTHON:-$RACINE/.venv/Scripts/python}"
export MSYS_NO_PATHCONV=1      # Git Bash : aucune réécriture implicite des chemins ; on convertit avec natif()
export PYTHONUTF8=1            # Windows : lire les sources en UTF-8 (sinon cp1252 → UnicodeDecodeError)

# Chemin lisible par un programme Windows (Docker, Node, Python) ; inchangé sous Linux.
natif() { if command -v cygpath >/dev/null; then cygpath -w "$1"; else echo "$1"; fi; }
titre() { printf '\n=== %s ===\n' "$*"; }

titre "Extraction de $REF dans $SRC"
git -C "$RACINE" archive "$REF" | tar -x -C "$SRC"
COMMIT="$(git -C "$RACINE" rev-parse "$REF^{commit}")"

{
  echo "## Exécution du $(date "+%Y-%m-%d %H:%M")"
  echo
  echo "- Version mesurée : \`$REF\` (commit \`$COMMIT\`)"
  echo "- Date : $(date '+%Y-%m-%d %H:%M %z')"
  echo "- Étapes : $ETAPES"
  echo "- Système : $(uname -sr)"
  echo "- Node : $(node --version) · npm : $(npm --version)"
  echo "- Python (outils) : $("$TOOLS/python" --version 2>&1)"
  echo "- radon $("$TOOLS/radon" --version) · $("$TOOLS/lizard" --version 2>&1 | head -1 | sed 's/^/lizard /') · $("$TOOLS/python" -m pip show cohesion | sed -n 's/^Version: /cohesion /p') · $("$TOOLS/pip-audit" --version)"
  echo "- Lighthouse $LIGHTHOUSE_VERSION · pa11y $PA11Y_VERSION (axe-core) · $TRIVY_IMAGE · $GITLEAKS_IMAGE · $SCANNER_IMAGE"
} >> "$OUT/contexte.md"

# ---------------------------------------------------------------- backend
mesurer_backend() {
  titre "Backend : Radon, Lizard, cohesion"
  local D="$OUT/backend"; mkdir -p "$D"
  ( cd "$SRC"
    "$TOOLS/radon" cc server -s -a --total-average > "$D/radon-cc.txt"
    "$TOOLS/radon" cc server -s -j > "$D/radon-cc.json"
    "$TOOLS/radon" mi server -s > "$D/radon-mi.txt"
    "$TOOLS/radon" raw server -s > "$D/radon-raw.txt"
    # Tableau complet (une ligne par fonction) + avertissements au seuil du contrat (CCN > 15)
    "$TOOLS/lizard" -l python server --csv > "$D/lizard.csv"
    "$TOOLS/lizard" -l python server -C 15 -L 100 -w > "$D/lizard-alertes.txt" || true
    { "$TOOLS/lizard" -l python server || true; } | tail -n 4 > "$D/lizard-total.txt"
    "$TOOLS/cohesion" -d server > "$D/cohesion.txt"
  )
}

# ---------------------------------------------------------------- frontend
mesurer_lizard_ts() {
  titre "Frontend : Lizard TypeScript (.ts et .tsx)"
  local D="$OUT/frontend"; mkdir -p "$D"
  ( cd "$SRC"
    { "$TOOLS/lizard" -l typescript -l tsx . -x "./node_modules/*" -x "./server/*" -x "./dist/*" || true; } | tail -n 4 > "$D/lizard-ts-total.txt"
    "$TOOLS/lizard" -l typescript -l tsx . -x "./node_modules/*" -x "./server/*" -x "./dist/*" -C 15 -L 100 -w > "$D/lizard-ts-alertes.txt" || true
  )
}

mesurer_frontend() {
  mesurer_lizard_ts
  titre "Frontend : build, bundle"
  local D="$OUT/frontend"; mkdir -p "$D"
  cp "$RACINE/infra/analyse/env.mesures" "$SRC/.env"
  ( cd "$SRC"
    npm ci --no-audit --no-fund > "$D/npm-ci.log" 2>&1
    { time npm run build ; } > "$D/build.log" 2>&1
    {
      echo "fichier;octets;octets_gzip"
      for f in dist/assets/*; do
        printf '%s;%s;%s\n' "${f#dist/}" "$(wc -c < "$f")" "$(gzip -c "$f" | wc -c)"
      done
    } > "$D/bundle.csv"
    # Preuve du constat de l'audit : la clé Gemini (factice ici) est-elle copiée dans le JS livré ?
    echo "Fichiers JS contenant GEMINI_API_KEY (valeur factice) : $(grep -l 'fake-gemini-key-mesures' dist/assets/*.js | wc -l)" > "$D/cle-gemini-dans-bundle.txt"
  )

  titre "Frontend : Lighthouse et axe-core sur vite preview"
  local PORT=4173 BASE="http://localhost:4173"
  ( cd "$SRC" && exec node node_modules/vite/bin/vite.js preview --port "$PORT" --strictPort ) > "$D/preview.log" 2>&1 &
  local PREVIEW_PID=$!
  for _ in $(seq 1 30); do curl -sf "$BASE/login" >/dev/null && break; sleep 1; done

  local CHROME="${CHROME_PATH:-/c/Program Files/Google/Chrome/Application/chrome.exe}"
  CHROME="$(natif "$CHROME")"
  for url in "${URLS[@]}"; do
    local nom="${url#/}"
    for i in $(seq 1 "$LIGHTHOUSE_RUNS"); do
      CHROME_PATH="$CHROME" npx -y "lighthouse@$LIGHTHOUSE_VERSION" "$BASE$url" \
        --quiet --chrome-flags="--headless=new --no-sandbox" \
        --only-categories=performance,accessibility,best-practices,seo \
        --output=json --output-path="$(natif "$D/lighthouse-$nom-$i.json")"
    done
    CHROME_PATH="$CHROME" npx -y "lighthouse@$LIGHTHOUSE_VERSION" "$BASE$url" \
      --quiet --chrome-flags="--headless=new --no-sandbox" \
      --only-categories=performance,accessibility,best-practices,seo \
      --output=html --output-path="$(natif "$D/lighthouse-$nom.html")"
    npx -y "pa11y@$PA11Y_VERSION" --runner axe --reporter json "$BASE$url" > "$D/axe-$nom.json" || true
  done
  kill "$PREVIEW_PID" 2>/dev/null || true

  # Médiane des scores Lighthouse (0-100) par page
  node -e '
    const fs = require("fs"), path = require("path");
    const [dir, runs, ...urls] = process.argv.slice(1);
    const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const cats = ["performance", "accessibility", "best-practices", "seo"];
    const lignes = ["page;" + cats.join(";") + ";violations_axe"];
    for (const u of urls) {
      const nom = u.replace(/^\//, "");
      const rs = [...Array(+runs)].map((_, i) => JSON.parse(fs.readFileSync(path.join(dir, `lighthouse-${nom}-${i + 1}.json`))));
      const scores = cats.map(c => Math.round(100 * med(rs.map(r => r.categories[c].score))));
      let axe = "?";
      try { axe = JSON.parse(fs.readFileSync(path.join(dir, `axe-${nom}.json`))).filter(x => x.type === "error").length; } catch {}
      lignes.push([u, ...scores, axe].join(";"));
    }
    fs.writeFileSync(path.join(dir, "lighthouse-mediane.csv"), lignes.join("\n") + "\n");
  ' "$(natif "$D")" "$LIGHTHOUSE_RUNS" "${URLS[@]}"
  cat "$D/lighthouse-mediane.csv"
}

# ---------------------------------------------------------------- sécurité
mesurer_securite() {
  titre "Sécurité : npm audit, pip-audit, Trivy"
  local D="$OUT/securite"; mkdir -p "$D"
  ( cd "$SRC" && npm audit --json > "$D/npm-audit.json" || true )
  ( cd "$SRC" && npm audit > "$D/npm-audit.txt" || true )

  # Dépendances Python non figées en v0 : on fige l'environnement réellement installé, puis on l'audite.
  "$APP_PYTHON" -m pip freeze --exclude-editable > "$D/pip-freeze.txt"
  "$TOOLS/pip-audit" -r "$(natif "$D/pip-freeze.txt")" --no-deps --disable-pip --progress-spinner off \
    --format json -o "$(natif "$D/pip-audit.json")" || true
  "$TOOLS/pip-audit" -r "$(natif "$D/pip-freeze.txt")" --no-deps --disable-pip --progress-spinner off \
    > "$D/pip-audit.txt" 2>&1 || true

  docker volume create oliveguard-trivy-cache >/dev/null
  docker run --rm -v oliveguard-trivy-cache:/root/.cache -v "$(natif "$SRC"):/src:ro" "$TRIVY_IMAGE" \
    fs --scanners vuln,secret,misconfig --skip-dirs /src/node_modules --format table /src > "$D/trivy-fs.txt" 2>&1 || true
}

# ---------------------------------------------------------------- Gitleaks (ancien dépôt)
# L'historique v0 du nouveau dépôt ne contient qu'un commit sans secret : la preuve est dans l'ANCIEN dépôt.
# Rapport expurgé (--redact) ; on retire en plus auteur et e-mail avant de l'archiver.
mesurer_gitleaks() {
  titre "Gitleaks : historique de l'ancien dépôt"
  : "${ANCIEN_DEPOT:?définir ANCIEN_DEPOT = copie locale du dépôt PFA}"
  # Sans ce contrôle, Docker crée un dossier vide et Gitleaks annonce « 0 fuite » sur 0 octet.
  if ! git -C "$(natif "$ANCIEN_DEPOT")" rev-parse --git-dir >/dev/null 2>&1; then
    echo "ANCIEN_DEPOT=$ANCIEN_DEPOT n'est pas un dépôt Git (cloner l'ancien dépôt d'abord)." >&2
    exit 1
  fi
  echo "- Ancien dépôt : $(git -C "$(natif "$ANCIEN_DEPOT")" rev-list --all --count) commits, toutes branches" >> "$OUT/contexte.md"
  local D="$OUT/securite"; mkdir -p "$D"
  local TMP_RAPPORT; TMP_RAPPORT="$(mktemp -d)"
  docker run --rm \
    -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0='*' \
    -v "$(natif "$ANCIEN_DEPOT"):/repo:ro" -v "$(natif "$TMP_RAPPORT"):/out" "$GITLEAKS_IMAGE" \
    git /repo --redact --no-banner --no-color --report-format json --report-path /out/rapport.json \
    > "$D/gitleaks-ancien-depot.log" 2>&1 || true
  if grep -qE "partial scan|ERR" "$D/gitleaks-ancien-depot.log"; then
    echo "Gitleaks n'a pas pu analyser tout l'historique : voir $D/gitleaks-ancien-depot.log" >&2
    exit 1
  fi
  node -e '
    const fs = require("fs");
    const [src, dst] = process.argv.slice(1);
    const r = JSON.parse(fs.readFileSync(src, "utf8"));
    const propre = r.map(({ Author, Email, Secret, Match, Line, ...reste }) => ({ ...reste, Secret: "REDACTED", Match: "REDACTED" }));
    fs.writeFileSync(dst, JSON.stringify(propre, null, 2) + "\n");
    const parRegle = {};
    for (const f of propre) parRegle[f.RuleID] = (parRegle[f.RuleID] || 0) + 1;
    console.log("Fuites détectées : " + propre.length);
    for (const [k, v] of Object.entries(parRegle)) console.log("  " + k + " : " + v);
  ' "$(natif "$TMP_RAPPORT/rapport.json")" "$(natif "$D/gitleaks-ancien-depot.json")" | tee "$D/gitleaks-resume.txt"
  rm -rf "$TMP_RAPPORT"
}

# ---------------------------------------------------------------- SonarCloud
mesurer_sonar() {
  # Par défaut : SonarQube local (infra/analyse/compose.sonarqube.yaml). Pour SonarCloud :
  # SONAR_HOST_URL=https://sonarcloud.io SONAR_API_URL=https://sonarcloud.io SONAR_ORG=<organisation>
  local HOTE="${SONAR_HOST_URL:-http://host.docker.internal:9000}"   # vu depuis le conteneur du scanner
  local API="${SONAR_API_URL:-http://localhost:9000}"                 # vu depuis ce poste
  local PROJET="${SONAR_PROJECT:-oliveguard}"
  titre "SonarQube : analyse de $REF sur $API (projet $PROJET)"
  : "${SONAR_TOKEN:?définir SONAR_TOKEN}"
  local D="$OUT/sonar"; mkdir -p "$D"
  local ORG=(); [ -n "${SONAR_ORG:-}" ] && ORG=(-Dsonar.organization="$SONAR_ORG")

  echo "- Serveur Sonar : $API · version $(curl -s "$API/api/server/version")" >> "$OUT/contexte.md"
  docker run --rm -e SONAR_TOKEN -v "$(natif "$SRC"):/usr/src" "$SCANNER_IMAGE" \
    -Dsonar.host.url="$HOTE" "${ORG[@]}" \
    -Dsonar.projectKey="$PROJET" \
    -Dsonar.projectVersion="$REF" \
    -Dsonar.sources=. \
    -Dsonar.exclusions="node_modules/**,dist/**,docs/**,**/*.keras,server/models/**" \
    -Dsonar.python.version=3.12 \
    -Dsonar.scm.disabled=true \
    -Dsonar.qualitygate.wait=true > "$D/scanner.log" 2>&1 \
    || echo "(Quality Gate rouge ou analyse en échec : voir sonar/scanner.log)"

  # Chiffres archivés depuis l'API (le tableau de bord du serveur n'est pas versionné).
  local METRIQUES="ncloc,bugs,vulnerabilities,security_hotspots,code_smells,sqale_index,sqale_debt_ratio"
  METRIQUES+=",sqale_rating,reliability_rating,security_rating,duplicated_lines_density,duplicated_blocks"
  METRIQUES+=",coverage,complexity,cognitive_complexity,alert_status"
  curl -s -u "$SONAR_TOKEN:" "$API/api/measures/component?component=$PROJET&metricKeys=$METRIQUES" > "$D/mesures.json"
  curl -s -u "$SONAR_TOKEN:" "$API/api/issues/search?componentKeys=$PROJET&resolved=false&ps=1&facets=impactSoftwareQualities,impactSeverities,languages,rules" > "$D/problemes-facettes.json"
  node -e '
    const m = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const x of m.component.measures) console.log(x.metric.padEnd(26) + x.value);
  ' "$(natif "$D/mesures.json")" | tee "$D/mesures.txt"
}

for e in $ETAPES; do
  case "$e" in
    backend)  mesurer_backend ;;
    frontend) mesurer_frontend ;;
    lizard-ts) mesurer_lizard_ts ;;
    securite) mesurer_securite ;;
    gitleaks) mesurer_gitleaks ;;
    sonar)    mesurer_sonar ;;
    *) echo "étape inconnue : $e" >&2; exit 2 ;;
  esac
done

titre "Terminé — résultats dans $OUT"
echo "Code extrait conservé dans $SRC (à supprimer après vérification)."
