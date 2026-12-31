# Recrutement avec durée, histoire et fiches

## Recruter (durée, file d'attente)

- Le **prix** est payé tout de suite ; l'unité arrive après `units.json > seconds` (absent ou 0 : instantané).
- Les recrutements se font **un par un**, dans l'ordre (la file est `world.recruits`, sauvegardée avec la partie).
- Les unités en cours de recrutement **comptent dans la population** : on ne peut pas dépasser la nourriture en empilant des ordres.
- En pause, un recrutement est un ordre noté : **Z** le retire et rend le prix.
- Qui recrute quoi : le campement (`town.json > levels[].recruit`) ou un bâtiment (`buildings.json > effects`, type `recruit`).
  La caserne recrute les fantassins et les fusiliers.
- Touche **N** : le menu Recruter, sans unité à sélectionner.

## Histoire (texte roleplay) et fiches

Chaque unité (`units.json`) et chaque bâtiment (`buildings.json`) peut avoir un champ `lore` : le texte d'ambiance.
Les paragraphes sont séparés par un retour à la ligne ; chaque paragraphe est une ligne à lire avec les flèches.

```json
"ouvrier": {
  "label": "Ouvrier",
  "lore": "Premier paragraphe.\nDeuxième paragraphe."
}
```

Où le lire (touche **H**, « Histoire ») :

- **C** : la fiche de l'unité sélectionnée (ou la liste des membres du groupe), sans passer par la liste **E** ;
- **E** puis Entrée sur une unité : sa fiche ;
- **N** (Recruter) puis « Lire la fiche d'une unité » : la fiche d'un type d'unité, avant de le recruter ;
- **M** : la liste des bâtiments, Entrée ouvre la fiche d'un bâtiment.

Sans `lore`, la touche H dit « Pas encore d'histoire écrite pour celui-ci. ».
Le code est dans `engine/loreMenu.ts` (le menu d'histoire) et `engine/kindSheets.ts` (les fiches).
