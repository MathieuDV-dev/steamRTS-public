# Données du jeu (JSON)

Tout le contenu JSON du jeu est dans [`../json/`](../json/). Pas de code à écrire pour ajouter une unité, un scénario ou un évènement.
Les clés qui commencent par `_` sont ignorées (c'est notre façon de mettre des commentaires dans du JSON).
Au démarrage, `loader.ts` vérifie toutes les références : une faute de frappe lève une erreur lisible
(« .json/scenarios/base.json : unité inconnue "ouvriers" »).

| Fichier                                           | Contenu                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `../json/game.json`                               | Réglages : vitesse, combat (places par ligne), autosave, audio, jokers de départ, `cheats` (codes de triche de la console)…                             |
| `../json/help.json`                               | **La documentation de la touche F1** et le texte de l'écran de départ (voir ci-dessous)                                                                 |
| `../json/resources.json`                          | `resources` (or, bois… avec `gatherSeconds` = secondes pour récolter une unité) et `foods` (pomme de terre, foin…)                                      |
| `../json/music.json`                              | musique en streaming (liens https:// ou `public/music`), playlists, musique par défaut et de combat — voir [SONS-ET-MUSIQUE.md](./SONS-ET-MUSIQUE.md)   |
| `../json/units.json`                              | Unités : PV, attaque, nourriture, capacités, **vitesse de travail et capacité de portage**, **ligne et portée au combat**, aide F1, **sons par action** |
| `../json/enemies.json`                            | Ennemis des évènements d'attaque (même bloc `combat` que les unités)                                                                                    |
| `../json/tools.json`                              | Outils (sac, pioche…) : coût, emplacement, multiplicateurs de capacité / de vitesse de travail                                                          |
| `../json/buildings.json`                          | Bâtiments : coût, durée, `producesFood`                                                                                                                 |
| `../json/town.json`                               | Niveaux de campement : emplacements max par type de bâtiment, population de base                                                                        |
| `../json/jokers.json`                             | Jokers (usage unique)                                                                                                                                   |
| `../json/events.json`                             | Évènements réutilisables (ex. `attaque-loups`)                                                                                                          |
| `../json/scenarios/*.json`                        | Un fichier par scénario (l'id = le nom du fichier)                                                                                                      |
| `../json/phases/<scénario>/<n>.json`              | Les phases d'une carte (la base) : objectifs, évènements, gisements… voir [PHASES.md](./PHASES.md)                                                      |
| `../json/scenarios/tuto-combat.json`, `rebouteux.json` | L'histoire de la base (tuto de combat, rebouteux, dispensaire) : voir [HISTOIRE-DE-BASE.md](./HISTOIRE-DE-BASE.md) |
| `../json/heroes/*.json`                           | Définitions des héros ; voir [HEROS.md](./HEROS.md)                                                                                                     |
| `../json/skills.json`, `../json/progression.json` | Compétences de combat et progression des héros                                                                                                          |
| `../json/terrains.json`, `../json/veils.json`     | Types de terrain et de vapeur                                                                                                                           |

## Ajouter un scénario

Créer `.json/scenarios/foret.json` (copier `.json/scenarios/base.json`), puis y faire pointer `next` d'un autre scénario.

```json
{
	"name": "La Forêt",
	"size": 5,
	"town": "A1",
	"fertility": { "food": "hay", "perFarm": 1 },
	"resources": [{ "id": "bois-1", "name": "Bois", "kind": "wood", "cell": "C3", "amount": 200 }],
	"units": { "ouvrier": 3 },
	"objective": { "type": "survive", "duration": 60 },
	"events": [{ "id": "loups-1", "event": "attaque-loups", "at": 20 }],
	"rewards": [{ "type": "income", "resource": "wood", "amount": 5, "everySeconds": 30 }],
	"next": null,
	"returnTo": "base"
}
```

## Types disponibles (et où ajouter les vôtres)

| Quoi                                                               | Types actuels                                                       | Ajouter un type                                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Objectif (un scénario en a une liste, `victory` : tous ou un seul) | `build`, `survive`, `stock`, `recruit`, `defeat`, `reach`, `signal` | `types.ts` (ObjectiveDef) + `engine/systems/objectives.ts` + `data/validateObjectives.ts` ; voir `OBJECTIFS.md` |
| Récompense                                                         | `income`, `joker`                                                   | `types.ts` (RewardDef) + `engine/systems/rewards.ts`                                                            |
| Évènement                                                          | `attack`                                                            | `types.ts` (EventDef) + `engine/systems/events.ts`                                                              |

## Sons

Les noms de sons (`"walk": "pieton_terre"`) sont des fichiers de `public/sounds/` sans extension
(`.ogg` puis `.mp3` sont essayés). Un son absent est ignoré, et signalé dans le journal (touche J).

## Récolte, outils et combat

```json
// .json/resources.json : temps pour récolter UNE unité avec une vitesse de travail de 1
"gold": { "label": "or", "gatherSeconds": 10 }

// .json/scenarios/*.json : un gisement riche remplace la valeur de sa ressource
{ "id": "mine-or", "kind": "gold", "cell": "B2", "amount": 100, "gatherSeconds": 5 }

// .json/units.json : statistiques de base ; les outils les multiplient
"workSpeed": 1, "capacity": 1,
"combat": { "row": "back", "reach": "ranged" }   // row : front | back ; reach : melee | ranged | flying

// .json/tools.json : un outil par emplacement (slot) et par unité
"sac": { "label": "Sac", "cost": { "wood": 3 }, "slot": "sac", "capacityMultiplier": 2 }
```

Durée d'un voyage = marche + (quantité portée × `gatherSeconds` ÷ vitesse de travail) + retour.
`melee` ne vise que la première ligne adverse ; `ranged` et `flying` visent toutes les lignes.

## Documentation F1 (`.json/help.json`)

```json
"unit": { "title": "Aide : {unit}", "sections": [
  { "heading": "Cette unité : {unitLabel}", "lines": [
    "{unitHelp}",
    "{unit} est en {cell}{where}.",
    { "when": "idle+canBuild+!atTown", "text": "Pour construire, il doit d'abord aller au campement : G puis Campement." }
  ]}
]}
```

- `noSelection` : aide quand aucune unité n'est sélectionnée ; `unit` : aide d'une unité (selon ce qu'elle fait et où elle est) ;
  `general` : sections ajoutées partout (touches générales, combat).
- `when` : `building`, `harvesting`, `moving`, `idle`, `canHarvest`, `canBuild`, `onResource`, `atTown`, `hasTools`, `toolsToBuy`.
  `"a+b"` = a ET b ; `"!a"` = contraire de a.
- `{variables}` (section `unit` seulement) : `unit`, `unitLabel`, `unitHelp`, `cell`, `where`, `capacity`, `speed`, `tools`,
  `toolsToBuy`, `row`, `reach`. Une ligne dont le texte devient vide n'est pas affichée.
- Le vocabulaire est défini dans `src/engine/helpSchema.ts` ; une variable ou condition inconnue lève une erreur au démarrage.

## Carte, découverte et vapeur

Une carte est un rectangle `width` x `height` (`size: 5` reste accepté pour un carré). Toute la carte existe, mais la joueuse
ne connaît que certaines cases ; les autres sont **inconnues** : elles n'apparaissent ni sur la carte visuelle, ni dans la lecture
(L, 5), ni dans les menus « Aller vers » et « Récolter ». Une case inconnue se **découvre pour toujours** dès qu'une unité y entre
(pas de brouillard de guerre : les cases déjà vues restent visibles).

```json
"width": 6, "height": 8,
"discovered": ["A1:E5"],
"veils": [{ "kind": "vapeur-epaisse", "cells": ["F1:F8"] }],
"defaultVeil": "vapeur-legere",
"exploration": { "radius": 0 }
```

- `discovered` : cases connues au départ (`"F3"` ou la zone `"A1:E5"`). Absent : toute la carte est connue. Le campement l'est toujours.
- `veils` / `defaultVeil` : la vapeur qui cache les cases inconnues. Types dans `.json/veils.json` : `walkable: true` (légère : on entre,
  la case se découvre) ou `false` (épaisse : refusé, la case reste inconnue, ce qu'elle cache n'est pas révélé).
  `announce` est le mot dit dans « Attention, vapeur épaisse à l'est » ; `dissipatesTo` ce que devient la vapeur quand elle se dissipe.
- `exploration.radius` : cases autour qui se découvrent aussi (0 = seulement celle où l'unité entre).
- Une rivière sous une vapeur légère se découvre quand une unité bute dessus (« Case E7 découverte : rivière… »).
- Les zones de `terrain` acceptent aussi les zones de cases : `"cells": ["E1:E3"]`.

Annonces : l'ordre de déplacement dit « case inconnue » ; l'arrivée sur une case inconnue dit « Nouvelle case découverte » ;
à l'arrêt, « Attention, case inconnue au sud et à l'ouest » (aussi avec la touche 5).
Code : `engine/systems/discovery.ts` (règles) et `engine/systems/exploration.ts` (annonces). Pour dissiper de la vapeur depuis un nouveau
mécanisme (bâtiment, récompense, tuile…) : `dissipate(ctx, ["F1:F8"])`. Tests de la console : `creveal` (tout découvrir), `cdissipe("F1:F8")`.

## Franchissement : qui peut passer où

Un terrain (`.json/terrains.json`) ou une vapeur (`.json/veils.json`) avec `walkable: false` arrête les unités, sauf celles qui listent son **id** dans `.json/units.json > canCross` : `"canCross": ["vapeur-epaisse"]` (perce-brume), `"canCross": ["riviere"]` (une future unité volante).

- Les unités prennent toujours le chemin le plus rapide qui évite ce qu'elles ne peuvent pas franchir (`engine/pathfinding.ts`, `engine/systems/passability.ts`, `engine/systems/travel.ts > planRoute`). Si la ligne droite est libre et aussi rapide, elle est gardée.
- Sur une case INCONNUE, seule la vapeur compte : la rivière qu'elle cache se découvre en butant dessus (même pour le perce-brume), puis le chemin la contourne.
- Aucun chemin : l'ordre est refusé (« Aucun chemin ne mène à C7. Une vapeur épaisse bloque le passage. »). Pendant une récolte, l'ouvrier s'arrête et le dit.
