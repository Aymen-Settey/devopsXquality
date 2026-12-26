# DORA v0 — processus de livraison de l'ancien dépôt

**Source :** ancien dépôt `zitouni` (projet PFA), clone local complet (`git clone https://github.com/Aymen-Settey/zitouni.git zitouni-pfa`), branches `main` et `develop`.
**Date de mesure :** 01/12/2026 · **Responsable :** A (Aymen Settey)

Le nouveau dépôt (`devopsXquality`) part d'un seul commit propre (`v0-baseline`) : son historique ne dit rien du processus d'origine. Les quatre métriques DORA v0 sont donc calculées sur l'ancien dépôt. Les métriques v1 seront calculées sur le nouveau dépôt (runs GitHub Actions, déploiements, PR).

## Synthèse

| Métrique DORA | Définition | v0 | Niveau DORA |
|---|---|---|---|
| **Fréquence de déploiement** | Nombre de mises en production par période | **0** en 61 jours d'activité (aucune release, aucun tag, aucun pipeline, aucun environnement hors du poste du développeur) | Sous le niveau *Low* |
| **Délai de mise en production** (*lead time for changes*) | Commit → code en production | **Non défini** : aucun commit n'a jamais atteint une production. Indicateur de remplacement : un lot de **158 fichiers / 28 309 lignes** commité en une fois, après **60 jours** sans commit | Sous le niveau *Low* |
| **Taux d'échec des changements** | Part des déploiements qui provoquent un incident | **Non défini** (0 déploiement). Indicateur de remplacement : part des changements qui ont provoqué un incident : **2 commits sur 8 (25 %)**, la fuite initiale (`914e580`) et la réintroduction de la clé (`64833f4`), qui ont exigé 2 commits correctifs | — |
| **Temps de rétablissement** | Incident → service rétabli | Incident retenu : clé privée du compte de service commitée le 19/02/2026. Fichier retiré du suivi en **21 h 31 min**, mais réintroduit le 21/04/2026. Rétablissement réel (révocation de la clé) le 30/11/2026 : **284 jours** après la fuite initiale | Sous le niveau *Low* (> 6 mois) |

**Lecture.** Le processus v0 n'est pas un processus de livraison : aucune mise en production, de très gros lots, aucune revue, aucun contrôle automatique. Retirer un secret du suivi Git ne rétablit rien tant que la clé n'est pas révoquée : le vrai temps de rétablissement se mesure jusqu'à la révocation. Ces chiffres justifient les défauts D-01 (secrets), D-03 (aucune vérification automatique), D-04 (versionnement indiscipliné) et D-05 (ni déploiement ni supervision) de `docs/audit-devops.md`.

## Indicateurs complémentaires du processus

| Indicateur | v0 |
|---|---|
| Commits | 8, un seul auteur |
| Période d'activité | du 19/02/2026 au 21/04/2026 (61 jours), commits sur **3 jours** seulement (5 le 19/02, 1 le 20/02, 2 le 21/04) |
| Pull requests · merges · revues | 0 · 0 · 0 |
| Tags · releases | 0 · 0 |
| Pipeline CI/CD | aucun (pas de dossier `.github/`) |
| Messages de commit structurés | 2 sur 8 au format `type: description` (`security: …`), aucun type Conventional Commits standard ; les autres : `first commit`, `second commit`, `first commit*`… |
| Plus gros lot | `64833f4` « first commit* » : 158 fichiers, +28 309 / −591 lignes |

## Commandes et sorties brutes

Exécutées dans le clone de l'ancien dépôt (Git Bash).

**Historique complet** (`hash | date auteur | auteur | message | branches`) :

