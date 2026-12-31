# Sons (fichiers audio)

Déposez ici vos fichiers `.ogg` (essayé en premier) ou `.mp3`, **sans toucher au code** :
le nom du fichier (sans extension) se déclare dans `src/data/json/units.json` ou `src/data/json/enemies.json`.

```json
"ouvrier": { "sounds": { "walk": "pieton_terre", "gather": "coup_de_pioche", "build": "marteau", "select": "ouvrier_oui" } }
```

| Clé      | Quand                     | Type     |
| -------- | ------------------------- | -------- |
| `walk`   | L'unité marche            | boucle   |
| `gather` | L'unité récolte           | boucle   |
| `build`  | L'unité construit         | boucle   |
| `select` | On sélectionne l'unité    | une fois |
| `attack` | L'unité attaque en combat | une fois |

Par défaut seule l'unité **sélectionnée** s'entend (`game.json > audio.hearOnlySelected`). Les boucles sont
panoramiquées : une unité en colonne A s'entend à gauche, en dernière colonne à droite.
Pour une boucle sans clic, prévoyez un fichier dont le début et la fin se raccordent.

Si un fichier est introuvable, le jeu continue et écrit la raison dans le journal (touche J), par exemple :
`Son indisponible : « pieton_terre » (.ogg absent, .mp3 absent)`.
