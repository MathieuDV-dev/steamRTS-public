# Les phases d'une carte (la base principale)

Une carte avance par **phases** : à chaque phase ses objectifs, ses évènements, ses récompenses, et le scénario d'histoire qu'elle lance.
La carte elle-même (bâtiments, unités, stock, groupes…) n'est **jamais copiée ni recréée** : seule change sa définition.

```
src/data/json/
├── scenarios/
│   ├── base.json          ← la carte ET la phase 1 (objectifs, évènements, scénario suivant)
│   └── survie.json
└── phases/
    └── base/
        ├── 2.json         ← la phase 2 de la base
        └── 3-forge.json   ← la phase 3 (le nom peut suivre le numéro)
```

- La **phase 1** est `json/scenarios/base.json`, tel quel. On n'y touche pas.
- Les **phases suivantes** sont `json/phases/<scénario>/<numéro>[-nom].json`. Les numéros se suivent sans trou (2, 3, 4…).
- Une phase ne dit que **ce qui change**. La carte, le campement, les unités de départ… restent ceux de `scenarios/base.json`.

> Le dossier `json/phases/` est celui que lit `data/index.ts` (`import.meta.glob("./json/phases/*/*.json")`), à côté de `json/scenarios/`.

## Quand passe-t-on à la phase suivante ?

Quand le **scénario d'histoire** de la phase est terminé : celui de `advanceOn`, sinon son `next`.
Tout autre scénario (une expédition de ressources, une carte générée…) revient à la base **sans changer de phase** :
on peut en lancer autant qu'on veut.

```
phase 1 : objectifs de scenarios/base.json ──► lance « survie » (next) ──► survie terminée ──► retour à la base : PHASE 2
phase 2 : objectifs de phases/base/2.json ──► lance son next          ──► terminé         ──► retour à la base : PHASE 3
expédition « mine d'or » (n'importe quand) ───────────────────► terminée         ──► retour à la base : même phase
```

Une chaîne de scénarios (A puis B puis retour) : mettre `"advanceOn": "B"` (le dernier) dans la phase, ou dans `scenarios/base.json` pour la phase 1.

## Un fichier de phase

```json
{
  "_comment": "Phase 2 : après la survie. Des bandits arrivent 60 s après le retour.",
  "objectives": [
    { "type": "build", "building": "forge" },
    { "id": "stock-or", "type": "stock", "resource": "gold", "amount": 50 }
  ],
  "victory": "all",
  "events": [
    { "id": "bandits-2", "event": "attaque-bandits", "at": 60 }
  ],
  "rewards": [],
  "next": "foret",
  "map": {
    "width": 5,
    "height": 8,
    "veils": [ { "kind": "vapeur-epaisse", "cells": ["E1:E8"] } ],
    "reveal": ["D1:D3"]
  },
  "terrain": [
    { "id": "marais", "kind": "foret", "cells": ["E4:E8"] },
    { "id": "riviere", "remove": true }
  ],
  "tiles": [
    { "id": "gouffre", "cell": "E6", "event": "monstres-au-loin", "trigger": "pass", "unique": true, "chance": 40 }
  ],
  "addResources": [
    { "id": "mine-argent", "kind": "silver", "cell": "D7", "amount": 80 }
  ]
}
```

