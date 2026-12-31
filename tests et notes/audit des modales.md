Je vais faire l’audit sans modifier le code. Je vais suivre chaque modal depuis son ouverture (F1, F2, prompt de combat, options, aide, journal, etc.) jusqu’aux rôles ARIA, au focus, aux touches et aux annonces NVDA; je distinguerai ce que le code garantit de ce qui dépend du navigateur/NVDA.

Search for `<Modal|<OptionsDialog|<.*Dialog|role="application"|aria-live|aria-modal|focus...`

Search for `<Modal|role=|aria-|tabIndex|onKeyDown|useEffect|focus\(`

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\input\\focusTrap.ts"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\input\\useKeyboard.ts"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\ui\\OptionsDialog.tsx"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\ui\\Announcer.tsx"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\ui\\leadIn.ts"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\ui\\Dialogs.tsx"
}

"Read" failed
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\ui\\TextDialog.tsx"
}
Tool execution failed: Path does not exist

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\a11y\\announcer.ts"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\**tests**\\modalReread.test.tsx"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\**tests**\\focusTrap.test.ts"
}

Read
Completed with input: {
"path": "C:\\git\\steamRTS\\src\\**tests**\\modalMenu.test.tsx"
}

Voici l’audit du code actuel, sans modification ni test NVDA réel. Le point important : **les modaux n’utilisent pas tous la même stratégie**. Et le code ne peut pas garantir à lui seul si NVDA sera en mode formulaire ou navigation.

## Comportements par fenêtre

| Fenêtre                                | Construction et focus initial                                                                                                                                                                                                                                                                             | Parcours et fermeture                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F2 — actions d’unité ou de groupe**  | `Modal.tsx`, avec `menu`. C’est un groupe sans rôle `dialog`, rendu dans `#game`, qui a `role="application"`. Les choix sont des `<div>` focalisables, pas des boutons. Le titre, l’explication et le premier choix sont annoncés ensemble à l’ouverture.                                                 | Haut/Bas parcourent titre, explication et choix. Entrée/Espace sélectionnent, les lettres déclenchent les raccourcis, et Gauche/Droite gèrent le retour et les sous-menus. **Dans l’état actuel**, Tab/Maj+Tab devraient aussi passer de choix en choix : `focusTrap.ts` inclut désormais `[data-item]`. Les tests ne couvrent toutefois que le parcours Tab des boutons, pas celui des choix de menu (`focusTrap.test.ts`). Échap revient d’un niveau ou ferme; F2 ferme le menu. |
| **Événement — « Attaque de loups ! »** | `Modal quiet`, également rendu dans `#game`. Le titre et le texte peuvent être relus avec les flèches; le focus initial va sur le premier vrai bouton, par exemple « Combattre ». Pour un événement sans panneau d’information, le titre et le texte sont annoncés par la région vocale.                  | Tab/Maj+Tab parcourent les boutons. Les flèches parcourent aussi le titre et le texte. Échap ne ferme pas le prompt : il faut répondre. F1/F2 sont ignorés pendant un prompt moteur.                                                                                                                                                                                                                                                                                               |
| **Combat**                             | Même famille `quiet` que le prompt d’événement : focus initial sur le premier bouton. Mais l’annonce du tour et du combat vient du moteur (`battle.ts`), pas de l’annonce automatique titre/texte utilisée pour les prompts sans panneau d’info. Le focus revient au premier bouton quand le tour change. | Les touches des panneaux d’information du combat sont traitées à part. Ouvrir un panneau d’info remplace temporairement le prompt par une `ListDialog`; Échap ferme ce panneau et revient au combat.                                                                                                                                                                                                                                                                               |
| **F1 — aide**                          | `Modal` normal : `role="dialog"`, `aria-modal="true"`, titre lié avec `aria-labelledby`. Le focus arrive sur le titre; le contenu garde ses titres et listes pour la navigation du lecteur d’écran.                                                                                                       | Tab mène au bouton Fermer. F1 ferme l’aide. Si une autre fenêtre est déjà ouverte, F1 ne fait rien.                                                                                                                                                                                                                                                                                                                                                                                |
| **Options**                            | `OptionsDialog.tsx` utilise `menu`, comme F2 : pas de boutons, mais des lignes focalisables. Les valeurs visuelles sont masquées à NVDA; les flèches gauche/droite changent la valeur.                                                                                                                    | Tab/Maj+Tab devraient parcourir les lignes, y compris Fermer. Échap revient au menu précédent ou ferme. Entrée ne change pas une option.                                                                                                                                                                                                                                                                                                                                           |
| **Journal et panneaux en liste**       | `ListDialog` utilise `quiet` avec un vrai `<ul>` étiqueté. Le focus arrive sur la première ligne; le titre et le texte sont masqués.                                                                                                                                                                      | Haut/Bas, Début/Fin et Page précédente/suivante parcourent les lignes. Tab passe entre la première ligne et Fermer, pas entre chaque ligne.                                                                                                                                                                                                                                                                                                                                        |
| **Flux de ressources**                 | `Modal` normal, avec résumé et vrai tableau HTML. Le focus arrive sur Fermer; le tableau est destiné à être parcouru avec les commandes de tableau du lecteur d’écran.                                                                                                                                    | Tab passe aux contrôles. Échap ferme.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Saisie de texte**                    | Fenêtre séparée, avec `role="dialog"`, `aria-modal`, un champ nommé et le focus directement dans le champ.                                                                                                                                                                                                | Tab passe entre le champ, Valider et Annuler; Entrée valide; Échap annule.                                                                                                                                                                                                                                                                                                                                                                                                         |

La gestion centralisée de Tab est dans `useKeyboard.ts` : elle bloque Tab pour éviter de sortir de la page, puis délègue le déplacement au piège de focus. Échap est également centralisé dans `App.tsx`. Les menus et options passent par des lignes spécifiques; les autres fenêtres utilisent surtout des boutons, champs ou éléments ayant `tabindex="0"`.

## Mode formulaire ou navigation NVDA

Le code **ne commande pas explicitement le mode NVDA**. Les menus F2, les options et les prompts `quiet` sont placés dans `#game[role="application"]` : l’intention est que NVDA traite ces interactions comme l’application du jeu, généralement en mode formulaire. Les fenêtres normales utilisent `role="dialog"` en dehors de cette application et conservent les contenus lisibles comme les titres ou les tableaux.

Ce sont toutefois des sémantiques et un placement du focus, pas une garantie du mode choisi : le comportement dépend aussi du navigateur, de NVDA et de ses réglages.

## Deux points à surveiller

1. **F2 devrait maintenant accepter Tab.** D’après le `focusTrap.ts` actuel, les lignes `[data-item]` sont incluses. Si les testeurs ne peuvent toujours pas passer de choix en choix, leur retour ne correspond pas au comportement attendu par cette version; le test de focus actuel ne vérifie pas ce cas.
2. Dans `Modal.tsx`, les menus utilisent `role="listitem"` **sans parent ayant `role="list"`**. C’est différent des véritables listes `<ul><li>` de `ListDialog` et des textes de relecture des prompts. Cette sémantique ARIA non conventionnelle peut contribuer à des annonces différentes selon NVDA; je la considère comme un point à examiner, pas comme une cause démontrée.

**En bref :** Tab devrait maintenant parcourir les choix dans les deux fenêtres, mais le focus initial, les rôles ARIA, l’annonce d’ouverture et les touches de navigation restent différents. Les retours des testeurs sont nécessaires pour confirmer comment NVDA interprète réellement chaque chemin.
