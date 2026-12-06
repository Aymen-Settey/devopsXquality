# Analyze — Pareto et points chauds : maintenabilité du backend

**Responsable :** K (Khouloud Hammadi) · **Version analysée :** tag `v0-baseline` (commit `86d6ff5`) · **Phase DMAIC :** Analyze (§3.1 et §3.3)
**Données :** uniquement les rapports archivés de la phase Measure (`docs/mesures/v0/`), sans nouvelle mesure.

## Méthode

Le Pareto est fait **par fréquence et par gravité** :
- **(a) par fichier.** L'indicateur est la **complexité en excès** : pour chaque fonction de CCN > 15, on compte de combien elle dépasse 15, puis on additionne par fichier. Une fonction de CCN 53 pèse donc 38, une fonction de CCN 16 pèse 1 : cet indicateur combine le nombre de fonctions trop complexes et leur gravité. La gravité est aussi donnée par le **rang Radon** de chaque fonction : C (11–20), D (21–30), E (31–40), F (41 et plus).
- **(b) par type de défaut**, comme demandé pour cette analyse : fonctions trop complexes (CCN > 15), trop longues (NLOC > 60), avec trop de paramètres (> 5), et problèmes Sonar Python, règle par règle.
- **(c) par type de défaut, maintenabilité seule.** Ce sont les mêmes types sans les problèmes Sonar, qui ne relèvent pas de la maintenabilité (voir « Lecture »).

Les seuils sont ceux du contrat qualité (`docs/contrat-qualite.md`, §2) et de `scripts/mesurer.sh` (`lizard -C 15`). La ligne des 80 % marque le premier élément où le pourcentage cumulé atteint 80 % ; les éléments en gras sont ceux nécessaires pour l'atteindre.

**Commande** (Python 3.8 ou plus, bibliothèque standard, depuis la racine du dépôt) :

```bash
python -I scripts/pareto_backend.py --ecrire     # régénère le bloc ci-dessous à partir des rapports v0
python -I scripts/pareto_backend.py --verifier   # IDENTIQUE si ce document correspond toujours aux rapports
```

Le script lit seulement `docs/mesures/v0/backend/lizard.csv`, `docs/mesures/v0/backend/radon-cc.json` et `docs/mesures/v0/sonar/problemes-facettes.json`. Tous les chiffres entre les deux marqueurs sont produits par le script.

## Résultats

<!-- DÉBUT du bloc généré par scripts/pareto_backend.py : ne pas modifier à la main -->

Données : 153 fonctions dans `lizard.csv` (tout `server/`, tests compris) · 17 problèmes Sonar en Python, répartis sur 3 règles.

### (a) Pareto par fichier : complexité en excès (CCN − 15)

Excès d'un fichier = somme de (CCN − 15) sur ses fonctions de CCN > 15. Il pèse à la fois le nombre de fonctions trop complexes et leur gravité.

| Fichier | Excès de CCN | Part | % cumulé | Fonctions CCN > 15 | CCN max | Gravité (rangs Radon) |
|---|---|---|---|---|---|---|
| **`routers/treatments.py`** | 76 | 46,1 % | 46,1 % | 3 | 53 | F 1 · E 1 · D 1 |
| **`routers/analysis.py`** | 33 | 20,0 % | 66,1 % | 2 | 39 | E 1 · D 1 |
| **`services/operations.py`** | 30 | 18,2 % | 84,2 % ← 80 % | 2 | 34 | E 1 · D 1 |
| `ml/tree_segmentation.py` | 8 | 4,8 % | 89,1 % | 1 | 23 | D 1 |
| `services/flight_planner.py` | 8 | 4,8 % | 93,9 % | 1 | 23 | D 1 |
| `routers/operations.py` | 5 | 3,0 % | 97,0 % | 1 | 20 | C 1 |
| `routers/uav.py` | 4 | 2,4 % | 99,4 % | 1 | 19 | C 1 |
| `anomaly.py` | 1 | 0,6 % | 100,0 % | 1 | 16 | C 1 |
| *Total* | *165* | | | *12* | | *F 1 · E 3 · D 5 · C 3* |

