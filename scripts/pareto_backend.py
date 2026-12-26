"""Pareto des défauts de maintenabilité du backend v0 (K) — phase Analyze.

Lit UNIQUEMENT les rapports archivés de v0 (aucune nouvelle mesure, aucun accès au code) :
  - docs/mesures/v0/backend/lizard.csv          CCN, NLOC et paramètres de chaque fonction (Lizard 1.26.1)
  - docs/mesures/v0/backend/radon-cc.json       rang Radon de chaque fonction (gravité de la complexité)
  - docs/mesures/v0/sonar/problemes-facettes.json  nombre de problèmes Sonar par règle (facette « rules »)

Produit deux Pareto en Markdown (tableaux + graphiques Mermaid xychart-beta) :
  (a) par fichier : complexité en excès = somme de (CCN − 15) sur les fonctions de CCN > 15 ;
  (b) par type de défaut : fonctions trop complexes, trop longues, avec trop de paramètres, règles Sonar Python.

Usage (depuis n'importe quel dossier, Python 3.8 ou plus, bibliothèque standard seulement) :
  python -I scripts/pareto_backend.py              affiche le bloc Markdown
  python -I scripts/pareto_backend.py --ecrire     remplace le bloc généré de docs/analyse/pareto-backend.md
  python -I scripts/pareto_backend.py --verifier   code 1 si le bloc du document ne correspond plus aux rapports

Les chemins sont fixes (relatifs à la racine du dépôt) : le script n'accepte aucun chemin en argument.
"""

import csv
import json
import sys
from collections import Counter
from pathlib import Path

RACINE = Path(__file__).resolve().parents[1]
V0 = RACINE / "docs" / "mesures" / "v0"
LIZARD = V0 / "backend" / "lizard.csv"
RADON_CC = V0 / "backend" / "radon-cc.json"
SONAR = V0 / "sonar" / "problemes-facettes.json"
DOCUMENT = RACINE / "docs" / "analyse" / "pareto-backend.md"

# Seuils du contrat qualité (docs/contrat-qualite.md, section 2) et de mesurer.sh (lizard -C 15)
SEUIL_CCN = 15
SEUIL_NLOC = 60
SEUIL_PARAM = 5
SEUIL_PARETO = 80.0

DEBUT = "<!-- DÉBUT du bloc généré par scripts/pareto_backend.py : ne pas modifier à la main -->"
FIN = "<!-- FIN du bloc généré -->"
RANGS = "ABCDEF"


def chemin_court(chemin):
    """« server\\routers\\x.py » (rapports produits sous Windows) → « routers/x.py »."""
    chemin = chemin.replace("\\", "/")
    return chemin[len("server/"):] if chemin.startswith("server/") else chemin


def pct(x):
    return f"{x:.1f}".replace(".", ",")


def lire_fonctions():
    """Une entrée par fonction de lizard.csv : fichier, nom, ligne, CCN, NLOC, paramètres."""
    fonctions = []
    with LIZARD.open(encoding="utf-8", newline="") as f:
        for r in csv.reader(f):
            if not r or not r[0].isdigit():
                continue
            fonctions.append({
                "nloc": int(r[0]), "ccn": int(r[1]), "param": int(r[3]),
                "fichier": chemin_court(r[6]), "nom": r[7], "ligne": int(r[9]),
            })
    return fonctions


def lire_rangs_radon():
    """(fichier, ligne de début) → (rang, complexité Radon), pour les fonctions et méthodes."""
    rangs = {}

    def parcourir(fichier, blocs):
        for b in blocs:
            if b.get("type") in ("function", "method"):
                rangs[(fichier, b["lineno"])] = (b["rank"], b["complexity"])
            parcourir(fichier, b.get("methods", []))
            parcourir(fichier, b.get("closures", []))

    donnees = json.loads(RADON_CC.read_text(encoding="utf-8"))
    for fichier, blocs in donnees.items():
        parcourir(chemin_court(fichier), blocs)
    return rangs


def lire_regles_sonar_python():
    donnees = json.loads(SONAR.read_text(encoding="utf-8"))
    for facette in donnees["facets"]:
        if facette["property"] == "rules":
            return [(v["val"], v["count"]) for v in facette["values"] if v["val"].startswith("python:")]
    raise SystemExit("facette « rules » absente de problemes-facettes.json")


def rang(fonction, rangs):
    cle = (fonction["fichier"], fonction["ligne"])
    if cle not in rangs:
        raise SystemExit(f"rang Radon introuvable pour {fonction['fichier']}:{fonction['ligne']} {fonction['nom']}")
    return rangs[cle][0]


def repartition(liste_rangs):
    """Répartition des rangs, du plus grave au moins grave : « F 1 · E 3 · D 5 »."""
    c = Counter(liste_rangs)
    return " · ".join(f"{r} {c[r]}" for r in reversed(RANGS) if c[r])


