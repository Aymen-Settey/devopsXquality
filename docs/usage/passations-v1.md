# Évaluation d'usage v1 — passations réelles

> Animateur : L (Ala Eddine Guidara), 26/12/2026. Version testée : commit `642c47e`, sur la pile locale (`docker compose up`, http://localhost:3000), avec le compte de démonstration. Protocole : `docs/usage/questionnaire.md`, le même qu'en v0. Réponses : `reponses-v1.csv`. Calcul : `python -I scripts/analyser_usage.py docs/usage/reponses-v1.csv`.

## 1. Résultats

| Mesure | v0 (5 participants) | **v1 (3 participants)** | Cible | Lecture |
|---|---|---|---|---|
| SUS moyen | 62,5 (IC 95 % : 34,1 à 90,9) | **76,7** (écart-type 11,3 ; IC 95 % : 48,7 à 100) | ≥ 68 | moyenne au-dessus de la cible, **mais non concluante** (voir § 2) |
| Tâches T1 à T4 réussies | 18/20 (90 %) | **12/12 (100 %)**, toutes sans difficulté | ≥ 95 % (19/20) | favorable mais **non concluant** : 3 participants sur les 5 du contrat |
| Temps médian de T3 | 150 s | **51 s** | ≤ 120 s | favorable mais **non concluant** : 3 participants sur les 5 du contrat |
| Temps médians T1 · T2 · T4 | 118 · 100 · 164 s | 31 · 12 · 22 s | — | — |

| Participant | Profil | SUS | Gêne citée | Recommande |
|---|---|---|---|---|
| P1 | Étudiant · application agricole : parfois · aisance 4/5 | 77,5 | T3 : le bouton « + Register New Grove » | Oui |
| P2 | Étudiant · parfois · 3/5 | 87,5 | rien | Oui |
| P3 | Étudiant · parfois · 4/5 | 65,0 | rien | Oui |

## 2. Limites (à lire avant toute comparaison)

- **3 participants au lieu des 5 du contrat.** L'intervalle à 95 % du SUS (48,7 à 100) contient des valeurs sous 68 : la cible n'est pas démontrée. Les intervalles de v0 et de v1 se chevauchent largement, ce qui interdit de conclure statistiquement à une amélioration.
- **Profil unique : 3 étudiants**, aucun oléiculteur. En v0, un oléiculteur avait abandonné T3. Le résultat ne vaut pas pour le public visé.
- **Passations animées et saisies par L**, sans le formulaire Google de v0. Les réponses ont été notées par l'animateur, puis recopiées dans `reponses-v1.csv` avec les colonnes de v0. La colonne d'horodatage est vide : elle était remplie par le formulaire.
- **Temps** : chronomètre au centième (format mm:ss:cc), arrondi à la seconde la plus proche, car le script lit des secondes entières.
- **Saisie SUS de P2** : deux réponses (Q1 et Q9) avaient été transmises deux fois avec des valeurs différentes. Le participant a confirmé Q1 = 4 et Q9 = 5. Le score est le même dans les deux cas.
- **Données qui s'accumulent** : chaque participant voit les analyses et traitements créés par les précédents. T2 (« retrouver une analyse ») en est un peu facilitée.

## 3. Irritant observé

P1 a réussi T3 en 38 s, mais l'a cité comme ce qui l'a le plus gêné. L'élément montré est le bouton « + Register New Grove » qui, dans le code, est sur la page de la carte satellite (`components/satellite/GroveSidebar.tsx`), pas sur la page des traitements. **Hypothèse non confirmée par P1** : il est passé par la carte et s'est demandé s'il devait créer la parcelle avant d'enregistrer le traitement. Le libellé anglais (*grove*) diffère aussi du mot de la consigne (« parcelle »).
