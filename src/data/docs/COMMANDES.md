# Les commandes de la métropole et la jauge de crise

Réglages : `data/json/orders.json` ; règles : `engine/systems/orders.ts` (chrono, délais, livraison), `crisis.ts` (jauge), `orderItems.ts` (quantités) ;
missive et menus : `systems/ordersDialog.ts`, `engine/ordersMenu.ts` ; textes : `locales/<langue>/orders.json`.

## Le principe

La métropole demande des ressources et des soldats pour l'effort de guerre. Deux sources, une même mécanique :

- **Le chrono** : un compte à rebours caché. Quand il sonne, une commande est tirée au hasard (parmi celles dont la condition `if` est vraie).
  Le délai avant la suivante dépend de la **jauge de crise** : jauge basse, rares ; jauge haute, rapprochées (`cadence.curve`). Jamais aucune commande tant que la guerre est là.
- **Les moments précis** : la récompense `{ "type": "order", "order": "premiere-commande" }` (évènement, phase, scénario…) ouvre une commande **tout de suite**,
  même si une autre est déjà ouverte, et même hors guerre. Le chrono repart de zéro.

Une seule commande **automatique** à la fois ; les commandes manuelles s'ajoutent.

## Démarrer la guerre

Tant que le choix `guerre` de `story.json` vaut `non` (le défaut), **le chrono ne tourne pas et la crise ne monte pas**. Pour lancer la guerre au bon moment,
une récompense sur l'évènement ou la phase voulus :

```json
{ "type": "setChoice", "choice": "guerre", "option": "oui" }
```

Avant, une commande MANUELLE reste possible (un tutoriel). La condition se change dans `orders.json > active` (phase, choix, jauge…).

## Ce qui est demandé

Chaque modèle de `orders.json > orders` liste des `items` :

- `{ "resource": "wood", "share": 0.3 }` : 30 % du **stockage maximum** de la base (jamais de quantité démesurée au début), arrondi à `step` (5 par défaut) ; `min` et `max` bornent.
- `{ "resource": "gold", "amount": 100 }` : quantité fixe.
- `{ "unit": "fantassin", "count": 2 }` : des soldats (pas les héros), qui partent au front **pour de bon**.

Les ressources qu'elle n'a pas encore trouvées : le modèle n'est tiré que si sa condition `if` est vraie (`{ "phase": 3 }`…) : c'est vous qui choisissez
à partir de quand une commande peut demander du fer ou des soldats. Demander une ressource qu'on sait fabriquer mais qu'on ne récolte pas est un défi voulu.

## Le délai et le convoi

`deadlineDays` est le délai de **livraison** : le trajet du convoi compte (distance du partenaire, `systems/distance.ts`). La missive dit :
« Le convoi met 4 jours : il doit partir dans 12 jours au plus tard. »

- **Envoyer le convoi** : ce qui est demandé part tout de suite (stock et soldats). Arrivé avant la fin du délai : récompenses `onTime`.
- **Délai écoulé** (convoi parti ou non) : récompenses `failure`, la commande est close. Rien n'est retiré de plus.
- **Demander un délai** : une seule fois par commande ; `delay.days` de plus et `delay.crisis` de crise en plus.
- Le chrono et les délais ne courent que sur la **base** : pendant une expédition, tout est gelé. Les convois, eux, continuent de rouler.

Où agir : la missive (jeu en pause), **Échap > Commandes de la métropole**, ou le menu du comptoir. La touche **O** relit l'objectif, puis l'état de la
métropole (« La métropole est tendue ») et les commandes ouvertes.

## La jauge de crise

`story.json > scores > crise` (0 à 100), lue avec la condition `{ "score": "crise", "gte": 60 }`. Elle monte de `crisis.perDay` par jour (guerre seulement) et
se change avec `addScore` : `onTime` et `failure` des commandes, un raid réussi, un joker (« cadeau diplomatique »), un évènement. Le joueur n'en lit jamais le
chiffre, seulement l'état en mots.

## Pour les évènements

Signal `order.done` (`order`, `result` = `done` ou `failed`) : `"on": "order.done", "match": { "result": "failed" }` pour réagir à un échec.
Les textes de chaque commande (`titles`) sont dans `locales/<langue>/orders.json`.

## Ce qui n'existe pas encore

La conséquence d'une crise à 100 (un évènement d'histoire : à décider), les raids qui baissent la jauge (il suffit d'une récompense `addScore` sur le scénario de raid),
le rythme par niveau de difficulté.
