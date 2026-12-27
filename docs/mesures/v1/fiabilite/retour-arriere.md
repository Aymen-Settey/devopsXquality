# Retour arrière après un déploiement en échec — mesure v1 (intermédiaire)

> Mesure de L (Ala Eddine Guidara), 24/12/2026, branche `deploy/staging`. Ligne du contrat qualité : *Récupérabilité — Temps de retour à l'état sain après un déploiement en échec*, seuil **≤ 2 min** (`docs/contrat-qualite.md`, § 1). Ligne du plan d'action Fiabilité : *Aucun retour arrière* (`docs/analyse/plan-action-fiabilite.md`). Valeur v0 : **aucun mécanisme**. Non refaite dans le CD : sa machine est neuve à chaque exécution (§ 5).

## 1. Définition de la mesure

Un déploiement est lancé par `scripts/deploy.sh <tag>`. Il échoue si un service n'est pas « healthy » dans le délai `WAIT_TIMEOUT` (60 s par défaut), ou si le smoke test échoue (`/health` différent de `"status":"ok"`, frontend différent de 200, seed terminé avec un code différent de 0). Le script revient alors à la dernière version saine et refait le smoke test.

Deux durées sont mesurées par le script lui-même (`date +%s`, à la seconde) :

| Durée | Début | Fin | Rôle |
|---|---|---|---|
| **B. Indisponibilité totale** | lancement de `deploy.sh` avec la version en échec | smoke test réussi sur la version saine | **mesure comparée au seuil** : c'est le temps pendant lequel l'utilisateur ne peut pas travailler |
| A. Durée du retour arrière | détection de l'échec | smoke test réussi sur la version saine | information : durée du mécanisme seul |

B est retenue parce qu'elle compte aussi le temps d'attente avant de déclarer l'échec. A seule ne verrait pas une version qui « tourne sans répondre ».

## 2. Résultat

Deux versions en échec, construites à partir de la version saine, chacune déployée **3 fois** en alternance (série du 24/12, 19:29 → 19:38) :

| Version en échec | Comportement | Détection de l'échec | A. Retour arrière | **B. Indisponibilité totale** |
|---|---|---|---|---|
| `casse` | l'API s'arrête au démarrage (code 1) | 23 s · 16 s · 16 s | 42 s · 32 s · 30 s | **66 s · 48 s · 47 s** |
| `bloque` | le conteneur tourne, l'API ne répond jamais | 82 s · 75 s · 74 s | 33 s · 33 s · 33 s | **115 s · 108 s · 108 s** |

- **Seuil ≤ 2 min (120 s) : atteint dans les 6 essais.** Valeur la plus défavorable : **115 s**, version `bloque`.
- Les 6 retours arrière se terminent par un smoke test réussi, et `deploy.sh` sort avec le code 1 : un CD qui l'appelle passe au rouge.
- Déploiement de la version saine, pour comparaison : **45 s** (vérifié, code 0).
- Un essai de validation du script de mesure (`mesurer.sh v1-test 1`, 19:39 → 19:42) donne des valeurs du même ordre : version saine 29 s ; `casse` B = 47 s ; `bloque` B = 108 s.

**Lecture.** Le retour arrière lui-même dure environ 30 à 40 s. Ce qui fait la différence entre les deux cas, c'est le temps de détection. Une version qui plante est détectée en moins de 25 s. Une version qui ne répond jamais n'est détectée qu'à la fin du délai `WAIT_TIMEOUT` : c'est le cas le plus défavorable, et c'est lui qui fixe la marge sous le seuil.

## 3. Le délai `WAIT_TIMEOUT` : un compromis mesuré

| `WAIT_TIMEOUT` | Version `bloque`, B | Source |
|---|---|---|
| 90 s | 139 s (au-dessus du seuil) | un essai, 24/12, 19:16 |
| **60 s (défaut retenu)** | 108 à 115 s | 3 essais, § 2 |

- **Plus court**, l'échec est détecté plus tôt.
- **Trop court**, une version saine mais lente serait annulée à tort. Les déploiements sains mesurés ici prennent **29 à 45 s**, ce qui laisse une marge de 15 s au pire avec 60 s.
- **À vérifier sur la machine de staging.** Si elle démarre plus lentement que ce poste, il faudra relever `WAIT_TIMEOUT` et mesurer de nouveau B. Le délai se règle sans modifier le script (`WAIT_TIMEOUT=90 scripts/deploy.sh <tag>`).

## 4. Protocole

1. Images saines taguées `v1-test` sur la machine :
   - backend `oliveguard-backend:mesure-multistage` (construit sans cache au commit `04d1d3d`, `docs/mesures/v1/conteneurs/image-multistage.md`) ;
   - frontend construit depuis `build/multi-stage` au commit `83579bc` ;
   - émulateur construit depuis `infra/firebase-emulator`.
2. Versions en échec : `infra/mesure-v1/retour-arriere/Dockerfile.casse` et `Dockerfile.bloque`, construites à partir du backend sain. Seule la commande de démarrage change.
3. Mesure : `infra/mesure-v1/retour-arriere/mesurer.sh v1-test 3`. Il déploie la version saine, puis alterne `casse` et `bloque` 3 fois, et affiche `historique.tsv` (date, tag, résultat, durée en secondes). Les durées A et B sont lues dans le journal de `deploy.sh` (« retour à l'état sain … en A s ; B s depuis le début du déploiement »).
4. Avant la mesure, la pile locale (`compose.yaml`) est arrêtée : les deux piles publient les mêmes ports. Après la mesure : `TAG=v1-test docker compose -f infra/compose.staging.yaml down -v`.

## 5. Environnement et limites

| Élément | Valeur |
|---|---|
| Poste | Windows 11, Intel Core i7-12650H, 24 Go de RAM (le poste des mesures v0) |
| Docker Desktop | moteur 29.8.0 |
| Images | locales, déjà présentes : aucun téléchargement pendant la mesure |

- **Pas de machine de staging persistante.** Le staging tourne ici sur le poste de L. Dans le CD (`cd.yml`, job `deploiement-staging`), la machine `ubuntu-latest` est neuve à chaque exécution : `~/.oliveguard-staging/version-saine` n'existe pas, et la pile est arrêtée à la fin (`down -v`). Un déploiement en échec dans le CD fait donc passer le CD au rouge, mais sans retour arrière possible. La mesure ne peut pas être refaite là. Constaté sur l'exécution 51977244747 du CD (relancée le 27/12, verte) : le journal de `deploy.sh` affiche « déploiement de v1.0.1 (dernière version saine : aucune) ».
- **Délai d'attente du CD.** Le CD fixe `WAIT_TIMEOUT=300` (machine partagée plus lente). Avec ce délai, une version du type `bloque` ne serait détectée qu'après 300 s : sur une machine de staging persistante réglée ainsi, le seuil de 2 min ne serait pas tenu. Sur la même exécution, la version saine v1.0.1 a été « déployée et vérifiée en 117 s », contre 29 à 45 s sur ce poste, avec des images à télécharger depuis GHCR (machine neuve). Les 115 s valent pour `WAIT_TIMEOUT=60`, sur ce poste.
- **Précision à la seconde** (`date +%s`).
- **Deux types d'échec seulement.** Un échec du smoke test avec des services « healthy » (par exemple le frontend qui répond 404) est détecté plus tôt que `bloque`, juste après `up --wait`. Il n'a pas été provoqué ici.
- **Mesure intermédiaire**, faite le 24/12 sur la branche `deploy/staging`, non refaite sur `v1-final`.