| Champ | Rôle |
| --- | --- |
| `objectives`, `victory` | Obligatoire. Comme pour un scénario : voir `OBJECTIFS.md`. Les objectifs de la phase précédente sont oubliés. |
| `next` | Obligatoire. Le scénario d'histoire que la phase lance quand ses objectifs sont atteints. |
| `advanceOn` | Facultatif. Le scénario dont la fin fait passer à la phase suivante (défaut : `next`). |
| `events` | Les évènements de la phase, comme pour un scénario (`at`, `on`, `match`, `after` : voir `SIGNAUX.md`). Ceux de la phase précédente ne sont plus actifs. Absent : aucun. |
| `rewards` | Récompenses quand les objectifs sont atteints. Absent : aucune. |
| `map` | Facultatif. **Agrandit la carte** au début de la phase (voir plus bas). |
| `terrain` | Facultatif. **Ajoute, remplace ou retire des terrains** (voir plus bas). |
| `tiles` | Facultatif. **Ajoute, remplace ou retire des tuiles déclencheuses** (texte ou évènement quand une unité arrive sur une case). |
| `addResources` | Gisements qui **apparaissent sur la carte** au début de la phase (même forme que `resources` d'un scénario). Ils peuvent être dans les nouvelles cases. |

Une faute de frappe dans un nom de champ est signalée au chargement, avec le fichier et la liste des champs possibles.

## Agrandir la carte (`map`)

```json
"map": { "width": 5, "height": 8, "veils": [ { "kind": "vapeur-epaisse", "cells": ["E1:E8"] } ], "reveal": ["D1:D3"] }
```

- `width`, `height` : la taille de la carte **pendant cette phase**. On peut n'en donner qu'une (l'autre ne change pas). Une carte ne rétrécit jamais.
- **La carte ne grandit que vers l'est (colonnes en plus) et le sud (lignes en plus)** : les cases existantes gardent leur nom
  (C3 reste C3), les nouvelles s'ajoutent après la dernière colonne et la dernière ligne.
- Les **nouvelles cases sont inconnues** : sous la vapeur de leur zone dans `veils`, sinon sous le `defaultVeil` du scénario
  (vapeur légère par défaut). Elles se découvrent en y entrant, comme le reste de la carte. Les anciennes cases ne changent pas.
- `reveal` : des cases révélées d'emblée (une bande autour du campement, par exemple). Facultatif.
- Au retour, la joueuse entend : « La carte s'agrandit : 5 sur 8, colonnes A à E, lignes 1 à 8. »
- **Cumulatif** : une phase 3 sans `map` garde la taille de la phase 2, et ses gisements ajoutés.

## Terrains et tuiles (`terrain`, `tiles`)

Mêmes champs que dans un scénario (`terrain` : voir `json/terrains.json` et `engine/terrain.ts` ; `tiles` : voir `engine/tileData.ts`).
Les entrées se **fusionnent par id** avec celles de la carte :

| Dans la phase | Effet |
| --- | --- |
| un id **nouveau** | l'entrée est ajoutée |
| un id **qui existe déjà** (dans le scénario ou une phase précédente) | l'entrée est **remplacée**, à la même place dans la liste |
| `{ "id": "riviere", "remove": true }` | l'entrée est **retirée** (rien d'autre dans l'objet) |

```json
"terrain": [
  { "id": "riviere", "remove": true },
  { "id": "champ", "kind": "champ", "cells": ["A3:B3"] },
  { "id": "marais", "kind": "foret", "cells": ["G1:G4"] }
]
```

- **Un pont** : retirer la rivière (ou la remplacer par une zone plus petite) ouvre le passage. Les chemins sont recalculés.
- **Une zone vidée** (`"cells": []`) ne couvre plus rien : même effet qu'un retrait, mais la zone reste dans la liste.
- Les cases peuvent être dans les **nouvelles cases** de la phase (`map`).
- Une zone ou une tuile d'une phase reste **active dans les phases suivantes**, sauf si elles la retirent.
- **Ids de tuiles** : une tuile `unique` est mémorisée par son id pour toute la partie. Remplacer une tuile garde cette mémoire ;
  la retirer puis en créer une autre sous le même id aussi. Pour une tuile « neuve », prendre un id neuf.
- Le texte d'une tuile (et le nom d'un terrain, facultatif) s'écrit dans `src/locales/<langue>/scenarios.json`,
  sous `base.phases.2.tiles.<id>.text` et `base.phases.2.terrain.<id>.name`.
- Une faute (type de terrain inconnu, case hors carte, évènement inconnu, `chance` hors de 0 à 100…) est signalée au chargement,
  avec le fichier, l'id et la liste des champs possibles.

## Le temps dans une phase

`at` (évènements) et `survive` (objectifs) comptent **depuis le début de la phase**, pas depuis la création de la carte.
Le temps de la base ne s'écoule que quand on est sur la base : `"at": 60` veut donc dire « 60 secondes passées sur la base
depuis le retour du scénario ».

## À savoir

- **Ids d'évènements uniques** sur toutes les phases d'une carte : un évènement déclenché est mémorisé par son id pour toute la partie
  (`world.fired`). Le chargeur refuse un id déjà pris (par `scenarios/base.json` ou par une autre phase).
- **Ids d'objectifs** : ils peuvent se répéter d'une phase à l'autre (les objectifs sont remis à zéro au début de la phase).
- **Un objectif d'état déjà rempli au retour est accompli tout de suite** (`stock`, `build`…) : le stock et les bâtiments de la base
  sont conservés d'une phase à l'autre. Choisir des seuils au-dessus de ce que la joueuse a déjà.
- **Une phase sans fichier pour la suivante** : la base reste telle qu'elle est (objectifs accomplis, aucune erreur).
- **Sauvegarde** : seuls `world.phase` et `world.phaseStart` sont écrits (facultatifs : absents = phase 1). Pas de nouvelle version de sauvegarde.
  La taille de la carte n'est pas écrite : elle est retrouvée à partir de la phase (la définition de la carte est recalculée au chargement).
  Un agrandissement décidé par un évènement, lui, devrait être mémorisé dans le monde.

## Les textes

Aucun texte lu par la joueuse dans le JSON. Dans `src/locales/<langue>/scenarios.json`, **dans chaque langue** :

```json
"base": {
  "phases": {
    "2": {
      "name": "Après la survie",
      "intro": "Les loups sont repoussés, mais des traces de bandits ont été repérées au nord.",
      "objectives": { "stock-or": { "text": "réunir 50 pièces d'or" } },
      "resources": { "mine-argent": { "name": "Mine d'argent" } },
      "terrain": { "marais": { "name": "Le marais" } },
      "tiles": { "gouffre": { "text": "Un gouffre fume au bout du sentier." } }
    }
  }
}
```

- `name` et `intro` sont facultatifs. L'annonce au retour est « Phase 2 : Après la survie. Les loups… Objectif : … ».
  Sans nom : « Phase 2. » (voir `locales/<langue>/phases.json`).
- Les objectifs se disent tout seuls (comme dans `OBJECTIFS.md`) ; `text` sert à les reformuler, et il est obligatoire pour un objectif `signal`.
  La clé est l'`id` de l'objectif, sinon son numéro dans la liste (« 1 », « 2 »…).
- Un gisement ajouté a besoin de son `name` dans la langue (sans lui, son nom est vide).
- Les évènements restent dans `events.json` (réutilisables) et leurs textes dans `locales/<langue>/events.json`.

## Essayer une phase

1. Créer `json/phases/base/2.json` et ses textes.
2. Lancer le jeu, puis le code de triche qui gagne le scénario en cours (voir `json/game.json > cheats`) : la base se termine, « survie » commence.
3. Le même code termine « survie » : retour à la base, annonce de la phase 2, nouveaux objectifs.

## Pour le code

- `engine/systems/phases.ts` : `resolveDef` (le scénario + ce que dit la phase), `startPhase`, `enterNextPhase`.
- `engine/systems/phases.ts` fusionne aussi les terrains et les tuiles (`mergeById`) : `zonesOf` et `tilesOf` les lisent ensuite dans `world.def`.
- `engine/systems/mapGrowth.ts` : met à jour le monde quand la carte grandit (vapeur des nouvelles cases, cases révélées, chemins).
- `engine/phaseTime.ts` : le temps écoulé depuis le début de la phase.
- `data/loadPhases.ts` : lecture, validation et textes des fichiers de phase.
- `engine/systems/scenario.ts` : appelle `enterNextPhase` au retour d'un scénario.
- `save/serialize.ts` : au chargement, la définition de la phase est recollée (comme celle du scénario).
