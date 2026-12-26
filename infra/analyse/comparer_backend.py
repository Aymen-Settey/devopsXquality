"""Compare les rapports backend produits par le conteneur d'analyse avec les rapports archivés de v0.

Usage : python -I comparer_backend.py <dossier_reference> <dossier_produit>
  ex. : python -I comparer_backend.py /depot/docs/mesures/v0/backend /resultats/v0-baseline/backend

Bibliothèque standard uniquement. Code de sortie : 0 si tout est identique, 1 sinon.

Normalisation, car v0 a été mesuré sous Windows et le conteneur tourne sous Linux :
- séparateurs de chemin : « server\\x.py » (Windows) et « server/x.py » (Linux) sont équivalents ;
- fins de ligne : CRLF et LF sont équivalentes ;
- ordre : os.walk ne parcourt pas les fichiers dans le même ordre selon le système. On compare donc
  bloc par bloc (un bloc = une ligne non indentée et les lignes indentées qui la suivent) ou ligne par ligne,
  sans tenir compte de l'ordre. Les valeurs elles-mêmes doivent être strictement identiques.
"""

import difflib
import json
import sys
from pathlib import Path


def normaliser_texte(texte):
    return texte.replace("\r\n", "\n").replace("\\", "/")


def blocs(texte):
    """Découpe en blocs : ligne non indentée + lignes indentées ou vides qui suivent. Renvoie la liste triée."""
    resultat, courant = [], []
    for ligne in normaliser_texte(texte).split("\n"):
        if ligne and not ligne[0].isspace():
            if courant:
                resultat.append("\n".join(courant).rstrip())
            courant = [ligne]
        else:
            courant.append(ligne)
    if courant:
        resultat.append("\n".join(courant).rstrip())
    return sorted(b for b in resultat if b)


def lignes(texte):
    return sorted(l for l in normaliser_texte(texte).split("\n") if l.strip())


def exact(texte):
    return [l for l in normaliser_texte(texte).rstrip("\n").split("\n")]


def json_normalise(texte):
    def norm(x):
        if isinstance(x, dict):
            return {norm(k): norm(v) for k, v in x.items()}
        if isinstance(x, list):
            return [norm(v) for v in x]
        if isinstance(x, str):
            return x.replace("\\", "/")
        return x
    donnees = norm(json.loads(texte))
    return json.dumps(donnees, sort_keys=True, indent=1, ensure_ascii=False).split("\n")


# Rapport → manière de le comparer
RAPPORTS = {
    "radon-cc.txt": blocs,
    "radon-cc.json": json_normalise,
    "radon-mi.txt": lignes,
    "radon-raw.txt": blocs,
    "lizard.csv": lignes,
    "lizard-alertes.txt": lignes,
    "lizard-total.txt": exact,
    "cohesion.txt": blocs,
    "oo-metriques.csv": exact,   # metriques_oo.py trie déjà sa sortie
}


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    reference, produit = Path(sys.argv[1]), Path(sys.argv[2])
    for dossier in (reference, produit):
        if not dossier.is_dir():
            print(f"ERREUR : dossier introuvable : {dossier}")
            sys.exit(1)
    ecarts = compares = 0
    for nom, methode in RAPPORTS.items():
        ref, prod = reference / nom, produit / nom
        if not ref.exists():
            print(f"{nom:20} NON COMPARÉ (absent de la référence {reference})")
            continue
        compares += 1
        if not prod.exists():
            print(f"{nom:20} MANQUANT dans {produit}")
            ecarts += 1
            continue
        a = methode(ref.read_text(encoding="utf-8"))
        b = methode(prod.read_text(encoding="utf-8"))
        if a == b:
            print(f"{nom:20} IDENTIQUE")
            continue
        ecarts += 1
        print(f"{nom:20} DIFFÉRENT")
        diff = list(difflib.unified_diff(a, b, "v0 archivé", "conteneur", lineterm="", n=0))
        for l in diff[:40]:
            print("    " + l)
        if len(diff) > 40:
            print(f"    … {len(diff) - 40} lignes de différence en plus")
    print()
    if not compares:
        # Ne jamais annoncer « identique » quand rien n'a été comparé
        print(f"ERREUR : aucun rapport de référence trouvé dans {reference} : rien n'a été comparé.")
        sys.exit(1)
    print(f"Rapports comparés : {compares}")
    print("Résultat : " + ("IDENTIQUE à v0 pour tous les rapports comparés." if not ecarts
                           else f"{ecarts} rapport(s) différent(s) ou manquant(s) : à expliquer, pas à masquer."))
    sys.exit(1 if ecarts else 0)


if __name__ == "__main__":
    main()