def cumuler(lignes, cle):
    """Ajoute à chaque ligne sa part, son pourcentage cumulé et la marque du seuil de 80 %."""
    total = sum(l[cle] for l in lignes)
    cumul, marque_posee = 0, False
    for l in lignes:
        avant = 100 * cumul / total
        cumul += l[cle]
        l["part"] = 100 * l[cle] / total
        l["cumul"] = 100 * cumul / total
        # Les 80 % : les lignes nécessaires pour atteindre 80 % du total (« vital few »)
        l["dans_80"] = avant < SEUIL_PARETO
        if l["cumul"] >= SEUIL_PARETO and not marque_posee:
            l["marque"], marque_posee = " ← 80 %", True
        else:
            l["marque"] = ""
    return total


def graphique(titre, etiquettes, parts, cumuls):
    def nombres(valeurs):
        return ", ".join(f"{v:.1f}" for v in valeurs)
    return "\n".join([
        "```mermaid",
        "xychart-beta",
        f'    title "{titre}"',
        "    x-axis [" + ", ".join(f'"{e}"' for e in etiquettes) + "]",
        '    y-axis "% du total" 0 --> 100',
        f"    bar [{nombres(parts)}]",
        f"    line [{nombres(cumuls)}]",
        f"    line [{nombres([SEUIL_PARETO] * len(etiquettes))}]",
        "```",
    ])


def pareto_fichiers(fonctions, rangs):
    par_fichier = {}
    for f in fonctions:
        if f["ccn"] > SEUIL_CCN:
            l = par_fichier.setdefault(f["fichier"], {"fichier": f["fichier"], "exces": 0, "nb": 0, "rangs": [], "max": 0})
            l["exces"] += f["ccn"] - SEUIL_CCN
            l["nb"] += 1
            l["rangs"].append(rang(f, rangs))
            l["max"] = max(l["max"], f["ccn"])
    lignes = sorted(par_fichier.values(), key=lambda l: (-l["exces"], l["fichier"]))
    total = cumuler(lignes, "exces")
    nb_total = sum(l["nb"] for l in lignes)

    sortie = [
        f"### (a) Pareto par fichier : complexité en excès (CCN − {SEUIL_CCN})",
        "",
        f"Excès d'un fichier = somme de (CCN − {SEUIL_CCN}) sur ses fonctions de CCN > {SEUIL_CCN}. "
        "Il pèse à la fois le nombre de fonctions trop complexes et leur gravité.",
        "",
        "| Fichier | Excès de CCN | Part | % cumulé | Fonctions CCN > 15 | CCN max | Gravité (rangs Radon) |",
        "|---|---|---|---|---|---|---|",
    ]
    for l in lignes:
        gras = "**" if l["dans_80"] else ""
        sortie.append(f"| {gras}`{l['fichier']}`{gras} | {l['exces']} | {pct(l['part'])} % | "
                      f"{pct(l['cumul'])} %{l['marque']} | {l['nb']} | {l['max']} | {repartition(l['rangs'])} |")
    sortie.append(f"| *Total* | *{total}* | | | *{nb_total}* | | *{repartition([r for l in lignes for r in l['rangs']])}* |")
    dans_80 = [l for l in lignes if l["dans_80"]]
    sortie += [
        "",
        f"**{len(dans_80)} fichiers sur {len(lignes)}** (en gras) portent "
        f"{pct(dans_80[-1]['cumul'])} % de l'excès de complexité du backend.",
        "",
        graphique("Excès de CCN par fichier (barres) et % cumulé (ligne) ; seuil 80 %",
                  [l["fichier"] for l in lignes], [l["part"] for l in lignes], [l["cumul"] for l in lignes]),
    ]
    return sortie, [l["fichier"] for l in dans_80]


def concentration(fonctions, fichiers_80):
    """Fonctions distinctes ayant au moins un défaut de maintenabilité, et part dans les fichiers des 80 %."""
    touchees = [f for f in fonctions
                if f["ccn"] > SEUIL_CCN or f["nloc"] > SEUIL_NLOC or f["param"] > SEUIL_PARAM]
    dedans = [f for f in touchees if f["fichier"] in fichiers_80]
    fichiers = ", ".join(f"`{x}`" for x in fichiers_80)
    return [
        "### Concentration",
        "",
        f"{len(touchees)} fonctions distinctes sur {len(fonctions)} ont au moins un des trois défauts de (c). "
        f"{len(dedans)} d'entre elles ({pct(100 * len(dedans) / len(touchees))} %) sont dans les "
        f"{len(fichiers_80)} fichiers des 80 % de (a) : {fichiers}.",
    ]