**3 fichiers sur 8** (en gras) portent 84,2 % de l'excès de complexité du backend.

```mermaid
xychart-beta
    title "Excès de CCN par fichier (barres) et % cumulé (ligne) ; seuil 80 %"
    x-axis ["routers/treatments.py", "routers/analysis.py", "services/operations.py", "ml/tree_segmentation.py", "services/flight_planner.py", "routers/operations.py", "routers/uav.py", "anomaly.py"]
    y-axis "% du total" 0 --> 100
    bar [46.1, 20.0, 18.2, 4.8, 4.8, 3.0, 2.4, 0.6]
    line [46.1, 66.1, 84.2, 89.1, 93.9, 97.0, 99.4, 100.0]
    line [80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0]
```

### (b) Pareto par type de défaut, problèmes Sonar Python compris

| Type de défaut | Occurrences | Part | % cumulé | Gravité | Source |
|---|---|---|---|---|---|
| **Fonction trop longue (NLOC > 60)** | 17 | 30,9 % | 30,9 % | rangs Radon : F 1 · E 3 · D 5 · C 6 · B 2 | `lizard.csv`, `radon-cc.json` |
| **Fonction trop complexe (CCN > 15)** | 12 | 21,8 % | 52,7 % | rangs Radon : F 1 · E 3 · D 5 · C 3 | `lizard.csv`, `radon-cc.json` |
| **Problème Sonar `python:S2245`** | 10 | 18,2 % | 70,9 % | sévérité par règle non archivée | `problemes-facettes.json` |
| **Trop de paramètres (> 5)** | 9 | 16,4 % | 87,3 % ← 80 % | rangs Radon : E 2 · D 2 · C 2 · B 1 · A 2 | `lizard.csv`, `radon-cc.json` |
| Problème Sonar `python:S7499` | 6 | 10,9 % | 98,2 % | sévérité par règle non archivée | `problemes-facettes.json` |
| Problème Sonar `python:S8392` | 1 | 1,8 % | 100,0 % | sévérité par règle non archivée | `problemes-facettes.json` |
| *Total* | *55* | | | | |

**4 types sur 6** (en gras) font 87,3 % des occurrences. Une même fonction peut compter dans plusieurs types (par exemple trop complexe **et** trop longue).

```mermaid
xychart-beta
    title "Occurrences par type (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["NLOC > 60", "CCN > 15", "S2245", "PARAM > 5", "S7499", "S8392"]
    y-axis "% du total" 0 --> 100
    bar [30.9, 21.8, 18.2, 16.4, 10.9, 1.8]
    line [30.9, 52.7, 70.9, 87.3, 98.2, 100.0]
    line [80.0, 80.0, 80.0, 80.0, 80.0, 80.0]
```

### (c) Pareto par type de défaut, maintenabilité seule (Lizard)

| Type de défaut | Occurrences | Part | % cumulé | Gravité | Source |
|---|---|---|---|---|---|
| **Fonction trop longue (NLOC > 60)** | 17 | 44,7 % | 44,7 % | rangs Radon : F 1 · E 3 · D 5 · C 6 · B 2 | `lizard.csv`, `radon-cc.json` |
| **Fonction trop complexe (CCN > 15)** | 12 | 31,6 % | 76,3 % | rangs Radon : F 1 · E 3 · D 5 · C 3 | `lizard.csv`, `radon-cc.json` |
| **Trop de paramètres (> 5)** | 9 | 23,7 % | 100,0 % ← 80 % | rangs Radon : E 2 · D 2 · C 2 · B 1 · A 2 | `lizard.csv`, `radon-cc.json` |
| *Total* | *38* | | | | |

**3 types sur 3** (en gras) font 100,0 % des occurrences. Une même fonction peut compter dans plusieurs types (par exemple trop complexe **et** trop longue).

