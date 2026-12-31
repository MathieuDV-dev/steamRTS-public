# Soins et portée des effets (heal, scope)

`{ "type": "heal", "amount": 1, "everySeconds": 8 }` : 1 PV par jour (8 s) aux unités blessées et à l'arrêt, à portée.

`scope` (seulement pour `heal` et `modifier`) : `"local"` (la case du bâtiment, défaut de `heal`), `"region"` (la carte,
défaut de `modifier`), `"global"` (toutes les cartes). La case est notée à la fin du chantier (`world.buildingSites`) ;
sans note, le bâtiment est au campement. Seule la carte en cours avance, donc seules ses unités sont soignées.
Un bâtiment peut avoir plusieurs effets dans sa liste, chacun avec sa portée.
