"""Pareto des défauts de fiabilité de v0 (L) — phase Analyze.

Aucune nouvelle mesure. Le script lit :
  - docs/mesures/v0/sonar/problemes-facettes.json  nombre de problèmes Sonar par règle (facette « rules »)
  - docs/mesures/v0/sonar/mesures.txt              compteur « bugs » de SonarQube (contrôle du total)
  - le code du tag v0-baseline, par `git grep` : nombre de `detail=str(e)` par fichier de server/

Le type BUG de chaque règle n'est pas enregistré dans problemes-facettes.json : il a été lu avec
`api/rules/show` de SonarQube Cloud et est recopié dans REGLES_BUG ci-dessous
(voir la note « Origine des 16 bugs Sonar » de docs/contrat-qualite.md). Le script s'arrête si la
somme de ces règles ne redonne pas le compteur « bugs » de mesures.txt.

Produit deux Pareto en Markdown (tableaux + graphiques Mermaid xychart-beta) :
  (a) bugs Sonar de fiabilité, par règle ;
  (b) erreurs renvoyées brutes au client (`detail=str(e)`), par fichier du backend.

Usage (depuis la racine du dépôt ou ailleurs, Python 3.8 ou plus, bibliothèque standard, git
et le tag v0-baseline présents : `git fetch --tags`) :
  python -I scripts/pareto_fiabilite.py              affiche le bloc Markdown
  python -I scripts/pareto_fiabilite.py --ecrire     remplace le bloc généré de docs/analyse/pareto-fiabilite.md
  python -I scripts/pareto_fiabilite.py --verifier   code 1 si le bloc du document ne correspond plus aux sources

Les chemins sont fixes (relatifs à la racine du dépôt) : le script n'accepte aucun chemin en argument.
"""

import json
import subprocess
import sys
from pathlib import Path

RACINE = Path(__file__).resolve().parents[1]
V0 = RACINE / "docs" / "mesures" / "v0"
SONAR_FACETTES = V0 / "sonar" / "problemes-facettes.json"
SONAR_MESURES = V0 / "sonar" / "mesures.txt"
DOCUMENT = RACINE / "docs" / "analyse" / "pareto-fiabilite.md"
TAG = "v0-baseline"
MOTIF_ERREUR_BRUTE = r"detail=str\(e\)"

# Règles de type BUG (api/rules/show, SonarQube Cloud, organisation aymen-settey) : partie, nom de la règle
REGLES_BUG = {
    "typescript:S9383": ("frontend", "Promesse non gérée"),
    "typescript:S3923": ("frontend", "Toutes les branches d'une condition identiques"),
    "python:S7499": ("backend", "Appel HTTP synchrone dans une fonction async"),
}

SEUIL_PARETO = 80.0
DEBUT = "<!-- DÉBUT du bloc généré par scripts/pareto_fiabilite.py : ne pas modifier à la main -->"
FIN = "<!-- FIN du bloc généré -->"


def pct(x):
    return f"{x:.1f}".replace(".", ",")


def lire_regles_sonar():
    donnees = json.loads(SONAR_FACETTES.read_text(encoding="utf-8"))
    for facette in donnees["facets"]:
        if facette["property"] == "rules":
            return {v["val"]: v["count"] for v in facette["values"]}
    raise SystemExit("facette « rules » absente de problemes-facettes.json")


def lire_compteur_bugs():
    for ligne in SONAR_MESURES.read_text(encoding="utf-8").splitlines():
        morceaux = ligne.split()
        if len(morceaux) == 2 and morceaux[0] == "bugs":
            return int(morceaux[1])
    raise SystemExit("compteur « bugs » absent de mesures.txt")


def compter_erreurs_brutes():
    """{fichier sous server/ : nombre de `detail=str(e)`} dans le tag v0-baseline."""
    resultat = subprocess.run(
        ["git", "grep", "-c", "-E", MOTIF_ERREUR_BRUTE, TAG, "--", "server/"],
        cwd=RACINE, capture_output=True, text=True, encoding="utf-8", check=False,
    )
    if resultat.returncode not in (0, 1):
        raise SystemExit(f"git grep a échoué (tag {TAG} présent ? `git fetch --tags`) : {resultat.stderr.strip()}")
    comptes = {}
    for ligne in resultat.stdout.splitlines():
        # « v0-baseline:server/routers/x.py:13 »
        _, reste = ligne.split(":", 1)
        fichier, nombre = reste.rsplit(":", 1)
        comptes[fichier[len("server/"):]] = int(nombre)
    if not comptes:
        raise SystemExit(f"aucune occurrence de {MOTIF_ERREUR_BRUTE} dans {TAG}")
    return comptes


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


