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
