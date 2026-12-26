# Interprétation v0 — Maintenabilité du backend (API FastAPI, `server/`)

**Responsable :** K (Khouloud Hammadi) · **Version mesurée :** tag `v0-baseline` (commit `86d6ff5`) · **Mesures exécutées le :** 01/12/2026 (par A, PR #3)
**Caractéristique ISO/IEC 25010:2023 :** maintenabilité. Sous-caractéristiques : modularité, réutilisabilité, analysabilité, modifiabilité, testabilité.

Ce document s'appuie **uniquement** sur les fichiers archivés dans `docs/mesures/v0/backend/` et `docs/mesures/v0/sonar/`, sur les versions d'outils de `contexte.md` et sur les commandes de `scripts/mesurer.sh`. Les commandes Radon, Lizard et cohesion sont lancées depuis la racine du code extrait du tag (`git archive v0-baseline`), sur le dossier `server`.

---

## 1. Synthèse

| Métrique | Valeur v0 | Outil (version) | Famille | Sous-caractéristique | Fichier source |
|---|---|---|---|---|---|
| Complexité cyclomatique (CC) moyenne par bloc | **B (6,0)** sur 161 blocs | Radon 6.0.1 | Orientée objet | Analysabilité, testabilité | `backend/radon-cc.txt` |
| CC maximale par fonction | **53** (`update_treatment_step`) | Radon 6.0.1 | Orientée objet | Analysabilité, testabilité | `backend/radon-cc.txt` |
| Fonctions avec CCN > 15 | **12** sur 153 | Lizard 1.26.1 | Orientée objet | Analysabilité, testabilité | `backend/lizard-total.txt`, `backend/lizard-alertes.txt` |
| Taille | 4 664 NLOC · CCN moyen 6,1 | Lizard 1.26.1 | Orientée objet | Analysabilité | `backend/lizard-total.txt` |
| Indice de maintenabilité (MI) le plus bas | **C (5,68)** `routers/treatments.py` | Radon 6.0.1 | Orientée objet | Analysabilité, modifiabilité | `backend/radon-mi.txt` |
| Cohésion des classes | 19 classes : 16 à 0 %, 2 à 100 %, 1 à 125 % | cohesion 1.2.0 | Orientée objet | Modularité | `backend/cohesion.txt` |
| Dette technique | **119 min** · ratio 0,0 % | SonarQube 26.11 | ISO 5055 | Maintenabilité (globale) | `sonar/mesures.txt` |
| Note de maintenabilité | **A** (`sqale_rating` = 1,0) | SonarQube 26.11 | ISO 5055 | Maintenabilité (globale) | `sonar/mesures.txt` |
| Duplication | **0,9 %** · 10 blocs | SonarQube 26.11 | ISO 5055 | Modifiabilité, réutilisabilité | `sonar/mesures.txt` |
| Couverture de tests | **0,0 %** (non mesurée, voir §4) | SonarQube 26.11 | ISO 5055 (rapportée par Sonar) | Testabilité | `sonar/mesures.txt` |

**Lecture d'ensemble.** Les indicateurs globaux sont bons : dette faible, duplication basse, note A, complexité moyenne B. Mais une moyenne cache les extrêmes. Le problème est **concentré** dans quelques fonctions très longues et très complexes, surtout dans `routers/treatments.py`. La testabilité n'a pas été mesurée : la couverture vaut 0 % parce qu'aucun rapport de couverture n'a été fourni à Sonar.

### Familles de métriques

Le classement suit la fiche de cadrage (`docs/fiche-de-cadrage.md`, outils de mesure prévus).

- **ISO 5055** : mesures produites par **SonarQube** (dette, note de maintenabilité, duplication, couverture).
- **Orientée objet** : métriques Python produites par **Radon, Lizard et cohesion** (complexité cyclomatique, indice de maintenabilité, taille, cohésion des classes). Cette famille est encore à compléter avec le nombre de classes, la profondeur d'héritage (DIT) et le couplage (`PLAN_EQUIPE.md` §3, tâches de K).
- **Application web** : aucune métrique backend de v0 ne relève de cette famille. Lighthouse, axe et la taille du bundle portent sur le frontend.

---

## 2. Détail par métrique

### 2.1 Radon — complexité cyclomatique (CC)

- **Ce que ça mesure.** Le nombre de chemins indépendants dans une fonction. On part de 1, puis on ajoute 1 pour chaque `if`, `elif`, `for`, `while`, `except`, `and`, `or` ou compréhension. Une CC de 53 veut dire 53 chemins différents à comprendre, et autant de cas de test au minimum pour tous les parcourir.
- **Commandes** (`scripts/mesurer.sh`, `mesurer_backend`) :
  ```bash
  radon cc server -s -a --total-average > radon-cc.txt
  radon cc server -s -j > radon-cc.json
  ```
- **Comment lire.** Rangs Radon : A (1–5) · B (6–10) · C (11–20) · D (21–30) · E (31–40) · F (41 et plus). Chaque ligne donne le type de bloc (`F` fonction, `M` méthode, `C` classe), la ligne de début, le nom, puis le rang et la valeur entre parenthèses.
- **Valeur v0.** 161 blocs analysés, moyenne **B (6,0)**. Répartition : A 100 · B 39 · C 13 · D 5 · E 3 · **F 1**. Au total, 22 blocs dépassent 10, 12 dépassent 15 et 9 dépassent 20. Seul bloc de rang F : `routers/treatments.py` `update_treatment_step` (**53**).
- **Interprétation.** 100 blocs sur 161 (62 %) sont simples (rang A). La moyenne B paraît donc acceptable, mais elle est tirée vers le bas par les nombreux petits blocs, comme les méthodes de `ml/model.py` à CC 1. Les 9 fonctions au-dessus de 20 sont celles qui coûtent cher à lire, à modifier et à tester. **C'est la valeur maximale, pas la moyenne, qui doit servir de cible** (seuil proposé : ≤ 15).

### 2.2 Lizard — CCN et NLOC

- **Ce que ça mesure.** Lizard calcule la même complexité cyclomatique, qu'il appelle **CCN**, avec une implémentation indépendante de Radon. Il donne aussi la taille de chaque fonction en **NLOC** (lignes de code sans les commentaires ni les lignes vides), son nombre de paramètres (`PARAM`) et sa longueur totale (`length`).
- **Commandes :**
  ```bash
  lizard -l python server --csv > lizard.csv
  lizard -l python server -C 15 -L 100 -w > lizard-alertes.txt
  lizard -l python server | tail -n 4 > lizard-total.txt
  ```
  `-C 15` signale les fonctions dont le CCN dépasse 15 ; `-L 100` signale celles de plus de 100 lignes.
- **Comment lire.** `lizard-total.txt` : NLOC total, NLOC moyen par fonction, CCN moyen, nombre de fonctions et nombre d'alertes au seuil CCN 15. `lizard-alertes.txt` : une ligne par fonction qui dépasse au moins un des deux seuils.
- **Valeur v0.** 4 664 NLOC · 153 fonctions · NLOC moyen 24,6 · CCN moyen **6,1** · **12** fonctions avec CCN > 15. Le fichier d'alertes contient **14** lignes, car 2 fonctions sont signalées seulement pour leur longueur : `uav.py` `upload_orthomosaic` (CCN 11, 107 lignes) et `services/orthomosaic.py` `inspect_and_preview` (CCN 12, 139 lignes).
- **Interprétation.** Les deux outils donnent **le même maximum (53)** pour `update_treatment_step`, ce qui renforce la confiance dans la mesure. Les fonctions complexes sont aussi longues : `ai_generate_treatment_plan` 135 NLOC, `smart_recommendation` 134, `process_operation_job` 131. Complexité et longueur s'additionnent : la fonction est à la fois difficile à comprendre (analysabilité) et risquée à modifier (modifiabilité).
- **Écart avec Radon.** Radon compte 161 blocs parce qu'il compte aussi les classes ; Lizard compte 153 fonctions.

### 2.3 Radon — indice de maintenabilité (MI)

- **Ce que ça mesure.** Un score par fichier, de 0 à 100. Il combine le volume de Halstead (quantité d'opérateurs et d'opérandes), la complexité cyclomatique, le nombre de lignes et la proportion de commentaires. Plus le score est haut, plus le fichier est facile à maintenir.
- **Commande :** `radon mi server -s > radon-mi.txt`
- **Comment lire.** Rangs Radon : A (MI > 19) · B (9 < MI ≤ 19) · C (MI ≤ 9).
- **Valeur v0.** 29 fichiers : 26 en A, 2 en B, **1 en C**. Les plus bas : `routers/treatments.py` **C (5,68)** · `routers/operations.py` B (9,89) · `services/operations.py` B (18,98) · `routers/analysis.py` A (19,25), juste au-dessus de la limite.
- **Interprétation.** Le MI confirme, par un autre calcul, les mêmes fichiers que la complexité. `treatments.py` cumule tous les facteurs défavorables : 733 lignes, des fonctions de CC 53, 40 et 28, et seulement 23 commentaires (3 % des lignes, `radon-raw.txt`). C'est un indicateur **composite**. Il sert à classer les fichiers, mais pas à expliquer pourquoi un fichier est mauvais : pour cela, il faut revenir à la CC et à la taille.

### 2.4 Radon — taille (contexte)

- **Commande :** `radon raw server -s > radon-raw.txt`
- **Valeur v0.** 6 088 LOC · 4 649 SLOC · 206 lignes de commentaires (environ 3 % des LOC). Ces chiffres sont le total de `radon-raw.txt`.
- **Interprétation.** Ce ne sont pas des métriques de qualité en soi. Elles donnent l'échelle : le backend Python compte environ 4 650 lignes de code, à comparer aux 13 585 lignes analysées par Sonar (voir §2.6).

### 2.5 cohesion — cohésion des classes (famille orientée objet)

- **Ce que ça mesure.** Pour chaque méthode, le pourcentage des attributs de la classe (`self.x`) qu'elle utilise. Le score de la classe est la moyenne de ses méthodes. Une classe **cohésive** a des méthodes qui travaillent sur les mêmes données : elle a une seule responsabilité. C'est l'idée inverse de **LCOM** (*Lack of Cohesion of Methods*), où une valeur haute signale un **manque** de cohésion. Ici, une valeur haute est donc bonne.
- **Commande :** `cohesion -d server > cohesion.txt`
- **Comment lire.** `Function: build 3/1 300.00%` signifie : la méthode `build` fait 3 références à des attributs, pour 1 attribut connu de la classe. `Total` donne la moyenne de la classe.
- **Valeur v0.** 19 classes. **16 à 0 %**, 2 à 100 % (`SpatialAttention`, `CBAM`), 1 à **125 %** (`ChannelAttention`). Les trois classes non nulles sont les couches du modèle dans `ml/model.py`.
- **Interprétation.**
  - **Les classes à 0 % ne sont pas un défaut.** Pour avoir une cohésion, il faut des méthodes qui manipulent des attributs. Or ces 16 classes n'ont pas de comportement propre :
    - **9 modèles Pydantic** de requête : `StepUpdate`, `FlightPlanRequest`, `UserRoleUpdateRequest` et les 6 `Operation…Request`. Ils décrivent seulement la forme des données reçues par l'API et n'ont aucune méthode.
    - **3 dataclasses** : `TreeHealth`, `CrownDetection` et `OrthomosaicMetadata`. Leur seule méthode, quand elles en ont une (`to_dict`), n'est comptée qu'avec 0 attribut connu (`0/0`).
    - **2 exceptions** (`CrownSegmentationUnavailable`, `OrthomosaicValidationError`) et **2 classes factices** (« stubs ») de test (`_StubLabels`, `_Stub`).

    Le README des mesures parle de classes « presque toutes » Pydantic ; plus exactement, il y en a 9 sur 16. Toutes sont des classes de données, ce qui justifie la même conclusion : la cohésion n'a pas de sens pour elles. **Il faut l'expliquer, pas le corriger.**
  - **125 % est un artefact de l'outil.** La méthode `build` crée des attributs qui ne sont pas déclarés dans `__init__`. L'outil compte donc plus de références que d'attributs connus (3/1 = 300 %), ce qui fait monter la moyenne au-dessus de 100 %.
  - **Limite structurelle.** Le backend est surtout écrit en **fonctions** : routers FastAPI et services sans classes. Toute la logique métier complexe (§3) échappe donc à la mesure de cohésion. C'est un constat, pas un défaut.

### 2.6 SonarQube — dette technique et note de maintenabilité

- **Ce que ça mesure.** Sonar applique ses règles (profil par défaut « Sonar way ») et estime, pour chaque problème de maintenabilité, le temps nécessaire pour le corriger. La somme donne la **dette** (`sqale_index`, en minutes). Le **ratio de dette** (`sqale_debt_ratio`) divise cette dette par le coût estimé de réécriture du code, soit 30 min par ligne selon le paramètre par défaut de SonarQube. La **note** (`sqale_rating`) découle de ce ratio : 1,0 = A (≤ 5 %), jusqu'à 5,0 = E.
- **Commandes** (`mesurer_sonar`) : analyse par le conteneur `sonarsource/sonar-scanner-cli:11.3`, puis lecture des résultats par l'API :
  ```bash
  docker run --rm -e SONAR_TOKEN -v "<code extrait>:/usr/src" sonarsource/sonar-scanner-cli:11.3 \
    -Dsonar.host.url=http://host.docker.internal:9000 -Dsonar.projectKey=oliveguard \
    -Dsonar.projectVersion=v0-baseline -Dsonar.sources=. \
    -Dsonar.exclusions="node_modules/**,dist/**,docs/**,**/*.keras,server/models/**" \
    -Dsonar.python.version=3.12 -Dsonar.scm.disabled=true -Dsonar.qualitygate.wait=true
  curl -s -u "$SONAR_TOKEN:" "http://localhost:9000/api/measures/component?component=oliveguard&metricKeys=ncloc,…,coverage,…"
  ```
- **Valeur v0.** Dette **119 min** · ratio **0,0 %** · note **A** · 27 *code smells* (`sonar/mesures.txt`). Sur 13 585 lignes, le ratio réel vaut 119 / (13 585 × 30) ≈ 0,03 %, ce que Sonar arrondit à 0,0 %.
- **Interprétation.** Selon Sonar, le code est « propre », alors que Radon et Lizard trouvent 12 fonctions au-dessus du seuil de complexité. L'écart s'explique par la façon dont la dette est calculée : elle n'additionne que le coût des problèmes **signalés par une règle**. Or les 55 problèmes ouverts viennent de 10 règles seulement, et **aucune ne porte sur la complexité** (`sonar/problemes-facettes.json`, facette `rules`). Les fonctions à CC 53 ou 40 n'ajoutent donc rien à la dette. **La note A ne dit rien de la complexité du backend.**

### 2.7 SonarQube — duplication

- **Ce que ça mesure.** La part des lignes qui appartiennent à un bloc copié ailleurs (`duplicated_lines_density`) et le nombre de ces blocs (`duplicated_blocks`).
- **Commande :** même analyse qu'au §2.6, métriques `duplicated_lines_density,duplicated_blocks`.
- **Valeur v0.** **0,9 %** · **10 blocs**.
- **Interprétation.** La duplication est basse : seuil proposé ≤ 3 %, déjà respecté. La modifiabilité n'est donc pas menacée par le copier-coller à l'échelle du projet. Les archives ne disent pas combien de ces 10 blocs se trouvent dans `server/` (voir §4).

### 2.8 SonarQube — couverture de tests

- **Ce que ça mesure.** Le pourcentage de lignes et de conditions exécutées par les tests automatisés. Sonar ne lance pas les tests lui-même : il **lit un rapport** produit par l'outil de test (`coverage.xml` de pytest-cov).
- **Commande :** même analyse qu'au §2.6, métrique `coverage`.
- **Valeur v0.** **0,0 %**.
- **Interprétation.** Cette valeur signifie « **couverture non mesurée** », et non « aucun test ». La commande du scanner ne fournit aucun rapport de couverture (pas de paramètre `sonar.python.coverage.reportPaths`) et `mesurer.sh` ne lance pas pytest. Pourtant, un fichier de test existe en v0 : `server/tests/test_uav_smoke.py`, 252 LOC, avec 9 fonctions `test_*` visibles dans `radon-cc.txt`. Le constat honnête est donc : la testabilité du backend **n'est pas mesurée** en v0, et les tests existants ne visent que le module UAV.

---

## 3. Points chauds

Calculs par fichier à partir de `backend/lizard.csv` : somme des CCN de toutes les fonctions du fichier, et NLOC des seules fonctions. MI tiré de `backend/radon-mi.txt`.

| Fichier | MI (Radon) | Fonctions | Somme CCN | CCN max | Fonctions CCN > 15 | NLOC des fonctions |
|---|---|---|---|---|---|---|
| `routers/treatments.py` | **C (5,68)** | 13 | **186** | **53** | 3 | 574 |
| `routers/operations.py` | B (9,89) | 12 | 99 | 20 | 1 | 459 |
| `services/operations.py` | B (18,98) | 13 | 98 | 34 | 2 | 369 |
| `routers/analysis.py` | A (19,25) | 3 | 76 | 39 | 2 | 275 |
| `routers/uav.py` | A (41,54) | 6 | 59 | 19 | 1 | 326 |
| *Backend entier* | — | 153 | 933 | — | 12 | 3 757 |

**`routers/treatments.py` est le point chaud principal :**
- un seul fichier sur 29 concentre **20 % de la complexité totale** du backend (186 / 933) ;
- il contient 3 des 12 fonctions au-dessus de CCN 15 ;
- il contient 3 des 9 fonctions au-dessus de CC 20 (Radon) : `update_treatment_step` F (53), `ai_generate_treatment_plan` E (40), `grove_timeline` D (28) ;
- il a le seul MI de rang C du backend.

**`update_treatment_step`** (`treatments.py`, l. 290–409) : CCN **53**, 104 NLOC, 120 lignes (`lizard.csv`). C'est la fonction la plus complexe du backend. Il faudrait au moins 53 cas de test pour parcourir chacun de ses chemins indépendants. Une CC de 53 indique qu'elle enchaîne de nombreuses décisions, et donc probablement plusieurs responsabilités dans une même fonction.

**Autres fonctions à surveiller** (CCN / NLOC, `lizard-alertes.txt`) :
- `ai_generate_treatment_plan` 40 / 135 (7 paramètres) ;
- `smart_recommendation` 39 / 134 ;
- `compute_operation_metrics` 34 / 63, la plus dense : CCN élevé pour peu de lignes ;
- `grove_timeline` 28 / 82 ;
- `process_operation_job` 26 / 131 ;
- `analyze_image` 24 / 95 ;
- `generate_flight_plan` 23 / 107 (9 paramètres) ;
- `segment_crowns` 23 / 92.

Les 5 fichiers du tableau contiennent 9 des 12 fonctions au-dessus de CCN 15. Les 3 autres sont `services/flight_planner.py` `generate_flight_plan`, `ml/tree_segmentation.py` `segment_crowns` et `anomaly.py` `compute_parcel_health` (16). La fréquence de modification de ces fichiers (analyse S3) dira lesquels traiter en priorité.

---

## 4. Limites de la mesure

1. **Les valeurs Sonar mélangent Python et TypeScript.** Sonar analyse tout le dépôt (`-Dsonar.sources=.`) : 13 585 lignes au total, alors que le backend Python en compte environ 4 650 (4 649 SLOC Radon, 4 664 NLOC Lizard). La dette (119 min), la note A, la duplication (0,9 %) et la couverture (0 %) **ne sont donc pas des valeurs du backend seul**. Sur les 55 problèmes ouverts, 17 sont en Python, 37 en TypeScript et 1 en HTML (`sonar/problemes-facettes.json`, facette `languages`). Pour la v1, il faudra lire ces mesures **sur le dossier `server`** pour pouvoir les comparer à v0 côté backend.
2. **La note de maintenabilité A est déjà atteinte en v0.** Une cible « note A » ne prouverait aucune amélioration : « un seuil que v0 respecte déjà ne prouve rien » (`PLAN_EQUIPE.md` §3, contrat qualité). Les cibles utiles pour le backend sont la **CC maximale par fonction** (53 → ≤ 15) et la **couverture** des points chauds. La duplication (0,9 % pour un seuil de 3 %) est dans le même cas que la note A.
3. **La couverture n'a jamais été mesurée.** Le 0 % vient de l'absence de rapport de couverture, pas de l'absence de tests (§2.8). Il existe un fichier de test en v0 (`test_uav_smoke.py`, 9 tests). Pour une vraie valeur « avant », il faudrait lancer pytest-cov sur `v0-baseline` et transmettre `coverage.xml` à Sonar, avec la même commande qu'en v1.
4. **Le code de test est inclus dans les mesures.** Radon, Lizard et cohesion analysent tout `server`, y compris `server/tests`. Cela ajoute 2 classes factices (« stubs ») à la cohésion et 13 blocs de CC 1 à 9 à la complexité (`radon-cc.txt`). L'effet sur les maximums est nul, mais il influence légèrement les moyennes. En v1, il y aura davantage de tests, donc il faudra soit les exclure, soit le signaler, pour que la comparaison reste juste.
5. **La cohésion mesure mal ce backend.** L'outil ignore le code écrit en fonctions, donne 0 % aux classes de données et peut dépasser 100 % (§2.5). Ce n'est pas LCOM au sens strict, mais une mesure de cohésion inspirée de la même idée.
6. **Les moyennes masquent la concentration.** CC moyenne B (6,0) et CCN moyen 6,1 paraissent corrects, alors que 9 fonctions dépassent 20. Il faut donc toujours lire les maximums et la répartition, pas la moyenne seule.
7. **Le Quality Gate Sonar est vert sans rien prouver.** Le Quality Gate par défaut ne vérifie que le « nouveau code », et celui-ci est vide lors d'une première analyse (`README.md` des mesures). D'où le Quality Gate personnalisé prévu en S6.
