# Métriques orientées objet du backend — v0

**Responsable :** K · **Version mesurée :** `v0-baseline` (commit `86d6ff5`) · **Famille :** orientée objet
**Sous-caractéristiques ISO/IEC 25010:2023 :** modularité, réutilisabilité
**Fichiers :** `oo-metriques.csv` (une ligne par classe) · `oo-metriques.txt` (résumé, commande, version de l'outil)

Ces métriques complètent la famille orientée objet, qui ne comptait jusqu'ici que `cohesion` (`PLAN_EQUIPE.md` §3, tâches de K).

## Mesure

- **Outil :** `scripts/metriques_oo.py`. Il n'utilise que la bibliothèque standard : le module `ast` lit le code sans l'importer ni l'exécuter.
- **Reproduire :** extraire le tag comme `scripts/mesurer.sh`, puis lancer la commande depuis la racine du code extrait.
  ```bash
  SRC=$(mktemp -d) && git archive v0-baseline | tar -x -C "$SRC" && mkdir -p "$SRC/scripts" && cp scripts/metriques_oo.py "$SRC/scripts/"
  cd "$SRC" && python -I scripts/metriques_oo.py server --etiquette "v0-baseline (86d6ff5)" \
    --csv <dépôt>/docs/mesures/v0/backend/oo-metriques.csv --txt <dépôt>/docs/mesures/v0/backend/oo-metriques.txt
  ```
- **Version de Python :** 3.12 ou plus est **requis**, car le code v0 utilise une syntaxe f-string apparue en Python 3.12 (`routers/analysis.py`, l. 251). La mesure v0 a été faite avec Python 3.14.2 (la version 3.12 n'est pas installée sur le poste). Deux exécutions successives donnent des fichiers identiques octet pour octet.
- **Périmètre :** tout `server/`, tests compris, comme Radon, Lizard et cohesion.

## Ce que mesure chaque métrique

| Métrique | Ce qu'elle mesure | Sous-caractéristique |
|---|---|---|
| **Nombre de classes** | Combien de classes le code définit | Modularité |
| **DIT** (*Depth of Inheritance Tree*) | Nombre de niveaux de parents au-dessus de la classe. Plus il est grand, plus la classe hérite de comportements qu'il faut connaître pour la comprendre. | Réutilisabilité, modularité |
| **NOC** (*Number Of Children*) | Nombre de classes qui héritent directement de la classe. Une valeur haute signale une classe très réutilisée, mais risquée à modifier. | Réutilisabilité |
| **Couplage, type CBO** (*Coupling Between Objects*) | Nombre d'autres classes ou modules **du projet** que la classe utilise. Plus il est grand, plus un changement ailleurs peut la casser. | Modularité |

**Règles de calcul** (détail dans l'en-tête du script) :
- **DIT :** une classe sans parent vaut 0. Une base externe (`BaseModel`, `ValueError`, `layers.Layer`…) compte pour **1 niveau**, et on s'arrête là. Avec plusieurs bases, on retient le maximum.
- **Couplage :** seul le couplage *sortant* est compté. Les bibliothèques externes et la classe elle-même sont exclues.

## Valeurs v0 (`oo-metriques.txt`)

| Mesure | Valeur v0 |
|---|---|
| Fichiers analysés | 29 |
| Classes | **19** : 9 modèles Pydantic · 3 dataclasses · 2 exceptions · 5 autres (3 couches Keras de `ml/model.py`, 2 classes factices de test) |
| DIT | max **1** · moyenne 0,79 · 15 classes à 1, 4 à 0 |
| Classes héritant d'une autre classe **du projet** | **0** |
| NOC | **0** pour les 19 classes |
| Couplage (CBO) | max **2** · moyenne 0,11 · 18 classes à 0 ; seule `CBAM` vaut 2, car elle utilise `ChannelAttention` et `SpatialAttention` |

Le nombre de classes (19) est le même que dans `cohesion.txt`, ce qui confirme que les deux outils voient les mêmes classes.

## Interprétation

- **Il n'y a aucun héritage interne au projet.** Les 15 classes de DIT 1 doivent ce niveau uniquement à une base externe : `BaseModel` ×9, `layers.Layer` ×3, `RuntimeError`, `ValueError`, `list`. Le NOC vaut 0 partout. Il n'y a donc ni hiérarchie difficile à suivre, ni classe parente fragile : du point de vue de l'héritage, **aucun risque pour la modifiabilité**.
- **Les classes sont presque toutes des classes de données.** Elles décrivent des données (requêtes de l'API, résultats, erreurs) et ne portent pas de logique. Leur couplage est donc nul, ce qui est attendu. La seule vraie composition objet est `CBAM` dans le modèle de vision : CBO 2.
- **La réutilisation passe par des fonctions, pas par l'héritage.** Les routers importent des modules du projet, par exemple `routers/treatments.py` : `from config import db, …` et `from utils import haversine_meters, normalize_geometry`. Les routers importent aussi `services.operations`, `services.flight_planner`, etc. Mais ce sont des **fonctions** qui utilisent ces imports. Cette mesure ne le voit pas, puisqu'elle ne regarde que l'intérieur des classes.
- **Conclusion pour la modularité.** Ces chiffres ne révèlent pas de défaut, mais ils ne prouvent pas non plus que le backend est modulaire. Le vrai problème de modularité est ailleurs : dans les longues fonctions des routers (`interpretation/maintenabilite-backend.md`, §3), que la famille orientée objet ne mesure pas. **Il ne faut pas fixer de cible v1 sur DIT, NOC ou CBO** : v0 est déjà à des valeurs minimales, et un seuil que v0 respecte déjà ne prouve rien.

## Limites

1. **La plupart des classes sont des modèles Pydantic, des dataclasses ou des exceptions.** 14 classes sur 19 ne contiennent que des données ou un type d'erreur. Pour elles, le DIT, le NOC et le CBO décrivent la forme des données, pas la conception du code.
2. **Une base externe compte pour 1 niveau.** Le DIT réel de `BaseModel` ou de `layers.Layer` est plus profond dans leurs bibliothèques, mais l'outil ne voit pas leur hiérarchie. Le choix « 1 niveau » rend visible le fait d'hériter d'un framework sans mesurer ce framework. Si les bases externes comptaient pour 0, les 19 classes auraient un DIT de 0.
3. **Le couplage est une approximation fondée sur les noms.** Un nom est relié à une classe ou à un module du projet grâce aux imports du fichier. Il n'y a pas d'analyse de types : un objet reçu en paramètre sans annotation, ou créé par une fabrique, n'est pas compté. Seul le couplage sortant est mesuré, sans le couplage entrant.
4. **Le code écrit en fonctions est hors du champ.** Toute la logique des routers et des services (CC jusqu'à 53) échappe à ces métriques.
5. **Les tests sont inclus.** Ils ajoutent 2 classes factices (`_StubLabels`, `_Stub`), comme dans `cohesion.txt`. En v1, s'il y a plus de tests avec des classes factices, il faudra le signaler pour comparer v0 et v1 honnêtement.
6. **La version de Python diffère** de celle des autres mesures v0 : 3.14.2 ici, 3.12.4 dans `contexte.md`. Le résultat ne dépend que de l'analyse syntaxique (`ast`), qui est la même pour ce code à partir de 3.12. La v1 doit utiliser la même commande avec Python ≥ 3.12.