def pareto_types(fonctions, rangs, regles, titre, nom_graphique):
    """Pareto par type de défaut ; regles vide = défauts mesurés par Lizard seulement."""
    lignes = []
    for libelle, court, predicat in (
        (f"Fonction trop complexe (CCN > {SEUIL_CCN})", f"CCN > {SEUIL_CCN}", lambda f: f["ccn"] > SEUIL_CCN),
        (f"Fonction trop longue (NLOC > {SEUIL_NLOC})", f"NLOC > {SEUIL_NLOC}", lambda f: f["nloc"] > SEUIL_NLOC),
        (f"Trop de paramètres (> {SEUIL_PARAM})", f"PARAM > {SEUIL_PARAM}", lambda f: f["param"] > SEUIL_PARAM),
    ):
        touchees = [f for f in fonctions if predicat(f)]
        lignes.append({"libelle": libelle, "court": court, "nb": len(touchees),
                       "gravite": "rangs Radon : " + repartition([rang(f, rangs) for f in touchees]),
                       "source": "`lizard.csv`, `radon-cc.json`"})
    for regle, nb in regles:
        lignes.append({"libelle": f"Problème Sonar `{regle}`", "court": regle.split(":")[1], "nb": nb,
                       "gravite": "sévérité par règle non archivée", "source": "`problemes-facettes.json`"})
    lignes.sort(key=lambda l: (-l["nb"], l["libelle"]))
    total = cumuler(lignes, "nb")

    sortie = [
        titre,
        "",
        "| Type de défaut | Occurrences | Part | % cumulé | Gravité | Source |",
        "|---|---|---|---|---|---|",
    ]
    for l in lignes:
        gras = "**" if l["dans_80"] else ""
        sortie.append(f"| {gras}{l['libelle']}{gras} | {l['nb']} | {pct(l['part'])} % | "
                      f"{pct(l['cumul'])} %{l['marque']} | {l['gravite']} | {l['source']} |")
    sortie.append(f"| *Total* | *{total}* | | | | |")
    dans_80 = [l for l in lignes if l["dans_80"]]
    sortie += [
        "",
        f"**{len(dans_80)} types sur {len(lignes)}** (en gras) font {pct(dans_80[-1]['cumul'])} % des occurrences. "
        "Une même fonction peut compter dans plusieurs types (par exemple trop complexe **et** trop longue).",
        "",
        graphique(nom_graphique,
                  [l["court"] for l in lignes], [l["part"] for l in lignes], [l["cumul"] for l in lignes]),
    ]
    return sortie


def bloc_genere():
    fonctions = lire_fonctions()
    rangs = lire_rangs_radon()
    regles = lire_regles_sonar_python()
    sortie_fichiers, fichiers_80 = pareto_fichiers(fonctions, rangs)
    lignes = [
        DEBUT,
        "",
        f"Données : {len(fonctions)} fonctions dans `lizard.csv` (tout `server/`, tests compris) · "
        f"{sum(n for _, n in regles)} problèmes Sonar en Python, répartis sur {len(regles)} règles.",
        "",
        *sortie_fichiers,
        "",
        *pareto_types(fonctions, rangs, regles,
                      "### (b) Pareto par type de défaut, problèmes Sonar Python compris",
                      "Occurrences par type (barres), % cumulé (ligne), seuil 80 %"),
        "",
        *pareto_types(fonctions, rangs, [],
                      "### (c) Pareto par type de défaut, maintenabilité seule (Lizard)",
                      "Défauts de maintenabilité par type (barres), % cumulé (ligne), seuil 80 %"),
        "",
        *concentration(fonctions, fichiers_80),
        "",
        FIN,
    ]
    return "\n".join(lignes) + "\n"


def bloc_du_document():
    texte = DOCUMENT.read_text(encoding="utf-8")
    if texte.count(DEBUT) != 1 or texte.count(FIN) != 1:
        raise SystemExit(f"marqueurs du bloc généré absents ou en double dans {DOCUMENT}")
    debut = texte.index(DEBUT)
    fin = texte.index(FIN) + len(FIN) + 1
    return texte, debut, fin


def main():
    sys.stdout.reconfigure(encoding="utf-8")   # console Windows (cp1252) : sortie identique sur tous les systèmes
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    bloc = bloc_genere()
    if mode == "":
        sys.stdout.write(bloc)
    elif mode == "--ecrire":
        texte, debut, fin = bloc_du_document()
        DOCUMENT.write_text(texte[:debut] + bloc + texte[fin:], encoding="utf-8", newline="\n")
        print(f"Bloc généré mis à jour dans {DOCUMENT.relative_to(RACINE)}")
    elif mode == "--verifier":
        texte, debut, fin = bloc_du_document()
        if texte[debut:fin] != bloc:
            print("DIFFÉRENT : le bloc du document ne correspond plus aux rapports (relancer avec --ecrire).")
            sys.exit(1)
        print("IDENTIQUE : le bloc du document correspond aux rapports archivés.")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
