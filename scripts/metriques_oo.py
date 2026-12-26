"""Métriques orientées objet d'un dossier Python : classes, DIT, NOC, couplage (type CBO).

Usage (depuis la racine du code à mesurer) :
    python -I scripts/metriques_oo.py server --etiquette "v0-baseline (86d6ff5)" \
        --csv oo-metriques.csv --txt oo-metriques.txt

Bibliothèque standard uniquement (ast) : le code analysé n'est jamais importé ni exécuté.

Règles de calcul :
- Classes : toutes les instructions `class`, y compris les classes imbriquées (dans une fonction
  ou une autre classe) et celles des tests, comme Radon, Lizard et cohesion.
- DIT (profondeur dans l'arbre d'héritage) : 0 sans classe de base (ou avec seulement `object`) ;
  une base du projet vaut 1 + son propre DIT ; une base externe (BaseModel, ValueError, Layer...)
  vaut 1 et on s'arrête là, car sa propre hiérarchie n'est pas visible. Avec plusieurs bases : le maximum.
- NOC (nombre d'enfants) : nombre de classes du projet qui héritent directement de la classe.
- Couplage (type CBO, sortant seulement) : nombre de cibles distinctes nommées dans la classe
  (bases, décorateurs, corps). Une cible est une autre classe du projet ou un module du projet
  importé dans le fichier. Les bibliothèques externes et la classe elle-même ne comptent pas.
"""

import argparse
import ast
import builtins
import csv
import hashlib
import platform
import statistics
from collections import Counter
from pathlib import Path


def nom_module(chemin_relatif):
    """server/routers/uav.py -> routers.uav ; server/ml/__init__.py -> ml."""
    parties = list(chemin_relatif.with_suffix("").parts)
    if parties[-1] == "__init__":
        parties.pop()
    return ".".join(parties)


def nom_pointe(noeud):
    """Name ou Attribute -> 'a.b.c' ; autre expression -> None."""
    morceaux = []
    while isinstance(noeud, ast.Attribute):
        morceaux.append(noeud.attr)
        noeud = noeud.value
    if isinstance(noeud, ast.Name):
        morceaux.append(noeud.id)
        return ".".join(reversed(morceaux))
    return None


class Classe:
    def __init__(self, module, fichier, qualnom, noeud):
        self.module = module
        self.fichier = fichier
        self.qualnom = qualnom          # ex. test_uav_smoke.test_x.<locals>._Stub
        self.nom = noeud.name
        self.noeud = noeud
        self.bases_projet = []          # objets Classe
        self.bases_externes = []        # noms pointés (str)
        self.cibles = set()             # "classe:<qualnom>" ou "module:<nom>"
        self.dit = None

    @property
    def cle(self):
        return f"{self.module}.{self.qualnom}" if self.module else self.qualnom


def collecter_classes(arbre, module, fichier):
    """Parcourt l'arbre en gardant le chemin (classes, fonctions) pour nommer les classes imbriquées."""
    trouvees = []

    def visiter(noeud, chemin):
        for enfant in ast.iter_child_nodes(noeud):
            if isinstance(enfant, ast.ClassDef):
                qualnom = ".".join(chemin + [enfant.name])
                trouvees.append(Classe(module, fichier, qualnom, enfant))
                visiter(enfant, chemin + [enfant.name])
            elif isinstance(enfant, (ast.FunctionDef, ast.AsyncFunctionDef)):
                visiter(enfant, chemin + [enfant.name, "<locals>"])
            else:
                visiter(enfant, chemin)

    visiter(arbre, [])
    return trouvees


def resoudre_import_relatif(module, est_paquet, niveau, cible):
    """from ..x import y dans le module a.b.c -> a.x (niveau 2)."""
    paquet = module.split(".") if module else []
    if not est_paquet:
        paquet = paquet[:-1]
    if niveau > 1:
        paquet = paquet[: len(paquet) - (niveau - 1)]
    if cible:
        paquet = paquet + cible.split(".")
    return ".".join(paquet)


