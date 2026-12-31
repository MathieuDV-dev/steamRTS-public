# Ajouter un bâtiment, une unité à recruter, un bonus

Tout se fait dans les JSON de `src/data`, sans code. Le jeu vérifie tout au démarrage (`checkContent.ts`) : une faute de frappe
donne une erreur lisible (« buildings.json : "entrepot" effet 1 : ressource inconnue "diamant" »).

## Un bâtiment en 3 gestes

1. `buildings.json` : une entrée avec `label`, `cost`, `seconds` et une liste `effects`.
2. `town.json` : combien on peut en construire par niveau de campement (`slots`). Sans entrée, 0 : impossible à construire.
3. (facultatif) `requires: { "townLevel": 2 }` pour qu'il ne soit pas proposé au début.

## Les effets possibles

| Effet      | Exemple                                                                                        | Ce que ça fait                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `storage`  | `{ "type": "storage", "amount": { "*": 100, "gold": 0 } }`                                     | Capacité de stockage en plus. `"*"` = toutes les autres ressources ; un `0` exclut une ressource. |
| `food`     | `{ "type": "food" }`                                                                           | Population maximale en plus, comme une ferme.                                                     |
| `recruit`  | `{ "type": "recruit", "units": ["percebrume"] }`                                               | Permet de recruter ces unités (leur prix : `units.json > cost`).                                  |
| `modifier` | `{ "type": "modifier", "stat": "moveSpeed", "op": "mul", "value": 1.1, "units": ["ouvrier"] }` | Change une statistique.                                                                           |

## Les statistiques et la formule

`valeur = (base + somme des "add") x produit des "mul"`. Statistiques : `moveSpeed`, `workSpeed`, `capacity`, `terrainPenalty`
(liste dans `engine/systems/stats.ts` > `STATS`). Les mêmes modificateurs (`{ stat, op, value }`) peuvent être posés :
sur un type d'unité (`units.json > modifiers`), sur un objet (`tools.json > modifiers`) ou sur un bâtiment.

Chaque modificateur choisit lui-même :

- `"op": "add"` : on AJOUTE (`+0,5`) ; les ajouts se font d'abord ;
- `"op": "mul"` : on MULTIPLIE (`x1,5`) ; les multiplications se font ensuite, et se multiplient entre elles.
- `"units": ["ouvrier"]` : seulement ces unités (absent = toutes) ;
- `"resources": ["wood"]` : pour `workSpeed`/`capacity`, seulement ces ressources (absent = toutes).

Exemple : base 1, bottes `add +0,5`, moto `mul x1,5`, perce-brume `mul x1,5` => (1 + 0,5) x 1,5 x 1,5 = 3,375.

Les anciens champs des objets (`moveSpeedMultiplier`, `capacityMultiplier`, `harvest`…) restent valables.
La touche V propose « Détail » (en fin de liste) pour lire d'où vient chaque bonus, sans le lire automatiquement.

## Exemple complet : le campement de bûcheron (bois x1,5, 1 emplacement)

`buildings.json` : une entrée de plus.

```json
"campement-bucheron": {
  "label": "Campement de bûcheron",
  "cost": { "gold": 10, "wood": 15 },
  "seconds": 8,
  "effects": [
    { "type": "modifier", "stat": "workSpeed", "op": "mul", "value": 1.5, "units": ["ouvrier"], "resources": ["wood"] }
  ]
}
```

`town.json` : dans `slots` de chaque niveau de campement, `"campement-bucheron": 1`.

C'est tout : aucun code. Le menu Construire le propose et lit ce qu'il fait ; une fois construit, les ouvriers coupent le bois
1,5 fois plus vite (l'or n'est pas touché) ; V > Détail du travail le dit. Au démarrage, une faute de frappe
(`"workspeed"`, une ressource inconnue…) donne une erreur en clair.

- Perce-brume : `moveSpeed` x1,5 et `terrainPenalty` x0 (il ignore le ralentissement de la forêt).
- `canCross` (`units.json`) : obstacles franchis malgré tout (`"vapeur-epaisse"`, `"riviere"`…).

## Capacités de stockage

- Campement : `town.json > levels[].storage` (`{ "gold": 100, "wood": 100, "stone": 100, "*": 10 }`).
- Bâtiments : effet `storage`. Les capacités s'additionnent. Pour changer un chiffre, supprimer une ligne ou en ajouter : modifier le JSON.
- Sans `storage` dans un niveau de campement, aucune limite.
- **Le stock est propre à chaque carte** (`world.stock`) : une nouvelle carte démarre à vide ; le futur système d'expédition
  y mettra ce qu'on a choisi d'emporter. Dans le code, `state.stock` désigne le stock de la carte en cours.
