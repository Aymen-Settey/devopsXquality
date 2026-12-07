# Analyze — Pareto et points chauds : fiabilité

**Responsable :** L (Ala Eddine Guidara) · **Version analysée :** tag `v0-baseline` (commit `86d6ff5`) · **Phase DMAIC :** Analyze (§3.1 et §3.3)
**Données :** rapports archivés de la phase Measure (`docs/mesures/v0/`) et code du tag `v0-baseline`, sans nouvelle mesure. Interprétation des mesures : `docs/mesures/v0/interpretation/fiabilite.md`.

## Méthode

Deux Pareto, un par défaut de fiabilité que l'on peut **compter** :
- **(a) les bugs Sonar, par règle.** C'est la mesure interne de la sous-caractéristique « absence de défaillance » (ISO/IEC 25010:2023) retenue dans le contrat qualité (§1) : note **C**, **16 bugs**.
- **(b) les erreurs renvoyées brutes au client, par fichier.** Chaque `detail=str(e)` envoie le texte de l'exception Python dans la réponse HTTP. C'est le patron d'erreur de v0, copié route après route. La mesure de tolérance aux pannes en a montré l'effet : une panne d'un service externe devient une erreur 500 pour l'utilisateur (`docs/mesures/v0/fiabilite/tolerance-pannes.md`).

Les autres mesures de fiabilité de v0 ne se prêtent pas à un Pareto : il n'y a aucun endpoint `/health` ni aucun service « healthy » (valeur 0), et la tolérance aux pannes donne une seule valeur (1/5), sans catégories à trier.

La ligne des 80 % marque le premier élément où le pourcentage cumulé atteint 80 %. Les éléments en gras sont ceux nécessaires pour l'atteindre.

**Commande** (Python 3.8 ou plus, bibliothèque standard, git avec le tag `v0-baseline`, depuis la racine du dépôt) :

```bash
python -I scripts/pareto_fiabilite.py --ecrire     # régénère le bloc ci-dessous
python -I scripts/pareto_fiabilite.py --verifier   # IDENTIQUE si ce document correspond toujours aux sources
```

Le script lit `docs/mesures/v0/sonar/problemes-facettes.json` (nombre de problèmes par règle) et `docs/mesures/v0/sonar/mesures.txt` (compteur `bugs`), et compte `detail=str(e)` avec `git grep` dans le tag `v0-baseline`. Le type BUG de chaque règle n'est pas enregistré dans l'archive : il vient de `api/rules/show` (note « Origine des 16 bugs Sonar » de `docs/contrat-qualite.md`). Le script s'arrête si la somme de ces règles ne redonne pas les 16 bugs de `mesures.txt`.

## Résultats

<!-- DÉBUT du bloc généré par scripts/pareto_fiabilite.py : ne pas modifier à la main -->

### (a) Pareto des bugs Sonar de fiabilité, par règle

Total contrôlé : la somme des 3 règles de type BUG redonne le compteur `bugs` de `mesures.txt` (16).

| Règle | Ce qu'elle signale | Partie | Bugs | Part | % cumulé |
|---|---|---|---|---|---|
| **`typescript:S9383`** | Promesse non gérée | frontend | 9 | 56,2 % | 56,2 % |
| **`python:S7499`** | Appel HTTP synchrone dans une fonction async | backend | 6 | 37,5 % | 93,8 % ← 80 % |
| `typescript:S3923` | Toutes les branches d'une condition identiques | frontend | 1 | 6,2 % | 100,0 % |
| *Total* | | | *16* | | |

**2 règles sur 3** (en gras) font 93,8 % des bugs.

```mermaid
xychart-beta
    title "Bugs Sonar par règle (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["S9383", "S7499", "S3923"]
    y-axis "% du total" 0 --> 100
    bar [56.2, 37.5, 6.2]
    line [56.2, 93.8, 100.0]
    line [80.0, 80.0, 80.0]
```

### (b) Pareto des erreurs renvoyées brutes au client, par fichier

Occurrences de `detail=str(e)` dans `server/` au tag `v0-baseline` (`git grep -c -E 'detail=str\(e\)'`) : le texte de l'exception Python part tel quel dans la réponse HTTP.

| Fichier | `detail=str(e)` | Part | % cumulé |
|---|---|---|---|
| **`routers/treatments.py`** | 13 | 27,7 % | 27,7 % |
| **`routers/operations.py`** | 12 | 25,5 % | 53,2 % |
| **`routers/uav.py`** | 7 | 14,9 % | 68,1 % |
| **`routers/alerts.py`** | 4 | 8,5 % | 76,6 % |
| **`routers/users.py`** | 4 | 8,5 % | 85,1 % ← 80 % |
| `routers/satellite.py` | 3 | 6,4 % | 91,5 % |
| `routers/analysis.py` | 2 | 4,3 % | 95,7 % |
| `routers/weather.py` | 2 | 4,3 % | 100,0 % |
| *Total* | *47* | | |

**5 fichiers sur 8** (en gras) portent 85,1 % des erreurs brutes.

Sous le graphique, chaque fichier est désigné par son nom court (`treatments` = `routers/treatments.py`), pour que les étiquettes restent lisibles.

```mermaid
xychart-beta
    title "detail=str(e) par fichier (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["treatments", "operations", "uav", "alerts", "users", "satellite", "analysis", "weather"]
    y-axis "% du total" 0 --> 100
    bar [27.7, 25.5, 14.9, 8.5, 8.5, 6.4, 4.3, 4.3]
    line [27.7, 53.2, 68.1, 76.6, 85.1, 91.5, 95.7, 100.0]
    line [80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0]
```

<!-- FIN du bloc généré -->

## Lecture

