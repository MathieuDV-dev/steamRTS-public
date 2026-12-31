# Améliorations et recrutement

## Une amélioration = un objet de `tools.json`

Un objet qui s'achète (pas de `"buyable": false`) est une amélioration. Touche **U** : le menu « Améliorations » s'ouvre,
sans qu'aucune unité soit sélectionnée. Un achat :

- se paie **une seule fois** ;
- équipe **tout de suite toutes les unités** dont le type figure dans `units` de l'objet (sans `units` : celles qui récoltent) ;
- équipe aussi **toutes les recrues suivantes** ;
- remplace l'objet de niveau inférieur du même emplacement (`slot`), et n'enlève jamais un objet meilleur.

Ajouter une amélioration = une entrée dans `tools.json`, aucun code :

```json
"epee-acier": {
  "label": "Épée en acier", "kind": "arme", "level": 2, "slot": "arme",
  "cost": { "wood": 5 }, "units": ["fantassin"],
  "attack": 6
}
```

Les **héros** auront leur propre équipement, individuel : leur type ne doit simplement pas figurer dans `units`.
Le code est dans `engine/systems/upgrades.ts` ; l'équipement individuel (`systems/tools.ts`, `equipUnitMenu`) reste disponible pour eux.

## Recruter

- Au campement, sans bâtiment : `town.json > levels[].recruit` (ex. `["ouvrier"]`).
- Avec un bâtiment : effet `{ "type": "recruit", "units": [...] }` dans `buildings.json`.
- Le prix est dans `units.json > cost`. La population maximale (nourriture) est respectée.
- Touche **N** : le menu « Recruter » s'ouvre, sans qu'aucune unité soit sélectionnée.
