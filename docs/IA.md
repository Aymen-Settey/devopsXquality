## K — Khouloud Hammadi

### 04/12/2026 — Interprétation v0 de la maintenabilité du backend

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** rédaction de `docs/mesures/v0/interpretation/maintenabilite-backend.md` à partir des rapports archivés (`docs/mesures/v0/backend/`, `docs/mesures/v0/sonar/`, `contexte.md`) et des commandes de `scripts/mesurer.sh`.
- **Conservé :** la structure du document (synthèse, détail par métrique, points chauds, limites de la mesure) et les chiffres, après vérification par des commandes sur les fichiers de rapport : répartition des rangs Radon, totaux par fichier calculés depuis `lizard.csv`, facettes Sonar.
- **Modifié :** le classement des métriques par famille, aligné sur la fiche de cadrage (SonarQube = ISO 5055 ; Radon, Lizard, cohesion = orientée objet).
- **Erreurs de l'IA rattrapées :**
  1. **Nombre de blocs de test faux.** Le premier texte annonçait « une vingtaine » de blocs de test dans Radon, de CC 1 à 7. Le comptage dans `backend/radon-cc.txt` a donné **13** blocs, de CC 1 à **9**. Corrigé.
  2. **Affirmation non vérifiée sur Sonar.** Le premier texte expliquait la note A par un traitement « fonction par fonction » de la complexité dans les règles par défaut. La lecture de `sonar/problemes-facettes.json` a montré que les 55 problèmes ouverts viennent de 10 règles, **dont aucune ne porte sur la complexité**. L'explication a été remplacée par ce fait vérifié.
  3. **Classement des familles incohérent avec la fiche de cadrage.** L'IA avait rangé Radon et Lizard dans la famille ISO 5055, contrairement à `docs/fiche-de-cadrage.md`. L'erreur a été détectée à ma relecture et corrigée.

### 04/12/2026 — Métriques orientées objet du backend (DIT, NOC, couplage)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** script `scripts/metriques_oo.py` (bibliothèque standard, module `ast`), exécuté sur `v0-baseline` extrait par `git archive` ; résultats `docs/mesures/v0/backend/oo-metriques.csv` et `.txt` ; interprétation `oo-metriques.md`.
- **Conservé :** le plan validé avant le travail (base externe = 1 niveau de DIT, tests inclus comme pour cohesion), le script et ses résultats après vérification. Vérifications faites : 19 classes, comme dans `cohesion.txt` ; contrôle à la main du couplage de `CBAM` dans le code v0 ; deux exécutions identiques octet pour octet ; règles testées sur un petit projet factice (héritage sur deux niveaux, NOC, import relatif, couplage vers un module).
- **Modifié :** le calcul du couplage, et l'en-tête du rapport, qui précise maintenant que Python ≥ 3.12 est requis.
- **Erreurs de l'IA rattrapées :**
  1. **Mauvaise version de Python.** L'IA a créé `.venv-analyse` avec le Python 3.11.9 du poste, alors que les mesures v0 utilisent 3.12.4 (`contexte.md`). Le script a échoué sur `routers/analysis.py` l. 251, une syntaxe f-string propre à Python 3.12. Détecté à l'exécution ; la mesure a été faite avec Python 3.14.2, version indiquée dans le rapport.
  2. **Test de reproductibilité mal conçu.** La première comparaison de deux exécutions utilisait des noms de fichiers de sortie différents. Or ce nom apparaît dans la ligne « Commande » du résumé : la comparaison signalait donc une fausse différence. Corrigé en relançant avec les mêmes noms dans un autre dossier : les fichiers sont identiques.
  3. **Couplage mal attribué.** Une référence de la forme `module.Classe` (par exemple `class B(b.Racine)`) était comptée comme un couplage vers le *module* au lieu de la *classe*, alors que le DIT la résolvait bien en classe. Détecté par le test sur le projet factice et corrigé. Sans effet sur les valeurs v0, qui ne contiennent pas ce cas.

### 04/12/2026 — Conteneur d'analyse, étape 1 : backend

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** conteneur d'analyse reproductible : `infra/analyse/Dockerfile`, `infra/analyse/analyser.sh`, `infra/analyse/comparer_backend.py`, `compose.analyse.yaml` et `infra/analyse/README.md`. Il lance `scripts/mesurer.sh` sans le modifier (étape backend), puis `metriques_oo.py`, puis compare les résultats avec `docs/mesures/v0/backend/`.
- **Conservé :** le plan validé avant le travail : clone de travail en lecture seule, lien vers les outils de l'image, aucune modification des fichiers de A, sortie hors de `docs/mesures/v0/`, découpage en deux étapes demandé par moi. Vérifications faites :
  - les 8 rapports Radon, Lizard et cohesion produits dans le conteneur sont identiques à v0 ;
  - `oo-metriques.csv` est identique à celui produit sur mon poste (Python 3.12.4 contre 3.14.2) ;
  - test négatif : une valeur modifiée dans une fausse référence est bien signalée ;
  - refus d'écrire dans `docs/mesures/v0` et refus des étapes non disponibles.
