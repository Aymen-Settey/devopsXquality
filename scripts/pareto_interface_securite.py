"""Pareto de la sécurité, du frontend et de l'interaction en v0 (A) — phase Analyze.

Aucune nouvelle mesure. Le script lit les rapports archivés de docs/mesures/v0/ :
  - securite/pip-audit.json            failles connues par paquet Python
  - frontend/lizard-ts-alertes.txt     fonctions TypeScript au-dessus de 15 de complexité (CCN) ou de 100 lignes
  - frontend/lighthouse-login-2.json   octets téléchargés par /login (passage 2, cité dans interaction-usage.md)
  - sonar/problemes-facettes.json      nombre de champs sans étiquette (contrôle du total)

La répartition par fichier de typescript:S6853 n'est pas dans l'archive : elle vient de SonarQube Cloud
(contrat qualité, § 4) et est recopiée dans S6853. Le script s'arrête si sa somme ne redonne pas l'archive.

Les fonctions `cumuler`, `graphique` et `pct` viennent de scripts/pareto_backend.py (Pareto de K).

Usage (Python 3.8 ou plus, bibliothèque standard) :
  python -I scripts/pareto_interface_securite.py             affiche les blocs Markdown
  python -I scripts/pareto_interface_securite.py --ecrire    remplace le bloc généré des deux documents
  python -I scripts/pareto_interface_securite.py --verifier  code 1 si un document ne correspond plus aux sources
"""

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pareto_backend import cumuler, graphique, pct  # noqa: E402

RACINE = Path(__file__).resolve().parents[1]
V0 = RACINE / "docs" / "mesures" / "v0"
ANALYSE = RACINE / "docs" / "analyse"

CCN_MAX = 15
S6853 = {"pages/Treatments.tsx": 11, "pages/Signup.tsx": 3, "pages/Login.tsx": 2}
RESSOURCES = [  # motif dans l'adresse, nom affiché ; le premier motif trouvé l'emporte
    ("/assets/index-", "Application (fichier JS unique)"),
    ("cdn.tailwindcss.com", "Tailwind (CDN)"),
    ("apis.google.com", "Firebase Auth (scripts Google)"),
    ("firebaseapp.com", "Firebase Auth (scripts Google)"),
    ("googleapis.com/identitytoolkit", "Firebase Auth (scripts Google)"),
    ("fonts.g", "Police Inter"),
    ("unpkg.com/leaflet", "CSS de la carte (Leaflet)"),
]

DEBUT = "<!-- DÉBUT du bloc généré par scripts/pareto_interface_securite.py : ne pas modifier à la main -->"
FIN = "<!-- FIN du bloc généré -->"


def tableau(titre, intro, colonne, unite, comptes, conclusion, maximum=None):
    """Un Pareto complet. `maximum` : au-delà, les derniers éléments sont regroupés dans le tableau."""
    lignes = [{"nom": nom, "nb": nb} for nom, nb in comptes.items()]
    lignes.sort(key=lambda l: (-l["nb"], l["nom"]))
    total = cumuler(lignes, "nb")
    affichees = lignes[:maximum]
    nombre = lambda n: f"{n:,}".replace(",", " ")
    sortie = [f"### {titre}", "", intro, "", f"| {colonne} | {unite} | Part | % cumulé |", "|---|---|---|---|"]
    for l in affichees:
        gras = "**" if l["dans_80"] else ""
        sortie.append(f"| {gras}{l['nom']}{gras} | {nombre(l['nb'])} | {pct(l['part'])} % | "
                      f"{pct(l['cumul'])} %{l['marque']} |")
    reste = lignes[len(affichees):]
    if reste:
        sortie.append(f"| {len(reste)} autres | {nombre(sum(l['nb'] for l in reste))} | "
                      f"{pct(sum(l['part'] for l in reste))} % | 100,0 % |")
    sortie.append(f"| *Total* | *{nombre(total)}* | | |")
    dans_80 = [l for l in lignes if l["dans_80"]]
    sortie += ["", conclusion.format(n=len(dans_80), total=len(lignes), cumul=pct(dans_80[-1]["cumul"])), "",
               graphique(f"{unite} (barres), % cumulé (ligne), seuil 80 %",
                         [re.sub(r"[`()]", "", l["nom"]).split("/")[-1] for l in affichees],
                         [l["part"] for l in affichees], [l["cumul"] for l in affichees])]
    return sortie


def failles_python():
    donnees = json.loads((V0 / "securite" / "pip-audit.json").read_text(encoding="utf-8"))
    return {f"`{d['name']}`": len(d["vulns"]) for d in donnees["dependencies"] if d.get("vulns")}


