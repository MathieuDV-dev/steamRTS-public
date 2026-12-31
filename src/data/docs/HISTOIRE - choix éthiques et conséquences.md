# Choix, lois et forks d'histoire

Tout est **données** : `src/data/json/story.json` déclare les choix et les jauges, les dialogues (`events.json`) les modifient,
les conditions `if` les lisent. Le code (`engine/systems/story.ts`, `conditions.ts`) ne connaît aucun choix en particulier.

## Deux primitives

| Quoi | Exemple | Sert à |
| --- | --- | --- |
| **choix** : une option parmi une liste | `garreth` : `daemon` ou `robot` ; `heures-sup` : `non` ou `oui` | un fork d'histoire, une loi |
| **jauge** : un nombre | `demon`, `tech` (avec `min` / `max` facultatifs) | la dérive progressive (« on n'a pas le choix », encore) |

Un fait comme « le perce-brume est démasqué » est un choix à **une seule option**.
`default` : l'option retenue tant que rien n'est choisi (une loi « non » au départ). `locked: true` : une fois fait, le choix ne se
réécrit plus (un fork majeur) ; les cheats passent outre.

## Une loi = des modificateurs

Une option peut porter des `modifiers`, les mêmes que pour un objet ou un bâtiment (`stat`, `op` add / mul, `value`, `units`, `resources`).
Tant qu'elle est retenue, ils s'ajoutent aux statistiques : `valeur = (base + add) x mul`. Rien n'est stocké déjà modifié.

```json
"heures-sup": {
  "default": "non",
  "options": {
    "non": {},
    "oui": { "modifiers": [
      { "stat": "workSpeed", "op": "mul", "value": 1.25, "units": ["ouvrier"] },
      { "stat": "attractiveness", "op": "add", "value": -0.5 }
    ] }
  }
}
```

`attractiveness` (l'attractivité des civils) et `recruitSpeed` sont des statistiques **sans unité** : on les lit avec
`globalStatOf(ctx, "attractiveness", base)`. Le système qui fait arriver des civils n'existe pas encore : il lira cette valeur.
Une nouvelle statistique = une ligne dans `STATS` (`systems/stats.ts`), son nom dans `locales/<langue>/stats.json`, et un appel
`statOf` / `globalStatOf` là où elle compte (c'est ce qui a été fait pour `recruitSpeed` dans `systems/recruit.ts`).

Limite actuelle : au combat, seuls les héros lisent la statistique `damage` ; une loi qui touche les dégâts des soldats demande
une ligne de plus dans `combat.ts > allyFrom`.

## Changer un choix : les effets

Dans les `effects` d'une option de dialogue (ou les `rewards` d'un scénario ou d'une phase) :

```json
{ "type": "setChoice", "choice": "garreth", "option": "robot" },
{ "type": "addScore", "score": "demon", "amount": 2 }
```

## Lire un choix : la condition `if`

```json
{ "choice": "garreth", "is": "robot" }      { "choice": "garreth" }  (fait, quelle que soit l'option)
{ "score": "demon", "gte": 5 }              { "phase": 2 }
{ "not": C }   { "all": [C, C] }   { "any": [C, C] }
```

Où mettre `if` :

- une **option de dialogue** : l'option n'est pas proposée si la condition est fausse (s'il n'en reste aucune : « Continuer ») ;
- un **évènement de scénario ou de phase** (`events` : `at` ou `on`) :
  - à l'heure : condition fausse = l'évènement est **passé** (comme avec `skipEvents`), il ne reviendra pas ;
  - sur signal : condition fausse = il **continue d'écouter**.
  Attention : un évènement passé compte comme « déclenché » pour les `after`. Un évènement qui dépend d'un évènement
  conditionnel doit donc porter la **même condition** ;
- une **tuile** (`tiles`).

## Réagir à une décision

- `event.done` porte maintenant l'option prise si elle a un `id` : `{ "on": "event.done", "match": { "event": "dilemme", "option": "robot" } }`.
- `choice.set` est émis à chaque `setChoice` : `{ "on": "choice.set", "match": { "choice": "garreth", "option": "robot" } }`.
  Un indice (`hint`) suffit pour « Garreth commente ta décision ».

## Fork d'histoire : le patron

```
mort-garreth ─► revelation-percebrume   (effet : setChoice percebrume-demasque = oui)
             ─► dilemme-garreth
                  ├─ Lier à un démon   : setChoice garreth=daemon,   addScore demon +2
                  └─ S'allier aux androïdes : setChoice garreth=robot, addScore tech +2
```

Chaînés par `next`. Une dérive : chaque « on n'a pas le choix » fait `addScore demon +1`, et l'option « robot » porte
`"if": { "not": { "score": "demon", "gte": 5 } }` : passé le seuil, elle disparaît.

## Cheats (console)

`cchoice("garreth", "robot")` (passe outre le verrou) et `cscore("demon", 3)` pour sauter à une branche sans rejouer.

## Textes

`src/locales/<langue>/story.json` : `choices.<choix>.options.<option>.label`, lu dans le détail des bonus. Sans texte, « choix : option ».

## Code

`engine/systems/story.ts` (mémoire, `setChoice`, `addScore`, `policyModifiers`), `engine/systems/conditions.ts` (`holds`),
`data/validateStory.ts` (validation de `story.json`, des conditions et de TOUTES les récompenses). La mémoire est dans
`GameState.story`, sauvegardée sans nouvelle version de sauvegarde.
