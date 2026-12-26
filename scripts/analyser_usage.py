"""Score SUS et résultats des tâches, calculés depuis l'export du questionnaire (docs/usage/).

Même calcul pour v0 et v1 (règles dans docs/usage/questionnaire.md, « Calcul et rendu »).

Usage : python -I scripts/analyser_usage.py docs/usage/reponses-v0.csv
"""

import csv
import re
import statistics
import sys

# Valeurs critiques de Student à 95 % (bilatéral), par degré de liberté (n − 1).
STUDENT = {2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262}


def note(valeur):
    """« 5 — Tout à fait d'accord » → 5"""
    return int(re.match(r"\d", valeur).group())


def score_sus(notes):
    """Items impairs : note − 1 ; items pairs : 5 − note ; somme × 2,5."""
    if len(notes) != 10:
        raise SystemExit(f"{len(notes)} items SUS trouvés, 10 attendus")
    return 2.5 * sum(n - 1 if rang % 2 else 5 - n for rang, n in enumerate(notes, start=1))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    with open(sys.argv[1], encoding="utf-8", newline="") as fichier:
        reponses = list(csv.DictReader(fichier))

    scores = [score_sus([note(v) for c, v in r.items() if c.startswith("Échelle d'utilisabilité")]) for r in reponses]
    n, moyenne, ecart = len(scores), statistics.mean(scores), statistics.stdev(scores)
    marge = STUDENT[n - 1] * ecart / n ** 0.5
    print(f"Participants : {n}")
    print(f"SUS par participant : {scores}")
    print(f"SUS moyen : {moyenne:.1f} ; écart-type : {ecart:.1f} ; intervalle à 95 % : "
          f"{max(0, moyenne - marge):.1f} à {min(100, moyenne + marge):.1f}")

    total = 0
    for tache in ("T1", "T2", "T3", "T4"):
        resultats = [r[f"{tache} — Résultat"] for r in reponses]
        reussies = sum(r.startswith("Réussie") for r in resultats)
        sans_difficulte = resultats.count("Réussie")
        median = statistics.median(int(r[f"{tache} — Temps (secondes)"]) for r in reponses)
        total += reussies
        print(f"{tache} : réussie {reussies}/{n} (dont {sans_difficulte} sans difficulté) ; temps médian {median:.0f} s")
    print(f"Toutes tâches : {total}/{4 * n} réussies ({100 * total / (4 * n):.0f} %)")


if __name__ == "__main__":
    main()
