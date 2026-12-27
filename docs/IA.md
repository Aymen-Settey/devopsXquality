## A — Aymen Settey

Outil pour toutes les entrées : Claude Code (modèle Claude), dans VS Code. Les commits et les push sont faits à la main par A ; aucune valeur de secret n'est transmise à l'IA.

### 27/11–01/12/2026 — Audit DevOps, fiche de cadrage, mesures v0, DORA, émulateur

- **Tâche :** rédaction de `audit-devops.md` et `fiche-de-cadrage.md` ; script `scripts/mesurer.sh` (outils à versions figées) et archive `docs/mesures/v0/` ; métriques DORA de l'ancien dépôt ; conteneur Firebase Emulator Suite.
- **Conservé :** le protocole de mesure (tag `v0-baseline`, versions figées, valeurs archivées avec leur commande).
- **Erreurs de l'IA rattrapées :**
  1. **Lizard ignorait les `.tsx`** (`-l typescript` seul) : la complexité du frontend était sous-comptée. Ajout de `-l tsx`.
  2. **Gitleaks a annoncé 0 fuite sur un dossier vide** : le chemin de l'ancien dépôt n'existait pas, et Docker a monté un dossier vide à la place. `mesurer.sh` vérifie maintenant ce chemin avant de lancer Gitleaks (l. 193).
  3. **Clé Gemini « dans le bundle »**, déduite de la lecture de `vite.config.ts`. La mesure l'infirme (0 fichier JS) : constat corrigé (commit `20d83d3`).

### 03–04/12/2026 — Pipeline CI et SonarQube Cloud

- **Tâche :** squelette CI (build, tests, analyse, artefact), job `sonar` avec la couverture backend, `sonar-project.properties` ; scan Gitleaks de tout l'historique avant de rendre le dépôt public (0 secret réel, 4 faux positifs).
- **Erreurs de l'IA rattrapées :**
  1. **Action tierce référencée par une étiquette** (`sonarqube-scan-action@v6`, déplaçable et périmée) : Quality Gate rouge (sécurité C). Épinglée sur le SHA complet de v8.5.1 (commit `5a090cd`).
  2. **YAML invalide** : un ` : ` dans un `run:` sur une ligne. Passé en bloc `run: |`.
  3. **Propriété mal nommée** : `sourceEncoding` au lieu de `sonar.sourceEncoding`.

### 04/12/2026 — Questionnaire de qualité à l'usage

- **Tâche :** `docs/usage/questionnaire.md` (protocole animé, tâches T1–T4, échelle SUS) et `creer-formulaire.gs` (création du formulaire Google par script).
- **Conservé :** les 10 items de la version française validée F-SUS, repris mot pour mot et vérifiés contre la source.
- **Rejeté :** le remplissage automatique du formulaire par l'IA ; le script est lancé à la main.

### 05–06/12/2026 — Relectures des PR #13 à #19

