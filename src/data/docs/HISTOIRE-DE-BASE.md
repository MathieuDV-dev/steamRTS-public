# L'histoire de la base : tuto de combat, rebouteux, dispensaire

Traduction des trois cartes Arcweave (« Base.json », « Survie - Tuto combat », « Le rebouteux ») en données du jeu.
Les mécanismes sont ceux de `PHASES.md` (phases de la base), de `HISTOIRE - choix éthiques et conséquences.md` (choix, conditions)
et de `OBJECTIFS.md` / `SIGNAUX.md` (objectifs et évènements).

```
BASE, phase 1 ── objectifs : ferme + guilde ──► expédition « histoire » ──► TUTO-COMBAT (2 x 2) ──┐
                                                                                                  │ retour : phase 2
BASE, phase 2 ── objectifs : caserne + 50 or ─► expédition « histoire » ──► REBOUTEUX (2 x 2) ────┤
                                                                                                  │ retour : phase 3
BASE, phase 3 ── objectif : construire le dispensaire  (next : PLACEHOLDER, à remplacer)  ◄───────┘
```

## Les fichiers

| Fichier | Rôle |
| --- | --- |
| `json/scenarios/base.json` | **Phase 1.** `next` = `tuto-combat` (par expédition : `nextBy`), objectifs : la ferme **et la guilde d'explorateurs** (sans elle, pas d'expédition possible). |
| `json/scenarios/tuto-combat.json` | « Survie - Tuto combat » : carte 2 x 2, pierre en B2, l'ours en B1. |
| `json/phases/base/2-leretour.json` | **Phase 2** : caserne + 50 or ; `next` = `rebouteux`. Remplace l'ancien fichier d'essai. |
| `json/scenarios/rebouteux.json` | « Le rebouteux » : carte 2 x 2, bandits, traces, rebouteux. Récompense : le choix `dispensaire`. |
| `json/phases/base/3-dispensaire.json` | **Phase 3** : construire le dispensaire. ⚠ `next` est un **placeholder** (`carriere`) : une phase doit nommer un scénario d'histoire. |
| `json/buildings.json` | Le **dispensaire** : 40 or, 30 bois, 20 s ; `requires.if` = choix `dispensaire` ; effet `heal` (1 PV / 8 s) ; catégorie `soins`. |
| `json/story.json` | Deux faits : `dispensaire` (oui) et `rebouteux-bandits` (vaincus). |
| `json/events.json`, `json/enemies.json` | Les évènements et les ennemis (`ours-malade`, `bandit`). |
| `json/town.json` | Un emplacement de dispensaire à chaque niveau de campement. |
| `locales/<langue>/…` | Tous les textes, en français et en anglais. |

Le scénario `survie.json` n'est **pas touché** : les tests s'en servent. « Survie - Tuto combat » est donc un scénario **à part**, `tuto-combat`.

## Survie - Tuto combat

- **Carte** 2 x 2, campement en A2 ; les unités envoyées en expédition y arrivent. Gisement de pierre en B2 (`pierre-tuto`).
- **L'ours** : marcher sur **B1** (tuile `case-ours`, une seule fois) ouvre l'évènement `tuto-ours`. Deux choix :
  **« Le combattre »** → combat direct contre le vieil ours malade (`ours-malade` : 250 PV, **0 dégât**, pas de joker) ;
  **« Terminer le tuto »** → on laisse l'ours en paix. Pendant le combat, **Fuir** met fin au combat sans aucune perte.
