# Mesure v0 — Démarrage manuel d'OliveGuard

## 1. Objectif de la mesure

Établir une référence pour le temps et les difficultés nécessaires à l'installation de la version `v0-baseline`, afin de pouvoir la comparer ultérieurement à un démarrage automatisé. Cette tentative s'est arrêtée avant le démarrage de l'application : aucun temps d'installation complet n'a donc pu être obtenu.

## 2. Environnement de test

- Système : Windows (PowerShell), dans le dépôt local `devopsXquality`.
- Référence consultée : tag `v0-baseline`, commit `86d6ff5`.
- Node.js : `v22.19.0` ; npm : `10.9.3`.
- Python : `3.11.5`.
- Docker CLI : `29.8.0` ; Docker Compose : `v5.5.1`.
- Le moteur Docker n'était pas démarré (`docker info` ne pouvait pas joindre le daemon). Docker n'est toutefois pas demandé par le README v0 pour le lancement manuel.
- Ce n'était pas un poste vierge : Node, npm, Python, Git et Docker étaient déjà installés. Le résultat ne représente donc pas le temps d'installation de ces prérequis.

Le README demande Node.js ≥ 18, Python ≥ 3.10, un modèle dans `server/models/`, un projet Firebase avec Firestore et un compte Cloudinary. Node et Python présents satisfaisaient les versions minimales. Le modèle `server/models/olive_model_best.keras` est présent dans le tag.

## 3. Méthodologie

Le README a été lu depuis `v0-baseline` et ses instructions de lancement manuel ont été suivies dans l'ordre : `npm install`, puis `npm run dev` pour le frontend ; ensuite `pip install -r requirements.txt` et `python main.py` pour le backend. Aucun Docker Compose ni changement de code/configuration v0 n'a été utilisé. Les étapes après l'installation frontend n'ont pas été lancées, car `npm install` a échoué deux fois.

Le chronométrage de cette session a commencé après l'identification du tag, à **22:38:06 UTC le 04/12/2026**. L'installation a été interrompue après le second échec npm, environ **3 min 40 s** après le début. Cette durée inclut la vérification de l'environnement et la préparation d'une copie temporaire du tag ; ce n'est pas le temps d'installation complet et elle ne doit pas être présentée comme le temps jusqu'à l'écran de connexion. Le temps d'exécution cumulé des deux commandes `npm install` était d'environ **2 min 24 s** (durées observées par l'outil d'exécution, arrondies).

Une tentative de créer un worktree Git isolé a échoué, car l'accès en écriture aux métadonnées `.git` était refusé. Pour examiner et essayer exclusivement le contenu v0, le tag a alors été extrait dans un dossier temporaire du workspace. Ce dossier a été supprimé après l'essai ; aucun fichier du projet v0 n'a été modifié.

## 4. Déroulement chronologique

| Étape | Commande ou action | Durée | Résultat | Erreur ou difficulté | Comment poursuivre |
|---|---|---:|---|---|---|
| 1 | Vérifier Node, npm, Python, Git et Docker ; consulter les versions | Incluse dans les 3 min 40 s observées | Node, npm et Python satisfont les prérequis de version du README | Le daemon Docker n'était pas disponible ; il n'est pas requis par la procédure manuelle du README | Continuer sans Docker Compose, comme demandé par le README |
| 2 | Lire `git show v0-baseline:README.md` jusqu'à la fin et vérifier le modèle dans le tag | Incluse dans les 3 min 40 s observées | Les commandes et prérequis ont été identifiés ; le modèle annoncé est présent | Les variables du README sont des exemples vides dans le dépôt ; les accès Firebase/Cloudinary sont requis par la configuration décrite | Pas de valeur secrète disponible ou utilisée durant cette tentative |
| 3 | Créer un worktree isolé (`git worktree add .measure-v0 v0-baseline`) | Moins d'une seconde | Échec avant la création du worktree | Écriture refusée dans `.git/worktrees` | Extraire une copie du contenu du tag dans un dossier temporaire, sans modifier les fichiers suivis |
| 4 | Extraire le contenu de `v0-baseline` dans `.measure-v0` | Environ 6 s | Copie temporaire du tag créée pour l'essai | Cette préparation n'est pas une étape du README ; elle a été nécessaire à cause de l'accès `.git` refusé | Poursuivre dans cette copie sans Docker ni modification du code |
| 5 | Depuis la copie v0, exécuter `npm install` | Environ 70 s | Installation non terminée | `npm error Exit handler never called!`; npm indique d'abord ne pas pouvoir écrire son journal dans le cache utilisateur | Relancer la même commande après autorisation d'exécution hors bac à sable |
| 6 | Relancer `npm install` sans changer la commande | Environ 74 s | Échec à nouveau ; l'installation frontend reste incomplète | Même erreur npm : `Exit handler never called!`. Cette fois le journal est signalé dans le cache npm utilisateur | Arrêt : le README ne donne pas de procédure de dépannage pour cette erreur. Une investigation ou une modification de l'environnement sortirait du protocole de mesure demandé |