- **Modifié :** le comparateur, qui échoue maintenant si la référence est absente ou si rien n'a été comparé.
- **Erreurs de l'IA rattrapées :**
  1. **Faux « identique ».** La première version du comparateur annonçait « IDENTIQUE à v0 » avec le code 0 alors qu'aucun fichier de référence n'avait été trouvé : rien n'avait été comparé. Détecté pendant les tests, corrigé : erreur si le dossier est absent ou si aucun rapport n'est comparé.
  2. **Tests faussés par Git Bash.** Les premiers tests passaient `-e REFERENCE=/ref` depuis Git Bash, qui a converti `/ref` en `C:/Program Files/Git/ref`. Les tests ne vérifiaient donc pas ce qu'ils prétendaient vérifier. Détecté dans la sortie, relancé avec `MSYS_NO_PATHCONV=1`, et la consigne a été ajoutée au README.

### 04/12/2026 — Conteneur d'analyse : corrections des alertes SonarQube Cloud (PR #10 et #11)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** récupérer les problèmes ouverts par l'API publique de SonarQube Cloud (`api/issues/search` et `api/hotspots/search`), les expliquer, corriger ceux de mes fichiers sans casser le conteneur.
- **Constat (API, 04/12/2026) :** PR #11 : 9 problèmes ; PR #10 : 3 problèmes ; 0 hotspot sur les deux PR.
- **Corrigé :**
  - `docker:S6472` (BLOCKER, origine de la note E) : faux positif. L'`ENV GIT_CONFIG_KEY_0=safe.directory` a été pris pour un secret à cause du mot « KEY ». Il est remplacé par `git config --system` au build, sans `ENV`.
  - `docker:S6471` (image lancée en root) : utilisateur non-root `analyse` (UID 1000).
  - `shell:S7688` (5 fois) : `[` remplacé par `[[` dans `analyser.sh`.
- **Assumé, non corrigé :** `pythonsecurity:S8707` « Path Traversal » (2 fois dans `comparer_backend.py`, 3 fois dans `scripts/metriques_oo.py`, origine de la note C). Ce sont des outils en ligne de commande dont les chemins sont fournis par le développeur lui-même ; à marquer « False positive » dans SonarQube Cloud, avec cette justification (écrite aussi dans `infra/analyse/README.md`).
- **Vérifications :** reconstruction de l'image (409 Mo, `docker image ls`), puis 9 rapports backend sur 9 IDENTIQUE à v0, deux fois de suite dans le même dossier ; refus d'écrire dans `docs/mesures/v0` toujours actif.
- **Erreur de l'IA rattrapée :** le passage en non-root a cassé la première relance : `Permission denied` sur `contexte.md`, car le dossier `docs/mesures/conteneur/v0-baseline` avait été créé par l'ancienne image en root. Corrigé : `analyser.sh` vérifie maintenant que le dossier de sortie est modifiable et donne un message clair ; le dossier généré a été supprimé et recréé.

### 05/12/2026 — Contrat qualité : section Fiabilité

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** rédaction de la section Fiabilité de `docs/contrat-qualite.md` à partir de mon plan de travail, des mesures v0 (`docs/mesures/v0/sonar/`) et du code du tag `v0-baseline`.
- **Conservé :** les sous-caractéristiques et les seuils du plan, après avoir vérifié chaque valeur v0 par une commande (`git grep` sur `v0-baseline`, lecture de `mesures.txt` et de `problemes-facettes.json`).
- **Modifié :** la ligne Sonar porte sur la note de fiabilité (C → A), une mesure qui échoue en v0, plutôt que sur « 0 bug BLOCKER/HIGH », dont la valeur v0 n'est pas encore connue.
- **Erreurs rattrapées :**
  1. **Seuil déjà atteint par v0.** Le plan proposait « 0 appel sans timeout » avec la valeur v0 « 6/6 ». La vérification a donné 7 appels HTTP directs, tous avec `timeout=` : v0 respecte déjà le seuil, la ligne a été écartée.
  2. **Bugs Sonar attribués au backend.** Le plan rangeait les 16 bugs Sonar dans la fiabilité de l'API. Les facettes montrent une règle frontend (`typescript:S6853`, libellés de formulaires) présente exactement 16 fois : l'origine est signalée comme à confirmer, et le responsable de la correction reste à désigner.

### 06/12/2026 — Analyze : Pareto, points chauds, Ishikawa et plan d'action (maintenabilité backend)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :**
  - script `scripts/pareto_backend.py` (bibliothèque standard), qui lit uniquement les rapports archivés de v0 ;
  - `docs/analyse/pareto-backend.md` (Pareto par fichier et par type de défaut, points chauds) ;
  - `docs/analyse/ishikawa-backend.md` (6M, 2 défauts) ;
  - `docs/analyse/plan-action-backend.md` (5 lignes, cibles du contrat).
