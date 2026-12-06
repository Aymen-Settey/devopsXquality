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