- **Le plafond ne limite que ce que déposent les récolteurs.** Récompenses, revenus, cheats et (plus tard) retour d'expédition
  le dépassent : `addStock(ctx, ressource, quantité, true)`. Quand le plafond est atteint, les récolteurs s'arrêtent sur le
  campement (ils ne vident plus le gisement en allers-retours) et « Récolter » est refusé avec une phrase claire.

## Objets réservés à certaines unités

Dans `tools.json` : `"units": ["percebrume"]` = seuls ces types d'unités peuvent l'utiliser ; `"bound": true` = l'objet est
lié à son type d'unité (la moto à vapeur) : il ne se retire pas et ne se donne pas (`systems/itemRules.ts`). Aucune commande
pour retirer ou donner un objet n'existe encore : le jour où elle existera, elle appellera `unequipProblem` / `giveProblem`.

## Ce qui demande du code

Un NOUVEAU type d'effet (ex. « soigne les unités ») : l'ajouter à `BuildingEffect` (`types.ts`), à `checkContent.ts`, à
`effectText.ts`, puis écrire le système qui le lit avec `effectsOfType(builtEffects(ctx), "montype")`.
Une nouvelle statistique : une ligne dans `STATS` et un appel `statOf(ctx, unité, "nom", base)` là où elle compte.

## Rouvrir un gisement épuisé (effet reopen)

Un gisement épuisé reste sur la carte avec 0 à récolter. Un bâtiment avec l'effet reopen le rouvre :

~~~json
"puits-mine": {
  "cost": { "gold": 40, "wood": 30 }, "seconds": 15, "category": "ressources",
  "effects": [{ "type": "reopen", "amount": 150, "gatherSeconds": 6 }]
}
~~~

- Il se construit SUR un gisement épuisé et pas encore rouvert (sinon : "Aucun gisement épuisé à rouvrir ici.", rien n'est payé).
  C'est l'ouvrier qui y va, comme pour la ferme sur le champ.
- amount : la quantité à récolter après réouverture. gatherSeconds (facultatif) : un nouveau rythme pour ce gisement.
- Un gisement ne se rouvre qu'une fois.
- Les noms viennent de src/locales/<langue>/scenarios.json, sous <scénario>.resources.<id> :
  depletedName (une fois épuisé) et reopenedName (une fois rouvert). Sans eux, le nom d'origine reste.
- Pour limiter le puits plus tard (recherche, niveau de campement) : requires dans buildings.json, ou une condition dans systems/construction.ts.
- Code : systems/nodes.ts (nom, réouverture) et construction.ts (appel à la fin du chantier).

## Débloquer un bâtiment par l'histoire (requires.if) et soigner (heal)

`requires` accepte, en plus de `townLevel`, une **condition d'histoire** `if` : la même grammaire que les conditions des évènements
(`choice`, `score`, `phase`, `all` / `any` / `not` : voir « HISTOIRE - choix éthiques et conséquences.md »).
Tant qu'elle est fausse, le bâtiment n'est proposé ni dans le menu Construire ni dans la cargaison d'une expédition.

```json
"dispensaire": {
	"cost": { "gold": 40, "wood": 30 }, "seconds": 20,
	"requires": { "if": { "choice": "dispensaire" } },
	"effects": [{ "type": "heal", "amount": 1, "everySeconds": 8 }],
	"category": "soins"
}
```

- Un « fait » d'histoire est un choix à une seule option dans `story.json`, posé par une récompense `setChoice` d'un scénario, d'une phase ou d'un évènement.
- `heal` : `amount` PV toutes les `everySeconds` secondes pour les unités du campement (1 jour de jeu = 8 secondes). L'effet est déclaré,
  validé et décrit, mais **le système qui soigne n'existe pas encore** (les PV ne durent pas hors combat) : voir « Ce qui demande du code ».
- Une catégorie nouvelle (`soins`) se nomme dans `locales/<langue>/buildMenu.json` > `categories`.
- `trade` : `partners` (ids de `partners.json`) ouvre dans la fiche du bâtiment le menu de commerce avec ces partenaires (le **comptoir**). Voir [COMMERCE.md](./COMMERCE.md).
