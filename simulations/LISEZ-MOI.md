# Simulateur de combat

Joue des centaines de combats automatiques avec les **vraies données** du jeu (`units.json`, `tools.json`, `enemies.json`,
`skills.json`, `heroes/*.json`, `game.json > combat`) et affiche des tableaux. Changer un PV, une arme ou une compétence dans un
JSON change la simulation : il n'y a rien à retoucher dans les fichiers de simulation, sauf si vous **renommez un id**.

```bash
npm run sim                              # tous les fichiers de simulations/
npm run sim simulations/loups.json       # un seul
npm run sim -- --armes                   # tableau des armes et armures (tools.json)
```

## Un fichier de simulation

```json
{
  "runs": 1000,
  "seed": 1,
  "ai": "attaque-simple",
  "allies": { "fantassin": 2, "garreth": { "level": 5, "ranks": { "lunette-precision": 3 } } },
  "foes": [ { "enemy": "loup", "count": [2, 5, 30] } ],
  "set":  { "game.combat.rows.front": 5 },
  "vary": { "tools.epee.attack": [2, 4, 6] }
}
```

| Champ | Rôle |
| --- | --- |
| `runs` | combats par série (1000 par défaut) |
| `seed` | graine du hasard : mêmes résultats à chaque lancement (1 par défaut) ; la changer pour vérifier que le résultat n'est pas un hasard |
| `ai` | `attaque-simple` (défaut), `hasard`, `meilleure-competence` |
| `allies` | un nombre, une liste, ou un objet : `count`, `level` et `ranks` (héros), `tools` (remplace tout l'équipement), `addTools` (ajoute, un objet remplace celui du même emplacement) |
| `foes` | une liste d'ennemis : `enemy`, `count`, `row` (force `front` ou `back`). Plusieurs types possibles dans un même combat |
| `set` | retouche fixe pour toutes les séries : `{ chemin: valeur }` |
| `vary` | `{ chemin: [valeurs] }` : une série par valeur |

Toute **liste** fait varier le cas, et toutes les listes se combinent (2 listes de 3 valeurs : 9 séries ; maximum 200).

### Les chemins

- Dans les **données** : `enemies.loup.hp`, `tools.epee.attack`, `game.combat.rows.front`, `skills.tromblon.cost.stamina`…
  Le chemin doit exister : une faute de frappe est refusée. Les fichiers du jeu ne sont jamais modifiés (copie par série).
- Dans le **cas** : `allies.fantassin.addTools`, `allies.garreth.level`, `foes.0.count`, `foes.0.row` (`0` = le premier ennemi de la liste).

## Lire le rapport

- **victoire / défaite / fuite** : part des combats, avec la marge d'erreur à 95 % (`±3`). Sous 1000 combats, ne pas sur-interpréter.
- **tours**, **PV restants** (part des PV des alliés à la fin), **survivants**, **ennemis tombés** (part de l'ensemble des ennemis).
- **Actions** : combien de fois chaque action est choisie par combat, et les dégâts par usage. Une compétence « jamais utilisée »
  est probablement mal réglée (trop chère, ou moins bonne qu'une attaque normale).
- **Dégâts par allié** : qui fait le travail.
- Les `•` signalent ce qui explique un résultat : ennemis en réserve au départ, alliés sans place.

## À savoir

- **Réserve** : un ennemi en trop attend et entre dès qu'un ennemi actif tombe (c'est `combat.ts` qui le fait). Les ennemis qui
  tiennent en même temps sont limités par `game.json > combat.rows`, **ligne par ligne** : des loups tous en première ligne
  sont 3 à combattre, pas 5. Pour tester avec plus de places : `"set": { "game.combat.rows.front": 5 }`.
- **Un combat = un groupe** : tous les alliés partagent le même groupe, comme en jeu (bonus de groupe d'un héros compris).
- **Plusieurs types d'ennemis** : le jeu ne sait pas encore en mélanger dans un même combat ; le simulateur les met bout à bout.
- **Armes** : tout objet de `tools.json` peut être donné à n'importe quelle unité en simulation (même s'il est réservé à un autre
  type dans le jeu). Quand les types de dégâts et les éléments existeront dans `combat.ts`, les simulations les prendront en compte
  sans changement : seules les données changent.
- Les tests (`src/sim/__tests__`) comparent des valeurs lues dans les données, jamais des chiffres en dur. Le test « menu du tour »
  prévient si le menu de `combat.ts` change (alors : mettre à jour `rootChoices` dans `src/sim/simulate.ts`).