```bash
git log --all --date=iso-strict --format='%h|%ad|%an|%s|%D'
```
```
bc8f66a|2026-04-21T13:39:42+01:00|Aymen-Settey|Add oliveguard-mobile as regular directory|origin/develop
64833f4|2026-04-21T13:37:16+01:00|Aymen-Settey|first commit*|
ebf9eb2|2026-02-20T08:24:08+01:00|Aymen-Settey|security: stop tracking server/adminsdk.json (firebase service account)|HEAD -> main, origin/main, origin/HEAD
307ee31|2026-02-19T12:27:52+01:00|Aymen-Settey|deleting uneccessary files|
e903512|2026-02-19T12:25:37+01:00|Aymen-Settey|security: stop tracking server/.env and tighten gitignore|
c3236ff|2026-02-19T11:03:42+01:00|Aymen-Settey|updating readme|
1737978|2026-02-19T11:01:46+01:00|Aymen-Settey|second commit|
914e580|2026-02-19T10:53:07+01:00|Aymen-Settey|first commit|
```

**Taille des lots** :

```bash
for c in $(git rev-list --all --reverse); do
  printf '%s ' "$(git log -1 --format='%h %ad' --date=format:'%Y-%m-%d %H:%M' $c)"
  git show --shortstat --format= $c | tail -1
done
```
```
914e580 2026-02-19 10:53  31 files changed, 7231 insertions(+)
1737978 2026-02-19 11:01  3 files changed, 16 insertions(+), 8 deletions(-)
c3236ff 2026-02-19 11:03  1 file changed, 18 insertions(+)
e903512 2026-02-19 12:25  2 files changed, 1 insertion(+), 7 deletions(-)
307ee31 2026-02-19 12:27  3 files changed, 247 insertions(+), 142 deletions(-)
ebf9eb2 2026-02-20 08:24  1 file changed, 13 deletions(-)
64833f4 2026-04-21 13:37  158 files changed, 28309 insertions(+), 591 deletions(-)
bc8f66a 2026-04-21 13:39  61 files changed, 24552 insertions(+), 1 deletion(-)
```

**Jours actifs, auteurs, merges, tags** :

```bash
git log --all --format='%ad' --date=format:'%Y-%m-%d' | sort | uniq -c
git log --all --format='%an' | sort | uniq -c
git log --all --merges --oneline | wc -l
git tag
```
```
      5 2026-02-19
      1 2026-02-20
      2 2026-04-21
      8 Aymen-Settey
0
(aucun tag)
```

**Chronologie de l'incident « clé du compte de service »** (ajouts `A` et suppressions `D` des fichiers secrets) :

```bash
git log --all --oneline --diff-filter=A -- server/adminsdk.json server/.env
git log --all --oneline --diff-filter=D -- server/adminsdk.json server/.env
git ls-tree -r origin/develop --name-only | grep -E "adminsdk.json|server/.env$"
```
```
64833f4 first commit*          ← réintroduction (21/04/2026 13:37)
914e580 first commit           ← fuite initiale (19/02/2026 10:53)
ebf9eb2 security: stop tracking server/adminsdk.json (firebase service account)   ← 20/02/2026 08:24
e903512 security: stop tracking server/.env and tighten gitignore                 ← 19/02/2026 12:25
server/adminsdk.json           ← toujours présent sur origin/develop
```

| Événement | Date | Délai depuis la fuite |
|---|---|---|
| Clé privée et `server/.env` commités (`914e580`) | 19/02/2026 10:53 | — |
| `server/.env` retiré du suivi (`e903512`) | 19/02/2026 12:25 | 1 h 32 min |
| `adminsdk.json` retiré du suivi (`ebf9eb2`) | 20/02/2026 08:24 | 21 h 31 min |
| `adminsdk.json` réintroduit sur `develop` (`64833f4`) | 21/04/2026 13:37 | 61 jours |
| Clé du compte de service révoquée, nouvelle clé générée (`docs/audit-devops.md` §3) | 30/11/2026 | **284 jours** |
| Identifiants Cloudinary de `server/.env` remplacés, anciens supprimés | 03/12/2026 | **287 jours** |

Les fuites elles-mêmes sont confirmées par Gitleaks (`securite/gitleaks-resume.txt`).

## Mesure v1 (S5–S6)

Sur le nouveau dépôt, à partir de GitHub : déploiements vers staging (`cd.yml`) par semaine, délai entre le premier commit d'une PR et son déploiement, part des déploiements dont le smoke test échoue, délai entre un pipeline rouge sur `develop`/`main` et le pipeline vert suivant. Mêmes quatre métriques, même tableau.