- **Conservé :** les indicateurs que j'avais demandés : excès de CCN par fichier, types de défaut, rang Radon comme gravité, ligne des 80 %, graphiques Mermaid. Tous les chiffres du bloc généré viennent du script, et `--verifier` contrôle que le document correspond toujours aux rapports.
- **Modifié par rapport à ma demande :**
  - **Problèmes Sonar Python.** Ils figurent bien dans le Pareto (b), comme demandé. Mais l'API publique de SonarQube Cloud montre que les 17 problèmes (mêmes nombres que l'archive : 10, 6, 1) relèvent de la sécurité (`S2245`, `S8392`) et de la fiabilité (`S7499`), pas de la maintenabilité. Un Pareto (c), limité à la maintenabilité, a donc été ajouté, et ces problèmes sont renvoyés à M et à L.
  - **Fréquence de modification.** L'ancien dépôt n'est plus disponible : la colonne « Modifications » a été retirée. Indicateur de remplacement : les itérations du PRD (§10), reliées aux fichiers par `git grep` sur `v0-baseline`. La v0.9 correspond à `routers/treatments.py` ; le calcul GPS `haversine_meters` (l. 347) se trouve dans `update_treatment_step`, la fonction de CC 53. La v1.0 correspond à `routers/uav.py`. Les points chauds restent désignés par la complexité mesurée, et le PRD les confirme qualitativement.
- **Proposé par l'IA, à valider :**
  - laisser en l'état `ml/tree_segmentation.py`, `services/flight_planner.py` et `anomaly.py` ;
  - en conséquence, restreindre ou maintenir les lignes « CC max » et « NLOC max » du contrat, qui portent sur tout `server/`.
- **Erreurs de l'IA rattrapées :**
  1. **Rangs E mal comptés.** J'avais écrit « 3 des 4 rangs E » dans le texte, alors que le Pareto (a) n'en compte que 3 en tout. Corrigé après relecture contre le bloc généré.
  2. **Deux citations sans source.** Dans l'Ishikawa, « Conventional Commits » était attribué à l'audit et « une PR par changement » à la Definition of Done. Ni l'un ni l'autre n'y figure : citations corrigées (`PLAN_EQUIPE.md`, l. 153).
  3. **Graphique ambigu.** Deux barres s'appelaient « operations.py » : les étiquettes utilisent maintenant le chemin court (`routers/…`, `services/…`).
  4. **Erreur d'encodage.** Le script échouait sous la console Windows (cp1252) : sortie forcée en UTF-8.

## L — Ala Eddine Guidara

### 04-05/12/2026 — Chronométrage v0 : tentative de Codex, rejetée

- **Outil :** Codex (agent d'IA, bac à sable). **Tâche :** première version de `demarrage-manuel.md` (commits `856a002`, `e7a5d03`). **Rejeté en totalité**, refait le 05/12.
- **Erreur rattrapée :** Codex a attribué à v0 un échec de `npm install` (`Exit handler never called!`) qui venait de son bac à sable ; refait sur le poste, `npm install` réussit en 16 s.

### 05/12/2026 — Chronométrage de l'installation v0 (D-02) : mesure retenue

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** relire le travail de Codex, puis refaire la mesure. Claude Code a lancé les commandes du README v0 sur mon poste. J'ai fait les actions manuelles : libérer de l'espace disque, activer le MFA Google, créer un projet Firebase et sa clé, accepter l'installation de Python 3.12. Il a ensuite rédigé `demarrage-manuel.md` et `pip-freeze-installation-manuelle.txt`.
- **Conservé :** le protocole (dossier neuf, README suivi à la lettre, heures relevées par les commandes), le tableau des 16 étapes et les totaux, après vérification des sommes.
- **Modifié :** les erreurs séparées entre « v0 » et « poste », pour ne pas imputer à D-02 l'antivirus Avast ou le disque plein ; la section « Limites » qui précise que les commandes ont été lancées par l'agent, ce qui fait de 52 min une borne basse.
- **Rejeté :** l'idée de suivre le guide d'installation interne (il décrit `develop`, pas v0) et l'ajout de l'index torch CPU (absent du README v0).
- **Erreurs de l'IA rattrapées :**
  1. **Commandes enchaînées après un échec.** Au premier clonage (échec SSL), Claude Code a enchaîné `git switch` et `git log` sans vérifier le résultat du clone : ces commandes se sont exécutées dans un autre dépôt Git présent sur le Bureau. Sans effet (le tag n'existait pas), mais détecté dans la sortie, et la suite a été faite commande par commande.
  2. **Arrêt de processus trop large évité.** Pour arrêter le backend, la première règle (« chemin contenant `oliveguard-v0` ») ne reconnaissait pas le processus réel, lancé par l'interpréteur Python de base. La ligne de commande et le processus parent ont été vérifiés avant l'arrêt, pour ne pas tuer un autre programme Python. Le port 3000, occupé par une autre application, n'a pas été touché.
  3. **Durée pip sous-estimée.** Le troisième essai `pip install` (89 s) a réutilisé des paquets déjà téléchargés : la limite est indiquée dans le document, et la durée en Python 3.12 (téléchargement complet, 25 min) est donnée à part.
