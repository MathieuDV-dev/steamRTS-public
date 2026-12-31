# Les héros — comment en ajouter un

Un héros = **un fichier** `src/data/json/heroes/<id>.json` (le nom du fichier est l'id). Rien d'autre à toucher : le jeu le découvre
tout seul, comme les scénarios. Au démarrage, le fichier est validé : une faute est signalée avec le fichier et le champ.

Le fichier contient :

| Clé                                                                                                                                              | Rôle                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| les champs d'une **unité** (`label`, `hp`, `attack`, `food`, `canHarvest`, `canBuild`, `workSpeed`, `capacity`, `combat`, `startTools`, `help`…) | exactement comme dans `.json/units.json`                                                                                                         |
| `hero.stamina`                                                                                                                                   | endurance maximale en combat (100 de base) ; remise à fond à la fin du combat                                                                    |
| `hero.skills`                                                                                                                                    | compétences de **combat** propres au héros (ids de `.json/skills.json`) ; `se-reposer` est donnée à tous (`.json/progression.json > heroSkills`) |
| `hero.levelUp`                                                                                                                                   | gain à chaque niveau : `{ "hp": 1, "attack": 1 }`                                                                                                |
| `hero.tree`                                                                                                                                      | l'arbre de compétences : des **branches**, chacune avec des **nœuds**                                                                            |
| `groupable`                                                                                                                                      | `true` : le héros peut entrer dans un groupe militaire (un groupe fait au plus 4 unités, c'est l'équipe de combat)                               |
| `gender`                                                                                                                                         | le genre du héros, **choisi à la main** : `"male"`, `"female"` ou `"neutral"` (iel)                                                              |
| `items`                                                                                                                                          | l'équipement propre à ce héros (ajouté à `.json/tools.json`, `"bound": true` = ni retiré ni donné)                                               |

## Un nœud de l'arbre

```json
"allure-soutenue": {
  "label": "Allure soutenue",
  "maxLevel": 3,
  "cost": 1,
  "requires": [{ "node": "autre-noeud", "level": 3 }],
  "effects": [{ "target": "group", "stat": "moveSpeed", "op": "mul", "value": 1.1 }]
}
```

- `maxLevel` : nombre de niveaux ; `cost` : points par niveau (1 par défaut) ; `requires` : prérequis (optionnel).
- un effet **statistique** : `target` = `self` (le héros), `group` (son groupe) ou `supervised` (les ouvriers de l'activité qu'il
  supervise) ; `stat` = une statistique de `engine/systems/stats.ts` (`moveSpeed`, `workSpeed`, `capacity`, `terrainPenalty`, `damage`) ;
  `op` = `add` (valeur x niveau) ou `mul` (valeur puissance niveau) ; `resources` optionnel pour limiter à certaines ressources.
- un effet **compétence** : `{ "unlockSkill": "id-de-skills.json" }` débloque une action de combat quand le nœud est appris.

## Compétences de combat (`src/data/json/skills.json`)

`cost.stamina` + un `effect` : `damage` (`target` : `single` une cible, `row` une ligne entière à choisir, `all` tous les ennemis
atteignables ; `power` multiplie les dégâts) ou `restore` (rend une fraction de l'endurance). Un nouveau _type_ d'effet se code dans
`engine/combat.ts` (`useSkill`), `types.ts` (`SkillEffect`) et `data/heroData.ts` (validation).

## Où est quoi dans le code

| Fichier                                 | Rôle                                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------------- |
| `engine/systems/heroes/state.ts`        | est-ce un héros, son état (niveau, xp, points, rangs, supervision), nom, bonus de niveau |
| `engine/systems/heroes/tree.ts`         | lire l'arbre, dépenser un point                                                          |
| `engine/systems/heroes/modifiers.ts`    | ce que l'arbre change aux statistiques (branché dans `systems/stats.ts`)                 |
| `engine/systems/heroes/xp.ts`           | expérience, niveaux (combat, découverte, récompense d'évènement)                         |
| `engine/systems/heroes/skills.ts`       | quelles compétences de combat a un héros                                                 |
| `engine/systems/heroes/supervise.ts`    | affecter un héros à une activité                                                         |
| `engine/systems/heroes/group.ts`        | qui est dans le groupe d'un héros (les unités qui partagent son `groupId`)               |
| `engine/systems/heroes/describe.ts`     | les phrases lues par NVDA                                                                |
| `engine/heroMenu.ts`                    | le menu F2 > Fiche du héros                                                              |
| `engine/combat.ts`, `systems/battle.ts` | le combat (menu Compétences, endurance)                                                  |

## Points de vie

Les blessures restent d'un combat à l'autre (`unit.wounds`, sauvegardé). À 0, une unité ordinaire meurt
(`json/game.json > combat.permadeath`) ; un héros se relève avec 1 point de vie. Il n'y a pas encore de soin.
Code : `engine/systems/health.ts`.

## Expérience

- combat gagné : `.json/progression.json > xp.combatPerFoe` par ennemi (un ennemi peut avoir son propre `"xp"` dans `.json/enemies.json`) ;
- case découverte : `progression.json > xp.discovery` ;
- évènement : `{ "type": "xp", "amount": 30 }` dans les `effects` d'un choix de `events.json` (tous les héros de la carte).

Cheats (console) : `cxp()` niveau suivant du héros sélectionné et de son groupe, `cxp(3)` trois niveaux, `cheros("garreth")` ajoute un héros
sur le campement.

## Les groupes

Un héros « groupable » rejoint un groupe comme un soldat (au départ de la base : Fantassin 1, Fantassin 2 et Garreth). Le groupe se
déplace et combat d'un bloc, héros compris ; les bonus **de groupe** de l'arbre (vitesse, pas de pénalité de terrain) profitent à tous
ses membres. La fiche d'un héros : F2 sur lui ou sur son groupe (« Fiche de Garreth… », raccourci H), ou E > le groupe > Entrée sur l'unité.

## Le genre (engine/gender.ts)

- `gender` dans `units.json` ou dans un fichier de héros : `"random"` (par défaut : masculin ou féminin, tiré au sort à la création),
  `"male"`, `"female"`, `"neutral"` (iel), ou une liste `["female", "neutral"]` (tirage dans la liste). Le genre choisi est sauvegardé
  dans `unit.gender`.
- Le nom suit : « Ouvrier 1 » / « Ouvrière 2 ». Le féminin est déduit (-ier -> -ière, -teur -> -trice, -eur -> -euse, sinon + e ; un mot
  en -e ne change pas). Pour un cas particulier : `"labelFemale"` et `"labelNeutral"` dans `units.json` (le neutre vaut sinon le masculin).
- Les textes : dans le code `pronom(genre)` (il / elle / iel), `Pronom(genre)` et `accord(genre, "prêt", "prête", "prêt·e")` ;
  dans `help.json` les variables `{il}` et `{Il}`. Dans les tests, un tirage fixé à `0.5` donne toujours du masculin.

## Hériter d'un héros (`extends`)

Un héros peut dire `"extends": "<id>"` : l'id d'un autre héros (ou d'une unité de `units.json`). Son fichier n'écrit alors que ce qui change.
La fusion suit **JSON Merge Patch** (RFC 7386) et se fait sur le JSON brut, avant la localisation et la validation :

| Dans le fichier enfant | Effet |
| --- | --- |
| un objet | fusionné en profondeur avec celui du parent (`hero > tree > deplacement > nodes > allure-soutenue > maxLevel`) |
| un nombre, un texte, un booléen | remplace la valeur du parent |
| un **tableau** (`effects`, `skills`, `startTools`, `requires`) | remplace celui du parent **en entier** |
| `null` | **supprime** la clé du parent : `"pied-sur": null` retire un nœud, `"distance": null` une branche, `"hero": null` fait une unité ordinaire |

```json
{
  "extends": "garreth",
  "gender": "neutral",
  "combat": { "row": "front" },
  "hero": { "tree": { "deplacement": { "nodes": { "pied-sur": null, "allure-soutenue": { "maxLevel": 5 } } } } }
}
```

- **Les objets** (`items`) sont globaux : un enfant hérite de ceux de son parent sans les recopier, peut en ajouter (ids neufs) ou en retirer
  (`"fusil-long-canon": null`). Il ne peut pas en modifier un hérité (ce serait modifier celui du parent) : donnez-lui un autre id.
  Quand l'enfant hérite d'un objet réservé au parent (`units: ["garreth"]`), son id est ajouté à la liste `units` de l'objet.
- **Les textes** (`locales/<langue>/units.json`) : l'enfant écrit au moins son `label` ; tout champ qu'il ne donne pas (aide, histoire, noms
  des branches et des nœuds de l'arbre) est lu chez le parent. Les formes du nom (féminin, neutre, pluriel) ne s'héritent pas séparément :
  elles viennent toutes de celui qui donne le `label`.
- Les cycles et les parents inconnus sont refusés au chargement, avec le fichier fautif. Un seul niveau d'héritage reste le plus lisible.
- `extends` reste sur l'unité fusionnée (`unit.extends`) : il sert à retrouver les textes, et servira à traiter « Garreth lié » et « Garreth
  robotisé » comme des variantes de Garreth.
- **Variantes** : tout ce qui désigne un type vaut aussi pour les types qui en héritent : `match` des évènements et des objectifs,
  `who` des tuiles, `units` des modificateurs. `"garreth"` convient à « Garreth robotisé », pas l'inverse (`engine/systems/kinds.ts`).
- **Transformer** une unité en cours de partie, dans les `effects` d'un choix ou les `rewards` :
  `{ "type": "transformUnit", "from": "garreth", "to": "garreth-robot" }`. Elle garde sa case, son groupe, son niveau, son expérience et
  ses blessures ; les points d'arbre de nœuds disparus sont rendus (`engine/systems/transform.ts`).
- Code : `data/heroMerge.ts` (la fusion), `data/localize.ts > localizeUnits` (les textes hérités).
