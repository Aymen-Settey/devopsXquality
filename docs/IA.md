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
