# Contribuer à OliveGuard

Ce guide se lit en dix minutes. Pour installer le projet, voir le [README](README.md).

## Deux règles à connaître d'abord

1. **Aucune nouvelle fonctionnalité.** Une PR améliore la qualité ou la livraison de l'application, et cite la ligne `PA-xx` du [plan d'action](docs/analyse/plan-action.md) qu'elle traite. Sans ligne, pas de fusion.
2. **Toute amélioration se mesure.** La PR donne la valeur avant, la valeur après et la commande qui les produit.

## Procédure

```bash
git switch develop && git pull
git switch -c fix/etiquettes-traitements      # une branche par sujet
# … modifier, tester …
git add pages/Treatments.tsx
git commit -m "fix(a11y): relier les étiquettes du formulaire (PA-07)"
git push -u origin fix/etiquettes-traitements
```

Ouvrir ensuite une PR **vers `develop`** et remplir le modèle proposé. Un autre membre relit et laisse un commentaire de fond, puis la PR est fusionnée. Le passage de `develop` à `main` se fait aussi par une PR ; il déclenche le déploiement.

**Branches :** `fix/`, `refactor/`, `test/`, `perf/`, `ci/`, `build/`, `docs/` ou `chore/`, suivi d'un nom court.

**Commits :** [format conventionnel](https://www.conventionalcommits.org/fr/), avec les mêmes préfixes et l'identifiant `PA-xx`. Un commit = une intention.

## Avant d'ouvrir la PR

```bash
npm test && npx tsc --noEmit && npm run build
cd server && python -m pytest tests
```

Pour une modification de Dockerfile ou de `compose.yaml` : `docker compose up --build`.

## Definition of Done

Une PR est terminée quand :

- [ ] elle cite sa ligne `PA-xx` et ne change pas ce que fait l'application ;
- [ ] la mesure avant et après est dans la description ;
- [ ] tous les contrôles sont verts, Quality Gate compris ;
- [ ] un autre membre l'a relue et commentée ;
- [ ] la documentation concernée est à jour ;
- [ ] l'usage éventuel d'une IA est déclaré dans [docs/IA.md](docs/IA.md), avec les vérifications faites.

## Un contrôle est rouge : que faire ?

Cliquer sur « Details » à côté du contrôle, puis lire le résumé du job.

| Job rouge | Cause habituelle | Que faire |
|---|---|---|
| `sonar` | Nouveau code sans test, ou problème de sécurité | Ouvrir le lien SonarQube Cloud, corriger le problème ou ajouter le test |
| `test-backend`, `test-frontend` | Test en échec ou couverture sous le seuil | Relancer le test sur son poste |
| `analyse-statique` | Erreur de typage | `npx tsc --noEmit` |
| `qualite-frontend` | Champ sans étiquette, contraste trop faible, fichier JavaScript trop gros | Corriger, ou charger la page à la demande (`App.tsx`) |
| `secrets` | Secret dans un commit | **Révoquer la clé tout de suite** : la supprimer du fichier ne suffit pas, elle reste dans l'historique. Prévenir le chef de projet |
| `dependances` | Faille connue dans une dépendance | Mettre à jour ; sinon écrire l'exception dans [dependances.md](docs/mesures/v1/securite/dependances.md) |
| `conteneurs-smoke` | Un service ne démarre pas | Lire les journaux à la fin du job |

Une exception (`NOSONAR`, `.trivyignore`, `--ignore-vuln`, `.gitleaksignore`) porte toujours sa raison à côté d'elle, et le relecteur la valide.

## Protection des branches

| Règle | `develop` | `main` |
|---|---|---|
| Modification par PR seulement | oui | oui |
| Accord d'un autre membre | 1 | 1 |
| Contrôles obligatoires au vert | oui | oui |
| Conséquence d'une fusion | archive du livrable | déploiement en staging |