def pareto_bugs(regles, bugs):
    lignes = []
    for regle, (partie, nom) in REGLES_BUG.items():
        if regle not in regles:
            raise SystemExit(f"règle {regle} absente de problemes-facettes.json")
        lignes.append({"regle": regle, "partie": partie, "nom": nom, "nb": regles[regle]})
    lignes.sort(key=lambda l: (-l["nb"], l["regle"]))
    total = cumuler(lignes, "nb")
    if total != bugs:
        raise SystemExit(f"les règles de REGLES_BUG donnent {total} bugs, mesures.txt en annonce {bugs}")

    sortie = [
        "### (a) Pareto des bugs Sonar de fiabilité, par règle",
        "",
        f"Total contrôlé : la somme des {len(lignes)} règles de type BUG redonne le compteur `bugs` "
        f"de `mesures.txt` ({bugs}).",
        "",
        "| Règle | Ce qu'elle signale | Partie | Bugs | Part | % cumulé |",
        "|---|---|---|---|---|---|",
    ]
    for l in lignes:
        gras = "**" if l["dans_80"] else ""
        sortie.append(f"| {gras}`{l['regle']}`{gras} | {l['nom']} | {l['partie']} | {l['nb']} | "
                      f"{pct(l['part'])} % | {pct(l['cumul'])} %{l['marque']} |")
    sortie.append(f"| *Total* | | | *{total}* | | |")
    dans_80 = [l for l in lignes if l["dans_80"]]
    sortie += [
        "",
        f"**{len(dans_80)} règles sur {len(lignes)}** (en gras) font {pct(dans_80[-1]['cumul'])} % des bugs.",
        "",
        graphique("Bugs Sonar par règle (barres), % cumulé (ligne), seuil 80 %",
                  [l["regle"].split(":")[1] for l in lignes],
                  [l["part"] for l in lignes], [l["cumul"] for l in lignes]),
    ]
    return sortie


def pareto_erreurs_brutes(comptes):
    lignes = [{"fichier": f, "nb": n} for f, n in comptes.items()]
    lignes.sort(key=lambda l: (-l["nb"], l["fichier"]))
    total = cumuler(lignes, "nb")

    sortie = [
        "### (b) Pareto des erreurs renvoyées brutes au client, par fichier",
        "",
        f"Occurrences de `detail=str(e)` dans `server/` au tag `{TAG}` (`git grep -c -E '{MOTIF_ERREUR_BRUTE}'`) : "
        "le texte de l'exception Python part tel quel dans la réponse HTTP.",
        "",
        "| Fichier | `detail=str(e)` | Part | % cumulé |",
        "|---|---|---|---|",
    ]
    for l in lignes:
        gras = "**" if l["dans_80"] else ""
        sortie.append(f"| {gras}`{l['fichier']}`{gras} | {l['nb']} | {pct(l['part'])} % | "
                      f"{pct(l['cumul'])} %{l['marque']} |")
    sortie.append(f"| *Total* | *{total}* | | |")
    dans_80 = [l for l in lignes if l["dans_80"]]
    sortie += [
        "",
        f"**{len(dans_80)} fichiers sur {len(lignes)}** (en gras) portent {pct(dans_80[-1]['cumul'])} % "
        "des erreurs brutes.",
        "",
        "Sous le graphique, chaque fichier est désigné par son nom court (`treatments` = `routers/treatments.py`), "
        "pour que les étiquettes restent lisibles.",
        "",
        graphique("detail=str(e) par fichier (barres), % cumulé (ligne), seuil 80 %",
                  [Path(l["fichier"]).stem for l in lignes],
                  [l["part"] for l in lignes], [l["cumul"] for l in lignes]),
    ]
    return sortie


def bloc_genere():
    lignes = [
        DEBUT,
        "",
        *pareto_bugs(lire_regles_sonar(), lire_compteur_bugs()),
        "",
        *pareto_erreurs_brutes(compter_erreurs_brutes()),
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
            print("DIFFÉRENT : le bloc du document ne correspond plus aux sources (relancer avec --ecrire).")
            sys.exit(1)
        print("IDENTIQUE : le bloc du document correspond aux sources.")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