def table_des_noms(arbre, module, est_paquet, modules_projet, classes_par_module):
    """Nom local -> cible du projet ('classe:<cle>' ou 'module:<nom>'), d'après les imports et les classes du fichier."""
    table = {}
    for c in classes_par_module.get(module, {}).values():
        table[c.nom] = f"classe:{c.cle}"
    for noeud in ast.walk(arbre):
        if isinstance(noeud, ast.Import):
            for alias in noeud.names:
                if alias.asname:
                    if alias.name in modules_projet:
                        table[alias.asname] = f"module:{alias.name}"
                else:
                    racine = alias.name.split(".")[0]
                    if racine in modules_projet:
                        table[racine] = f"module:{racine}"
        elif isinstance(noeud, ast.ImportFrom):
            source = noeud.module or ""
            if noeud.level:
                source = resoudre_import_relatif(module, est_paquet, noeud.level, noeud.module)
            for alias in noeud.names:
                local = alias.asname or alias.name
                sous_module = f"{source}.{alias.name}" if source else alias.name
                if sous_module in modules_projet:
                    table[local] = f"module:{sous_module}"
                elif source in modules_projet:
                    classe = classes_par_module.get(source, {}).get(alias.name)
                    table[local] = f"classe:{classe.cle}" if classe else f"module:{source}"
    return table


def type_de_classe(c, exceptions_projet):
    decorateurs = {(nom_pointe(d.func if isinstance(d, ast.Call) else d) or "").split(".")[-1]
                   for d in c.noeud.decorator_list}
    noms_bases = [b.split(".")[-1] for b in c.bases_externes]
    if "dataclass" in decorateurs:
        return "dataclass"
    if "BaseModel" in noms_bases:
        return "pydantic"
    exc_builtin = any(isinstance(getattr(builtins, n, None), type) and issubclass(getattr(builtins, n), BaseException)
                      for n in noms_bases)
    if exc_builtin or any(p.cle in exceptions_projet for p in c.bases_projet):
        return "exception"
    return "autre"


def calculer_dit(c, en_cours=()):
    if c.dit is not None:
        return c.dit
    if c.cle in en_cours:       # héritage circulaire : impossible en Python valide, simple garde-fou
        return 0
    profondeurs = [1 + calculer_dit(p, en_cours + (c.cle,)) for p in c.bases_projet]
    profondeurs += [1 for b in c.bases_externes if b != "object"]
    c.dit = max(profondeurs, default=0)
    return c.dit


def analyser(source):
    racine = Path(source)
    fichiers = sorted(racine.rglob("*.py"), key=lambda p: p.relative_to(racine).as_posix())
    arbres, modules = {}, {}
    for f in fichiers:
        rel = f.relative_to(racine)
        module = nom_module(rel)
        arbres[module] = ast.parse(f.read_bytes(), filename=rel.as_posix())  # bytes : encodage lu dans le fichier
        modules[module] = (rel.as_posix(), f.name == "__init__.py")
    modules_projet = set(modules) | {m.split(".")[0] for m in modules}

    toutes, classes_par_module = [], {}
    for module, arbre in arbres.items():
        trouvees = collecter_classes(arbre, module, modules[module][0])
        toutes += trouvees
        # Une classe imbriquée est visible par son nom simple dans son fichier ; la classe de premier niveau l'emporte.
        par_nom = {}
        for c in sorted(trouvees, key=lambda c: "<locals>" not in c.qualnom):
            par_nom[c.nom] = c
        classes_par_module[module] = par_nom
    par_cle = {c.cle: c for c in toutes}

    for module, arbre in arbres.items():
        table = table_des_noms(arbre, module, modules[module][1], modules_projet, classes_par_module)
        for c in (c for c in toutes if c.module == module):
            for base in c.noeud.bases:
                nom = nom_pointe(base) or ast.unparse(base)
                cible = table.get(nom)
                if cible is None and "." in nom:                       # module_du_projet.Classe
                    tete, _, queue = nom.rpartition(".")
                    mod = table.get(tete, "")
                    if mod.startswith("module:"):
                        classe = classes_par_module.get(mod[7:], {}).get(queue)
                        cible = f"classe:{classe.cle}" if classe else None
                if cible and cible.startswith("classe:"):
                    c.bases_projet.append(par_cle[cible[7:]])
                else:
                    c.bases_externes.append(nom)
            noeuds = list(c.noeud.bases) + list(c.noeud.keywords) + list(c.noeud.decorator_list) + list(c.noeud.body)
            sous_noeuds = [s for n in noeuds for s in ast.walk(n)]
            # 1) module_du_projet.Classe compte comme la classe, pas comme le module
            ignores = set()
            for s in sous_noeuds:
                if isinstance(s, ast.Attribute) and isinstance(s.value, ast.Name):
                    mod = table.get(s.value.id, "")
                    classe = classes_par_module.get(mod[7:], {}).get(s.attr) if mod.startswith("module:") else None
                    if classe:
                        c.cibles.add(f"classe:{classe.cle}")
                        ignores.add(id(s.value))
            # 2) tout autre nom qui désigne une classe ou un module du projet
            for s in sous_noeuds:
                if isinstance(s, ast.Name) and s.id in table and id(s) not in ignores:
                    c.cibles.add(table[s.id])
            c.cibles.discard(f"classe:{c.cle}")

    for c in toutes:
        calculer_dit(c)
    noc = Counter(p.cle for c in toutes for p in c.bases_projet)
    exceptions_projet = set()
    for c in sorted(toutes, key=lambda c: c.dit):   # les parents (DIT plus faible) d'abord
        if type_de_classe(c, exceptions_projet) == "exception":
            exceptions_projet.add(c.cle)

    lignes = []
    for c in sorted(toutes, key=lambda c: (c.fichier, c.noeud.lineno)):
        lignes.append({
            "fichier": c.fichier,
            "ligne": c.noeud.lineno,
            "classe": c.qualnom,
            "type": type_de_classe(c, exceptions_projet),
            "bases_projet": " ".join(p.cle for p in c.bases_projet),
            "bases_externes": " ".join(c.bases_externes),
            "dit": c.dit,
            "noc": noc.get(c.cle, 0),
            "cbo": len(c.cibles),
            "references": " ".join(sorted(c.cibles)),
        })
    return lignes, len(fichiers)