Les durées des étapes 1 à 4 n'ont pas été chronométrées individuellement au moment de l'essai ; elles ne sont pas estimées séparément. La durée totale observée ne permet pas de mesurer le démarrage de l'application.

## 5. Bilan quantitatif

- Étapes manuelles consignées : **6**, dont les étapes 1 à 4 sont la préparation de l'essai et les étapes 5 à 6 sont les commandes d'installation prescrites.
- Temps écoulé de la session jusqu'à l'arrêt : **environ 3 min 40 s** ; ce n'est pas un temps jusqu'à l'écran de connexion.
- Temps cumulé des deux exécutions de `npm install` : **environ 2 min 24 s**.
- Temps d'installation et de démarrage complet : **non mesuré**.
- Erreurs de commande d'installation pendant l'essai initial : **2** (deux échecs de `npm install`) ; la tentative du 05/12 en ajoute **2**. Échec de préparation Git : **1** (worktree refusé par les permissions).
- Blocages empêchant de poursuivre selon le README : **1**, l'installation npm qui échoue de nouveau.
- Comptes externes indiqués comme prérequis : **2** — Firebase et Cloudinary. Aucun compte n'a été créé ou utilisé pendant cet essai.
- Services externes indiqués par le README : **Firebase (Firestore et authentification)** et **Cloudinary**. Aucun accès à ces services n'a été testé.
- Page de connexion affichée : **non**.

## 6. Difficultés rencontrées

1. Le worktree Git ne pouvait pas être créé à cause des permissions d'écriture sur `.git`. Il a fallu préparer une extraction temporaire du tag pour essayer la version v0 sans utiliser les fichiers courants de `develop`.
2. `npm install` a échoué deux fois avec une erreur interne npm. La première exécution n'a pas pu écrire son journal dans le cache utilisateur ; la seconde a encore échoué après autorisation d'accès. Comme les dépendances frontend n'étaient pas installées, `npm run dev` n'a pas été lancé.
3. La tentative s'est arrêtée à cette étape. Les commandes backend, la configuration des variables et l'accès Firebase/Cloudinary n'ont donc pas été testés. Le moteur Docker arrêté n'a pas causé le blocage, car le README décrit un lancement sans Docker.

Pour un nouvel utilisateur, l'erreur npm empêche d'atteindre les commandes suivantes et ne fournit pas, à elle seule, une marche à suivre dans le README. L'expérience complète reste à mesurer sur un poste où `npm install` peut aboutir.

### Nouvelle tentative du 05/12/2026

Cette tentative séparée a été faite dans une nouvelle extraction propre du tag `v0-baseline`, sans modifier le dépôt ni son code. La première tentative de création du processus npm depuis le dossier temporaire avant son extraction a échoué au niveau de l'environnement d'exécution ; elle n'a pas exécuté le README et n'est pas comptée comme une étape d'installation.

| Action | Durée observée | Résultat |
|---|---:|---|
| `npm install` dans la copie propre, accès normal | Environ 68 s | Échec : `npm error Exit handler never called!`; npm ne peut pas écrire son journal dans le cache utilisateur |
| Même commande, accès étendu au cache utilisateur | Environ 74 s | Échec : `npm error Exit handler never called!`; cette fois un journal npm a été créé |

La tentative répétée ajoute **2 échecs npm**. Elle confirme que l'erreur ne se résout pas en autorisant l'accès au cache. Elle n'a pas permis d'atteindre `npm run dev` ni les commandes backend. Les deux nouvelles durées sont séparées de la mesure initiale ; elles ne constituent toujours pas un temps total d'installation.

## 7. Conclusion

La mesure v0 est **incomplète** : quatre exécutions de `npm install` sur deux essais propres ont échoué avec la même erreur npm, dont une tentative avec accès étendu au cache. L'application n'a pas démarré. Le temps observé de 3 min 40 s décrit uniquement la session initiale jusqu'au blocage, pas le temps requis pour installer l'application. Les installations Python, le lancement du backend, la connexion aux services externes et l'affichage de la page de connexion restent non mesurés.

Une future mesure avec Docker Compose pourra vérifier si le démarrage est plus reproductible, mais aucune comparaison n'est possible avant d'avoir une mesure v0 complète et comparable.