def exces_complexite():
    """Somme de (CCN − 15) des fonctions au-dessus de 15, par fichier : même calcul que le Pareto de K."""
    motif = re.compile(r"^\.[\\/](.+?):\d+: warning: .* has \d+ NLOC, (\d+) CCN")
    exces = {}
    for ligne in (V0 / "frontend" / "lizard-ts-alertes.txt").read_text(encoding="utf-8").splitlines():
        trouve = motif.match(ligne)
        if trouve and int(trouve.group(2)) > CCN_MAX:
            fichier = f"`{trouve.group(1)}`".replace("\\", "/")
            exces[fichier] = exces.get(fichier, 0) + int(trouve.group(2)) - CCN_MAX
    return exces


def octets_login():
    rapport = json.loads((V0 / "frontend" / "lighthouse-login-2.json").read_text(encoding="utf-8"))
    octets = {}
    for requete in rapport["audits"]["network-requests"]["details"]["items"]:
        nom = next((n for motif, n in RESSOURCES if motif in requete["url"]), "Page et divers")
        octets[nom] = octets.get(nom, 0) + requete.get("transferSize", 0)
    return octets


def champs_sans_etiquette():
    donnees = json.loads((V0 / "sonar" / "problemes-facettes.json").read_text(encoding="utf-8"))
    regles = next(f["values"] for f in donnees["facets"] if f["property"] == "rules")
    archive = next(v["count"] for v in regles if v["val"] == "typescript:S6853")
    if sum(S6853.values()) != archive:
        raise SystemExit(f"S6853 donne {sum(S6853.values())} champs, l'archive en annonce {archive}")
    return {f"`{fichier}`": nb for fichier, nb in S6853.items()}


def blocs():
    """{document : bloc Markdown généré}"""
    contenus = {
        "pareto-securite-frontend.md": [
            *tableau("(a) Pareto des failles des dépendances Python, par paquet",
                     "Failles connues signalées par `pip-audit` (`securite/pip-audit.json`).",
                     "Paquet", "Failles", failles_python(),
                     "**{n} paquets sur {total}** (en gras) portent {cumul} % des failles.", maximum=12),
            "",
            *tableau("(b) Pareto de l'excès de complexité du frontend, par fichier",
                     f"Pour chaque fonction de CCN > {CCN_MAX}, on compte ce qui dépasse {CCN_MAX} "
                     "(`frontend/lizard-ts-alertes.txt`).",
                     "Fichier", "Excès de CCN", exces_complexite(),
                     "**{n} fichiers sur {total}** (en gras) portent {cumul} % de l'excès."),
        ],
        "pareto-interaction.md": [
            *tableau("(a) Pareto des octets téléchargés par `/login`, par ressource",
                     "Audit `network-requests` de Lighthouse (`frontend/lighthouse-login-2.json`), octets transférés. "
                     "Le serveur de mesure ne compresse pas le JS de l'application.",
                     "Ressource", "Octets", octets_login(),
                     "**{n} ressources sur {total}** (en gras) font {cumul} % du téléchargement."),
            "",
            *tableau("(b) Pareto des champs sans étiquette (`typescript:S6853`), par fichier",
                     "Total contrôlé avec `sonar/problemes-facettes.json`.",
                     "Fichier", "Champs", champs_sans_etiquette(),
                     "**{n} fichiers sur {total}** (en gras) portent {cumul} % des champs."),
        ],
    }
    return {nom: "\n".join([DEBUT, "", *lignes, "", FIN]) for nom, lignes in contenus.items()}


def main():
    sys.stdout.reconfigure(encoding="utf-8")  # console Windows (cp1252)
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode not in ("", "--ecrire", "--verifier"):
        sys.exit(__doc__)
    different = False
    for nom, bloc in blocs().items():
        if mode == "":
            print(bloc + "\n")
            continue
        document = ANALYSE / nom
        texte = document.read_text(encoding="utf-8")
        if texte.count(DEBUT) != 1 or texte.count(FIN) != 1:
            raise SystemExit(f"marqueurs du bloc généré absents ou en double dans {nom}")
        attendu = texte.split(DEBUT)[0] + bloc + texte.split(FIN)[1]
        if mode == "--ecrire":
            document.write_text(attendu, encoding="utf-8", newline="\n")
            print(f"{nom} : bloc généré mis à jour")
        else:
            identique = attendu == texte
            different = different or not identique
            print(f"{nom} : {'IDENTIQUE' if identique else 'DIFFÉRENT (relancer avec --ecrire)'}")
    sys.exit(1 if different else 0)


if __name__ == "__main__":
    main()
