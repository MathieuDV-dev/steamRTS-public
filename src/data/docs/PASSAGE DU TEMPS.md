Avec une vitesse de **3 heures en jeu = 1 seconde en temps réel**, voici le récapitulatif !

Je pars sur une base de 30 jours par mois, 3 mois par saison et 365 jours par année.

| Temps en jeu | Temps réel |
|---|---:|
| 3 heures | 1 seconde |
| 1 journée | 8 secondes |
| 1 semaine | 56 secondes |
| 1 mois (30 jours) | 4 minutes |
| 1 mois et demi | 6 minutes |
| 1 saison (3 mois) | 12 minutes |
| 1 année (365 jours) | 48 min 20 sec |
| 1,5 ans | 1 h 12 min 30 sec |
| 2 années | 1 h 36 min 40 sec |

**En résumé :** avec cette vitesse, les joueurs peuvent traverser deux années en jeu en environ 1 h 37 de temps réel.

## Distances

**1 distance = 1 journée de trajet** (aller simple, à pied, sans équipement) : distance 2 = 2 jours = 16 secondes, distance 7 = 1 semaine = 56 secondes.

Les fichiers de données n'écrivent que la **distance** (`expeditions.json`, `partners.json`…), jamais une durée en secondes : tout le calcul est dans `engine/systems/distance.ts`.

`durée d'un aller = distance × jours par distance × 24 h ÷ heures par seconde ÷ vitesse ÷ facteur d'infrastructure`

- Les deux réglages sont dans `game.json > time` : `hoursPerSecond` (3) et `daysPerDistance` (1).
- La **vitesse** est celle des unités (bottes, monture…) ; pour un groupe, la plus lente.
- L'**infrastructure** (sentier, route, rail) passe par `infrastructureFactor` : toujours 1 pour l'instant, c'est le seul endroit à compléter quand elles existeront.
- Un gisement exploité à distance livre à chaque **aller-retour** des ouvriers : distance 2 = une livraison toutes les 32 secondes.
- Les textes disent le temps du jeu puis le temps réel : « 2 jours (16 secondes) ».