- **Fin** : 3 pierres au stock **et** l'évènement de l'ours a eu sa réponse (n'importe laquelle). Tout le monde rentre, pierres comprises.
- **Conseils** (`tuto-1` à `tuto-3`) : présentation de l'expédition (avec « Passer le tutoriel »), début de la récolte, première pierre déposée.
  « Passer le tutoriel » (ou « Terminer le tuto ») fait taire les suivants (`skipEvents`, préfixe `tuto-`).

## Le rebouteux

- **Carte** 2 x 2, campement en A1.
- **1 s** : les réfugiés (civils affamés). **10 s** : l'attaque de 3 bandits (joker **Contrebandier** possible).
- **Gagner** (combat **ou** joker) : l'évènement `rebouteux-traces` annonce des traces au sud et pose le fait `rebouteux-bandits = vaincus`.
- **Fuir ou perdre ne bloque rien** : tant que le fait n'est pas posé, les bandits reviennent à **70 s, 130 s et 190 s**.
- **Trouver le rebouteux** : une unité qui **arrive en B2** une fois les bandits vaincus (avant, il n'y a personne).
- **Victoire** à ce moment-là. La récompense pose `dispensaire = oui` ; le menu Construire propose alors le dispensaire (catégorie **Soins**).

## Le dispensaire et le soin

- Le fait `dispensaire` est la variable Arcweave `dispensaire=true`. Un « fait » est un choix à une seule option dans `story.json`.
- **Temps de jeu** (tableau Arcweave) : 1 jour = 8 secondes. « 1 PV par jour » s'écrit donc `{ "type": "heal", "amount": 1, "everySeconds": 8 }`.
- ⚠ **Le soin n'est pas encore actif.** L'effet `heal` est déclaré, validé et décrit dans la fiche du bâtiment, mais aujourd'hui
  les PV ne durent pas hors combat : il n'y a rien à soigner. Quand ils existeront, le système lira
  `effectsOfType(builtEffects(ctx), "heal")` (voir `BATIMENTS.md`, « Ce qui demande du code »).

## Ce qui a été retouché dans le code

| Quoi | Où |
| --- | --- |
| Un bâtiment peut exiger une condition d'histoire : `requires.if` (en plus de `townLevel`) | `types.ts`, `systems/effects.ts` (`requirementProblem`), `systems/expeditions.ts` (cargaison), `data/checkContent.ts` |
| Nouvel effet de bâtiment `heal` (déclaré, validé, décrit ; système à écrire) | `types.ts`, `data/checkContent.ts`, `systems/effectText.ts` |
| Un joker qui « gagne » peut enchaîner un évènement : `then.joker` | `types.ts`, `data/loader.ts`, `systems/events.ts` |
| Une attaque de 0 fait 0 dégât (avant : toujours au moins 1) | `engine/combat.ts` |

## Équilibrage : où régler

| Quoi | Où |
| --- | --- |
| Coût, durée du dispensaire, soin | `json/buildings.json` > `dispensaire` |
| PV de l'ours, force et PV des bandits, nombre de bandits | `json/enemies.json` ; `count` dans `json/events.json` > `rebouteux-bandits` |
| Pierres à récolter (3), taille du gisement (20) | `json/scenarios/tuto-combat.json` |
| Moments des bandits (10, 70, 130, 190 s) | `json/scenarios/rebouteux.json` > `events` |
| Objectifs des phases | `json/scenarios/base.json` (phase 1), `json/phases/base/2-…json`, `3-…json` |

## Écrire la suite

1. Créer le scénario (`json/scenarios/<id>.json`) comme `rebouteux.json` ; ses textes dans `locales/<langue>/scenarios.json` et `events.json`.
2. Faire pointer la phase en cours vers lui : `next` dans `phases/base/3-dispensaire.json` (le placeholder), ou une nouvelle phase 4.
3. Un nouveau « fait » pour débloquer quelque chose : une entrée dans `story.json`, une récompense `setChoice` dans le scénario,
   et `requires.if` sur le bâtiment (ou sur un effet de recrutement : `requires`).
4. Lancer `npm test` : `data.test.ts` liste les scénarios du jeu, et les textes manquants ressortent aux tests de langues.

## Les tests

`engine/__tests__/histoire.test.ts` : les données (chaîne des phases, ours, joker, dispensaire), l'ours qui ne blesse pas, le dispensaire caché puis proposé,
le tuto (sans combat, avec combat, « Passer le tutoriel »), le rebouteux de bout en bout (fuite, retour des bandits, joker, traces, B2, récompense) et
l'enchaînement base → tuto → phase 2 → rebouteux → phase 3.
