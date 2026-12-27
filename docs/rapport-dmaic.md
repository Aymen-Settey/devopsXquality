# Rapport DMAIC — OliveGuard

**Module :** DevOps & IaC × Qualité du Logiciel — ISAMM, 3INLOG, 2026-2027  
**Équipe :** Aymen Settey (chef de projet), Ala Eddine Guidara, Khouloud Hammadi, Malek Fitouri  
**Dépôt :** https://github.com/Aymen-Settey/devopsXquality  
**Date :** 27 décembre 2026  
**Versions comparées :** v0 = tag `v0-baseline` (`86d6ff5`) ; v1 = commit `642c47e`, code gelé pour `v1-final`

> **Règle du projet : zéro nouvelle fonctionnalité.** Tout ce qui change entre v0 et v1 répond à un défaut mesuré, numéroté `PA-xx` dans le [plan d'action](analyse/plan-action.md).

## Résumé

OliveGuard aide les oléiculteurs à reconnaître les maladies de l'olivier à partir d'une photo. L'application fonctionnait, mais sur un seul poste, presque sans test, sans pipeline et avec quatre secrets publiés dans l'historique Git.

| | v0 | v1 |
|---|---|---|
| Installation | 16 étapes, 1 h 29 | 3 étapes |
| Tests automatisés | 1 fichier, jamais versionné dans l'ancien dépôt | 513 tests (API) et 166 (interface) |
| Bugs SonarQube | 16 (note C) | 0 (note A) |
| Complexité maximale d'une fonction, points chauds de l'API | 53 | 15 |
| Services externes dont la panne est tolérée | 1 sur 5 | 5 sur 5 |
| Performance Lighthouse, `/login`, même poste et même jour | 70 | 98 |
| Failles des dépendances Python, même jour | 346 | 2 |
| Mises en service | 0 en 61 jours | 1 déploiement automatique et vérifié ; retour arrière testé en local |

**Ce qui n'est pas atteint :** une faille Python corrigeable reste ouverte. La qualité à l'usage s'améliore, mais avec 3 participants au lieu de 5, le résultat n'est pas concluant.

## Qui a fait quoi

Define et Analyze sont communs à l'équipe. Measure, Improve et Control sont répartis ainsi :

| Membre | Pilier DevOps | Caractéristiques de qualité |
|---|---|---|
| **Aymen Settey** (A) | Workflow Git, CI/CD, Quality Gate, DORA | Capacité d'interaction, performance web, qualité à l'usage |
| **Ala Eddine Guidara** (L) | Conteneurs, IaC, staging, supervision | Fiabilité |
| **Khouloud Hammadi** (K) | Analyse reproductible, tests de l'API | Maintenabilité de l'API |
| **Malek Fitouri** (M) | DevSecOps | Sécurité, maintenabilité de l'interface |

Aymen a aussi repris une partie des actions de sécurité (PA-24 à PA-28, PA-30, PA-32), et Malek le message d'erreur neutre (PA-15). Le plan d'action nomme le responsable de chaque ligne.

---

# 1. Define — définir ce que « bon » veut dire

*Rendu commun.*

## 1.1 L'application et son état de départ

OliveGuard est un projet de fin d'année (2025-2026) : une interface React et TypeScript, une API Python FastAPI, un modèle TensorFlow, et cinq services externes (Firebase, Cloudinary, Sentinel Hub, OpenWeather, Gemini). Elle compte 57 fichiers et environ 15 400 lignes. L'application mobile est hors périmètre.

L'[audit DevOps](audit-devops.md) a relevé six défauts. Ils expliquent en grande partie la qualité du produit :

| Défaut | Constat | Ce que cela coûte |
|---|---|---|
| D-01 Secrets exposés | Clé d'administration Firebase dans l'historique | Accès possible à toutes les données |
| D-02 Environnement non reproductible | Aucun conteneur, dépendances Python sans version | 1 h 29 pour installer l'application |
| D-03 Aucune vérification automatique | Aucun test versionné, aucun pipeline | Régressions découvertes en démonstration |
| D-04 Versionnement indiscipliné | 8 commits, 1 auteur, 0 pull request | Personne ne relit le code |
| D-05 Ni déploiement ni supervision | 0 mise en service, 75 `print()` | Une panne ne laisse pas de trace exploitable |
| D-06 Documentation fausse | Port et variables erronés dans le README | 5 étapes d'installation à deviner |

## 1.2 Ce que disent les utilisateurs

Le [questionnaire](usage/questionnaire.md) associe quatre tâches chronométrées et l'échelle SUS. En v0, **5 personnes** ont répondu : 3 étudiants, 1 oléiculteur et 1 technicien ou ingénieur agricole ([réponses brutes](usage/reponses-v0.csv)).

| Constat v0 | Action qui en découle |
|---|---|
| SUS moyen de 62,5 ; les deux notes les plus basses viennent des deux personnes les moins à l'aise avec le numérique | Retenir la capacité d'interaction |
| Champs obligatoires et validation peu clairs (3 personnes) | PA-07, PA-10 : étiquettes et champs obligatoires signalés |
| Aucune confirmation visible après une action (2 personnes) | PA-10 : messages de succès |
| Icônes sans texte, libellés à relire (3 personnes) | PA-10 : libellés explicites |

## 1.3 Le contrat qualité

Le [contrat](contrat-qualite.md) suit **ISO/IEC 25010:2023** pour le produit. La qualité à l'usage suit **ISO 9241-11:2018** et **ISO/IEC 25019:2023**, car l'édition 2023 de la norme 25010 ne contient plus ce modèle.

| Caractéristique | Sous-caractéristiques | Pourquoi ce choix |
|---|---|---|
| Fiabilité | Absence de défaillance, disponibilité, tolérance aux pannes, récupérabilité | L'utilisateur traite ses arbres d'après le diagnostic, et l'API dépend de 5 services |
| Maintenabilité | Modularité, analysabilité, modifiabilité, testabilité | Une complexité concentrée dans quelques longues fonctions, sans aucun test |
| Sécurité | Confidentialité, intégrité, résistance | Comptes, positions des parcelles et clés de cinq services |
| Interaction et performance | Inclusivité, comportement temporel, utilisation des ressources | Un public peu habitué au numérique, parfois sur réseau mobile |
| Qualité à l'usage | Efficacité, efficience, satisfaction | Vérifier que l'application sert vraiment ses utilisateurs |

**Notre règle : v0 doit rater chaque seuil.** Un seuil déjà respecté ne prouverait rien. Nous avons donc écarté la note de maintenabilité SonarQube et la duplication : v0 obtenait déjà A et 0,9 %. Le contrat couvre aussi la façon de livrer : au moins 4 PR relues avec un commentaire, et 100 % des fusions vers `main` déployées et vérifiées.

---

# 2. Measure — l'état zéro

## 2.1 Une mesure que l'on peut refaire

L'application a été importée sans retouche sous le tag `v0-baseline`. Le script `scripts/mesurer.sh` extrait le code du tag, puis lance des outils aux versions figées. Le conteneur d'analyse fait la même chose sur un poste qui n'a que Docker :

```bash
docker compose -f compose.analyse.yaml build
docker compose -f compose.analyse.yaml run --rm analyse
```

**Preuve :** les 9 rapports de l'API produits par le conteneur sont identiques à ceux de v0.

Nous utilisons les trois familles de métriques demandées :

| Famille | Outils | Exemples |
|---|---|---|
| ISO 5055 (code source) | SonarQube 26.11 | Bugs, vulnérabilités, dette, duplication |
| Orientée objet et structure | Radon 6.0.1, Lizard 1.26.1, cohesion 1.2.0, `metriques_oo.py` | Complexité, indice de maintenabilité, cohésion, DIT, NOC, couplage |
| Application web | Lighthouse 12.8.2, pa11y 9.1.1 (axe) | Performance, accessibilité, taille du JavaScript |

SonarQube utilise ses propres règles : sa note est une approximation d'ISO 5055, pas son calcul officiel.

## 2.2 Processus, interaction et usage — Aymen Settey

**Les quatre indicateurs DORA de v0** ([détail et commandes](mesures/v0/dora.md)) :

| Indicateur | v0 | Lecture |
|---|---|---|
| Fréquence de déploiement | 0 en 61 jours | L'application n'a jamais quitté le poste de son auteur |
| Délai de mise en production | Non défini ; un lot de 158 fichiers après 60 jours sans commit | Tout arrive d'un coup, donc rien n'est relu |
| Changements problématiques | 2 commits sur 8 | La fuite de la clé, puis sa réintroduction |
| Temps de rétablissement | 284 jours | Retirer la clé de Git ne la révoque pas |

**Interaction et performance** ([interprétation](mesures/v0/interpretation/interaction-usage.md)) :

| Mesure | v0 | Lecture |
|---|---|---|
| Accessibilité Lighthouse | 95 sur `/login`, 100 sur `/signup` | Presque parfait, mais trompeur : seules les pages publiques sont testées |
| Champs sans étiquette (SonarQube) | 16, dont 11 dans `Treatments.tsx` | Le défaut est derrière la connexion, là où Lighthouse ne va pas |
| Performance Lighthouse | 53 à 60 selon la mesure | Environ 12 s avant le premier affichage sur réseau mobile simulé |
| Plus gros fichier JavaScript | 429 339 octets compressés | Toute l'application est chargée pour afficher la page de connexion |
| SUS ; tâches réussies ; enregistrer un traitement | 62,5 ; 18/20 ; 150 s | L'enregistrement d'un traitement n'est réussi sans difficulté qu'une fois sur 5 |

## 2.3 Fiabilité et conteneurs — Ala Eddine Guidara

**L'API fonctionne quand tout va bien, mais rien n'est prévu quand quelque chose va mal** ([interprétation](mesures/v0/interpretation/fiabilite.md)).

| Mesure | v0 | Lecture |
|---|---|---|
| Fiabilité SonarQube | C, 16 bugs, dont 6 dans l'API | 6 appels réseau synchrones bloquent toute l'API |
| Services dont la panne est tolérée | 1 sur 5 | Firebase coupé : erreur 500 après 290 s |
| Erreurs internes envoyées au client | 47 | OpenWeather coupé : l'API renvoie sa propre clé d'accès |
| Contrôle de santé ; services « healthy » | 0 ; 0/3 | Impossible de savoir si l'API est prête |
| Journalisation | 75 `print()`, 0 `logging` | Ni niveau, ni heure, ni identifiant de requête |
| Installation | 16 étapes, 1 h 29 | 9 obstacles rencontrés |
| Image Docker de référence | 8,69 Go | Dépendances GPU inutiles |

## 2.4 Maintenabilité de l'API — Khouloud Hammadi

**Les moyennes sont bonnes, les extrêmes ne le sont pas** ([interprétation](mesures/v0/interpretation/maintenabilite-backend.md)).

| Mesure | v0 | Lecture |
|---|---|---|
| Complexité moyenne ; maximale | B (6,0) ; **53** | `update_treatment_step` demande au moins 53 cas de test |
| Fonctions de complexité > 15 | 12 sur 153, dont 9 dans 5 fichiers | Le problème est concentré |
| Plus longue fonction | 135 lignes de code | Complexité et longueur s'additionnent |
| Indice de maintenabilité le plus bas | C (5,68), `treatments.py` | Même fichier, désigné par un autre calcul |
| Dette technique ; duplication | 119 min (A) ; 0,9 % | La note A ne voit pas une fonction de complexité 53 |
| Métriques objet | DIT 1, NOC 0, CBO 2 au maximum ; 16 classes sur 19 à 0 % de cohésion | Peu parlantes : la logique est dans des fonctions, et les classes sont surtout des modèles de données |
| Couverture des 5 points chauds | 0 % | Aucun test ne les importe |

## 2.5 Sécurité et interface — Malek Fitouri

**Le risque le plus grave n'est pas dans le code de l'équipe, mais autour** ([interprétation](mesures/v0/interpretation/securite.md)).

| Mesure | v0 | Lecture |
|---|---|---|
| Secrets dans l'historique (Gitleaks) | 4 | Dont une clé donnant un accès administrateur |
| Paquets npm vulnérables, élevés ou critiques | 19 | 2 paquets déclarés n'étaient jamais importés |
| Failles des paquets Python (pip-audit) | 316 dans 32 paquets | Un retard de mise à jour, pas 316 attaques possibles |
| Failles critiques / élevées (Trivy) | 3 / 27 | Mêmes dépendances npm : ces nombres ne s'additionnent pas |
| Vulnérabilités dans notre code (SonarQube) | 12, note E | 10 viennent du seul script de données de démonstration |
| Erreurs de typage | 10 | Aucune vérification avant fusion |
| Fonctions TypeScript de complexité > 15 | 12, maximum 48 | Chaque page est un seul composant |
| Couverture des trois modules du contrat | 0 % | Aucun test dans l'interface |

La clé d'administration Firebase est restée valable 284 jours : la retirer de Git ne l'a pas révoquée. Elle a été révoquée le 30/11/2026, et les identifiants Cloudinary remplacés le 03/12/2026. Le nouveau dépôt ne contient pas l'ancien historique.

---

# 3. Analyze — remonter aux causes

*Rendu commun.*

## 3.1 Pareto : peu de causes, beaucoup de défauts

| Défaut | Ce qui concentre le problème | Part |
|---|---|---|
| Excès de complexité de l'API | 3 fichiers sur 8 : `treatments.py`, `analysis.py`, `services/operations.py` | 84,2 % |
| Bugs SonarQube | 2 règles sur 3 : promesses non gérées, appels bloquants | 93,8 % |
| Erreurs internes envoyées au client | 5 fichiers sur 8 | 85,1 % |
| Failles Python | 9 paquets sur 32 | 82,6 % |
| Excès de complexité de l'interface | 4 fichiers sur 7 | 81,0 % |
| Champs sans étiquette | 2 fichiers sur 3 | 87,5 % |
| Octets téléchargés par `/login` | 2 ressources sur 6 : fichier JavaScript unique, Tailwind | 87,8 % |

```mermaid
xychart-beta
    title "Excès de complexité de l'API : barres = part, ligne = cumul, seuil 80 %"
    x-axis ["treatments", "analysis", "svc/oper.", "tree_seg.", "flight_pl.", "operations", "uav", "anomaly"]
    y-axis "% du total" 0 --> 100
    bar [46.1, 20.0, 18.2, 4.8, 4.8, 3.0, 2.4, 0.6]
    line [46.1, 66.1, 84.2, 89.1, 93.9, 97.0, 99.4, 100.0]
    line [80, 80, 80, 80, 80, 80, 80, 80]
```

Chaque Pareto est produit par un script à partir des mesures de v0 : [API](analyse/pareto-backend.md), [fiabilité](analyse/pareto-fiabilite.md), [interaction](analyse/pareto-interaction.md), [sécurité et interface](analyse/pareto-securite-frontend.md).

## 3.2 Ishikawa : les mêmes causes de processus partout

Nous avons construit un diagramme pour chaque défaut dominant : [API](analyse/ishikawa-backend.md), [fiabilité](analyse/ishikawa-fiabilite.md), [interaction](analyse/ishikawa-interaction.md), [sécurité et interface](analyse/ishikawa-securite-frontend.md). Voici leur synthèse :

```mermaid
flowchart LR
    M["<b>Méthodes</b><br/>Aucune revue de code<br/>158 fichiers en un commit"] --> D
    O["<b>Main-d'œuvre</b><br/>Un seul auteur<br/>Pas de culture de test"] --> D
    E["<b>Milieu</b><br/>Pression de la soutenance<br/>5 services dans le cloud"] --> D
    C["<b>Matière</b><br/>Routes mêlant HTTP, métier et base<br/>Dépendances sans version"] --> D
    T["<b>Moyens</b><br/>Ni pipeline, ni conteneur,<br/>ni outil d'analyse"] --> D
    X["<b>Mesure</b><br/>Rien n'était mesuré<br/>avant ce projet"] --> D
    D(["Des défauts livrés<br/>sans que personne ne les voie"])
```

Un défaut technique a presque toujours une cause d'organisation, et cette cause se corrige par une pratique DevOps :

| Défaut du produit | Cause racine | Pratique qui la corrige |
|---|---|---|
| Fonction de complexité 53 | Aucune revue, très gros lots | PR relues, seuil de complexité bloquant |
| Clé publiée pendant 284 jours | Aucun contrôle automatique | Gitleaks à chaque PR |
| Panne externe transmise à l'utilisateur | Panne jamais essayée | Tests de panne dans la CI |
| 12 s avant l'affichage | Configuration de développement livrée | Étape de build, seuil de taille bloquant |
| 1 h 29 d'installation | Environnement jamais écrit | Docker Compose |

## 3.3 Points chauds, et ce que nous laissons en l'état

L'énoncé demande de croiser fragilité et fréquence de modification. L'ancien historique (8 commits sur 3 jours) ne permet pas de mesurer cette fréquence. Nous avons donc désigné les points chauds par la complexité mesurée : `routers/treatments.py`, `routers/analysis.py`, `services/operations.py`, `routers/operations.py` et `routers/uav.py`.

**Laissés volontairement en l'état :** `tree_segmentation.py`, `flight_planner.py` et `anomaly.py`. Ils portent 10,3 % de l'excès de complexité, et modifier le premier sans images de référence pourrait changer ses résultats.

## 3.4 Le plan d'action

Le [plan consolidé](analyse/plan-action.md) compte 36 lignes, chacune avec un défaut, une mesure, une cause, une action, une cible et un responsable. Il est reproduit en entier dans l'annexe A du PDF, et les huit diagrammes d'Ishikawa dans l'annexe B. Il couvre les sept chantiers de l'énoncé :

| Chantier | Défaut mesuré en v0 | Lignes | Responsable principal |
|---|---|---|---|
| Workflow Git et revue | 0 PR, 1 auteur | PA-01 | Aymen |
| Tests automatisés | 0 % sur les points chauds | PA-22, PA-32 | Khouloud, Aymen |
| Intégration continue | 0 pipeline | PA-02, PA-03, PA-23 | Aymen, Khouloud |
| Conteneurisation | 16 étapes, 8,69 Go | PA-11, PA-13 | Ala |
| Déploiement continu | 0 déploiement | PA-04 | Aymen |
| Infrastructure as Code | Aucun environnement écrit | PA-11, PA-18 | Ala |
| DevSecOps | 4 secrets, 19 failles npm, 316 failles Python | PA-24 à PA-27, PA-33, PA-34 | Aymen, Malek |

---

# 4. Improve — industrialiser

## 4.1 Livraison, interaction et usage — Aymen Settey

- **Workflow Git (PA-01).** Une branche et une PR par action, avec la mesure avant et après. Au 27/12 à 1 h, 85 PR étaient fusionnées dans `develop`, dont 68 approuvées par un autre membre.
- **Intégration continue (PA-02).** Le pipeline comprend 11 jobs : construction, tests, analyse, sécurité, démarrage réel des conteneurs, puis publication du livrable.
- **Déploiement continu (PA-04).** Une fusion vers `main` construit trois images : l'API, l'interface et l'émulateur Firebase. Trivy analyse les deux premières ; l'émulateur, un outil de développement, n'est pas analysé. Les trois images sont publiées dans GHCR avec un numéro de version, puis déployées en staging, où le pipeline vérifie que l'application répond.
- **Chargement des pages (PA-08, PA-09).** Les pages sont chargées à la demande et Tailwind est compilé au build. Le plus gros fichier passe de 429 339 à 159 927 octets.
- **Accessibilité et formulaires (PA-06, PA-07, PA-10).** Contraste corrigé, 16 champs reliés à leur étiquette, champs obligatoires signalés, message après chaque enregistrement.

**Difficulté rencontrée.** Le premier déploiement a échoué deux fois : le registre GHCR a refusé la publication de l'image de l'API, puis de celle de l'interface. Le même commit est passé au troisième essai, sans que nous ayons établi la cause. La construction et l'analyse avaient réussi : le pipeline s'est arrêté au bon endroit, sans rien déployer.

![Premier déploiement réussi en staging](captures/cd-staging-vert.png)

## 4.2 Fiabilité et infrastructure — Ala Eddine Guidara

- **Démarrage en 3 étapes (PA-11).** `docker compose up` lance l'interface, l'API et une base Firebase locale avec des données de démonstration. Essai sur un nouveau clone, sans cache : 18 min 9 s, dont 17 min 29 s de construction. Le poste n'était pas vierge : Docker et Git étaient déjà installés.
- **Images multi-stage (PA-13).** L'image de l'API passe de 8,69 à 1,49 Go (−82,9 %). Le gain vient surtout de l'image de base réduite et de PyTorch sans GPU. Le multi-stage, lui, retire les outils d'installation de l'image livrée.
- **Tolérance aux pannes (PA-14).** Des délais courts et un repli explicite. Firebase coupé : 503 en 10 s, au lieu d'une erreur 500 après 290 s. Cloudinary coupé : le diagnostic est rendu quand même, sans l'image.
- **Appels bloquants (PA-16).** Pendant une lecture lente, `/health` répond en 0,12 s au plus, contre 1,4 s avant.
- **Journalisation (PA-17).** Plus aucun `print()`. Chaque ligne porte l'heure, le niveau et l'identifiant de la requête.
- **Retour arrière (PA-18).** `scripts/deploy.sh` revient seul à la dernière version saine : 115 s dans le pire des 6 essais.

**Ce que nous avons appris.** SonarQube annonçait 0 appel bloquant alors que le défaut existait encore : un refactoring l'avait seulement déplacé hors de portée de la règle. Un test l'a prouvé. **Une règle statique est un indice du défaut, pas le défaut lui-même.**

## 4.3 Maintenabilité et tests de l'API — Khouloud Hammadi

- **Des tests avant chaque refonte (PA-22).** Ils décrivent le comportement de l'ancien code, puis vérifient que la refonte ne le change pas. La suite de l'API compte 513 tests, y compris des tests d'intégration.
- **Découpage des 5 points chauds (PA-19 à PA-21).** La logique métier est sortie des routes vers quatre modules, tous couverts à 100 %. Leur complexité ne dépasse pas 11 : elle n'a pas seulement été déplacée.

| Fichier | Complexité max | Plus longue fonction | Couverture v1 |
|---|---|---|---|
| `routers/treatments.py` | 53 → 15 | 135 → 50 | 99,4 % |
| `routers/analysis.py` | 39 → 13 | 134 → 45 | 90,5 % |
| `services/operations.py` | 34 → 15 | 131 → 40 | 100 % |
| `routers/operations.py` | 20 → 14 | 107 → 59 | 100 % |
| `routers/uav.py` | 19 → 10 | 135 → 60 | 100 % |

**Deux vrais bugs trouvés par les tests.** Modifier le titre d'une étape rouvrait un plan terminé (#60), et deux routes utilisées par l'interface répondaient toujours 404 (#68). Aucun outil statique ne les signalait.

## 4.4 Sécurité et interface — Malek Fitouri

- **Contrôles automatiques (PA-24, PA-25, PA-29).** Gitleaks lit tout l'historique à chaque PR, et Dependabot propose les mises à jour (#16). Les 10 erreurs de typage sont corrigées, et une nouvelle erreur bloque la fusion (#15). Aymen a mis à jour les dépendances, ajouté les audits bloquants et écrit les premiers tests de l'interface (#57).
- **Contrôle d'accès de l'API (PA-33 : #74, #75, #79).** Par défaut, l'API répondait sans authentification, et aucun outil ne l'avait signalé. Seule `/health` reste publique. Agir au nom d'un autre utilisateur, ou sur ses données, donne une erreur 403.
- **Erreurs neutres (PA-15 : #83).** À 47 endroits, l'API renvoyait le texte brut d'une erreur, parfois avec une clé d'accès. Le client reçoit maintenant un message neutre, et le détail va dans le journal du serveur.
- **Défauts trouvés en route**, ajoutés au plan puis corrigés : trois en-têtes de sécurité absents (PA-34, #72), une étape de traitement écrite deux fois dans le journal (PA-35, #80), une parcelle impossible à choisir au clavier (PA-36, #80) et un identifiant placé dans une adresse sans vérification (PA-28, #82).

**Découpage des quatre pages les plus complexes (PA-31 : #73, #76, #77, #78).** Pour chaque page, Malek a écrit des tests sur l'ancienne version, l'a découpée en petits composants, puis a relancé les mêmes tests. Au total, 85 tests ont été écrits avant les découpages.

| Page | Complexité maximale |
|---|---|
| `Settings` | 48 → 10 |
| `SatelliteMap` | 35 → 6 |
| `UAVInspections` | 34 → 10 |
| `Treatments` | 31 → 8 |

**Ce que la revue de code a apporté.** Une partie du défaut d'accès a été trouvée par Aymen en relisant la #74. Aucun outil de mesure ne l'avait vue.

**Décision assumée.** La faille de `transformers` a un correctif, mais il est incompatible avec `deepforest`, qui détecte les arbres. Le forcer demanderait de revenir à une ancienne version de `deepforest`, sans images pour vérifier ses résultats. Nous comptons donc cette cible comme manquée.

---

# 5. Control — rendre l'amélioration irréversible

## 5.1 Le Quality Gate — Aymen Settey

Les seuils viennent du contrat, pas des réglages par défaut. Un contrôle rouge empêche la fusion. Limite : sur `develop`, un administrateur du dépôt peut encore passer outre ; sur `main`, la règle s'applique à tous.

| Contrôle | Seuil bloquant | Job |
|---|---|---|
| Bugs, vulnérabilités, maintenabilité du nouveau code | Note A | `sonar` |
| Couverture ; duplication du nouveau code | ≥ 80 % ; ≤ 3 % | `sonar` |
| Couverture de l'API | ≥ 71 % au total, ≥ 60 % par point chaud | `test-backend` |
| Complexité ; longueur des fonctions des points chauds | ≤ 15 ; ≤ 60 lignes de code | `test-backend` |
| Couverture de l'interface | ≥ 60 % par fichier mesuré | `test-frontend` |
| Erreurs de typage | 0 | `analyse-statique` |
| Accessibilité ; violations axe ; plus gros fichier JavaScript | 100 ; 0 ; ≤ 215 000 octets | `qualite-frontend` |
| Secrets ; dépendances vulnérables | 0 ; 0 corrigeable hors exception écrite | `secrets`, `dependances` |
| Démarrage de toute la pile | 3 services prêts | `conteneurs-smoke` |

**Pipeline vert** sur le code conforme : les 11 jobs réussissent (`develop`, `637197d`, [exécution](https://github.com/Aymen-Settey/devopsXquality/actions/runs/52032425398)).

![Pipeline vert sur develop](captures/ci-vert-v1.png)

**Pipeline rouge, provoqué volontairement** : la [PR #98](https://github.com/Aymen-Settey/devopsXquality/pull/98) ajoute une seule ligne à une fonction de 60 lignes, le maximum autorisé. Le contrôle de complexité échoue, et le job `test-backend` avec lui.

![Contrôle de complexité en échec : 61 lignes pour un seuil de 60](captures/quality-gate-rouge-test-backend.png)

`test-backend` est obligatoire : GitHub bloque la fusion. Il manque aussi une relecture, seconde condition pour fusionner. La PR a été fermée sans fusion.

![Fusion bloquée sur la PR 98](captures/quality-gate-rouge-fusion-bloquee.png)

Le Quality Gate a aussi arrêté du vrai travail, sans mise en scène :
- **#8 :** une action externe non épinglée a fait passer la note de sécurité à C. Elle a été épinglée sur un commit précis ([capture](captures/quality-gate-rouge-sha.png)).
- **#70 :** la PR qui rendait le Quality Gate bloquant a été bloquée par lui, faute de couverture. Malek a ajouté le test manquant (#71).
- **#88 :** couverture du nouveau code de 63,3 % et une vulnérabilité. Les deux ont été corrigées avant la fusion.

## 5.2 DORA : avant et après — Aymen Settey

| Indicateur | v0 | v1 (au 27/12, 1 h) |
|---|---|---|
| Fréquence de déploiement | 0 en 61 jours | 1 en 30 jours, le premier de l'histoire du projet |
| Délai, du commit à `develop` (médiane) | Non défini | **4,1 h** |
| Délai, du commit au staging (médiane) | Non défini | **77,8 h**, soit 3,2 jours |
| Déploiements problématiques | Non défini (0 déploiement) | 0 sur 1, après 2 publications refusées |
| Temps de rétablissement du service | 284 jours | Non mesuré : aucun incident sur une version déployée |

**À côté de DORA, deux blocages du pipeline :** 7 h 11 pour débloquer la première publication dans GHCR, et 1 min 25 s pour annuler une mise à jour cassée sur `develop` (#39, puis #47). Aucun service déployé n'était touché.

**Lecture.** Un changement est intégré en quelques heures, mais il attendait ensuite plusieurs jours, car le déploiement n'a été prêt que le dernier jour. Avec un seul déploiement, le taux d'échec n'a pas de valeur statistique. Nous aurions dû livrer la chaîne complète dès les premières semaines, même avec une application imparfaite.

*Méthode, script et limites : [DORA v1](mesures/v1/dora.md).*

*Relevé arrêté avant la livraison de `v1-final`.*

## 5.3 Fiabilité et supervision — Ala Eddine Guidara

| Acquis | Ce qui empêche le retour en arrière |
|---|---|
| Démarrage vérifié | `conteneurs-smoke` démarre toute la pile à chaque PR |
| Application déployée surveillée | `deploy.sh` interroge `/health` ; s'il échoue, le pipeline échoue aussi |
| Pannes tolérées | Un test de panne pour Firebase, Cloudinary, OpenWeather et Sentinel Hub |
| API jamais bloquée par un appel lent | Un test qui échoue sur l'ancien code |

**Résultat : 10 exigences sur 10 atteintes** ([détail](mesures/v1/interpretation/fiabilite.md)).

**Limites.** Le retour arrière est mesuré sur le poste d'Ala, avec 5 s de marge sous le seuil de 2 minutes. La machine du pipeline est neuve à chaque exécution : elle n'a pas de version précédente à restaurer, et son délai d'attente plus long (300 s) ne tiendrait pas ce seuil. De plus, 25 routes gardent des appels bloquants.

## 5.4 Maintenabilité de l'API — Khouloud Hammadi

| Mesure (5 points chauds) | v0 | v1 | Cible | Atteinte |
|---|---|---|---|---|
| Complexité maximale | 53 | 15 | ≤ 15 | Oui, sans marge |
| Fonctions de complexité > 15 | 9 | 0 | 0 | Oui |
| Plus longue fonction | 135 | 60 | ≤ 60 | Oui, sans marge |
| Couverture du module le moins couvert | 0 % | 90,5 % | ≥ 60 % | Oui |
| Indice de maintenabilité de `treatments.py` | C (5,68) | A (22,88) | > 9 | Oui |

**Verrou :** une seule ligne de plus dans la fonction de 60 lignes ferait échouer le pipeline. Khouloud a relancé les mesures d'Ala dans le conteneur d'analyse : les 9 rapports sont identiques ([détail](mesures/v1/interpretation/maintenabilite-backend.md)).

## 5.5 Sécurité et interface — Malek Fitouri

| Mesure | v0 | v1 | Cible | Atteinte |
|---|---|---|---|---|
| Secrets | 4 | 0 | 0 | Oui |
| Paquets npm élevés ou critiques | 19 (20 le 26/12) | 0 | 0 | Oui |
| Failles Trivy, critiques / élevées | 3 / 27 (4 / 39 le 26/12) | 0 / 0 | 0 / 0 corrigeable | Oui |
| Failles Python | 316 (346 le 26/12) | 2, dont 1 corrigeable | 0 corrigeable | **Non** |
| Vulnérabilités dans notre code | 12 | 0 | 0 | Oui |
| Erreurs de typage | 10 | 0 | 0 | Oui |
| Fonctions TypeScript de complexité > 15 ; maximum | 12 ; 48 | 3 ; 29 | ≤ 4 ; ≤ 30 | Oui |
| Couverture des trois modules du contrat | 0 % | 74,4 % | ≥ 60 % | Oui |

**Ce qui empêche le retour en arrière :**

| Risque | Contrôle bloquant |
|---|---|
| Un secret dans un commit | Gitleaks |
| Une dépendance vulnérable | npm audit, pip-audit, Trivy |
| Une erreur de typage | `tsc` |
| Une page cassée ou trop peu testée | Vitest, au moins 60 % des lignes par fichier suivi |
| Une route oubliée sans authentification | Un test qui lit la liste des routes |
| Un détail interne renvoyé au client | Un test qui provoque une panne sur les routes |
| Une nouvelle vulnérabilité dans notre code | Quality Gate SonarQube Cloud |

**Pourquoi des contrôles permanents :** sans aucun changement de code, v0 a gagné 30 failles Python en 25 jours. Une mise à jour unique ne suffit donc pas ([détail](mesures/v1/interpretation/securite.md)).

**Limites :**
- **Failles Python.** `pillow` n'a pas de correctif. Celui de `transformers` demande `safetensors` 0.8 ou plus, alors que `deepforest` 2.1.0, sa version la plus récente, demande moins de 0.6. Le risque est faible, car la faille touche une commande que l'application ne lance pas. Elle est écartée du contrôle Trivy des images pour ne pas bloquer la publication.
- **Message trompeur.** Si Firebase Auth est injoignable, un utilisateur connecté lit « reconnectez-vous » (401) au lieu de « service indisponible » (503).
- **Essais manquants.** Après le découpage, le calque NDVI et l'envoi d'une photo ou d'une orthomosaïque n'ont pas été essayés dans un navigateur. Seuls les tests automatiques les couvrent.
- **Complexité restante.** Trois fonctions dépassent encore 15 : `Analysis` (29), `Dashboard` (25) et une fonction de `History` (16).
- **SonarQube** compte encore 4 vulnérabilités dans `infra/`, nos outils de mesure. Le contrat exclut ce dossier, absent de v0.

## 5.6 Interaction, performance et usage — Aymen Settey

| Mesure | v0 | v1 | Cible | Atteinte |
|---|---|---|---|---|
| Accessibilité, `/login` et `/signup` | 95 et 100 | 100 et 100 | 100 | Oui |
| Violations axe | 1 | 0 | 0 | Oui |
| Champs sans étiquette | 16 | 0 | 0 | Oui |
| Performance, même poste et même jour | 70 et 70 | 98 et 99 | ≥ 80 | Oui |
| Plus gros fichier JavaScript | 429 339 octets | 159 927 octets | ≤ 215 000 | Oui |
| SUS moyen | 62,5 (5 pers.) | 76,7 (3 pers.) | ≥ 68 | Non concluant |
| Tâches réussies | 18/20 | 12/12 | ≥ 95 % | Non concluant |
| Enregistrer un traitement, temps médian | 150 s | 51 s | ≤ 120 s | Non concluant |

**Usage : une tendance favorable, pas une preuve.** Le protocole demandait 5 personnes ; [3 étudiants](usage/passations-v1.md) ont participé, sans oléiculteur. L'intervalle à 95 % du SUS va de 48,7 à 100 : il contient des valeurs sous la cible et recouvre celui de v0. Les essais ont eu lieu sur la pile Docker locale, pas sur le staging, qui n'était pas encore déployé. Il aurait fallu réserver des participants dès la fin de la mesure v0.

**Parcours simulé par IA.** En complément, une IA a parcouru l'application en jouant trois profils ([évaluation simulée](usage/evaluation-simulee-ia-v1.md)). Ce n'est pas une mesure d'usage : ses résultats n'entrent dans aucun chiffre de ce rapport. Elle signale des problèmes à vérifier avec de vraies personnes, comme un message d'erreur affiché hors de l'écran ou une carte difficile à trouver dans le menu.

## 5.7 Bilan

- **31 exigences** dans les sections 1 à 4 du contrat : **27 atteintes, 1 manquée** (failles Python) et **3 non concluantes** (usage).
- **Tableau complet, avec la source de chaque valeur :** [tableau de bord](tableau-de-bord.md).

**Ce que nous ferions autrement :**
1. **Livrer tôt.** Le premier déploiement est arrivé le dernier jour, et ses échecs aussi.
2. **Étaler le travail.** Une grande partie des fusions date des 24 et 26 décembre. Les règles étaient en place, mais les relectures ont été faites dans l'urgence.
3. **Mieux répartir les relectures.** Aymen a relu 55 des 85 PR, et 17 ont été fusionnées sans approbation.

**Suite logique :** convertir les 25 routes encore bloquantes, ajouter une politique de sécurité du contenu (CSP), réparer les accès à Sentinel Hub et Gemini, et refaire l'évaluation avec des oléiculteurs.

---

# Usage de l'intelligence artificielle

Nous avons utilisé des assistants d'IA, surtout Claude Code, pour du code, des tests, des analyses et des brouillons de relecture. **Ce rapport a été rédigé avec l'aide de Claude Code**, à partir des mesures et documents du dépôt. Chaque membre déclare ses usages, ce qu'il a rejeté et les erreurs rattrapées dans [`docs/IA.md`](IA.md).

Quatre cas où nos contrôles ont été plus fiables que l'IA :
- **« 0 faille Python »** : le script donnait une liste vide à l'outil. Le résultat contredisait la mesure de la veille ; l'audit refait sur les 160 paquets en a trouvé 2.
- **Action externe non épinglée dans le pipeline** : bloquée par le Quality Gate (#8).
- **« 0 fuite » de Gitleaks** : l'outil avait analysé un dossier vide. Le script vérifie maintenant le dossier avant de commencer.
- **Relecture automatique de Copilot sur la #98** : elle avait compris que la PR dépassait le seuil, mais recommandait l'approbation. Le pipeline, lui, a bloqué la fusion.

**Notre leçon :** un résultat parfait est le premier qu'il faut vérifier.

# Où trouver les preuves

| Élément | Emplacement |
|---|---|
| Rapports d'outils bruts | [`docs/mesures/v0/`](mesures/v0/) et [`docs/mesures/v1/`](mesures/v1/) |
| Contrat et historique des seuils | [`docs/contrat-qualite.md`](contrat-qualite.md) |
| Pipelines | [`.github/workflows/`](../.github/workflows/) |
| Protections de branche | [`docs/captures/`](captures/) |
| Procédure de contribution | [`CONTRIBUTING.md`](../CONTRIBUTING.md) |
