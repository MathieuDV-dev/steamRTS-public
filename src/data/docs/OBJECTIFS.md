# Les objectifs d'un scénario

Un scénario (`scenarios/*.json`) a une **liste** d'objectifs, et une règle de victoire :

```json
"objectives": [
  { "type": "build",   "building": "ferme" },
  { "type": "recruit", "unit": "fantassin", "count": 2 },
  { "id": "expedition", "type": "signal", "on": "arrive", "match": { "cell": "C5" } }
],
"victory": "all"
```

- `victory` : `"all"` (défaut) = il faut les accomplir **tous** ; `"any"` = **un seul** suffit.
- Un objectif accompli **le reste** (le stock peut redescendre ensuite). Chacun est annoncé quand il est accompli (« Objectif accompli :
  construire 1 ferme. Il reste 2 objectifs. ») ; la victoire du scénario ouvre le dialogue habituel (récompenses, scénario suivant).
- La touche **O** lit la liste : ce qui est fait (« 1. Fait : … ») et où on en est (« 2. recruter 2 fantassins, 1 sur 2. »).
- L'ancien format, un seul `"objective": { … }`, marche toujours : le chargeur en fait une liste d'un objectif.
- `id` (facultatif) : le nom de l'objectif, par défaut son numéro dans la liste (« 1 », « 2 »…). Il sert de mémoire dans la sauvegarde et de clé
  pour son texte (voir plus bas). Ne le changez pas dans un scénario déjà joué sans raison.

## Les types

Objectifs d'**état** (regardés à chaque tick) :

| Type | Champs | Accompli quand |
| --- | --- | --- |
| `build` | `building`, `count` (1) | ce nombre de bâtiments de ce type sont construits |
| `survive` | `duration` (secondes) | le temps de la carte atteint cette durée |
| `stock` | `resource`, `amount` | le stock de la carte atteint cette quantité |

Objectifs **comptés** (ils écoutent un signal du jeu, voir [SIGNAUX.md](./SIGNAUX.md)) :

| Type | Champs | Signal écouté | Compte |
| --- | --- | --- | --- |
| `recruit` | `unit`, `count` (1) | `recruit` | une recrue arrive au campement (pas à l'ordre donné) |
| `defeat` | `enemy` (facultatif), `count` (1) | `combat.end` avec `outcome: victory` | un combat gagné (contre cet ennemi, s'il est donné) |
| `reach` | `cell`, `unit` (facultatif) | `arrive` | une unité (de ce type) arrive au bout de son chemin sur cette case |
| `signal` | `on`, `match`, `count` (1) | celui que vous nommez | le nombre de fois où ce signal passe le filtre `match` |

`signal` sert à tout ce qui n'a pas de type à lui. **Une expédition** s'écrira ainsi, sans code, dès que le jeu émettra ses signaux :
`{ "id": "partir", "type": "signal", "on": "expedition.launch" }` puis `{ "id": "arriver", "type": "signal", "on": "expedition.arrive", "match": { "scenario": "suite" } }`
(il faudra seulement ajouter ces deux noms à `SIGNALS`, dans `engine/systems/signals.ts`, et les émettre).

## Les textes

Les types `build`, `survive`, `stock`, `recruit`, `defeat` et `reach` se disent tout seuls (`src/locales/<langue>/objectives.json`, clés `item.*`).
Pour un objectif de type `signal`, ou pour remplacer la phrase d'un autre, écrivez son texte **dans chaque langue** :

```json
// src/locales/fr/scenarios.json
"base": { "objectives": { "expedition": { "text": "envoyer l'expédition jusqu'à la case C5" } } }
```

La phrase est une proposition (« envoyer l'expédition… », sans « Objectif : » ni point final) : le jeu l'insère dans « Objectif : … », « 2. … ».
Sans texte, un objectif `signal` se dit « objectif expedition » (son id).

## Ajouter un type d'objectif

1. `ObjectiveDef` dans `engine/types.ts` ;
2. `engine/systems/objectives.ts` : `isMet` (état) ou `counting` (compté), puis `itemText` et, si besoin, `progressText` ;
3. le texte `item.<type>` dans `objectives.json`, dans chaque langue ;
4. la validation dans `data/validateObjectives.ts`.