```mermaid
xychart-beta
    title "Défauts de maintenabilité par type (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["NLOC > 60", "CCN > 15", "PARAM > 5"]
    y-axis "% du total" 0 --> 100
    bar [44.7, 31.6, 23.7]
    line [44.7, 76.3, 100.0]
    line [80.0, 80.0, 80.0]
```

### Concentration

21 fonctions distinctes sur 153 ont au moins un des trois défauts de (c). 12 d'entre elles (57,1 %) sont dans les 3 fichiers des 80 % de (a) : `routers/treatments.py`, `routers/analysis.py`, `services/operations.py`.

<!-- FIN du bloc généré -->

## Lecture

- **Les problèmes Sonar Python ne sont pas des défauts de maintenabilité.** L'archive v0 ne donne que leur nombre par règle (facette `rules`), sans leur qualité ni leur sévérité. L'API publique de SonarQube Cloud (projet `Aymen-Settey_devopsXquality`, consultée le 06/12/2026) trouve les **mêmes nombres** (10, 6, 1) et les classe ainsi :

  | Règle | Problèmes | Qualité · sévérité (SonarQube Cloud) | Où | Ce que la règle signale |
  |---|---|---|---|---|
  | `python:S2245` | 10 | Sécurité · MEDIUM | `server/seed.py` (10 sur 10) | Générateur pseudo-aléatoire utilisé dans un contexte qui pourrait être sensible |
  | `python:S7499` | 6 | Fiabilité · HIGH | `routers/weather.py` 3, `routers/treatments.py` 2, `routers/analysis.py` 1 | Client HTTP synchrone dans une fonction `async` : il bloque la boucle d'événements |
  | `python:S8392` | 1 | Sécurité · BLOCKER | `server/main.py` | Application liée à toutes les interfaces réseau |

  Ils relèvent donc de la sécurité (M) et de la fiabilité (L), et sont transmis à leurs responsables. **Pour la maintenabilité, le Pareto à retenir est (c), et surtout (a).**
- **(a) est le résultat principal.** 3 fichiers sur 8 portent 84,2 % de l'excès de complexité. Les mêmes fichiers concentrent aussi les rangs les plus graves : le seul rang F et les 3 rangs E.
- **(c) n'a que 3 types, donc peu de pouvoir de tri.** Les trois défauts se recouvrent, puisque les fonctions les plus complexes sont aussi les plus longues. Le paragraphe « Concentration » le montre : 12 des 21 fonctions touchées sont dans les 3 fichiers des 80 % de (a). Traiter ces 3 fichiers traite donc la majorité des trois types à la fois.
- **Limites.**
  - Les rapports couvrent tout `server/`, tests compris ; aucun test n'a de défaut au-dessus des seuils (`lizard.csv`).
  - Le rang Radon et le CCN de Lizard sont deux calculs indépendants de la même complexité ; le rang sert ici de mesure de gravité.

## Points chauds : « mal noté » × « souvent modifié » (§3.3)

| Fichier | MI (Radon) | Excès de CCN · part (a) | Fonctions CCN > 15 | Retravaillé dans le PRD (§10) | Décision |
|---|---|---|---|---|---|
| `routers/treatments.py` | **C (5,68)** | 76 · 46,1 % | 3 | **Oui**, v0.9 | **À traiter**, priorité 1 |
| `routers/analysis.py` | A (19,25) | 33 · 20,0 % | 2 | Non | **À traiter**, priorité 2 |
| `services/operations.py` | B (18,98) | 30 · 18,2 % | 2 | Non | **À traiter**, priorité 3 |
| `routers/operations.py` | B (9,89) | 5 · 3,0 % | 1 | Non | À traiter ensuite : MI juste au-dessus du rang C |
| `routers/uav.py` | A (41,54) | 4 · 2,4 % | 1 | **Oui**, v1.0 | À traiter ensuite : contient la fonction la plus longue du backend (`analyze_inspection`, 135 NLOC, `lizard.csv`) |
| `ml/tree_segmentation.py` | A (59,07) | 8 · 4,8 % | 1 | Non | **Laissé en l'état** |
| `services/flight_planner.py` | A (57,42) | 8 · 4,8 % | 1 | Non | **Laissé en l'état** |
| `anomaly.py` | A (72,31) | 1 · 0,6 % | 1 | Non | **Laissé en l'état** |

