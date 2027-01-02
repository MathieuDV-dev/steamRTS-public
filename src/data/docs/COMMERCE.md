# Le commerce avec la métropole (et les autres partenaires)

Tout est dans `data/json/partners.json` ; les règles sont dans `engine/systems/trade.ts`, le menu dans `engine/tradeMenu.ts`.
La monnaie est l'**or**.

## Comment ça se joue

**M > Comptoir > Commerce avec la métropole… > Vendre / Acheter / Convois en route.** Il faut avoir construit le **comptoir**
(effet `trade` : `{ "type": "trade", "partners": ["metropole"] }` dans `buildings.json`).

- **Vendre** : les marchandises quittent le stock tout de suite ; le convoi va chez le partenaire et revient avec l'or.
- **Acheter** : l'or part tout de suite ; le convoi revient avec les marchandises.
- Le menu annonce, pour chaque lot, ce qu'il rapporte (ou coûte) et le temps de l'**aller-retour** : « Vendre 50 bois contre 4 or, retour dans 8 jours (64 secondes) ».
- Le prix est fixé au départ. À la livraison, tout va sur la carte d'où le convoi est parti, **au-delà du plafond de stockage** si besoin.
- Les convois avancent **sur toutes les cartes** : ils continuent de rouler pendant qu'on est sur une expédition. Le jeu en pause les arrête.

## Les prix

`prix d'une unité = resources.json > value × sellRate` (on vend) ou `× buyRate` (on achète). L'or reçu est arrondi vers le bas, l'or payé vers le haut.

**Saturation** : chaque unité VENDUE baisse le prix de `saturation.perUnit` (jamais sous `min`) ; il remonte de `recoverPerDay` par jour.
La métropole reste une soupape pour le trop-plein de ressources, sans devenir une machine à or. Le prix d'achat ne bouge pas.

## Ajouter un partenaire

1. Une entrée dans `partners.json` (copier `metropole`) : `distance` (en jours : 1 distance = 1 jour), `sells`, `buys`, taux, saturation, `lots`.
2. Son nom dans `locales/<langue>/trade.json > partners` (la phrase le lit : « la métropole »).
3. Le lister dans l'effet `trade` d'un bâtiment (`"partners": ["metropole", "autre"]`).

Le chargeur vérifie le fichier au démarrage (`data/validatePartners.ts`).

## Pour les évènements

- Récompense `{ "type": "units", "kind": "ouvrier", "count": 2 }` : des **renforts** arrivent au campement de la carte en cours (la métropole renvoie
  deux ouvriers). Sans prix, sans file de recrutement ; la population maximale ne les refuse pas. Ce n'est pas un recrutement : le signal `recruit` n'est pas émis.
- Signal `trade.done` (`partner`, `resource`, `gold`) : un évènement peut s'en servir (`"on": "trade.done"`, `"match": { "partner": "metropole" }`)
  pour réagir à la première livraison, par exemple.

Les **commandes** de la métropole (délais, jauge de crise) sont décrites dans [COMMANDES.md](./COMMANDES.md).

## Ce qui n'existe pas encore

Les marchands qui passent au campement, l'attaque d'un convoi, les routes et les rails qui
raccourcissent le trajet (`distance.ts > infrastructureFactor` vaut 1 pour l'instant).

Les convois sont dans `GameState` (`convoys`, `market`) : champs facultatifs, les anciennes sauvegardes se chargent sans migration.