- **Tâche :** brouillons des commentaires de relecture.
- **Conservé :** seulement ce qui a été revérifié par une commande : `tsc` lancé sur `develop` et sur la branche (#15), type des règles Sonar lu avec `api/rules/show` (#13 : les 16 bugs ne viennent pas de `S6853`), lignes de `.gitleaksignore` relues dans l'historique (#16), chiffres recalculés depuis `lizard.csv` et `radon-cc.txt` (#14, #19).

### 06/12/2026 — Réparation de `IA.md` et exclusions de couverture Sonar

- **Tâche :** après deux résolutions de conflit, l'entrée de L était dupliquée dans la section de K, et une entrée de K coupée en deux : contenu remis en ordre, sans changer le texte (PR #25, #27). `scripts/` et `infra/` exclus de la couverture Sonar, mais toujours analysés.

### 06/12/2026 — Contrat qualité, section 4

- **Tâche :** rédaction de la section, et deux mesures de v0 dans le conteneur d'analyse (`docs/mesures/reproductibilite/`).
- **Conservé :** les seuils du plan d'équipe (accessibilité 100, axe 0, performance ≥ 80, SUS ≥ 68).
- **Erreurs de l'IA rattrapées :**
  1. **Fichiers de `S6853`** repris de la note de L (`Settings.tsx`) : l'API SonarQube Cloud donne `Treatments.tsx` 11, `Signup.tsx` 3, `Login.tsx` 2.
  2. **Justification non sourcée** (« téléphone et réseau mobile ») absente de la fiche de cadrage : retirée.
  3. **« 53 à 60 selon le passage »** : ce sont des médianes ; les passages isolés vont de 46 à 69. Corrigé.

### 24/12/2026 — Relecture des PR ouvertes et plan d'action consolidé

- **Tâche :** 11 relectures de PR rédigées par l'IA et publiées depuis mon compte, après mon accord ; `docs/analyse/plan-action.md`, qui réunit les lignes de K, de L, de M et les miennes (32 lignes).
- **Conservé :** les défauts et les cibles des plans de K et de L, repris sans changement ; les valeurs v0, relues dans les rapports archivés.
- **Erreurs de l'IA rattrapées :**
  1. **`Web:S5725` mal attribuée** : le plan disait que cette vulnérabilité disparaîtrait avec Tailwind (PA-09). L'API SonarQube Cloud désigne la ligne de Leaflet : corrigée à part (PA-28).
  2. **PA-30 mal décrite** (« erreurs ignorées ») : la lecture du code montre que les 9 fonctions attrapent déjà leurs erreurs. Défaut reformulé.

### 25/12/2026 — Sécurité, tests frontend et phase Analyze (lignes reprises de M)

- **Tâche :** corrections PA-24 à PA-28 et PA-30, tests Vitest (PA-32), contrôles de sécurité bloquants dans `ci.yml` ; Pareto et Ishikawa « sécurité et frontend » et « interaction », avec `scripts/pareto_interface_securite.py` ; calcul du SUS (`scripts/analyser_usage.py`) ; `interpretation/securite.md` ; cibles ajoutées au contrat (§ 1, 3, 4 et 5).
- **Décidé par moi :** retirer les deux paquets npm inutilisés ; compter les 5 participants dans le SUS ; ne garder dans le contrat que les cibles utiles à la soutenance ; reprendre les lignes de Malek pour tenir le délai.
- **Vérifications :** `npm audit`, `pip-audit`, Trivy, Gitleaks, `tsc`, build et 75 tests exécutés sur mon poste ; pages `/login` et `/signup` ouvertes dans un navigateur ; test négatif : longitude et latitude inversées exprès dans `geo.ts`, 2 tests échouent ; Pareto comparés aux sources par `--verifier`.
- **Rejeté :** la mise à jour de `transformers` vers 5.25.0. Elle corrige une faille, mais fait revenir `deepforest` de 2.1.0 à 1.5.2 (exception documentée dans `docs/mesures/v1/securite/dependances.md`).
- **Erreurs de l'IA rattrapées :**
  1. **« Aucun message de succès dans l'application »** : `git grep` en trouve un dans `History.tsx`. Limité à `Analysis.tsx` et `Treatments.tsx`.
  2. **« Un Pareto des failles npm n'a pas d'intérêt car il y a une faille par paquet »** : `npm audit` compte des paquets, pas des failles. Explication corrigée.

### 26/12/2026 — Relectures de PR, déploiement continu, frontend, Quality Gate et documentation (PA-03 à PA-10, PA-27)

- **Relectures :** à ma demande, l'IA a analysé les 15 PR ouvertes, rédigé les commentaires de relecture et les a publiés avec mon compte GitHub (14 approbations, 1 demande de modification sur #56). J'ai fait les fusions moi-même.
- **Tâche :** `cd.yml` et image frontend ; accessibilité, découpage du JavaScript par page et Tailwind compilé ; messages de succès et champs obligatoires ; Quality Gate bloquant et job `qualite-frontend` ; `README.md` et `CONTRIBUTING.md`.
- **Décidé par moi :** l'ordre des travaux et les fusions, pour tenir le délai de rendu.
- **Choix à savoir expliquer :** les outils de mesure (`scripts/*.py`, `infra/mesure-v0`, `infra/mesure-v1`, `infra/analyse`) sortent du Quality Gate, car ils ne sont pas livrés ; les fichiers de configuration du frontend sortent du calcul de couverture. Les autres problèmes de sécurité du nouveau code sont corrigés : installations sans script tiers dans la CI, émulateur non root, identifiant d'alerte échappé dans l'adresse appelée.
- **Vérifications :** `tsc`, build et 75 tests ; Lighthouse 12.8.2 et axe sur `/login` et `/signup` (accessibilité 100, 0 violation, performance 85) ; 7 pages connectées ouvertes dans un navigateur avec les données de démonstration ; Trivy sur l'image frontend (0) ; `actionlint` sur les deux workflows ; noms d'images de `cd.yml` comparés à ceux de `compose.staging.yaml`.
- **Erreurs de l'IA rattrapées :**
  1. **« Treatment saved. » ajouté dans la mauvaise fonction** : le message ne s'affichait pas après l'enregistrement d'un traitement. Trouvé par un essai dans le navigateur, corrigé, essai refait.
  2. **Image de l'émulateur incomplète** : un build réussi ne contenait pas le moteur Firestore, car `firebase setup:emulators` ne signale pas un téléchargement raté. Le build échoue maintenant dans ce cas.
- **Limites :** `cd.yml` n'a pas encore tourné sur `main` ; une partie du gain de performance vient de l'écran d'attente affiché avant le chargement de React ; le SUS n'a pas encore été mesuré à nouveau.

### 26–27/12/2026 — Relectures, première livraison, DORA v1 et rapport (PA-01, PA-03, PA-04)

- **Relectures :** l'IA a analysé les PR #69 à #96 des autres membres et rédigé les commentaires, que j'ai publiés moi-même. Elle a aussi préparé la résolution du conflit de `uav.py` pour la #87.
- **Tâche :** diagnostic du premier déploiement ; plan des mesures v1 finales, exécuté par Ala ; calcul de `docs/mesures/v1/dora.md` ; premier jet de `docs/rapport-dmaic.md` ; mise à jour du tableau de bord, du plan d'action et du README ; ligne ajoutée exprès pour le pipeline rouge (#98).
- **Vérifications :** liens du rapport contrôlés par script ; chiffres comparés aux fichiers bruts ; couverture des trois modules du contrat relancée (233 lignes sur 313) ; contrôle Lizard essayé sur une copie avant la #98.
- **Erreurs de l'IA rattrapées :**
  1. **« 23 exigences atteintes sur 27 »** dans le premier jet du rapport : le comptage du tableau de bord en donne 27 sur 31.
  2. **« Le déploiement va encore échouer une fois »** : le troisième essai a réussi pour toutes les images.
  3. **Commandes écrites pour Git Bash**, refusées par PowerShell. Rien n'avait été exécuté ; commandes refaites et essayées.
  4. **7 h 11 présentées comme un temps de rétablissement**, et le déploiement comme « réversible ». La relecture automatique de Copilot sur la #100 l'a signalé, avec raison : aucun service n'était déployé pendant ce délai, et le retour arrière n'a été testé qu'en local. Textes corrigés.
  5. **« Trivy analyse les trois images »** dans le rapport : `cd.yml` n'analyse que celles de l'API et de l'interface. Malek l'a vu en relisant la #100.
- **Vidéo :** l'IA a proposé le texte de ma partie et monté les images, à partir de pages publiques du dépôt, de captures d'écran et des messages du pipeline. La voix est la mienne.
- **Une IA n'est pas un verrou :** sur la #98, la relecture automatique de Copilot avait compris que la PR dépassait le seuil, mais recommandait quand même l'approbation. Le pipeline, lui, a bloqué la fusion.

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

### 06/12/2026 — Conteneur d'analyse, étape 2 : frontend et sécurité

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** ajouter au conteneur d'analyse les étapes `frontend` et `securite` de `scripts/mesurer.sh`, sans modifier ce script : Node 22.12.0, npm 10.8.3, Chrome for Testing figé, Lighthouse 12.8.2 et pa11y 9.1.1 préchargés, client Docker et socket pour Trivy, dossier partagé (B5) avec contrôle préalable, `APP_PYTHON` en liste figée (B4), contrôles anti-silence.
- **Conservé :** le plan validé. Seuls mes fichiers ont été modifiés : `infra/analyse/Dockerfile`, `analyser.sh`, `README.md`, `compose.analyse.yaml`, et deux nouveaux fichiers, `lanceur-chrome` et `python-liste-figee`.
- **Modifié par rapport au plan :**
  - **Dossier partagé.** Le plan prévoyait `/tmp/oliveguard-analyse`, au même chemin chez l'hôte et dans le conteneur. Mais sous Docker Desktop, ce dossier est créé par root avec les droits 755, donc illisible en écriture pour l'utilisateur non-root. Remplacé par le volume nommé `oliveguard-analyse-partage`, monté au chemin où le démon le range : Docker y recopie le propriétaire (UID 1000) du dossier de l'image. Testé avant d'être adopté.
  - **Socket Docker.** Il appartient à `root:root` avec les droits 660. L'utilisateur reste « analyse » (UID 1000) et reçoit seulement le groupe du socket (`group_add`, variable `DOCKER_GID`, `0` sous Docker Desktop) : pas de retour en root.
- **Vérifications (06/12/2026) :**
  - image de 2,14 Go (`docker image ls`) ;
  - mesure `ETAPES="backend frontend securite"` terminée en 4 min, avec 18 contrôles anti-silence sur 18 réussis et **9 rapports backend sur 9 IDENTIQUE** à v0 ;
  - tests négatifs : un mauvais groupe de socket arrête la mesure au contrôle préalable ; des rapports corrompus (Trivy `FATAL`, npm audit en erreur, axe non JSON) donnent 4 contrôles en échec et le code 1 ; un `requirements.txt` non figé est refusé par `python-liste-figee`.
- **Erreurs de l'IA rattrapées :**
  1. **Chrome ne démarrait pas sous Lighthouse** (« waiting for dynamic debugging port »), alors qu'il démarrait à la main. La cause vient de mon choix de placer `TMPDIR` dans le volume partagé : le chemin de la socket `SingletonSocket` de Chrome atteignait environ 119 caractères, au-delà de la limite de 107. L'hypothèse a été vérifiée par un essai qui reproduit l'échec. Corrigé par `lanceur-chrome`, qui garde `TMPDIR=/tmp` pour Chrome seulement.
  2. **Taille de l'image sous-estimée** dans le plan (1,2 à 1,5 Go, contre 2,14 Go mesurés) : corrigé dans le README, avec la répartition relevée par `docker history`.
  3. **Test de nettoyage du volume faussé par Git Bash** (`/v` converti en `V:/`) : relancé avec `MSYS_NO_PATHCONV=1`.

### 06/12/2026 — Conteneur d'analyse, étape 2 : correction de l'alerte SonarQube Cloud (PR #18)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Constat (API publique SonarQube Cloud, 06/12/2026) :** 1 problème et 0 hotspot. Il s'agit de `docker:S6506` (MAJOR, vulnérabilité) dans `infra/analyse/Dockerfile` : `curl -L` suit les redirections sans imposer HTTPS, et pourrait donc finir sur une adresse en HTTP.
- **Corrigé :** `curl --proto '=https' --proto-redir '=https' --tlsv1.2` pour le téléchargement de Chrome for Testing. Le risque réel était faible, car l'archive était déjà vérifiée par son empreinte SHA-256 : un fichier modifié aurait fait échouer le build. Mais la correction ne coûte rien et ferme aussi la fuite d'information possible sur une redirection en HTTP. Je ne l'ai donc pas classé en faux positif.
- **Vérifications :** reconstruction sans cache (`--no-cache`), pour réellement refaire le téléchargement ; la nouvelle commande apparaît dans `docker history`. Mesure `ETAPES="backend frontend securite"` : code 0, 18 contrôles anti-silence sur 18 réussis, 9 rapports backend sur 9 IDENTIQUE à v0.

### 06/12/2026 — Contrat qualité : section « Maintenabilité backend »

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** rédiger ma section du contrat qualité (`docs/contrat-qualite.md`, §2) dans le format de la section Fiabilité de L (PR #13) : 5 lignes avec la sous-caractéristique ISO 25010, la mesure, l'outil, la valeur v0 et son fichier source, le seuil v1 et sa justification.
- **Conservé :** les lignes et seuils que j'avais demandés : CC max 53 → ≤ 15, fonctions de CCN > 15 dans les points chauds → 0, couverture des points chauds 0 % → ≥ 60 %, MI de `treatments.py` C → ≥ B. Toutes les valeurs v0 ont été revérifiées dans les rapports archivés. Le nombre de 9 fonctions de CCN > 15 dans les points chauds et la longueur maximale de 135 NLOC ont été recalculés depuis `lizard.csv`.
- **Proposé par l'IA, à valider en équipe :** le seuil NLOC ≤ 60. v0 vaut 135 et compte 17 fonctions au-dessus de 60 (`lizard.csv`).
- **Modifié par rapport à ma demande :** la ligne « duplication ≤ 3 % » a été déplacée dans les lignes écartées, car v0 vaut déjà 0,9 % (`sonar/mesures.txt`) et respecte donc le seuil. Le v0 de la couverture est justifié par un constat vérifiable, en plus du 0,0 % de Sonar : aucun test v0 n'importe les modules points chauds (`git grep`).
- **Point d'attention :** le contrat n'existe pas encore sur `develop`. Ma branche part donc de celle de L (`docs/contrat-qualite-fiabilite`, PR #13), et ma PR est à fusionner après la sienne.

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
  - **Fréquence de modification.** L'historique de l'ancien dépôt est inexploitable (8 commits sur 3 jours, dont un lot de 158 fichiers) : la colonne « Modifications » a été retirée. *(Corrigé à la relecture : la première version disait le dépôt « plus disponible » ; il l'est, c'est son historique qui ne mesure rien.)* Indicateur de remplacement : les itérations du PRD (§10), reliées aux fichiers par `git grep` sur `v0-baseline`. La v0.9 correspond à `routers/treatments.py` ; le calcul GPS `haversine_meters` (l. 347) se trouve dans `update_treatment_step`, la fonction de CC 53. La v1.0 correspond à `routers/uav.py`. Les points chauds restent désignés par la complexité mesurée, et le PRD les confirme qualitativement.
- **Proposé par l'IA, à valider :**
  - laisser en l'état `ml/tree_segmentation.py`, `services/flight_planner.py` et `anomaly.py` ;
  - en conséquence, restreindre ou maintenir les lignes « CC max » et « NLOC max » du contrat, qui portent sur tout `server/`. **Tranché :** restreintes aux 5 points chauds (entrée suivante).
- **Erreurs de l'IA rattrapées :**
  1. **Rangs E mal comptés.** J'avais écrit « 3 des 4 rangs E » dans le texte, alors que le Pareto (a) n'en compte que 3 en tout. Corrigé après relecture contre le bloc généré.
  2. **Deux citations sans source.** Dans l'Ishikawa, « Conventional Commits » était attribué à l'audit et « une PR par changement » à la Definition of Done. Ni l'un ni l'autre n'y figure : citations corrigées (`PLAN_EQUIPE.md`, l. 153).
  3. **Graphique ambigu.** Deux barres s'appelaient « operations.py » : les étiquettes utilisent maintenant le chemin court (`routers/…`, `services/…`).
  4. **Erreur d'encodage.** Le script échouait sous la console Windows (cp1252) : sortie forcée en UTF-8.

### 06/12/2026 — Contrat qualité : périmètre des lignes CC max et NLOC max (mise à jour de la PR #14)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** mettre à jour ma branche avec `develop` (PR #13 de L fusionnée), puis restreindre les lignes « CC max ≤ 15 » et « NLOC max ≤ 60 » aux 5 fichiers points chauds, comme je l'ai décidé, en cohérence avec `docs/analyse/pareto-backend.md` (PR #19).
- **Constat :** le merge de `origin/develop` s'est fait sans conflit (commit 20cc160). La section Fiabilité est identique à celle de `develop` : le seul écart est ma section 2.
- **Valeurs v0 recalculées sur les 5 fichiers** depuis `lizard.csv` et `radon-cc.json` : 47 fonctions ; CC max 53 (inchangée) ; NLOC max 135 (inchangée) ; 11 fonctions de plus de 60 NLOC (contre 17 dans tout `server/`) ; 6 de plus de 100.
- **Ajouté :** une note qui liste les fichiers laissés en l'état (`ml/tree_segmentation.py`, `services/flight_planner.py`, `anomaly.py`), avec leurs raisons et un renvoi au Pareto.
- **Point signalé par l'IA :** la restriction exclut aussi 3 fonctions de plus de 60 NLOC qui ne figuraient pas dans la liste des fichiers laissés en l'état, car leur CCN est ≤ 15 : `services/orthomosaic.py` `inspect_and_preview` (106), `routers/alerts.py` `check_alerts` (78) et `routers/users.py` `update_user_role` (68). Elles sont nommées dans la note, plutôt que de disparaître sans le dire.
- **Ordre :** mon entrée du 06/12 avait été placée avant celle du 05/12 de L ; elle a été remise dans l'ordre chronologique, sans changer le contenu.

### 25/12/2026 — Improve : tests unitaires de `routers/treatments.py` (avant refonte)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** écrire des tests avant toute refonte du point chaud `routers/treatments.py`, sans modifier le code applicatif. Fichier créé : `server/tests/test_treatments.py`.
- **Méthode :** la même que les tests de L (`test_weather_tolerance.py`, `test_satellite_tolerance.py`, `test_health.py`). `config`, `cloudinary` et `requests.get` sont remplacés par `sys.modules` et `monkeypatch`, et Firestore par un faux en mémoire. Aucun mode `EXTERNAL_APIS` n'a été ajouté. `utils.haversine_meters` et `ml.constants` sont les vrais modules.
- **Couverture :** 12 fonctions de test, soit 16 cas.
  - `update_treatment_step` :
    - ordre obligatoire des étapes : 400, sans aucune écriture ;
    - distance GPS ;
    - type de traitement déduit du titre (5 cas) ;
    - journal créé à la fin d'une étape ;
    - produit et notes saisis ;
    - retour du plan en « active » quand on annule une étape.
  - `ai_generate_treatment_plan` : modèle de secours, avec et sans météo.
  - `grove_timeline` : fusion et tri, limite, erreur NDVI tolérée.
- **Bug connu :** modifier seulement le titre d'une étape repasse un plan terminé en « active ». Le test est marqué `xfail(strict=True)` avec son explication. La correction viendra dans une PR `fix:` séparée.
- **Résultats** (conteneur `python:3.12-slim` + `requirements.lock`, `pytest --cov=.`) :
  - `routers/treatments.py` : **0 % avant** (433 lignes, 433 non couvertes), **48 % après** (223 lignes non couvertes) ;
  - suite complète : 38 réussis, 1 xfail, 0 échec ;
  - les 23 tests existants passent toujours.
- **Reste à faire :** le plan d'action vise ≥ 60 % par point chaud, plus ≥ 2 tests d'intégration. Les 48 % ne l'atteignent pas : les routes `confirm`, `get`, `delete`, `complete`, `archive` et `treatment-logs` ne faisaient pas partie du périmètre demandé.
- **Erreurs de l'IA rattrapées :**
  1. **Mauvais nombre de tests existants.** J'avais annoncé 21 tests existants, mais le lancement en compte 23 (health 2, satellite 6, uav 9, weather 6). J'avais compté 5 tests pour satellite et 5 pour weather.
  2. **Installation interminable.** Le premier lancement installait `requirements.txt`, non figé : PyTorch avec CUDA, plus de 2,5 Go, toujours en cours après 24 min. Il a été arrêté, et l'installation refaite depuis `requirements.lock`, figé avec empreintes et PyTorch CPU.
  3. **Bibliothèque système manquante.** `python:3.12-slim` n'a pas `libexpat1`, dont rasterio a besoin : la collecte de `test_uav_smoke.py` échouait. Ajouté par `apt-get`, comme dans `server/Dockerfile`.

### 25/12/2026 — Improve (PA-22) : tests des routes simples de `routers/treatments.py`

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** atteindre la cible du contrat (≥ 60 % de couverture par point chaud) sur `routers/treatments.py`, sans toucher au code applicatif. Routes ajoutées : `confirm`, `GET /treatment-plans`, suppression d'une étape, suppression d'un plan, `complete`, `archive`, `unarchive`, `POST` et `GET /treatment-logs`.
- **Méthode :** même fichier et même faux Firestore. Ajouts au faux : `delete()` et `reference`, nécessaires aux suppressions.
- **22 cas ajoutés**, dont :
  - le plan et ses étapes enregistrés : ordre, titre par défaut, échéance dayOffset ou idx × 3 jours ;
  - renumérotation des étapes après une suppression ;
  - un plan supprimé avec toutes ses étapes, sans toucher aux autres plans ;
  - 404 sans aucune écriture, sur 6 routes ;
  - 7 transitions de statut autorisées ou refusées (400) ;
  - météo demandée au centre du verger (lat 36,5, lon 10,5) et photo envoyée à Cloudinary (faux) ;
  - filtre et tri des journaux.
- **Résultats** (conteneur `python:3.12-slim` + `requirements.lock`, cache pip dans le volume `oliveguard-pip-cache`, `pytest --cov=.`) :
  - `routers/treatments.py` : 0 % (v0) → 48 % (entrée précédente) → **84 %** (70 lignes non couvertes sur 433) ;
  - suite complète : **60 réussis, 1 xfail, 0 échec** ;
  - les 23 tests existants passent toujours.
- **Non couvert :**
  - la branche Gemini (l. 140-151) ;
  - les `except` génériques qui renvoient 500 ;
  - la route `upload-photo` (hors liste demandée).
- **Rattachement :** ligne **PA-22** du plan consolidé (`docs/analyse/plan-action.md`, § 3, sur `origin/develop`). Elle demande aussi ≥ 2 tests d'intégration, dont un contre l'émulateur Firebase : ils restent à faire.
- **Erreur de l'IA rattrapée** (rappel de l'entrée précédente) : j'avais annoncé 21 tests existants, mais pytest en compte 23 (health 2, satellite 6, uav 9, weather 6).

### 25/12/2026 — Fix (PA-22) : statut du plan après modification du seul titre d'une étape

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Bug** (trouvé par les tests de PA-22) : dans `update_treatment_step`, `if not body.completed:` est vrai aussi quand `completed` vaut `None`. Modifier seulement le titre d'une étape repassait donc un plan terminé en « active ».
- **Correction :** une seule ligne, `if not body.completed:` → `if body.completed is False:` (`server/routers/treatments.py`, l. 357). Aucune autre modification : ni refonte, ni nouvelle fonctionnalité.
- **Test :** marqueur `xfail(strict=True)` retiré de `test_modifier_seulement_le_titre_ne_change_pas_le_statut_du_plan`. Le test d'annulation (`completed=False` → plan « active ») vérifie que le comportement voulu est conservé.
- **Résultat** (conteneur `python:3.12-slim` + `requirements.lock`, volume `oliveguard-pip-cache`) : **61 réussis, 0 échec, 0 xfail**. Le test qui était xfail passe. `routers/treatments.py` reste à 84 %.

### 25/12/2026 — Refonte (PA-19, PA-20, PA-21) : `update_treatment_step`

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** réduire la complexité de `update_treatment_step` sans changer son comportement.
  - **Fonctions pures** extraites dans `server/services/treatments.py` : `previous_steps_incomplete`, `build_step_update`, `completion_location`, `distance_from_scan`, `distance_field`, `should_reopen_plan`, `treatment_type_from_title`, `build_treatment_log`, `serialize_step`. Elles n'utilisent ni Firestore ni FastAPI.
  - **Route :** elle ne garde que l'orchestration et les appels Firestore, dans le même ordre qu'avant.
  - **Tests :** 45 cas purs dans `server/tests/test_treatments_service.py`. `test_treatments.py` n'est pas modifié.
- **Choix :**
  - **Distance.** La fonction de distance est passée en paramètre (`haversine_meters`), donc le service reste pur.
  - **Ordre des mots-clés.** La table du type de traitement est ordonnée, pour garder la priorité des `if/elif` d'origine.
  - **Plan absent.** `should_reopen_plan` reçoit `to_dict()`, qui vaut `None` pour un document absent dans Firestore.
- **Mesures** (radon 6.0.1 et lizard 1.26.1, image `oliveguard-analyse:etape2` ; commandes de `mesurer.sh` limitées aux fichiers) :

  | | v0 | Avant (branche fix) | Après | Cible |
  |---|---|---|---|---|
  | CC Radon de `update_treatment_step` | F (53) | F (53) | **C (15)** | ≤ 15 |
  | CCN / NLOC Lizard | 53 / 104 | 53 / 104 | **15 / 41** | ≤ 15 / ≤ 60 |
  | MI de `routers/treatments.py` | C (5,68) | C (5,67) | **B (14,12)** | ≥ B (> 9) |
  | CC max de `services/treatments.py` | — | — | 8 (`build_step_update`) | ≤ 15 |
  | MI de `services/treatments.py` | — | — | A (58,15) | — |
  | Couverture `routers/treatments.py` | 0 % | 84 % | 83 % (67/394 non couvertes) | ≥ 60 % |
  | Couverture `services/treatments.py` | — | — | 100 % | ≥ 60 % |

- **Tests :** 106 réussis, 0 échec : les 61 existants, inchangés, et les 45 nouveaux.
- **Lecture des résultats :**
  - PA-19 et PA-20 sont atteints pour cette fonction. `ai_generate_treatment_plan` (CCN 40, 135 NLOC) et `grove_timeline` (CCN 28) restent au-dessus des seuils et feront l'objet de PR suivantes (une PR par fonction).
  - PA-21 est atteint pour le MI du fichier (B), mais la séparation complète du fichier en routes, service et modèles n'est pas finie.
  - La couverture du routeur baisse d'un point (84 → 83 %) : des lignes couvertes sont parties dans le service, couvert à 100 %.
- **Erreur de l'IA rattrapée :** j'avais estimé la CCN de la route à environ 14, mais le premier jet mesurait **17**, au-dessus de la cible. Deux branches ont été retirées sans changer le comportement : `distance_field` dans le service, et l'appel direct à `to_dict()`. Résultat : 15. Le chiffre retenu est celui mesuré par radon et lizard, pas l'estimation.

### 25/12/2026 — PA-22 (fin) : tests d'intégration du backend

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** au moins 2 tests d'intégration conformes à l'énoncé (§ 4.2 : « chargement du contexte applicatif, ou appel d'un contrôleur de bout en bout »), dans `server/tests/test_integration.py`. Aucun code applicatif modifié.
- **Méthode :**
  - **Application réelle.** Le test charge la vraie application depuis `main.py` : le vrai `config.py` et les 10 routers.
  - **Frontière Firestore.** Seules les frontières externes sont remplacées. `firebase_admin.credentials.Certificate`, `initialize_app` et `firestore.client` sont remplacés par `monkeypatch` et renvoient le faux Firestore de `test_treatments.py`, importé et non recopié.
  - **Frontière du modèle ML.** `ml.model` devient un module factice.
  - **Aucun réseau.** `socket.connect` fait échouer le test en cas de connexion.
  - **Isolation.** Les modules du projet sont mis de côté, puis restaurés après chaque test.
- **Test 1 :** l'application complète démarre. Son schéma OpenAPI contient les 13 routes de traitements, `/health` et `/bench`, et une route de traitements répond à travers l'application.
- **Test 2, parcours de bout en bout :**
  1. création d'un plan de 2 étapes (`confirm`) ;
  2. refus de terminer la 2ᵉ étape avant la 1ʳᵉ (400) ;
  3. fin de la 1ʳᵉ étape avec position GPS (`distanceFromScan` ≈ 1 112 m) ;
  4. relecture du plan (étape 1 terminée, étape 2 non) ;
  5. relecture du journal créé automatiquement (planId, stepId, type spray, produit) ;
  6. lecture de la chronologie du verger, qui contient bien l'étape et le traitement.
- **Résultat** (conteneur `python:3.12-slim` + `requirements.lock`, volume `oliveguard-pip-cache`, FastAPI 0.168.4) : **108 réussis, 0 échec**. Même résultat en lançant les fichiers dans l'ordre inverse, ce qui vérifie l'isolation de `sys.modules`.
- **État de PA-22** pour `routers/treatments.py` :
  - ≥ 5 tests unitaires : fait ;
  - ≥ 2 tests d'intégration : fait ;
  - couverture : 83 %, pour une cible ≥ 60 % ;
  - reste à faire : le test contre l'émulateur Firebase, à lancer comme service dans le job CI (PA-23), et les 4 autres points chauds.
- **Erreurs rattrapées :**
  1. **Téléchargement caché.** Importer `main.py` charge `ml/model.py`, qui appelle `EfficientNetB0(weights="imagenet")` et télécharge donc des poids sur le réseau. Je l'ai repéré en lisant le code avant le premier lancement, et `ml.model` a été remplacé par un module factice.
  2. **Routes introuvables.** Mon premier test cherchait les routes dans `app.routes`. Avec FastAPI 0.168.4, les routes ajoutées par `include_router` n'y figurent plus directement : le test échouait alors que les routes répondaient (le test 2 passait). La vérification passe maintenant par le schéma OpenAPI public.

### 25/12/2026 — PA-23 : seuils de couverture bloquants dans la CI

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** rendre la couverture backend bloquante dans le job `test-backend` de `.github/workflows/ci.yml`. C'est le seul job modifié (18 lignes ajoutées, aucune retirée). Le fichier appartient à A : relecture demandée à Aymen.
- **Mesure préalable** (conteneur `python:3.12-slim` + `requirements.lock`, 108 tests) :
  - `server/` hors `tests/` : **41,41 %** ;
  - avec les fichiers de tests (`--cov=.`) : 54,63 % ;
  - `routers/treatments.py` : 82,99 % ;
  - `services/treatments.py` : 100 %.
- **Choix :**
  - **Seuil global de 41 %** sur `server/` hors `tests/`, avec `coverage report --omit="tests/*" --fail-under=41`. Un `--cov-fail-under` simple aurait compté les fichiers de tests, couverts à environ 99 %, et masqué une régression du code applicatif. Le périmètre est le même que celui de Sonar.
  - **Points chauds refondus :** ≥ 60 % (cible du contrat), avec **une commande par fichier**. Un seul `--include` avec les deux fichiers vérifierait leur total commun (84,84 %), pas chacun d'eux.
  - **Lizard `-C 15` non bloquant pour l'instant**, et expliqué en commentaire : `ai_generate_treatment_plan` (CCN 40) et `grove_timeline` (CCN 28) font échouer ce contrôle.
- **Vérification locale** (mêmes commandes que le job) :
  - code actuel : pytest 0, seuil global 0 (41 %), `routers/treatments.py` 0 (83 %), `services/treatments.py` 0 (100 %) ;
  - sans `test_treatments.py` : `test_integration.py`, qui en importe le faux Firestore, échoue dès la collecte, donc pytest renvoie le code 2 et le job s'arrête déjà là ;
  - sans `test_treatments.py` ni `test_integration.py` : pytest 0 (68 réussis), mais **seuil global en échec** (20 % < 41, code 2) et **`routers/treatments.py` en échec** (0 % < 60, code 2). Le seuil bloque donc vraiment.
- **Erreur de l'IA rattrapée :** mon premier script de vérification affichait le code 0 dans tous les cas, parce que le pipe `| tail -1` masquait le code de sortie. Corrigé en relevant `$?` sans pipe. Le contrôle YAML (9 jobs, étapes de `test-backend` dans l'ordre) a été fait avec PyYAML.

### 25/12/2026 — Refonte (PA-19, PA-20) : `ai_generate_treatment_plan`

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Étape 1, les tests d'abord, sans code modifié :** 9 cas ajoutés à `server/tests/test_treatments.py`.
  - **Gemini simulé** par un faux module `google.genai`, sans réseau : réponse valide (3 formats), JSON invalide, erreur de l'API, liste vide (dans ces trois derniers cas, repli sur le calendrier).
  - **Contenu du prompt** vérifié : 5 analyses les plus récentes, traitements, tendance NDVI, météo.
  - **Pannes :** historique et météo en panne tolérés ; verger illisible → 500.
  - **Résultat :** 117 réussis. Les lignes 33-189 de la route sont toutes couvertes, et `routers/treatments.py` passe de 83 à 90 %.
- **Étape 2, refonte :**
  - 12 fonctions pures ajoutées à `server/services/treatments.py` : `season_for_month`, `parse_weather`, `weather_context`, `scans_context`, `treatments_context`, `ndvi_context`, `build_treatment_prompt`, `parse_gemini_steps`, `describe_step`, `fallback_steps`, `plan_context`, et la constante `DEFAULT_PLAN_STEPS` ;
  - 3 fonctions d'entrée-sortie dans le routeur : `_fetch_weather`, `_safe_context`, `_ask_gemini` ;
  - 31 cas purs ajoutés à `test_treatments_service.py`.
- **Choix :**
  - **Prompt.** Son texte a été extrait automatiquement de l'ancienne route, pour être identique au caractère près.
  - **Réponse Gemini qui n'est pas une liste** : renvoyée telle quelle, comme avant (décision de K). Un test le fixe.
  - **Appels Firestore.** Ils restent dans le routeur. `_safe_context` reproduit les trois `try/except` (lecture **et** mise en forme).
  - **`datetime.now()`** est appelé une fois au lieu de deux.
- **Équivalence vérifiée** par un script hors dépôt : l'ancienne et la nouvelle route, lancées côte à côte sur **51 scénarios**, donnent **0 écart** (code, réponse et prompt envoyé). Les scénarios combinent Gemini (absent, valide, invalide, erreur, objet, vide), la météo (absente, chaude, en panne, douce), l'historique (présent ou en panne), une maladie inconnue, une surface de 0 et un verger absent.
- **Mesures** (radon 6.0.1 et lizard 1.26.1, image `oliveguard-analyse:etape2`) :

  | | v0 | Avant | Après | Cible |
  |---|---|---|---|---|
  | CC Radon de `ai_generate_treatment_plan` | E (40) | E (40) | **B (7)** | ≤ 15 |
  | CCN / NLOC Lizard | 40 / 135 | 40 / 135 | **7 / 38** | ≤ 15 / ≤ 60 |
  | MI de `routers/treatments.py` | C (5,68) | B (14,12) | **B (18,44)** | ≥ B |
  | Alertes Lizard (CCN > 15) dans le fichier | 3 | 2 | **1** (`grove_timeline`, 28) | 0 |
  | CC max / MI de `services/treatments.py` | — | 8 / A (58,15) | 8 / A (41,91) | ≤ 15 |
  | Couverture routeur / service | 0 % / — | 83 % / 100 % | **89 % / 100 %** | ≥ 60 % |

- **Tests :** **148 réussis, 0 échec**. Les tests existants ne sont pas modifiés : `git diff --numstat` montre 136 lignes ajoutées et 0 retirée dans `test_treatments.py`. Les 3 seuils PA-23 passent : global 43 %, routeur 89 %, service 100 %.
- **Point signalé :** `build_treatment_prompt` prend 11 paramètres. Ils sont nommés et obligatoires (`*`), ce qui reste sous le seuil Sonar par défaut de `python:S107` (13).
- **Erreurs de l'IA :** aucune erreur de fond à signaler sur cette tâche.

### 25/12/2026 — Refonte de `grove_timeline` et `create_treatment_log`, Lizard bloquant (PA-19, PA-20, PA-23)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Point relevé pendant la préparation :** dans lizard 1.26.1, `-L 60` limite la *longueur* d'une fonction, commentaires et lignes vides compris, alors que le contrat porte sur le *NLOC* (`-T nloc=60`). De plus, `create_treatment_log` (NLOC 61, longueur 70) aurait fait échouer l'étape dès son ajout. **Décision de K :** refondre aussi `create_treatment_log` et bloquer avec `-C 15 -T nloc=60`.
- **Commit 1, tests sans code modifié :** 8 cas ajoutés à `test_treatments.py`.
  - **`grove_timeline` :** valeurs par défaut de chaque type d'événement, dates en chaîne ou absentes, `dueDate` à défaut de `completedAt`, NDVI brut ou absent, NDVI illisible en 2ᵉ lecture (la 1ʳᵉ lecture reste, comportement actuel fixé par le test), source en erreur → 500.
  - **`create_treatment_log` :** verger absent, moins de 3 sommets, coordonnées `{lng, lat}`, météo en panne, verger illisible → 500.
  - **Résultat :** 156 réussis.
- **Commit 2, refonte :**
  - 13 fonctions pures ajoutées à `services/treatments.py` : `iso_date`, un constructeur par type d'événement, `merge_timeline`, `ring_centroid`, `log_weather`, `build_manual_log` ;
  - 2 fonctions d'entrée-sortie dans le routeur : `_ndvi_events`, qui garde les lectures déjà faites en cas d'erreur, et `_log_weather_at`, qui garde sa condition `is not None` d'origine ;
  - 22 cas purs ajoutés.
- **Équivalence vérifiée** par un script hors dépôt : ancienne et nouvelle versions comparées sur **218 scénarios** (formats de date × NDVI × sources pleines ou vides × limites × pannes ; géométries × météo × photo), avec **0 écart** sur le code HTTP, le JSON et les documents écrits.
- **Commit 3, CI :** dans le job `test-backend` seulement, ajout de `lizard==1.26.1` à l'installation et d'une étape `lizard -l python -C 15 -T nloc=60 -w routers/treatments.py services/treatments.py`. Le commentaire « Lizard n'est pas encore bloquant » est remplacé. L'étape a été vérifiée dans l'image `oliveguard-analyse:etape2` :
  - code refondu → 0 ;
  - ancienne version du routeur → 1 (2 alertes) ;
  - fonction de 62 NLOC ajoutée → 1 ;
  - limite exacte : 60 NLOC → 0, 61 → 1.
- **Mesures** (radon 6.0.1, lizard 1.26.1) :

  | | Avant | Après | Cible |
  |---|---|---|---|
  | `grove_timeline` : CC radon / CCN / NLOC | D (28) / 28 / 82 | **B (7) / 7 / 19** | ≤ 15 / ≤ 60 |
  | `create_treatment_log` : CC radon / NLOC | C (12) / 61 | **A (4) / 36** | ≤ 15 / ≤ 60 |
  | Routeur : CCN max / NLOC max | 28 / 82 | **15 / 49** | ≤ 15 / ≤ 60 |
  | Service : CCN max / NLOC max | 8 / 30 | 8 / 30 | ≤ 15 / ≤ 60 |
  | MI de `routers/treatments.py` | B (18,44) | **A (22,88)** | ≥ B |
  | MI de `services/treatments.py` | A (41,91) | A (35,63) | — |
  | Alertes `-C 15 -T nloc=60` | 2 (code 1) | **0 (code 0)** | 0 |
  | Couverture routeur / service | 91 % / 100 % | 90 % / 100 % | ≥ 60 % |

- **Tests :** **178 réussis, 0 échec**. `test_treatments.py` a 139 lignes ajoutées et 0 retirée. Les 3 seuils de couverture PA-23 passent (43 %, 90 %, 100 %).
- **Erreur de l'IA rattrapée :** le cas de test « fonction de 61 NLOC » que j'avais généré mesurait en réalité 62 NLOC (j'avais oublié de compter la ligne `def`). J'ai ajouté une vérification à la limite exacte (60 → passe, 61 → échoue), et c'est elle qui est retenue.

### 25/12/2026 — Refonte de `routers/analysis.py` : `analyze_image` et `smart_recommendation` (PA-19, PA-20, PA-22, PA-23)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Plan validé par K avant toute modification.
- **Commit 1, tests sans code modifié :** nouveau fichier `server/tests/test_analysis.py`, 20 cas.
  - **Faux utilisés :** Firestore, Cloudinary, modèle ML (`ml.model`), notifications, OpenWeather et Gemini. Le faux Firestore et le faux Gemini sont importés de `test_treatments.py`. `ml.constants`, numpy et shapely sont les vrais modules. Aucun réseau.
  - **`analyze_image` :** modèle absent, feuille saine, maladie avec alerte et notification, gravité High → `anomaly`, classe hors liste → « Unknown », association GPS (2 formats de contour), point hors verger, lecture des vergers en panne, échec Cloudinary.
  - **`smart_recommendation` :** recommandation locale (titres, jours, priorités), maladie inconnue, surface et chaleur, Gemini valide (contenu du prompt), Gemini sans verger ni météo, 3 échecs Gemini, verger inexistant, toutes les lectures en panne.
  - **Résultat :** couverture de `routers/analysis.py` **0 % → 80 %** (v0 : 0 %), 198 tests réussis.
- **Commit 2, refonte :**
  - nouveau fichier `server/services/analysis.py` : 16 fonctions pures. 4 fonctions de `services/treatments.py` sont réutilisées là où le code d'origine était identique : saison, lecture de la météo, contexte des analyses, lecture de la réponse Gemini ;
  - la route ne fait plus qu'orchestrer, avec 7 fonctions d'entrée-sortie dans le routeur ;
  - 34 cas purs dans `server/tests/test_analysis_service.py`.
- **Équivalence vérifiée** par un script hors dépôt qui compare l'ancienne et la nouvelle version sur **3 315 scénarios** : 435 pour `analyze_image`, 2 880 pour `smart_recommendation`. Résultat : **0 écart** sur le code HTTP, le JSON, les documents écrits, les notifications, les appels Cloudinary, les prompts Gemini et les messages console. Contrôle du script : une modification volontaire (« watch » → « Watch ») produit 270 écarts.
- **Deux différences assumées, sans effet visible dans les tests :**
  - `datetime.now()` n'est plus appelé qu'une fois dans `smart_recommendation`, au lieu de 2 quand Gemini est utilisé ;
  - shapely est importé après la lecture des vergers, et non avant. Cela ne change rien tant que shapely est installé.
- **Commit 3, CI :** job `test-backend` seulement. `routers/analysis.py` et `services/analysis.py` sont ajoutés au seuil de couverture de 60 % (un `--include` par fichier) et à l'étape Lizard (`-C 15 -T nloc=60`). Les étapes ont été vérifiées telles qu'écrites dans `ci.yml` (lecture du YAML, puis `bash -e`) :
  - code actuel → toutes les étapes passent ;
  - sans les 2 fichiers de tests d'analyse → le seuil échoue (18 % < 60) ;
  - ancien routeur → Lizard échoue (2 alertes).
- **Mesures** (image `oliveguard-analyse:etape2`, radon 6.0.1, lizard 1.26.1) :

  | | Avant (= v0) | Après | Cible |
  |---|---|---|---|
  | `smart_recommendation` : CC radon / CCN / NLOC | E (39) / 39 / 134 | **A (3) / 3 / 27** | ≤ 15 / ≤ 60 |
  | `analyze_image` : CC radon / CCN / NLOC | D (24) / 24 / 95 | **B (8) / 8 / 34** | ≤ 15 / ≤ 60 |
  | Routeur : CCN max / NLOC max | 39 / 134 | **13 / 46** (`delete_analysis`, non modifiée) | ≤ 15 / ≤ 60 |
  | Service : CCN max / NLOC max | — | 8 / 32 | ≤ 15 / ≤ 60 |
  | MI de `routers/analysis.py` | A (19,25) | **A (37,78)** | ≥ B |
  | MI de `services/analysis.py` | — | A (48,38) | — |
  | Alertes `-C 15 -T nloc=60` | 2 (code 1) | **0 (code 0)** | 0 |
  | Couverture routeur / service | 0 % → 80 % (commit 1) | 74 % / 100 % | ≥ 60 % |
  | Couverture globale (hors `tests/`) | 43 % | 48 % | seuil CI : 48 % |

- **Tests :** **232 réussis, 0 échec**. `test_analysis.py` est inchangé entre les commits 1 et 2, et ses 20 cas passent sur les deux versions du routeur.
- **À signaler à Ala (L) :** ses actions PA-14 à PA-17 visent aussi ce fichier (ordre Cloudinary/modèle, `detail=str(e)`, appels HTTP synchrones, `print`). La refonte **les conserve à l'identique** ; elles sont maintenant chacune à un seul endroit.
- **Erreurs de l'IA rattrapées :**
  - mon script Python a réécrit les fichiers en fins de ligne Windows (CRLF), alors que le dépôt impose LF. Git l'a signalé, et les fichiers ont été reconvertis avant toute mesure ;
  - dans le premier jet du service, j'avais sorti le test de chaleur de la boucle et changé l'ordre des clés de la réponse JSON. J'ai rétabli le code d'origine avant la comparaison ;
  - dans un contrôle, un `| tail` a de nouveau masqué un code de sortie. Le résultat a été lu sur le nombre d'écarts, pas sur ce code.

### 25/12/2026 — Refonte de `services/operations.py` et `routers/operations.py` (PA-19, PA-20, PA-22, PA-23)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Plan validé par K avant toute modification.
- **Point de départ** (`docs/mesures/v0/backend/lizard.csv` l. 46, 103, 105 ; fichiers inchangés depuis `v0-baseline`) :
  - `compute_operation_metrics` : CCN 34, NLOC 63 ;
  - `process_operation_job` : CCN 26, NLOC 131 ;
  - `run_due_operation_schedules` : CCN 20, NLOC 107 ;
  - couverture 0 %.
- **Commit 1, tests sans code modifié :** nouveau fichier `server/tests/test_operations.py`, 96 cas.
  - **Faux utilisés :** Firestore (celui de `test_treatments.py`, avec `set` et les transactions en plus), `auth`, `services.grove_ops`, `firebase_admin.firestore.transactional` et les threads. Aucun réseau.
  - **Résultat :** couverture **0 % → 99 %** pour le routeur et **0 % → 100 %** pour le service, 328 tests réussis.
- **Anomalie trouvée par les tests, non corrigée ici :** `GET /jobs/operations/{job_id}` est déclaré avant `GET /jobs/operations/schedules` et `GET /jobs/operations/metrics`. Ces 2 routes ne sont jamais atteintes : elles répondent 404 « Operation job not found. ». Un test fixe ce comportement actuel ; la correction est laissée à une branche `fix/` séparée, sur décision de K.
- **Commit 2, refonte :**
  - nouveau module voisin `server/services/operation_rules.py` : 29 fonctions pures, sans horloge (l'heure est passée en paramètre) ;
  - dans `services/operations.py`, 3 fonctions d'entrée-sortie : `_utc_now`, `_run_action` et `_retry_or_dead_letter` ;
  - dans le routeur, 1 fonction d'entrée-sortie : `_run_claimed_schedule` ;
  - 39 cas purs dans `server/tests/test_operation_rules.py`.
- **Équivalence vérifiée** par un script hors dépôt qui compare l'ancienne et la nouvelle version sur **26 688 scénarios** : 23 328 pour `process_operation_job`, 1 200 jeux de tâches pour les métriques, 2 160 pour `run-due`. Résultat : **0 écart**.
  - **Comparé :** résultat ou exception, réponse HTTP, écritures Firestore dans l'ordre, état final de la base, audits, limites de débit, appels `grove_ops`, nouvelles tentatives programmées, sortie console, et nombre d'appels à `datetime.now()` (horloge figée).
  - **Contrôle du script :** 3 modifications volontaires produisent 240, 88 et 146 écarts.
- **Commit 3, CI :** job `test-backend` seulement.
  - Seuils de couverture à 60 % et étape Lizard étendus aux 3 fichiers `routers/operations.py`, `services/operations.py` et `services/operation_rules.py`.
  - Seuil global relevé de 48 à **65** (65,20 % mesuré).
  - Vérifié en exécutant les étapes de `ci.yml` avec `bash -e` :
    - code actuel → toutes les étapes passent ;
    - sans les 2 fichiers de tests → les deux seuils échouent (global 49 % < 65, routeur 17 % < 60) ;
    - anciens fichiers → Lizard échoue (3 alertes).
- **Mesures** (image `oliveguard-analyse:etape2`, radon 6.0.1, lizard 1.26.1) :

  | | Avant (= v0) | Après | Cible |
  |---|---|---|---|
  | `compute_operation_metrics` : CC radon / CCN / NLOC | E (34) / 34 / 63 | **A (3) / 3 / 8** | ≤ 15 / ≤ 60 |
  | `process_operation_job` : CC radon / CCN / NLOC | D (26) / 26 / 131 | **A (5) / 5 / 20** | ≤ 15 / ≤ 60 |
  | `run_due_operation_schedules` : CC radon / CCN / NLOC | C (20) / 20 / 107 | **B (9) / 9 / 43** | ≤ 15 / ≤ 60 |
  | Routeur : CCN max / NLOC max | 20 / 107 | 14 / 60 (fonctions non modifiées) | ≤ 15 / ≤ 60 |
  | Service : CCN max / NLOC max | 34 / 131 | 15 / 40 (fonctions non modifiées) | ≤ 15 / ≤ 60 |
  | `operation_rules.py` : CCN max / NLOC max | — | 11 / 20 | ≤ 15 / ≤ 60 |
  | MI routeur / service / règles | B (9,89) / B (18,98) / — | B (11,31) / **A (33,38)** / A (39,00) | ≥ B |
  | Alertes `-C 15 -T nloc=60` | 3 (code 1) | **0 (code 0)** | 0 |
  | Couverture routeur / service / règles | 0 % / 0 % / — | 99 % / 100 % / 100 % | ≥ 60 % |
  | Couverture globale (hors `tests/`) | 48,47 % | 65,20 % | seuil CI : 65 % |

- **Tests :** **367 réussis, 0 échec**. `test_operations.py` est inchangé entre les commits 1 et 2.
- **Erreurs de l'IA rattrapées :**
  - plusieurs tests de `run-due` lisaient le « dernier audit », alors que les tâches de fond lancées par `TestClient` ajoutent les leurs après la réponse. Ils cherchent désormais l'audit de l'action concernée ;
  - un premier découpage aurait déplacé l'affectation de l'utilisateur dans une fonction auxiliaire, ce qui aurait changé l'utilisateur noté dans l'audit d'erreur (`anonymous` au lieu de la valeur lue). Le code d'origine a été conservé dans la route ;
  - le premier lancement de la comparaison a échoué à cause de `time`, absent de `sh`, sans qu'aucune comparaison ait tourné. Elle a été relancée.

### 25/12/2026 — Correction des routes masquées dans `routers/operations.py` (PA-22, bug trouvé par les tests)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Plan validé par K avant toute modification.
- **Bug :** `GET /jobs/operations/{job_id}` était déclaré avant `GET /jobs/operations/schedules` et `GET /jobs/operations/metrics`. FastAPI essaie les routes dans l'ordre de déclaration, donc ces 2 routes répondaient 404 « Operation job not found. ». Le front les appelle (`services/apiService.ts`, l. 464 et 751).
- **Correction :** le bloc `get_operation_job` est déplacé après `get_operation_metrics`, sans autre modification. `git diff --numstat` donne 23 lignes ajoutées et 23 retirées, et les deux versions triées sont identiques : mêmes lignes, ordre différent.
- **Test :** celui qui fixait l'ancien comportement vérifie maintenant le bon. `/schedules` et `/metrics` répondent 200 avec la bonne réponse et leurs limites de débit ; `/jobs/operations/{job_id}` répond toujours 200, ou 404 pour un identifiant inconnu. Sur l'ancien routeur, ce test échoue (404 au lieu de 200).
- **Vérifications :**
  - **367 tests réussis**, 0 échec ;
  - les 3 étapes PA-23 de `ci.yml`, exécutées avec `bash -e`, passent (global 65,20 %, routeur 99 %) ;
  - Lizard : 0 alerte ; radon : MI du routeur inchangé, B (11,31), et métriques des fonctions identiques (seules les lignes changent).
- **Erreurs de l'IA :** dans le premier contrôle sur l'ancien routeur, j'ai appelé `git` dans un conteneur qui ne l'a pas. Le contrôle a été refait avec le fichier extrait sur la machine hôte.

### 26/12/2026 — Refonte de `routers/uav.py`, dernier point chaud (PA-19, PA-20, PA-22, PA-23), et identifiants du plan backend

- **Outil :** Claude Code (modèle Claude), dans VS Code. Plan validé par K avant toute modification.
- **Point de départ :** `lizard -C 15 -T nloc=60` dans `oliveguard-analyse:etape2` renvoie le code 1 et 2 fonctions, avec les mêmes valeurs que `lizard.csv` v0 (l. 67 et 69) :
  - `analyze_inspection` : CCN 19, NLOC 135 ;
  - `upload_orthomosaic` : NLOC 91.

  Couverture du routeur : 0 % en v0. `tests/test_uav_smoke.py` (fichier de A, non modifié) ne teste que les services UAV.
- **Commit 1, tests sans code modifié :** nouveau fichier `server/tests/test_uav.py`, 40 cas.
  - **Faux utilisés :** Firestore (celui de `test_operations.py`, avec `stream()` et les écritures par lots en plus), `auth`, planificateur de vol, `services.orthomosaic` (ni rasterio ni Cloudinary), modèles de segmentation et de santé des arbres, `ArrayUnion` et `uuid`. Aucun réseau.
  - **Résultat :** couverture du routeur **0 % → 100 %**, 407 tests réussis.
- **Commit 2, refonte :**
  - nouveau module voisin `server/services/uav_rules.py` : 10 fonctions pures, sans horloge ni `uuid` ;
  - dans le routeur, 5 fonctions d'entrée-sortie : `_grove_geometry`, `_store_orthomosaic`, `_segment_crowns`, `_classify_trees`, `_replace_tree_records` ;
  - 19 cas purs dans `server/tests/test_uav_rules.py`.
- **Écarts par rapport au plan :**
  - la fonction `batch_sizes` prévue n'a pas été créée : la boucle d'écriture par lots reste dans `_replace_tree_records`, ce qui garde l'ordre exact des `set` et des `commit` ;
  - `classification_track` a été ajoutée ;
  - `_classify_trees` renvoie aussi `summarise`, pour que `ml.tree_health` ne soit importé qu'une fois, comme avant.
- **Équivalence vérifiée** par un script hors dépôt qui compare l'ancienne et la nouvelle version sur **1 911 scénarios**, couvrant les 4 routes. Résultat : **0 écart**.
  - **Comparé :** code HTTP et JSON, mises à jour (dont `ArrayUnion`), suppressions, lots écrits, état final de la base, audits, limites de débit, appels aux faux modules, `unlink`, sortie console, nombre d'appels à `datetime.now()` et à `uuid4()`.
  - **Contrôle du script :** 3 modifications volontaires produisent 10 écarts (dépôt) et 56 (analyse).
- **Commit 3, CI :** job `test-backend` seulement.
  - Seuils de couverture à 60 % et étape Lizard étendus à `routers/uav.py` et `services/uav_rules.py`.
  - Seuil global relevé de 65 à **71** (71,02 % mesuré).
  - Vérifié en exécutant les étapes de `ci.yml` avec `bash -e` :
    - code actuel → toutes les étapes passent ;
    - sans les 2 fichiers de tests → les deux seuils échouent (global 65 % < 71, routeur 19 % < 60) ;
    - ancien routeur → Lizard échoue (2 alertes).
- **Commit 4, docs :** dans `docs/analyse/plan-action-backend.md`, la phrase « Les identifiants `PA-xx` seront attribués par A… » est remplacée par un renvoi à `docs/analyse/plan-action.md`. Le tableau reçoit une colonne **ID** (PA-19 à PA-23), dans l'ordre de `plan-action.md`, l. 50–54.
- **Mesures** (radon 6.0.1, lizard 1.26.1) :

  | | Avant (= v0) | Après | Cible |
  |---|---|---|---|
  | `analyze_inspection` : CC radon / CCN / NLOC | C (19) / 19 / 135 | **A (5) / 5 / 58** | ≤ 15 / ≤ 60 |
  | `upload_orthomosaic` : CC radon / CCN / NLOC | C (11) / 11 / 91 | **A (4) / 4 / 50** | ≤ 15 / ≤ 60 |
  | Routeur : CCN max / NLOC max | 19 / 135 | 10 / 58 | ≤ 15 / ≤ 60 |
  | `uav_rules.py` : CCN max / NLOC max | — | 5 / 23 | ≤ 15 / ≤ 60 |
  | MI routeur / règles | A (41,54) / — | A (44,86) / A (73,13) | ≥ B |
  | Alertes `-C 15 -T nloc=60` | 2 (code 1) | **0 (code 0)** | 0 |
  | Couverture routeur / règles | 0 % / — | 100 % / 100 % | ≥ 60 % |
  | Couverture globale (hors `tests/`) | 65,20 % | 71,02 % | seuil CI : 71 % |

- **Tests :** **426 réussis, 0 échec**. `test_uav.py` est inchangé entre les commits 1 et 2, et `test_uav_smoke.py` n'est pas modifié.
- **Bilan des 5 points chauds :** plus aucune fonction au-dessus de CCN 15 ou de NLOC 60 (contrat v0 : 9 fonctions de CCN > 15, 11 de plus de 60 NLOC). Les 5 fichiers sont couverts à 60 % au moins, et ces contrôles sont bloquants dans la CI.
- **Erreurs de l'IA rattrapées :**
  - une commande `sed` a cassé la boucle du script de test (corps de la boucle supprimé). Le script a été réécrit à la main ;
  - le premier jet du script de comparaison était confus (lignes inutiles, remplacement de fonctions globales pendant l'exécution). Il a été réécrit avec une fonction `preparer(state)` avant tout lancement ;
  - un premier lancement est resté bloqué plus de 10 minutes dans `pip install`, sur un problème réseau temporaire. Le conteneur a été arrêté, l'accès à PyPI vérifié, puis le lancement refait avec `pip --timeout 30`.

### 27/12/2026 — Vérification des mesures v1 du backend, couverture v1 et interprétation v0 → v1

- **Outil :** Claude Code (Opus 5.5), dans VS Code.
- **Demande :** vérifier les mesures v1 du backend ajoutées par un autre membre, mesurer la couverture sur le même commit, écrire l'interprétation v0 → v1 et préparer les lignes du tableau de bord, sans modifier aucun fichier existant.
- **Vérification :** j'ai relancé mon conteneur d'analyse sur `642c47e`, le commit de `docs/mesures/v1/contexte.md` (`TAG=642c47e ETAPES=backend`), avec une sortie hors du dépôt. `comparer_backend.py` déclare les 9 rapports **IDENTIQUES** à `docs/mesures/v1/backend/` (code 0) ; `oo-metriques.txt` est identique aussi (`diff`).
- **Fichiers créés :**
  - `docs/mesures/v1/backend/couverture.txt` : python:3.12-slim, `requirements.lock`, pytest 9.0.3 et pytest-cov 7.1.0 (versions de la CI). 513 tests réussis. Couverture globale hors `tests/` : 84,17 %. Point chaud le plus bas : `routers/analysis.py`, 90,54 %. Les contrôles bloquants de la CI rejoués sur ce commit sortent tous en code 0 ;
  - `docs/mesures/v1/interpretation/maintenabilite-backend.md` : les 5 objectifs du contrat sont atteints (CC max 53 → 15, CCN > 15 : 9 → 0, NLOC max 135 → 60, couverture 0 % → ≥ 90,54 %, MI de `treatments.py` C → A). Le document présente aussi les bugs #60 et #68, les contrôles de la CI, un tableau par fichier et les limites.
- **Non modifié :** `docs/tableau-de-bord.md` (fichier de A). Les lignes à lui envoyer sont préparées à part.
- **Contrôles humains :** les chiffres sont tirés uniquement des fichiers de mesure et des sorties de commandes. Les numéros de PR #60 et #68 ont été vérifiés avec `git ls-remote origin "refs/pull/60/*" "refs/pull/68/*"`. L'origine des 2 NLOC de plus de `create_flight_plan` (58 → 60) a été vérifiée avec `git show ec2fe83`.
- **Erreurs de l'IA rattrapées :**
  - premier lancement de la couverture avec un mauvais chemin de montage (`/src/server` au lieu de `/src/src/server`) : aucune donnée. Le chemin a été corrigé avant de relever le moindre chiffre ;
  - `apt-get install libexpat1` sans `apt-get update` : échec silencieux, puis `ImportError: libexpat.so.1` à la collecte des tests. La commande `apt-get update` a été ajoutée et son code de sortie est maintenant affiché ;
  - `comparer_backend.py` affiche « IDENTIQUE à v0 » alors que la référence était v1 : c'est un libellé écrit en dur dans le script. Je le signale dans l'interprétation, pour ne pas le lire comme un résultat.

### Analyse critique (K)

Bilan de mon usage de l'IA (Claude Code), demandé par l'énoncé (§ XI). Il s'appuie uniquement sur les entrées ci-dessus et sur mes notes de travail.

**1. Où l'IA m'a réellement aidée**
- **Conteneur d'analyse.** Elle a écrit le Dockerfile, le lanceur et le comparateur, avec les versions figées. Résultat : 9 rapports backend sur 9 identiques à v0, deux fois de suite, et 18 contrôles anti-silence sur 18 à l'étape 2. Elle a aussi trouvé la cause de l'échec de Chrome sous Lighthouse (limite de 107 caractères du chemin de socket), qu'elle a vérifiée par un essai qui reproduisait l'échec.
- **Tests.** Elle a écrit les faux (Firestore, Gemini, modèle ML, services UAV, sans réseau) et les tests des 5 points chauds, avant chaque refonte. Couverture : 0 % en v0, puis 74 % à 100 % par fichier. Ces tests ont fait apparaître 2 vrais bugs, corrigés dans des branches `fix/` : le statut du plan après la modification du seul titre d'une étape, et 2 routes GET masquées dans `routers/operations.py`.
- **Refontes avec comparaison.** Chaque refonte a été vérifiée par un script qui compare l'ancienne et la nouvelle version sur des scénarios : 51, 218, 3 315, 26 688 et 1 911, toujours avec 0 écart. Résultat : plus aucune fonction de CCN > 15 ni de NLOC > 60 dans les points chauds (v0 : 9 et 11), et le seuil global de la CI est passé de 41 % à 71 %.

**2. Où elle m'a induite en erreur ou fait perdre du temps**
- **Faux « identique ».** Le premier comparateur affichait « IDENTIQUE à v0 », code 0, alors qu'aucun fichier de référence n'avait été trouvé.
- **Mauvaise version de Python.** Elle a créé `.venv-analyse` avec le 3.11.9 du poste, alors que le code v0 demande 3.12 ou plus (f-string de `routers/analysis.py`, l. 251).
- **Chemin trop long pour Chrome.** Ce problème venait de son propre choix : placer `TMPDIR` dans le volume partagé.
- **Comptage faux.** Elle a annoncé 21 tests existants ; pytest en compte 23.
- **`-L 60` au lieu de `-T nloc=60`.** Cette option venait de la consigne que Claude (dans le chat) avait rédigée pour moi. Claude Code l'a relevée avant toute modification : `-L` mesure la longueur d'une fonction (commentaires et lignes vides compris), et non le NLOC du contrat (`-T nloc=60`).
- **Code de sortie masqué.** Son script de vérification faisait `commande | tail -1`, et affichait donc 0 même en cas d'échec. L'erreur est revenue une fois plus tard.
- **`requirements.txt` non figé.** L'installation téléchargeait PyTorch avec CUDA (plus de 2,5 Go, encore en cours après 24 min).

**3. Comment ces erreurs ont été rattrapées**
- **Par la mesure :** tailles, durées et versions relevées (`docker image ls`, `docker history`, journaux pip), plutôt que les estimations de l'IA.
- **Par les tests :** des tests négatifs (référence absente, rapports corrompus, fonction de 60 puis 61 NLOC) et la comparaison avec v0. C'est ainsi que le faux « identique », le mauvais Python et le comptage 21 → 23 ont été détectés.
- **Par la CI :** pour chaque seuil, j'ai vérifié que l'étape échoue vraiment quand on régresse (tests retirés, ancien fichier remis), en relevant le code de sortie sans pipe.
- **Par la relecture :** plan validé avant chaque changement important, et `git diff` relu avant chaque commit.

**4. Ce que j'ai appris**
- Un outil de vérification doit échouer quand il n'a rien vérifié. Un « OK » sans preuve ne vaut rien.
- Un contrôle CI ne compte que si on l'a vu échouer : il faut provoquer la régression et lire le vrai code de sortie.
- Figer les versions (Python, pip, Chrome, `requirements.lock`) évite des heures perdues et rend les mesures reproductibles.
- Les chiffres de l'IA (nombre de tests, taille d'image, complexité estimée) sont des hypothèses : je les remplace toujours par une commande et son résultat.
- Écrire les tests avant de refondre, puis comparer les versions, m'a permis de refondre du code que je ne connaissais pas sans changer son comportement.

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

### 05/12/2026 — Contrat qualité : section Fiabilité

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** rédaction de la section Fiabilité de `docs/contrat-qualite.md` à partir de mon plan de travail, des mesures v0 (`docs/mesures/v0/sonar/`) et du code du tag `v0-baseline`.
- **Conservé :** les sous-caractéristiques et les seuils du plan, après avoir vérifié chaque valeur v0 par une commande (`git grep` sur `v0-baseline`, lecture de `mesures.txt` et de `problemes-facettes.json`).
- **Modifié :** la ligne Sonar porte sur la note de fiabilité (C → A), une mesure qui échoue en v0, plutôt que sur « 0 bug BLOCKER/HIGH », dont la valeur v0 n'est pas encore connue.
- **Erreurs rattrapées :**
  1. **Seuil déjà atteint par v0.** Le plan proposait « 0 appel sans timeout » avec la valeur v0 « 6/6 ». La vérification a donné 7 appels HTTP directs, tous avec `timeout=` : v0 respecte déjà le seuil, la ligne a été écartée.
- **Erreur de l'IA non rattrapée :** les 16 bugs Sonar ont été attribués à la règle frontend `typescript:S6853`, parce qu'elle apparaît exactement 16 fois dans les facettes. Le type de la règle n'a pas été vérifié : c'est un CODE_SMELL, qui n'entre pas dans le compteur `bugs`. Présenté à tort comme une « erreur rattrapée » dans la première version de cette entrée. Relevé par A en relecture de la PR #13, corrigé dans l'entrée suivante.

### 06/12/2026 — Contrat qualité : suivi de la relecture de la PR #13

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** appliquer les retours de A sur la section Fiabilité de `docs/contrat-qualite.md`.
- **Vérifications faites :** type de chaque règle des facettes v0 lu avec l'API publique `api/rules/show` de SonarCloud : 3 règles de type BUG, `typescript:S9383` ×9, `typescript:S3923` ×1, `python:S7499` ×6 = 16 ; tout le Python de v0 est sous `server/` (`git ls-tree`) ; les 7 appels `http_requests` de v0 relus : 6 dans des fonctions `async def`, 1 dans une fonction synchrone (`notifications.py`) ; `conteneurs-smoke`, `scripts/deploy.sh` et le mode `EXTERNAL_APIS=mock` absents de `develop`.
- **Modifié :** note sur l'origine des 16 bugs corrigée ; ligne « Bugs Sonar dans `server/` : 6 → 0 » ajoutée ; « analysabilité » retiré de la ligne `print()` / `logging` ; dates ajoutées aux valeurs « à mesurer » ; « (à créer) » ajouté aux outils qui n'existent pas encore.
- **Leçon retenue :** une égalité de nombres (16 = 16) ne prouve pas une origine ; vérifier la définition de la métrique (ici, le type de la règle) avant de conclure.

### 08/12/2026 — Modèles de configuration `.env.example` et `server/.env.example`

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** compléter `.env.example` (frontend) et créer `server/.env.example` (backend), à partir des seules variables lues par le code (`git grep` de `getenv`, `_env_bool` et `import.meta.env`), sans lire les fichiers `.env` réels.
- **Vérifications faites :** comparaison automatique dans les deux sens entre le code et les modèles (backend : 29 variables lues, 29 dans le modèle, aucune manquante ni inventée ; frontend : 8 variables, plus les 2 de l'émulateur laissées dans `.env.emulator`) ; chaque valeur par défaut du modèle identique à celle du code ; aucune valeur secrète ; `git check-ignore` : les deux modèles sont versionnables, `.env` et `server/.env` restent ignorés. Variables du backend identiques entre `v0-baseline` et `develop`.
- **Conservé :** les 6 variables `VITE_FIREBASE_*` existantes ; la valeur `adminsdk.json` du README pour `FIREBASE_SERVICE_ACCOUNT_PATH`.
- **Modifié :** les valeurs non secrètes sont les valeurs par défaut du code (copier le modèle ne change pas le comportement) ; `API_REQUIRE_AUTH=false` est annoncé comme un risque (défaut du code, alors que le README de v0 recommande `true`).
- **Erreurs de l'IA rattrapées :**
  1. **`VITE_API_BASE_URL`.** L'explication de la tâche la présentait comme « l'adresse de l'API ». Le code ne s'en sert que pour l'affichage dans la page Paramètres ; l'adresse appelée est écrite en dur (`services/apiService.ts` l. 16, `pages/Analysis.tsx` l. 248). Le modèle le dit explicitement.
  2. **`GEMINI_API_KEY` côté frontend.** L'explication prévoyait de l'ajouter au `.env.example` du frontend, parce que `vite.config.ts` la lit. Ce serait le piège D-01 de l'audit (clé injectée dans le code du navigateur) : elle n'est pas listée, et le modèle met en garde contre son ajout.
### 07/12/2026 — Analyze : Pareto, Ishikawa et plan d'action de la Fiabilité

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** rédaction de `docs/analyse/pareto-fiabilite.md`, `ishikawa-fiabilite.md` et `plan-action-fiabilite.md`, et du script `scripts/pareto_fiabilite.py`, sur le modèle de l'analyse de K (PR #19), à partir des mesures archivées, du code du tag `v0-baseline` et des rapports de mes mesures (chronométrage, image naïve, tolérance aux pannes).
- **Vérifications faites :** les 47 `detail=str(e)` par fichier (`git grep -c` sur `v0-baseline`) ; les 3 règles de type BUG relues sur SonarQube Cloud (mêmes nombres que l'archive : 9, 6, 1 ; fichiers et sévérités) ; les routes coupées par `tolerance-pannes.sh` rattachées à leur fichier (`git grep` des décorateurs `@router`) ; les 7 `timeout=` des appels HTTP directs ; les 16 dépendances sans version de `requirements.txt` ; chaque fait de l'Ishikawa relu dans sa source. `pareto_fiabilite.py --verifier` → IDENTIQUE.
- **Conservé :** la structure de l'équipe (script `--ecrire` / `--verifier`, graphiques Mermaid, 6M, tableau « fait vérifiable / pratique DevOps corrective », causes racines, plan d'action sans `PA-xx`).
- **Modifié :** un second défaut ajouté à l'Ishikawa (propagation des pannes, 1/5), en plus du défaut demandé par le plan d'équipe (démarrage sur poste vierge) ; la cible « 0 `detail=str(e)` » marquée comme proposition, absente du contrat ; après rendu des 4 diagrammes (Mermaid 11, Edge), étiquettes courtes sous le graphique (b) (`treatments` au lieu de `routers/treatments.py`), car les noms complets se chevauchaient, et retours à la ligne forcés dans 3 cases de l'Ishikawa ; après l'échec de la Quality Gate de la PR #35 (duplication du nouveau code : 25 %, seuil 3 %), `pct`, `cumuler` et `graphique` sont importées de `scripts/pareto_backend.py` au lieu d'être recopiées, et l'écriture du bloc est réécrite (même résultat : `--verifier` → IDENTIQUE, document inchangé par `--ecrire`).
- **Erreurs de l'IA rattrapées :**
  1. **« Aucun délai d'attente ».** La première idée de cause disait que les appels externes n'avaient pas de délai. La vérification a montré que les 7 appels HTTP directs ont un `timeout=` de 5 à 10 s : la cause a été réécrite (bibliothèques Firestore et `sentinelhub` appelées avec leurs délais par défaut).
  2. **Catégories et cause non vérifiée.** La première esquisse orale de l'Ishikawa utilisait « Machine » au lieu de « Moyens » (catégories de l'équipe) et une cause « pas de version figée » non encore vérifiée ; elle a été vérifiée (16 dépendances sans version) avant d'être écrite.
  3. **Arrondi.** La part de `S9383` avait été annoncée à 56,3 % à l'oral ; le script donne 56,2 % (9/16 = 56,25 %, arrondi au pair de Python). Le document reprend la valeur du script.
### 07/12/2026 — Interprétation v0 de la Fiabilité

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** rédaction de `docs/mesures/v0/interpretation/fiabilite.md` à partir des mesures archivées (Sonar, chronométrage, image naïve, tolérance aux pannes, DORA de A) et de comptages `git grep` sur `v0-baseline`, sur le modèle de `maintenabilite-backend.md` (K).
- **Conservé :** la structure (synthèse, familles de métriques, détail par métrique, points chauds, liens, limites) et les chiffres, chacun revérifié par une commande avant rédaction (`print()` par fichier, `detail=str(e)`, levées d'erreur 500, routes, services appelés par router).
- **Modifié :** les comptages « hors famille » (`print()`, erreurs brutes) présentés comme métriques de produit directes plutôt que rangés de force dans une des trois familles ; `seed.py` exclu du total « code servi ».
- **Erreurs de l'IA rattrapées :**
  1. **Services appelés par `weather.py`.** Le premier tableau des points chauds indiquait « OpenWeather » seul ; la vérification par fichier a montré que la route appelle aussi Firebase. Corrigé.
  2. **Sous-total faux.** La ligne « autres fichiers » annonçait 12 `print()` ; le comptage donne 11. Corrigé, et les totaux du tableau recalculés par script (59, 47, 6).
### 07/12/2026 — Tolérance aux pannes des services externes, v0

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** protocole de coupure des 5 services, script `infra/mesure-v0/tolerance-pannes.sh`, données de test `tolerance-pannes-donnees.py`, exécution sur l'image naïve v0, rédaction de `docs/mesures/v0/fiabilite/tolerance-pannes.md`, mise à jour du contrat.
- **Conservé :** le protocole (hôtes coupés, routes, critère), validé avant la mesure ; les résultats, relus dans les réponses et les journaux de chaque cas ; le nettoyage des données de test (Firestore et Cloudinary), vérifié.
- **Rejeté :** l'idée de préparer un utilisateur et un jeton Firebase : la lecture de `auth.py` et `config.py` a montré que l'authentification est désactivée par défaut en v0.
- **Erreurs de l'IA rattrapées :**
  1. **Masquage des secrets tronqué.** La première version de la fonction de masquage coupait tout texte à 300 caractères, y compris les journaux complets. Corrigée avant la première exécution ; masquage testé sur une vraie clé sans l'afficher, puis 0 valeur du `.env` dans le fichier archivé.
  2. **Absence de réponse mal enregistrée.** Sur la coupure de Firebase, `curl` n'a rien reçu en 90 s et n'a pas créé le fichier de réponse : le script a signalé une erreur. Corrigé (fichier créé avant l'appel), et le cas relancé avec un délai de 300 s pour mesurer la durée réelle (500 après 290 s) plutôt que d'interpréter le silence.
  3. **Référence non vérifiée pour Gemini.** Les réponses 200 avec et sans coupure semblaient identiques ; les journaux ont montré que la référence était elle-même en mode secours (`gemini-2.0-flash` retiré, 404). Le verdict a été confirmé par le journal de la coupure (`Connection refused`, puis plan local), et la limite est écrite dans le document.
### 06-07/12/2026 — Image Docker naïve du backend v0 (taille de référence)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** écrire `infra/mesure-v0/Dockerfile.naif` (README v0 suivi à la lettre), construire l'image sur le code du tag `v0-baseline`, mesurer sa taille et son contenu, tester son démarrage, rédiger `docs/mesures/v0/conteneurs/image-naive.md` et `pip-freeze-image-naive.txt`, compléter la ligne du contrat.
- **Conservé :** la recette en 6 lignes, après ma validation, chaque choix justifié par le README ou par une mesure v0 (Python 3.12) ; les tailles, relevées par `docker image ls`, `docker image inspect` et `du` dans le conteneur.
- **Modifié :** la colonne de mesure précisée dans le contrat (CONTENT SIZE), et le seuil converti en valeur absolue (≤ 5,21 Go).
- **Erreurs de l'IA rattrapées :**
  1. **Mauvaise colonne de taille.** Après le premier `docker run`, `docker image ls` est passé de 8,69 Go à 23,5 Go pour la même image. La première lecture aurait mélangé taille compressée et taille décompressée. Vérifié avec le format tableau (colonnes DISK USAGE et CONTENT SIZE) : seule CONTENT SIZE est stable, c'est elle qui est retenue.
  2. **Écart inexpliqué non accepté.** La taille mesurée dans le conteneur (≈ 13,7 Gio) ne correspondait pas à 8,69 Go. La recherche de l'écart a montré 3,8 Go de cache pip laissé dans l'image et la différence compressé / décompressé ; les deux sont documentés.
  3. **Seuil arrondi vers le haut.** Le premier texte donnait « ≤ 5,22 Go » ; 8 694 291 696 × 0,6 ≈ 5,2166 Go, donc 5,22 Go n'atteindrait pas −40 %. Corrigé en ≤ 5,21 Go.
### 22/12/2026 — `compose.yaml` : installation en 3 étapes sans identifiants cloud

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** à partir de `compose.emulator.yaml` (spike de A), écrire `compose.yaml` (émulateur Firebase, API, frontend, avec healthchecks et `depends_on: service_healthy`), `server/Dockerfile`, `server/docker-entrypoint.sh`, `infra/frontend/Dockerfile`, les deux `.dockerignore` et `docs/installation.md`. Claude Code a construit les images et testé la pile sur mon poste.
- **Vérifications faites :** les 3 services `healthy` ; compte créé sur l'émulateur Auth, puis lectures (`/alerts`, `/treatment-plans`, `/operations/history`, préférences) et écriture (`PUT /users/{id}/preferences`) de l'API relues dans l'émulateur Firestore ; jeton de l'émulateur vérifié avec la clé jetable ; compte conservé après `docker compose down` puis `up` ; aucun `.env` ni `adminsdk.json` dans l'image (`ls -a /app`) ; frontend servi avec `VITE_USE_EMULATOR=true`.
- **Choix retenu :** aucune modification du code applicatif. `server/config.py` exige une clé de compte de service même avec l'émulateur ; au lieu de le modifier, le conteneur génère au démarrage une clé RSA jetable, sans lien avec un projet réel, dans `/tmp`.
- **Erreurs rattrapées :**
  1. **Bibliothèque système manquante.** La première image `python:3.12-slim` construisait, mais l'API s'arrêtait au démarrage (`ImportError: libexpat.so.1`, importé par `rasterio`). Détecté par le test de démarrage, `libexpat1` ajouté au Dockerfile.
  2. **Échec SSL du build attribué à la bonne cause.** `pip` échouait avec `CERTIFICATE_VERIFY_FAILED`. Le certificat reçu par le poste était signé par « Avast Web/Mail Shield Root » (analyse HTTPS de l'antivirus). Claude Code n'a pas contourné la vérification des certificats dans le Dockerfile ; j'ai désactivé l'analyse HTTPS d'Avast le temps du build. La cause est notée dans `docs/installation.md`.
- **Suivi de l'analyse Sonar de la PR #41 (23/12) :** note de sécurité D sur le nouveau code, 11 problèmes dans les deux Dockerfiles. Corrigés : utilisateur non root (`oliveguard`, `node`), fichiers copiés nommés un par un au lieu de `COPY . .`, `npm ci --ignore-scripts`, Vite lancé depuis `node_modules` au lieu de `npx`, dépendances Python figées avec leurs empreintes (`server/requirements.lock`, généré par `uv pip compile --generate-hashes`), `pip --only-binary :all: --require-hashes`. Une exception documentée : `antlr4-python3-runtime` 4.9.3 (imposé par `omegaconf`, dépendance de `deepforest`) n'existe qu'en sources, ce que le premier build a révélé. Tests refaits après correction : 3/3 `healthy`, API exécutée par `uid=10001`, code en lecture seule, écriture possible seulement dans `/app/uploads`, lectures et écriture de l'API dans l'émulateur, jeton vérifié.
- **Données de démonstration (23/12) :** service `seed` dans `compose.yaml` et `infra/seed/seed-demo.py`, qui crée le compte attendu par `server/seed.py` puis lance ce script v0 sans le modifier, seulement si le compte n'a aucune parcelle. Le script refuse de s'exécuter sans les variables de l'émulateur. Vérifié depuis une base vide (`docker compose down -v`) : connexion avec le compte de démonstration, 3 parcelles, 7 alertes et 3 plans lus par l'API ; après `down` puis `up`, mêmes nombres (pas de doublon).
- **Défaut trouvé par ce test :** l'émulateur téléchargeait son moteur Firestore à chaque nouveau conteneur et ne démarrait pas sans accès à `storage.googleapis.com`. Les émulateurs Firestore et UI sont maintenant téléchargés au build (`infra/firebase-emulator/Dockerfile`, fichier du spike de A) ; vérifié : plus aucun téléchargement au démarrage.
- **Limite :** la taille de l'image et la durée du build ne sont pas encore des mesures « après » du contrat : elles le seront avec le Dockerfile multi-stage, selon le protocole de `docs/mesures/v0/conteneurs/image-naive.md`.

### 23/12/2026 — `GET /health` (contrôle de santé de l'API)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Première modification du code applicatif, avec mon accord (le gel de la référence est levé depuis le 03/12, `PLAN_EQUIPE.md`).
- **Tâche :** `server/routers/health.py` (nouveau fichier), une ligne dans `server/main.py` pour l'activer, `server/tests/test_health.py`, et le healthcheck de `compose.yaml` qui interroge `/health` au lieu de `/docs`. Aucun fichier des points chauds de K n'est touché.
- **Choix retenus :** `/health` vérifie aussi que Firestore répond, avec un délai de 2 s et sans nouvelle tentative, pour répondre vite même en panne ; fonction `def` et non `async`, pour que l'appel bloquant à Firestore ne fige pas l'API (cause des bugs Sonar `S7499`) ; la réponse 503 ne contient jamais le texte de l'exception, seulement journalisé côté serveur (leçon des 47 `detail=str(e)`).
- **Vérifications faites :** 2 nouveaux tests (200 quand Firestore répond ; 503 sans le texte de l'exception quand il échoue) et toute la suite backend : 11 tests réussis. Sur la pile compose : `/health` répond 200 ; émulateur arrêté : 503 en 2,0 s, cause dans le journal ; émulateur relancé : de nouveau 200. Les 4 services démarrent avec le nouveau healthcheck.
- **Erreur rattrapée :** dans la première version du test, `from routers import health` réutilisait le module déjà importé par le test précédent, avec l'ancien faux Firestore. Remplacé par `importlib.import_module` après retrait du module de `sys.modules`.

### 23/12/2026 — Tolérance aux pannes : Sentinel Hub

- **Outil :** Claude Code (modèle Claude), dans VS Code. Modification du code applicatif avec mon accord ; aucun fichier des points chauds de K (`server/satellite.py`, `server/routers/satellite.py`).
- **Tâche :** ligne « Une panne d'un service externe atteint l'utilisateur » du plan d'action Fiabilité, pour Sentinel Hub. Délais courts (2 tentatives, 20 s par requête, au lieu de 4 tentatives et 120 s), erreur `SentinelHubUnavailable` qui ne garde que le type de l'erreur d'origine, mode dégradé sur `GET /ndvi-timeseries` (données déjà enregistrées dans Firestore, `degraded: true`), 503 avec un message neutre sur `ndvi-map`, `sync-satellite` et `ndvi-timeseries` sans données en cache. Les 3 routes passent de `async def` à `def` : l'appel bloquant à Sentinel Hub ne fige plus toute l'API.
- **Vérifications faites :** 6 nouveaux tests (`server/tests/test_satellite_tolerance.py`) et toute la suite backend : 17 tests réussis. Sur la pile compose, Sentinel Hub coupé comme dans `tolerance-pannes.md` (hôtes redirigés vers `127.0.0.1`) : `ndvi-timeseries` 200 en mode dégradé (30 jours en cache) en 1,1 s ; sans cache, `ndvi-map` et `sync-satellite` : 503 en 1,0 à 1,1 s ; aucun 500 ; `/health` reste à 200. En v0 : 500 après 66 s.
- **Limite :** mesure faite sur la pile compose, pas avec `infra/mesure-v0/tolerance-pannes.sh` (PR #32). La re-mesure officielle du critère 1/5 → 5/5 se fera avec ce script sur l'image v1.

### 23/12/2026 — Tolérance aux pannes : OpenWeather

- **Outil :** Claude Code (modèle Claude), dans VS Code. Modification du code applicatif avec mon accord ; aucun fichier des points chauds de K (`server/routers/weather.py`, nouveau `server/services/openweather.py`).
- **Tâche :** ligne « Une panne d'un service externe atteint l'utilisateur » du plan d'action Fiabilité, pour OpenWeather. Client commun `services/openweather.py` : clé envoyée en paramètre (plus dans l'URL), délai de 5 s, toute erreur (réseau, délai, code HTTP, réponse sans les champs attendus, clé absente) devient `WeatherUnavailable`, qui ne garde que le type de l'erreur. `GET /weather` et `POST /weather/check-alerts` répondent 503 avec un message neutre. Les 2 routes passent de `async def` à `def` : cela supprime les 3 bugs Sonar `python:S7499` de ce fichier.
- **Vérifications faites :** 6 nouveaux tests (`server/tests/test_weather_tolerance.py`) et toute la suite backend : 23 tests réussis. Sur la pile compose, OpenWeather coupé comme dans `tolerance-pannes.md` (hôte redirigé vers `127.0.0.1`), avec une fausse clé : les 2 routes répondent 503 en 0,02 s ; la clé n'apparaît ni dans les réponses ni dans le journal du conteneur ; `/health` reste à 200. En v0 : 500, avec la clé dans le message d'erreur.
- **Erreur rattrapée :** avec l'analyse HTTPS d'Avast réactivée, le conteneur de test ne pouvait plus installer `pytest`. Les 3 paquets de test ont été téléchargés par Windows (qui fait confiance au certificat d'Avast) puis installés hors ligne dans le conteneur, sans désactiver la vérification des certificats.
- **Reste à faire :** `routers/analysis.py` et `routers/treatments.py` (points chauds de K) appellent aussi OpenWeather avec l'ancienne méthode ; à basculer sur `services/openweather.py` avec K.

### 24/12/2026 — Dockerfiles multi-stage (backend et frontend)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Claude Code a écrit `server/Dockerfile`, `infra/frontend/Dockerfile` et `infra/frontend/nginx.conf`, modifié `compose.yaml` et `.dockerignore`, lancé les builds et les mesures sur mon poste, puis rédigé `docs/mesures/v1/conteneurs/image-multistage.md`.
- **Tâche :** demande de A à la relecture de la PR #45 : le multi-stage est exigé par l'énoncé (§ 4.4) et par le barème (critère Conteneurisation). Backend : dépendances installées dans `/opt/venv` à l'étape de build, image d'exécution `python:3.12-slim` sans `pip`. Frontend : `vite build` à l'étape Node, fichiers servis par nginx non root (`nginx-unprivileged`) ; la configuration Firebase de démonstration passe en `build.args` dans `compose.yaml`.
- **Vérifications faites :** mesure selon le protocole v0 (`git archive` du commit `04d1d3d`, build `--no-cache`, CONTENT SIZE). Backend : 1 486 385 953 octets (−0,07 % par rapport à la v1 intermédiaire, −82,9 % par rapport à v0). Frontend : 26 130 317 octets contre 208 833 968 avant (−87,5 %). Pile complète : 3 services healthy, seed terminé, connexion au compte de démonstration et 7 alertes lues ; tableau de bord vérifié dans le navigateur.
- **Erreur rattrapée :** le frontend restait « unhealthy » : dans le conteneur, `localhost` désigne `::1` (IPv6) et nginx n'écoutait qu'en IPv4. Ajout de `listen [::]:3000;`.
- **Limite :** le gain de taille du backend est négligeable ; l'intérêt du multi-stage y est l'absence de `pip` à l'exécution. Mesure à refaire sur `v1-final`.

### 24/12/2026 — Staging et retour arrière automatique

- **Outil :** Claude Code (modèle Claude), dans VS Code. Claude Code a écrit `infra/compose.staging.yaml`, `scripts/deploy.sh`, les versions de test et le script `infra/mesure-v1/retour-arriere/`, lancé les essais sur mon poste, puis rédigé `docs/mesures/v1/fiabilite/retour-arriere.md` et la section « Staging » de `docs/installation.md`.
- **Tâche :** ligne « Aucun retour arrière » du plan d'action Fiabilité. `deploy.sh <tag>` : démarrage des images taguées, attente « healthy », smoke test (`/health`, frontend, seed), retour à la dernière version saine en cas d'échec, code de sortie 1, historique des déploiements.
- **Décision (L) :** la mesure comparée au seuil de 2 min est l'indisponibilité totale (du lancement du déploiement raté au retour à l'état sain), pas seulement la durée du retour arrière ; les deux sont publiées. `WAIT_TIMEOUT` passe de 180 s à 60 s.
- **Vérifications faites :** shellcheck sans remarque. 3 essais de chaque version en échec : indisponibilité totale de 47 à 66 s (version qui plante), de 108 à 115 s (version qui ne répond jamais) ; seuil de 2 min atteint dans les 6 essais, chaque fois avec un smoke test réussi après le retour arrière.
- **Erreur rattrapée :** la première version de `deploy.sh` faisait `docker compose pull`, qui cherche les images locales sur Docker Hub et échoue ; le téléchargement est laissé à `up` (`pull_policy: missing`). Avec le délai de 90 s, un essai donnait 139 s, au-dessus du seuil : d'où le passage à 60 s, puis la nouvelle mesure.
- **Limite :** mesuré sur mon poste, pas encore sur la machine de staging ; à refaire sur `v1-final`.

### 23/12/2026 — Mesure intermédiaire de la taille de l'image backend

- **Outil :** Claude Code (modèle Claude), dans VS Code. Claude Code a lancé le build et les commandes de mesure sur mon poste, puis rédigé `docs/mesures/v1/conteneurs/image-backend.md` et `pip-freeze-image-v1.txt`.
- **Protocole :** celui de la mesure v0 (`image-naive.md`) : `git archive` du commit `f664f0e`, `docker build --no-cache`, colonne CONTENT SIZE. Résultat : 1 487 469 317 octets (1,49 Go) contre 8 694 291 696 en v0, soit −82,9 % ; cible du contrat (≤ 5,21 Go) atteinte.
- **Correction après relecture (A, PR #45) :** la première version écrivait une décision de garder le Dockerfile mono-stage. Elle est retirée : le multi-stage est exigé par l'énoncé (§ 4.4) et par le barème (critère Conteneurisation). Il suit dans une PR dédiée, avec une nouvelle mesure ; cette mesure reste intermédiaire.
- **Erreur rattrapée :** `docker image inspect --format '{{.Size}}'`, prévu par le protocole v0, donne ici 6,44 Go, soit DISK USAGE et non CONTENT SIZE. La valeur exacte de CONTENT SIZE a été lue dans l'API du moteur Docker (`GET /images/json?manifests=1`, champ `Size.Content`), et cet écart est noté dans le protocole.
- **Limite :** mesure intermédiaire, à refaire sur `v1-final` ; la durée du `pip install` (641 s contre 3 617 s) dépend du réseau et n'est pas une mesure du contrat.

### 23/12/2026 — Job CI `conteneurs-smoke` (démarrage vérifié)

- **Outil :** Claude Code (modèle Claude), dans VS Code.
- **Tâche :** ligne « Démarrage jamais vérifié » du plan d'action Fiabilité : job `conteneurs-smoke` ajouté à `.github/workflows/ci.yml` (fichier de A ; seul ce job est ajouté, les autres ne changent pas). Il construit les images de `compose.yaml`, lance `docker compose up --wait`, vérifie `/health`, le frontend, la fin du seed (code 0) et une lecture de l'API avec le compte de démonstration, publie la durée de démarrage dans le résumé, affiche les journaux en cas d'échec et arrête la pile.
- **Vérifications faites :** les commandes de l'étape « Vérifications » ont été exécutées sur la pile locale (`/health`, frontend, seed, 7 alertes lues) ; l'exécution du job lui-même est vérifiée par la CI de la PR.
- **Limite :** le job fait échouer le pipeline, mais il ne bloque la fusion que s'il est ajouté aux contrôles requis de la protection de `develop`, réglage que seul A peut faire.
- **Défaut trouvé par le job, à sa première exécution :** en CI, le `seed` échouait (`Connection refused` sur `firebase-emulator:9099`). Le healthcheck de l'émulateur ne vérifiait que Firestore (8080) : sur une machine rapide, l'émulateur était déclaré `healthy` avant que l'émulateur Auth (9099) réponde. Il vérifie maintenant les deux ports (`compose.yaml`). Retesté en local depuis une base vide : 3 services `healthy`, seed terminé (code 0).
- **Remarque Sonar corrigée :** `githubactions:S8482` (« exécution d'un contenu téléchargé ») sur `curl … | python3` ; les réponses sont maintenant enregistrées dans des fichiers puis lues avec `jq`.

### 24/12/2026 — Tolérance aux pannes : Firebase

- **Outil :** Claude Code (modèle Claude), dans VS Code. Modification du code applicatif avec mon accord : nouveau `server/services/firestore_tolerance.py`, branché dans `server/config.py` et `server/main.py`. Aucun fichier des points chauds de K n'est modifié.
- **Tâche :** ligne « Une panne d'un service externe atteint l'utilisateur » du plan d'action Fiabilité, pour Firebase. Délai et nouvelles tentatives de Firestore plafonnés à 10 s (`FIRESTORE_TIMEOUT_SECONDS`) au lieu de 60 à 300 s ; une erreur « Firebase injoignable » devient un 503 neutre, même quand un router l'enveloppe dans `HTTPException(500, detail=str(e))`.
- **Vérifications faites :** 5 nouveaux tests (`server/tests/test_firestore_tolerance.py`), dont 2 sur le vrai client Firestore pointé vers une adresse où rien n'écoute ; toute la suite backend : 28 tests réussis. Sur la pile de staging, émulateur arrêté, `GET /treatment-plans` : avant, 500 en 254 s avec l'adresse IP interne dans le message ; après, 503 en 9,1 à 10,0 s (3 essais), message neutre, cause dans le journal du serveur (`docs/mesures/v1/fiabilite/tolerance-firebase.md`).
- **Limite trouvée par la mesure :** pendant les 10 s d'attente, `/health` a mis 7,7 s à répondre, parce que `get_treatment_plans` est une route `async def` qui fait des appels bloquants. Le passage en `def` touche `routers/treatments.py` : à faire avec K.
- **Choix technique à relire :** la bibliothèque n'offre aucun réglage public du délai par défaut pour tout le client ; le module modifie deux attributs internes de `google-api-core` (`_retry`, `_timeout`). Les versions sont figées par `requirements.lock`, et un test vérifie l'effet sur la version installée.

### 26/12/2026 — Mesure de tolérance aux pannes : jeton pour l'API v1

- **Outil :** Claude Code (modèle Claude), dans VS Code. Claude Code a modifié `infra/mesure-v0/tolerance-pannes.sh` et `tolerance-pannes-donnees.py`, puis la procédure de `docs/mesures/v0/fiabilite/tolerance-pannes.md`.
- **Tâche :** depuis la connexion obligatoire (PA-33, #74), le script de mesure de PA-14 recevait 401 sur chaque route. Commande `jeton` : jeton personnalisé de l'utilisateur `mesure-l`, échangé contre un ID token ; le script le renouvelle avant chaque cas et l'envoie dans l'en-tête `Authorization`, à partir d'un fichier temporaire. Sans la variable `FIREBASE_WEB_API_KEY`, le protocole v0 est inchangé.
- **Vérifications faites :** shellcheck sur les lignes modifiées. Commande `jeton` exécutée contre l'émulateur Auth de la pile de staging, avec l'API du `develop` actuel : sans jeton 401, avec jeton 200, avec le jeton mais le `userId` d'un autre 403.
- **Erreur rattrapée :** le premier essai donnait 401 même avec le jeton. Le script de démarrage de l'image écrit une ligne avant le jeton, et l'en-tête envoyé était invalide. Le script ne garde plus que la dernière ligne.
- **Limite :** la mesure complète avec le vrai projet Firebase n'a pas été rejouée ici : elle demande les secrets de mon poste, que Claude Code ne lit pas. C'est moi qui la lancerai pour la mesure v1.

### 26/12/2026 — Journalisation commune (PA-17)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Modification du code applicatif avec mon accord : nouveau `server/logging_config.py`, branché dans `server/config.py` ; `print()` remplacés dans `server/seed.py`, `server/ml/model.py`, `server/services/notifications.py` et `server/services/grove_ops.py` ; `logging_config.py` ajouté à la liste des fichiers copiés par `server/Dockerfile`.
- **Tâche :** ligne PA-17 « Cause d'une panne introuvable dans le journal ». Format commun (heure, niveau, module, identifiant de requête), niveau réglable par `LOG_LEVEL`, identifiant renvoyé au client dans `X-Request-ID`. `print()` : 75 → 51. Les 51 restants sont dans `server/routers/` (touchés par la PR #83 de M, fusionnée le 26/12), `server/auth.py` (M) et `server/services/operations.py` (K) : à remplacer après leurs PR.
- **Vérifications faites :** 9 nouveaux tests (`server/tests/test_logging_config.py`) ; toute la suite backend : 402 tests réussis. Sur la pile de staging : lignes du seed et du chargement du modèle au nouveau format, `X-Request-ID` renvoyé (même sur un 401), ligne d'erreur de `/health` pendant une panne de Firebase avec l'identifiant de la requête.
- **Erreurs rattrapées :** (1) le premier déploiement a échoué : `server/Dockerfile` copie les fichiers un par un, et `logging_config.py` n'était pas dans la liste (`ModuleNotFoundError` au démarrage). Les tests unitaires ne le voyaient pas ; le déploiement de staging l'a vu, et `conteneurs-smoke` l'aurait vu en CI. (2) Un cas de test envoyait un en-tête avec « é », que le client de test refuse d'encoder : remplacé par un autre caractère interdit (`/`).
- **Choix :** dans `notifications.py`, seul le type de l'erreur est journalisé, car le message peut contenir le jeton push de l'appareil.
- **Quality Gate de la PR corrigé :** (1) `pythonsecurity:S5145` (log injection) : `notifications.py` journalisait le `user_id` reçu dans la requête ; il est retiré, l'identifiant de requête de la ligne suffit. (2) Couverture du nouveau code 63,3 % : 22 des 29 lignes non couvertes étaient dans `seed.py`, sans test. Nouveau `server/tests/test_seed.py` (2 tests, faux Firestore) : documents écrits par collection et format des lignes. Suite backend : 404 tests réussis.
- **Interaction avec la PR #83 de M, vue à la fusion de `develop` :** 2 de ses tests (`caplog`) échouaient dans la suite complète, car `configure()` coupait la propagation du journal « oliveguard » vers le journal racine. La coupure est retirée : le journal racine n'a aucun handler, même après la configuration d'uvicorn (vérifié : une seule ligne affichée). Suite backend après fusion : 444 tests réussis.
- **Deuxième partie, après la fusion de la #83 :** les 11 derniers `print()` remplacés, dans `server/auth.py` (2, fichier de M), `server/routers/` (8) et `server/services/operations.py` (1, fichier de K). Niveau `WARNING` quand l'API continue en mode dégradé, `ERROR` quand une donnée est perdue (journal d'audit, tâche planifiée) ; trace de l'exception par `exc_info` ; aucune valeur venant de la requête dans le message (S5145). Appels `print()` hors tests : 75 (v0) → 0.
- **Vérifications de la deuxième partie :** un test de K lisait le texte du `print()` (`capsys`) : il lit maintenant le journal (`caplog`) et vérifie toujours que l'erreur du minuteur est conservée. Nouveau `server/tests/test_journal_erreurs.py` (3 tests, application complète) : rôles, journal d'audit, plan de vol et inspection automatique en panne ; la requête aboutit et la ligne de journal porte la trace. Couverture des lignes modifiées mesurée avant la PR (pytest-cov) : 23/31 sans ces tests, 31/31 avec. Suite backend : 452 tests réussis.
- **Erreur de l'IA rattrapée :** j'avais d'abord retiré `grove_id` des deux lignes de `routers/alerts.py` en le croyant venu de l'URL ; dans `/alerts/check` il vient de la lecture des vergers dans Firestore. Remis, car il sert au diagnostic.

### 26/12/2026 — Un appel lent ne bloque plus l'API ; Cloudinary après le modèle (PA-16, PA-14)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Modification du code applicatif avec mon accord et celui de K (autrice de `routers/treatments.py` et `routers/analysis.py`) : routes `async def` → `def`, modèle avant Cloudinary dans `POST /analyze`.
- **Tâche :** PA-16 « Un appel lent bloque toute l'API » et le point Cloudinary de PA-14. Mesure : `docs/mesures/v1/fiabilite/boucle-evenements.md`. `GET /health` pendant une lecture Firestore de 1,5 s : 1,354 · 1,368 · 1,401 s avant, 0,011 · 0,081 · 0,120 s après.
- **Ce que l'analyse a apporté :** SonarQube Cloud marquait déjà les 6 `S7499` « corrigés ». En lisant le code, le refactoring avait seulement déplacé les appels bloquants dans des fonctions `def`, toujours appelées par des routes `async`. La métrique témoin était à 0 sans que le défaut disparaisse ; la mesure par un test le montre.
- **Erreur de l'IA rattrapée :** la première version du test chronométrait `/health` après le `asyncio.sleep(0.2)` et donnait le même résultat sur l'ancien et le nouveau code (0,005 à 0,010 s). Une boucle bloquée retarde aussi la fin de cette attente : le chronomètre part maintenant de l'heure prévue d'envoi, et le test échoue bien sur l'ancien code. Sans l'essai sur l'ancien code, un test qui ne teste rien aurait été livré.
- **Tests modifiés :** `tests/test_analysis.py` (K) : le test « envoi d'image en erreur → 500 » décrivait le défaut v0 ; il vérifie maintenant le diagnostic sans image et la ligne de journal ; un test vérifie le délai passé à Cloudinary. `tests/test_internal_errors_routes.py` (M) : le faux modèle lève le refus 429 comme les autres fonctions, car le modèle tourne maintenant avant Cloudinary. Suite backend : 454 tests réussis.
- **Choix :** OpenWeather n'est pas changé dans ces fichiers : il est déjà toléré (délai de 5 s, repli), et une dizaine de tests de K vérifient l'URL appelée. Les autres routers en `async def` (alerts, operations, uav, users) sont laissés, en limite écrite.

### 26/12/2026 — Mesure officielle de tolérance aux pannes v1 (PA-14)

- **Outil :** Claude Code (modèle Claude), dans VS Code. Claude Code m'a guidé commande par commande, a lu les résultats et les journaux masqués, et a rédigé `docs/mesures/v1/fiabilite/tolerance-pannes.md` et la ligne Tolérance de ma section du rapport (`docs/mesures/v1/interpretation/fiabilite.md`). **C'est moi qui ai lancé la mesure**, avec les secrets de mon poste, que Claude Code n'a pas lus.
- **Résultat :** 5/5 services tolérés sur l'image de `develop` `642c47e`, contre 1/5 en v0. Chaque coupure est vérifiée dans le journal de l'API. Aucune clé (`appid=`, `AIza`) n'apparaît dans les résultats.
- **Réglages du projet Firebase de mesure (console, sans code) :** activation d'Authentication (`CONFIGURATION_NOT_FOUND`) et ajout d'une application web, pour avoir une clé d'API web du même projet (`CREDENTIAL_MISMATCH` avec la clé d'un autre projet).
- **Erreur de l'IA rattrapée (1) :** ma modification du script pour le jeton (#86) créait le fichier d'en-tête avec `mktemp`, sous `/tmp`. Sous Git Bash, `curl` et `python` sont des programmes Windows natifs et ne voient pas ce chemin. La première exécution a échoué (`curl: option -H: error`, `FileNotFoundError`). Le test de la #86 sur la pile de staging ne l'avait pas montré. Correction avec `cygpath -m`. Les résultats de la première exécution ont été écartés et la mesure a été refaite.
- **Erreur rattrapée (2) :** le nettoyage (`tolerance-pannes-donnees.py supprimer`) plantait sur l'analyse enregistrée pendant la coupure Cloudinary. Son `imageUrl` vaut `null` depuis la #89, et `.get("imageUrl", "")` renvoie alors `None`. Corrigé (`… or ""`), puis relancé : le compte, la parcelle, 2 analyses, 1 image Cloudinary et 2 alertes ont été effacés.
- **Limite :** Sentinel Hub (identifiants invalides) et Gemini (modèle `gemini-2.0-flash` en 404) ne fonctionnent pas même sans coupure, comme en v0. La mesure prouve que l'API tolère leur panne, pas qu'elle rend ces services.

### 26/12/2026 — Mesures v1 finales sur `642c47e` et tableau de bord (plan de mesure de A)

- **Outil :** Claude Code (modèle Claude), dans VS Code, avec mon accord pour lancer les commandes à ma place sur mon poste. Claude Code a lancé :
  - le conteneur d'analyse (v1 backend et frontend, puis v0 frontend juste après) ;
  - SonarQube local 26.11 et pip-audit ;
  - le démarrage de l'application (`up --wait`, `/health`, taille d'image).

  Il a ensuite rangé les résultats et rédigé `docs/mesures/v1/conteneurs/mesure-finale.md`, le contexte de l'étape sonar et `docs/tableau-de-bord.md`, puis mis à jour ma section `docs/mesures/v1/interpretation/fiabilite.md`.
- **Version mesurée :** ces mesures étaient d'abord un essai sur `develop` (`642c47e`), fait avant le SHA de gel. A les a validées comme mesure finale. J'ai vérifié que `develop` était toujours sur `642c47e` au moment du rangement.
- **Jeton SonarQube :** c'est moi qui l'ai créé et enregistré, dans un fichier hors du dépôt. Claude Code l'a lu seulement à l'intérieur des commandes, sans l'afficher, et ne l'a jamais écrit dans un fichier du dépôt.
- **Contrôles :**
  - « Tous les contrôles sont passés » pour v1 et pour v0 ;
  - Quality Gate local PASSED ;
  - 160 paquets audités ;
  - aucun secret ni chemin personnel dans les fichiers ajoutés (`AIza`, `sqa_`, nom d'utilisateur cherchés).
- **Valeurs vérifiées à la source, pas recopiées du plan :**
  - **`detail=str(e)`** : la commande du contrat trouve **5** lignes, et non 0. Ce sont 2 commentaires et 3 tests qui décrivent ou simulent v0 ; le code de l'application en compte 0. Les deux chiffres sont écrits.
  - **Vulnérabilités Sonar** : 4, toutes dans `infra/`, que le contrat exclut.
  - **pip-audit** : 1 faille corrigeable (`transformers`). La cible est donc manquée, et c'est noté tel quel.
- **Écart d'outil :** Node n'est pas installé sur mon poste. L'étape sonar de `scripts/mesurer.sh` n'a pas pu écrire `mesures.txt` ; Claude Code l'a écrit en Python à partir de `mesures.json`, au même format. L'écart est noté dans `contexte.md`.
- **Erreur de l'IA rattrapée :** dans ma section du rapport, Claude Code avait attribué la mesure de retour arrière à une « #61 » sans l'avoir vérifié. La source (`retour-arriere.md`) donne la branche `deploy/staging` ; corrigé avant le commit.
- **Choix :** `docs/mesures/conteneur/` n'est pas ignoré par Git ; les résultats bruts ont donc été produits hors du dépôt, puis seuls les fichiers prévus par le plan ont été copiés. Les journaux (`*.log`) restent sur mon poste (ignorés par Git).

### 26/12/2026 — Évaluation d'usage v1 : passations réelles et parcours simulé par IA (parties 4a et 4b)

- **Passations réelles (4a) :** c'est moi qui ai animé les 3 passations (P1 à P3) et noté les réponses. Claude Code n'a fait que les enregistrer dans un brouillon, recopier les réponses dans `docs/usage/reponses-v1.csv` (colonnes de v0), lancer `scripts/analyser_usage.py` et rédiger `docs/usage/passations-v1.md`. Il n'a ajouté aucune donnée. Quand une valeur manquait (résultat d'une tâche, 10ᵉ réponse SUS), il me l'a demandée.
- **Erreurs de l'IA rattrapées (4a) :**
  1. Claude Code a calculé de tête le SUS de P2, et s'est trompé : 82,5 au lieu de 87,5. Il l'a repéré lui-même, puis a recalculé tous les scores avec la formule du script.
  2. Il a aussi relevé que deux réponses de P2 (Q1 et Q9) avaient été transmises avec des valeurs différentes, au lieu d'en choisir une. P2 a confirmé ses réponses.
- **Photo de test :** Claude Code a choisi `(MHNT) Olea europaea - Inflorescence and leaves.jpg` sur Wikimedia Commons (Didier Descouens, licence CC BY-SA 4.0), puis l'a ouverte pour vérifier que c'était bien un olivier. Elle n'est pas versionnée.
- **Parcours simulé (4b) :**
  - **Outil :** extension **Claude in Chrome**, modèle **Claude Opus 5.6**, sur mon Chrome connecté à OliveGuard, avec le prompt du plan de A. Claude Code a complété ce prompt : règles (ne pas lire le code, ne rien supprimer, pas de temps en secondes) et format du rendu.
  - **Deux essais écartés :** sur claude.ai, `localhost` est inaccessible depuis le cloud. Dans le navigateur intégré de Claude Desktop, la connexion échoue, alors que le compte marche dans Chrome. Dans les deux cas, l'outil a refusé d'inventer un rapport.
  - **Ce que Claude Code a fait :** il a intégré le rapport tel quel dans `docs/usage/evaluation-simulee-ia-v1.md`, en ajoutant un en-tête qui interdit toute comparaison avec le SUS réel et l'étiquette « simulé par IA » sur le seul tableau qui ne l'avait pas. Il a recalculé les scores et les totaux, et vérifié 3 constats dans le code, tous confirmés (dont la faute « analysises » dans `pages/Dashboard.tsx`).
- **Gardé :** le rapport entier, avec ses limites. L'outil y déclare avoir lu la structure de la page pour repérer des champs, ce qui s'écarte de la consigne « seulement ce qui est visible ».
- **Rejeté :** toute utilisation des scores « SUS simulé par IA » (40 ; 65 ; 67,5) comme mesure. Ils ne figurent ni dans `reponses-v1.csv` ni dans le tableau de bord.
- **Contrôle humain** (§ 8 du document), fait dans Chrome en plein écran :
  - T3 refaite : réussie (« Treatment saved. ») ;
  - problème n° 10 (erreurs qui restent après correction) : **confirmé** ;
  - problème n° 4 (recherche muette) : **confirmé** ;
  - problème n° 1 (erreur hors de l'écran) : **non confirmé sur grand écran**. Les deux erreurs sont visibles sans défiler. L'IA l'avait classé comme le plus gênant, mais il vient très probablement de sa fenêtre de 894 × 487 pixels.

  **Leçon :** le constat le plus grave de l'IA dépendait de son outil. Sans ce contrôle, il serait parti en tête de liste des corrections.

### 26/12/2026 — Installation depuis un nouveau clone, sans cache (PA-11)

- **Tâche :** à ma demande, Claude Code a lancé sur mon poste un essai d'installation : nouveau clone dans un dossier vide, construction sans cache, démarrage, puis vérification de `/health` et du frontend. Il a rédigé `docs/mesures/v1/conteneurs/installation-nouveau-clone.md` à partir de la sortie de son script.
- **Choix d'écriture :** l'essai est présenté comme « nouveau clone, même poste », pas comme un poste vierge. La répétition sur un poste vierge reste notée comme à faire.
- **Images gardées exprès :** les images `v1-test`, qui servent à la démonstration du retour arrière, n'ont pas été supprimées.

## M — Malek Fitouri

Outil pour toutes les entrées : Claude Code (modèle Claude). Le code et les textes des PR sont écrits par l'IA, à ma demande.

Mon rôle : j'utilise l'IA de manière responsable. Je la guide (quoi faire, dans quel ordre, quoi corriger), je lui demande d'expliquer ce qu'elle fait, et je comprends les changements que je présente. Le code, lui, est écrit par l'IA. Chaque changement passe par des tests, par la CI et par la relecture d'un autre membre.

Exemples de ce que j'ai décidé :

- ne fusionner que les PR approuvées par un autre membre ;
- répondre à la question d'Aymen sur la #81 avant de la fusionner ;
- expliquer à Ala l'effet de mes changements sur son travail avant de toucher à ses fichiers (#74, #83).

### 05–06/12/2026 — Typage bloquant, Gitleaks, Dependabot et contrat qualité (PR #15, #16, #17)

- **Tâche :** 12 erreurs `tsc` corrigées et contrôle rendu bloquant (#15) ; Gitleaks sur tout l'historique et Dependabot (#16) ; section 3 du contrat qualité (#17).
- **Vérifications :** une erreur de type volontaire, sur une branche jetable, fait passer la CI au rouge (#15) ; 5 détections de Gitleaks relues, toutes des faux positifs, déclarées dans `.gitleaksignore` (#16) ; chiffres recalculés depuis les rapports bruts de v0 (#17).

### 26/12/2026 — Relectures des PR #69 et #70, test de `markAlertRead` (PA-03, PR #71)

- **Tâche :** relectures rédigées par l'IA et publiées depuis mon compte, après mon accord ; un test ajouté pour la ligne non couverte qui bloquait le Quality Gate de la #70.
- **Décidé par moi :** approuver la #70 seulement une fois `sonar` vert ; corriger moi-même ce qui manquait.
- **Vérification :** sans `encodeURIComponent`, le test échoue. Couverture du nouveau code de la #70 : 0 % avant, 100 % après la #71 et la mise à jour de la branche.
- **Erreur de l'IA :** elle a fusionné la #71 avant la #69, contrairement à l'ordre annoncé. Sans conséquence, et signalé à A.

### 26/12/2026 — En-têtes de sécurité nginx (PA-34, PR #72)

- **Tâche :** trois en-têtes de sécurité sur toutes les réponses, et leur contrôle dans `conteneurs-smoke`.
- **Vérification :** même contrôle lancé sur l'ancienne configuration (échec) et sur la nouvelle (réussite), dans l'image nginx du projet.
- **Rejeté :** la `Content-Security-Policy`, qui peut bloquer Firebase ou la carte sans un essai de chaque page.

### 26/12/2026 — Découpage de `Settings.tsx` (PA-31, PR #73)

- **Tâche :** 25 tests écrits sur l'ancienne page, puis découpage en composants, hooks et fonctions testées. Complexité maximale : 48 avant, 10 après.
- **Vérifications :** les mêmes tests passent sur les deux versions ; HTML identique dans 10 cas (5 situations, thèmes clair et sombre).
- **Essai dans un navigateur :** préférences, profil, thème, planifications et rôles, avec la vraie API et la base Firebase locale.

### 26/12/2026 — Authentification exigée par défaut (PA-33, PR #74)

- **Tâche :** jeton Firebase exigé sur toutes les routes sauf `GET /health`, par un seul contrôle dans `main.py`.
- **Vérification :** un test lit la liste des routes et appelle chacune sans jeton ; seule `/health` répond.
- **Erreur de l'IA rattrapée :** un type utilisé sans être importé (`AITreatmentStep`) dans `apiService.ts`. `tsc` l'a signalé, corrigé avant l'ouverture de la PR.
- **Limite signalée dans la PR :** l'API ne vérifiait pas encore à qui appartiennent les plans et les formulaires. Aymen l'a confirmé en relisant ; corrigé dans l'entrée suivante.

### 26/12/2026 — Données d'un autre utilisateur (PA-33, PR #75 et #79)

- **Tâche :** refuser (403) un formulaire au nom d'un autre, ou sur le plan, la parcelle ou l'analyse d'un autre.
- **Vérifications :** nouveaux tests lancés aussi sur l'ancien code, où ils échouent comme attendu (9 pour la #75, 6 sur 7 pour la #79 : la septième route se protégeait déjà). Pour la #75, essai avec deux comptes sur la vraie API.
- **Décidé par moi :** corriger la limite restante de la #75 dans la #79, au lieu de seulement la noter dans le rapport.

### 26/12/2026 — Découpage de `SatelliteMap`, `UAVInspections` et `Treatments` (PA-31, PR #76, #77, #78)

- **Tâche :** même méthode que pour `Settings` : 60 tests écrits sur les anciennes pages, puis découpage. Complexité maximale : 35 → 6, 34 → 10 et 31 → 8.
- **Vérifications :** HTML identique entre l'ancienne et la nouvelle page sur 16, 24 et 28 étapes ; essais dans un navigateur avec la base Firebase locale.
- **Limite :** calque NDVI, orthomosaïque, analyse des arbres et envoi d'une photo non essayés dans le navigateur, faute de clés et de modèle. Ils sont couverts par les tests.

### 26/12/2026 — Journal en double, clavier et identifiant d'alerte (PA-35, PA-36, PA-28, PR #80 et #82)

- **Tâche :** une seule ligne de journal par étape terminée ; parcelle choisie avec un vrai bouton ; identifiant d'alerte vérifié avant d'entrer dans une adresse.
- **Vérifications :** 3 tests en échec sur l'ancien code pour chaque PR, puis réussis ; essais dans un navigateur ; SonarQube Cloud passe de 1 à 0 vulnérabilité sur `develop` après la #82.
- **Décidé par moi :** corriger ces défauts trouvés en route, avec le même circuit que les autres : ligne du plan, tests, PR et relecture.

### 26/12/2026 — Mesures v1 et section du rapport (PR #81)

- **Tâche :** mesures relancées par l'IA, v0 et v1 le même jour ; rédaction de `docs/mesures/v1/interpretation/securite.md` et du premier texte de ma section du rapport.
- **Erreur de l'IA rattrapée :** `pip-audit` annonçait « 0 faille » parce que le script de l'IA lui donnait une liste vide. Le résultat contredisait les 2 failles trouvées la veille : audit refait sur les 160 paquets, 2 failles.
- **Demandé par Aymen à la relecture :** corriger la dernière vulnérabilité Sonar (fait dans la #82) et ajouter les sorties brutes manquantes avec la mesure finale.

### 26/12/2026 — Message neutre pour les erreurs internes (PA-15, PR #83)

- **Tâche :** retirer les 47 `detail=str(e)`, qui envoyaient au client le texte brut de l'exception, et écrire ce détail dans le journal du serveur. Un refus (401, 403, 429) ne devient plus une erreur 500.
- **Vérifications :** un test provoque une panne sur les 50 routes de l'API ; 13 des 15 tests de ce fichier échouent sur l'ancien code. Suite backend : 432 tests réussis. Fusion essayée en local avec la #56 d'Ala : son 503 reste prioritaire.
- **Erreurs de l'IA rattrapées :** trois fuites oubliées dans `uav.py`, écrites `f"...{e}"` au lieu de `str(e)`, trouvées par le nouveau contrôle ; une commande de mesure fausse dans le texte de la PR, corrigée.
- **Décidé par moi :** reprendre cette ligne du plan, avec l'accord d'Ala.

### 26/12/2026 — Mesures v1 finales, sécurité et frontend

- **Tâche :** mesures relancées par l'IA sur `642c47e`, puis mise à jour de `securite.md`, de mes lignes du tableau de bord et de ma section du rapport.
- **Vérifications :** pip-audit et Lizard donnent les mêmes résultats que sur le poste d'Ala ; la couverture est la même que dans la CI.
- **Erreur de l'IA rattrapée :** `securite.md` comptait la faille de `transformers` comme une cible atteinte « avec 1 exception ». Le tableau d'Ala disait non. Relecture du contrat : l'exception n'est pas prouvée, la cible est donc notée manquée.
- **Résultats suspects :** Gitleaks signalait 1 secret, en fait un faux positif d'une autre branche. 1 ou 2 tests de `Settings` échouaient parfois : l'IA a d'abord accusé la lenteur du poste, à tort. Le même échec dans la CI a montré que le test vérifiait la page trop tôt.
- **Correction du test (PR #99) :** écrite par l'IA, à ma demande et avec l'accord d'Aymen malgré le gel. Seul `tests/settings.test.tsx` change. React ralenti exprès : 6 échecs sur 25 avant, 0 après.
- **Demandé par Ala et Aymen à la relecture :** nombres de lignes couvertes des 3 modules, et « cible manquée » au lieu d'« exception » pour `transformers` dans le plan d'action.