Sources : MI dans `docs/mesures/v0/backend/radon-mi.txt` ; excès et nombre de fonctions dans le bloc généré ci-dessus ; itérations dans `docs/PRD.fr.md`, §10.

L'ancien dépôt est disponible, mais son historique ne permet pas de mesurer une fréquence de modification : 8 commits sur 3 jours, dont un lot unique de 158 fichiers et 28 309 lignes (`docs/mesures/v0/dora.md`). Les fichiers les plus modifiés (3 fois) y sont `server/adminsdk.json`, `.gitignore`, `README.md` et `pages/Dashboard.tsx` : des commits d'import et de retrait de secrets, pas l'évolution du code. Comme indicateur de remplacement, j'utilise les itérations récentes décrites dans le PRD (§10).
- **v0.9 (suivi des traitements).** L'archivage, la confirmation manuelle de fin de plan, la complétion d'étape avec GPS et la révision des plans IA correspondent aux routes de `routers/treatments.py`. Le calcul de distance GPS (`haversine_meters`, l. 347) a même été ajouté **dans** `update_treatment_step`, la fonction de CC 53.
- **v1.0 (module UAV).** Le cycle de vie des missions et le téléversement d'artefacts correspondent à `routers/uav.py`.

Les points chauds sont donc désignés par la **complexité mesurée**, et le PRD confirme qualitativement que le premier d'entre eux, `routers/treatments.py`, est aussi le plus retravaillé.

**Fichiers mal notés laissés en l'état, et pourquoi :**
- **`services/flight_planner.py`** (`generate_flight_plan`, CCN 23). Ensemble, ce fichier et `ml/tree_segmentation.py` ne font que 9,6 % de l'excès. C'est aussi le **seul fichier mal noté déjà couvert par des tests** : 3 tests `test_flight_planner_*` dans `server/tests/test_uav_smoke.py`. Son MI est en A (57,42).
- **`ml/tree_segmentation.py`** (`segment_crowns`, CCN 23). C'est un traitement d'images du module de vision. Le modifier sans jeu d'images de référence risquerait de changer les résultats du modèle, ce qui sort du périmètre « zéro fonctionnalité ». Son MI est en A (59,07).
- **`anomaly.py`** (`compute_parcel_health`, CCN 16) : 1 point au-dessus du seuil, soit 0,6 % de l'excès, avec un MI en A (72,31).

**Conséquence pour le contrat qualité (tranché).** Sur tout `server/`, laisser ces 3 fichiers en l'état rendrait la cible « CC max ≤ 15 » impossible à atteindre (CCN 23 dans deux d'entre eux). Les lignes « CC max ≤ 15 » et « NLOC max ≤ 60 » de `docs/contrat-qualite.md` (§2) portent donc sur les **5 points chauds**, et non sur tout `server/`.

## Conclusion

- **La complexité du backend est concentrée.** 3 fichiers (`routers/treatments.py`, `routers/analysis.py`, `services/operations.py`) portent 84,2 % de l'excès de complexité, et ils contiennent le seul rang F et les 3 rangs E. `routers/treatments.py` seul en porte 46,1 % et a le seul MI de rang C.
- **L'effort d'amélioration commence par ces 3 fichiers**, dans cet ordre : c'est le plan d'action (`plan-action-backend.md`).
- **Les 17 problèmes Sonar Python sont de la sécurité et de la fiabilité**, pas de la maintenabilité : ils sont transmis à M et à L.
- **Les causes de ces défauts** sont analysées dans `ishikawa-backend.md`.