- **(a) Deux règles font 93,8 % des bugs.** L'archive v0 ne donne que le nombre de problèmes par règle. L'API publique de SonarQube Cloud (projet `Aymen-Settey_devopsXquality`, consultée le 07/12/2026) trouve les **mêmes nombres** (9, 6, 1) et précise où ils se trouvent :

  | Règle | Bugs | Sévérité (SonarQube Cloud) | Fichiers | Responsable |
  |---|---|---|---|---|
  | `typescript:S9383` | 9 | Fiabilité · MEDIUM | `pages/SatelliteMap.tsx` 4, `pages/Treatments.tsx` 2, `pages/History.tsx` 1, `pages/ScanDetail.tsx` 1, `pages/UAVInspections.tsx` 1 | M (frontend) |
  | `python:S7499` | 6 | Fiabilité · **HIGH** | `routers/weather.py` 3, `routers/treatments.py` 2, `routers/analysis.py` 1 | **L** |
  | `typescript:S3923` | 1 | Fiabilité · MEDIUM | `pages/Dashboard.tsx` 1 | M (frontend) |

  Les 6 bugs du backend sont **les seuls de sévérité HIGH**, et ils ont **une seule cause** : un appel HTTP synchrone (`requests`) dans une route `async`. Pendant cet appel, toute l'API est bloquée, pas seulement la route concernée. Une même correction (client HTTP asynchrone, ou route `def` exécutée hors de la boucle d'événements) les supprime tous les six. Les 10 bugs du frontend relèvent de M (contrat qualité, note « Origine des 16 bugs Sonar »).
- **(b) 5 fichiers sur 8 portent 85,1 % des erreurs brutes.** Le défaut n'est pas localisé dans une fonction : c'est un **patron copié** dans 8 routers sur 9. Il se corrige donc une fois pour toutes, avec un gestionnaire d'erreurs commun qui journalise l'exception et renvoie un message neutre, puis en retirant les `detail=str(e)` dans l'ordre du Pareto.
- **Limites.**
  - (a) n'a que 3 règles : le tri est surtout utile pour séparer le backend (L) du frontend (M) et pour montrer la sévérité HIGH du backend.
  - (b) compte un motif de code, pas des pannes observées. Le nombre d'erreurs 500 qui exposent l'exception (45 sur 47) est donné dans l'interprétation (`fiabilite.md`, §3).
  - Les sévérités et les fichiers de (a) viennent de SonarQube Cloud, qui analyse `develop` et non le tag. Le code applicatif n'a pas changé depuis `v0-baseline` (règle du gel de la référence, `PLAN_EQUIPE.md`), et les nombres par règle sont identiques à l'archive.

## Points chauds de la fiabilité (§3.3)

On croise les deux Pareto avec les **services externes** appelés par chaque fichier (`fiabilite.md`, §3) et avec les points chauds de maintenabilité de K (`pareto-backend.md`).

| Fichier | `detail=str(e)` (b) | Bugs `S7499` (a) | Services externes appelés | Point chaud de K | Décision |
|---|---|---|---|---|---|
| `routers/treatments.py` | **13** | **2** | Firebase, Cloudinary, OpenWeather, Gemini | **Oui**, priorité 1 | **À traiter**, priorité 1 : `GET /treatment-plans` répond 500 après 290 s quand Firebase est coupé (`tolerance-pannes.md`) |
| `routers/operations.py` | **12** | 0 | Firebase | Non (le point chaud de K est `services/operations.py`) | **À traiter**, priorité 2 |
| `routers/weather.py` | 2 | **3** | Firebase, OpenWeather | Non | **À traiter**, priorité 3 : la moitié des bugs HIGH, et `GET /weather` renvoie la clé OpenWeather dans l'erreur 500 quand le service est coupé (`tolerance-pannes.md`, point transmis à M) |
| `routers/analysis.py` | 2 | **1** | Firebase, Cloudinary, OpenWeather, Gemini | **Oui**, priorité 2 | **À traiter**, priorité 4 : route du diagnostic, perdu quand Cloudinary est coupé (`tolerance-pannes.md`) |
| `routers/uav.py` | **7** | 0 | Firebase, Cloudinary | À traiter ensuite | À traiter avec le gestionnaire d'erreurs commun |
| `routers/alerts.py` | **4** | 0 | Firebase | Non | Idem |
| `routers/users.py` | **4** | 0 | Firebase | Non | Idem |
| `routers/satellite.py` | 3 | 0 | Firebase, Sentinel Hub | Non | Idem, avec un délai d'attente : 500 après 66 s quand Sentinel Hub est coupé (`tolerance-pannes.md`) |

**Coordination avec K.** `routers/treatments.py` et `routers/analysis.py` sont aussi les points chauds 1 et 2 de la maintenabilité. Les corrections de fiabilité de ces deux fichiers se feront **dans les mêmes PR** que les refactorings de K, ou juste après, pour éviter deux modifications concurrentes du même code.

## Conclusion

- **Bugs Sonar :** les 6 bugs du backend sont les seuls de sévérité HIGH et ont une seule cause (`S7499`). Ils se trouvent dans 3 fichiers, dont `routers/weather.py` (3 bugs).
- **Erreurs brutes :** 5 fichiers portent 85,1 % des `detail=str(e)`. Comme c'est un patron copié, la correction est commune : un gestionnaire d'erreurs unique.
- **`routers/treatments.py` est le premier point chaud de la fiabilité**, comme de la maintenabilité : 13 erreurs brutes, 2 bugs HIGH, 4 services externes.
- **Les causes de ces défauts**, et du défaut « l'application ne démarre pas sur un poste vierge », sont analysées dans `ishikawa-fiabilite.md`.
