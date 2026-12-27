# DORA v1 — processus de livraison du nouveau dépôt

**Responsable :** A (Aymen Settey) · **Relevé le :** 27/12/2026 à 1 h (+0100) · **Comparaison :** `docs/mesures/v0/dora.md` (ancien dépôt)
**Période :** du 27/11/2026 (`v0-baseline`) au 27/12/2026, soit 30 jours.

## Synthèse

| Indicateur | v0 | v1 |
|---|---|---|
| Fréquence de déploiement | 0 en 61 jours | **1** en 30 jours |
| Délai, du commit à `develop` (médiane) | non défini | **4,1 h** |
| Délai, du commit au staging (médiane) | non défini | **77,8 h** (3,2 jours) |
| Déploiements problématiques | non défini (0 déploiement) | **0 sur 1** |
| Temps de rétablissement du service | 284 jours | **Non mesuré** : aucun incident sur une version déployée |

**Lecture.** Un changement est intégré en quelques heures, mais il attend ensuite plusieurs jours : le déploiement continu n'a été prêt que le dernier jour. Avec un seul déploiement, le taux d'échec n'a pas de valeur statistique.

## Le premier déploiement

Fusion de la #90 dans `main` (`6d4382f`), exécution [51977244747](https://github.com/Aymen-Settey/devopsXquality/actions/runs/51977244747) de `cd.yml` :

| Essai | Fin du job `images` (UTC) | Résultat |
|---|---|---|
| 1 | 26/12, 16:52 | Publication refusée par GHCR (`denied`) : première image de l'API |
| 2 | 26/12, 17:26 | Image de l'API publiée ; publication refusée pour l'image de l'interface |
| 3 | 27/12, 00:00 | Trois images publiées en `v1.0.1`, puis staging déployé et vérifié à 00:03 |

- La construction et l'analyse Trivy ont réussi à chaque essai. Le job de staging n'a pas démarré tant que la publication échouait.
- **Cause non établie.** L'image de l'API, puis celle de l'interface, ont été refusées à leur première publication et acceptées à la suivante. L'image de l'émulateur a été acceptée dès la première fois. Aucun code n'a changé entre les essais.
- **Délai de déblocage :** de l'échec du premier essai (16:52:26) au staging vérifié (00:03:45), soit 7 h 11. Ce n'est pas un temps de rétablissement au sens de DORA : aucun service n'était encore déployé.
- Autre incident, sur `develop` : la mise à jour de Vite (#39), fusionnée avec un pipeline en échec, a été annulée par la #47 en 1 min 25 s.

## Délais : méthode

150 commits hors fusions, entre `v0-baseline` et `6d4382f`. Le délai part de la date d'écriture du commit (`%at`). Il s'arrête à la fusion dans `develop`, ou à la fin du déploiement (27/12, 00:03:45 UTC).

```python
import subprocess, statistics
def git(*a):
    return subprocess.run(["git", *a], capture_output=True, text=True, encoding="utf-8").stdout
STAGING = 1798329825  # 27/12/2026 00:03:45 UTC
develop, staging = [], []
for ligne in git("log", "--first-parent", "--merges", "--format=%H %ct", "6d4382f^2").splitlines():
    fusion, date_fusion = ligne.split()
    for ecrit in git("log", "--no-merges", "--format=%at", f"{fusion}^1..{fusion}^2").split():
        develop.append(int(date_fusion) - int(ecrit))
        staging.append(STAGING - int(ecrit))
print(len(develop), statistics.median(develop) / 3600, statistics.median(staging) / 3600)
```

## Revue de code

Recherches GitHub du 27/12/2026 à 1 h, sur les PR fusionnées dans `develop` : 85 au total (`is:merged base:develop`), dont 68 approuvées (`review:approved`).

GitHub ne sait pas compter les relectures **écrites**. Nous en avons donc ouvert 15 : #45, #46, #54, #55, #56, #60, #68, #72, #74, #80, #83, #86, #87, #88 et #89. **14** ont un commentaire de fond ; la #83 n'a qu'une approbation de quelques mots. Le seuil du contrat (≥ 4) est donc atteint.

**Limites :** Aymen a relu 55 PR sur 85, et une partie des commentaires a été préparée avec une IA (`docs/IA.md`). 17 PR ont été fusionnées sans approbation, dont des mises à jour de Dependabot.