def repartition(valeurs):
    return " · ".join(f"{v} : {n}" for v, n in sorted(Counter(valeurs).items()))


def ecrire_resume(chemin, lignes, nb_fichiers, args):
    sha = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    dit = [l["dit"] for l in lignes]
    noc = [l["noc"] for l in lignes]
    cbo = [l["cbo"] for l in lignes]
    t = []
    t.append("# Métriques orientées objet (backend)")
    t.append(f"Version mesurée : {args.etiquette}")
    t.append("Outil : scripts/metriques_oo.py (bibliothèque standard, module ast)")
    t.append(f"SHA-256 du script : {sha}")
    t.append(f"Python : {platform.python_version()} (3.12 ou plus requis : le code v0 utilise la syntaxe f-string de Python 3.12)")
    t.append("Extraction : git archive <tag> | tar -x -C <dossier temporaire>, puis commande lancée depuis ce dossier")
    t.append(f"Commande : python -I scripts/metriques_oo.py {args.source} --etiquette \"{args.etiquette}\" "
             f"--csv {Path(args.csv).name} --txt {Path(args.txt).name}")
    t.append("")
    t.append(f"Fichiers analysés : {nb_fichiers}")
    t.append(f"Classes : {len(lignes)}")
    t.append(f"Par type : {repartition(l['type'] for l in lignes)}")
    t.append("")
    t.append(f"DIT (profondeur d'héritage) — répartition : {repartition(dit)}")
    if lignes:
        t.append(f"DIT max : {max(dit)} · moyenne : {statistics.mean(dit):.2f}")
        t.append(f"Classes héritant d'une autre classe du projet : {sum(1 for l in lignes if l['bases_projet'])}")
        t.append(f"Bases externes : {repartition(b for l in lignes for b in l['bases_externes'].split())}")
        t.append("")
        t.append(f"NOC (nombre d'enfants) — répartition : {repartition(noc)}")
        t.append(f"NOC max : {max(noc)}")
        t.append("")
        t.append(f"Couplage (type CBO, sortant) — répartition : {repartition(cbo)}")
        t.append(f"CBO max : {max(cbo)} · moyenne : {statistics.mean(cbo):.2f}")
        t.append("Classes avec CBO > 0 :")
        for l in sorted(lignes, key=lambda l: (-l["cbo"], l["fichier"], l["ligne"])):
            if l["cbo"]:
                t.append(f"  {l['fichier']} {l['classe']} : {l['cbo']} ({l['references']})")
    Path(chemin).write_text("\n".join(t) + "\n", encoding="utf-8", newline="\n")


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("source", help="dossier Python à analyser (ex. server)")
    p.add_argument("--csv", required=True, help="tableau détaillé, une ligne par classe")
    p.add_argument("--txt", required=True, help="résumé avec la commande et la version de l'outil")
    p.add_argument("--etiquette", default="non précisée", help="version mesurée, ex. 'v0-baseline (86d6ff5)'")
    args = p.parse_args()

    lignes, nb_fichiers = analyser(args.source)
    with open(args.csv, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(lignes[0].keys()) if lignes else ["classe"], lineterminator="\n")
        w.writeheader()
        w.writerows(lignes)
    ecrire_resume(args.txt, lignes, nb_fichiers, args)
    print(Path(args.txt).read_text(encoding="utf-8"))


if __name__ == "__main__":
    main()
