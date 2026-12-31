# Déclencher des évènements : l'heure, une action du joueur, un tutoriel

Un scénario (`scenarios/*.json > events`) dit **quand** un évènement (défini dans `events.json`) se déclenche. Trois façons :

```json
"events": [
  { "id": "loups-1", "event": "attaque-loups", "at": 30 },
  { "id": "tuto-1",  "event": "tuto-intro",    "at": 1 },
  { "id": "tuto-4",  "event": "tuto-bravo",    "on": "harvest.start", "match": { "resource": "gold" }, "after": "tuto-1" }
]
```

| Champ | Rôle |
| --- | --- |
| `id` | unique dans le scénario ; sert de mémoire (`world.fired`, **sauvegardé**) et de nom pour `after` |
| `event` | l'évènement de `events.json` |
| `at` | l'heure de la carte, en secondes |
| `on` | un **signal** (tableau plus bas) ; à la place de `at` |
| `match` | filtre sur les paramètres du signal : `{ "unit": "ouvrier" }`, ou une liste `{ "resource": ["gold", "wood"] }` |
| `after` | un id, ou une liste d'ids : l'évènement n'écoute rien tant qu'ils ne se sont pas déclenchés (ou n'ont pas été passés) |

Un évènement ne se déclenche **qu'une fois**. Le chargeur vérifie tout au démarrage : signal inconnu, `after` inexistant,
boucle d'`after`, id en double.

## Les signaux

Ils sont émis par le jeu quand la chose **se produit**, pas quand l'ordre est donné : un ordre donné pendant la pause puis annulé (Z)
ne consomme donc rien.

| Signal | Paramètres | Quand |
| --- | --- | --- |
| `select` | `kind` (type d'unité, ou `group`) | une unité ou un groupe est sélectionné |
| `harvest.start` | `unit`, `resource` (`gold`…), `node` (id du gisement) | l'ouvrier **commence** à récolter (à chaque voyage) |
| `harvest.deposit` | `unit`, `resource` | un ouvrier dépose sa récolte au campement |
| `build.start` | `building`, `unit` | le chantier démarre (premier tick de travail) |
| `build.done` | `building` | un bâtiment est terminé |
| `arrive` | `unit`, `cell` (`B2`), `place` (id du lieu, ou vide) | une unité arrive au bout de son chemin |
| `discover` | `cell`, `unit` | une case inconnue vient d'être découverte |
| `recruit` | `unit` | une recrue arrive au campement |
| `upgrade` | `tool` | une amélioration est achetée |
| `combat.end` | `outcome` (`victory`, `defeat`, `fled`), `enemy` | un combat est terminé (après « Continuer ») |
| `menu.open` | `menu` (`actions`, `harvest`, `goto`, `build`, `recruit`, `upgrades`) | un menu s'ouvre (F2 = `actions`) |
| `help.open` | — | l'aide F1 s'ouvre |
| `event.done` | `event` (id dans `events.json`) | un dialogue a reçu sa réponse |
| `trade.done` | `partner`, `resource`, `gold` | un convoi de commerce est rentré et a livré (voir [COMMERCE.md](./COMMERCE.md)) |

Les **objectifs** d'un scénario écoutent aussi ces signaux (`recruit`, `defeat`, `reach`, `signal` : voir [OBJECTIFS.md](./OBJECTIFS.md)).
Émis par le jeu aujourd'hui : `build.done`, `recruit`, `arrive`, `combat.end` et `event.done` ; les autres sont déclarés et attendent d'être émis
(`signal(ctx, "nom", {…})` à l'endroit où la chose se produit).

**Ajouter un signal** : son nom dans `SIGNALS` (`engine/systems/signals.ts`), puis `signal(ctx, "nom", { paramètres })` à l'endroit
où la chose se produit. Les paramètres peuvent être une fonction `() => ({…})` : elle n'est appelée que si quelqu'un écoute.

Pendant la **pause**, seuls `select`, `menu.open`, `help.open` et `upgrade` passent (ce ne sont pas des ordres annulables).

## Les trois types d'évènement

```json
// events.json
"tuto-intro":  { "type": "dialog", "log": true, "options": [ {}, { "effects": [{ "type": "skipEvents", "prefix": "tuto-" }] } ] },
"tuto-select": { "type": "hint" }
```

- **`dialog`** : un texte et des boutons ; le jeu s'arrête. `"log": true` écrit aussi titre et texte dans le **journal** (touche J), pour
  les relire. Un dialogue réveillé pendant qu'un **menu est ouvert** (F2…) attend sa fermeture ; un dialogue déjà ouvert fait
  attendre le suivant (file d'attente) au lieu d'être écrasé.
- **`hint`** : une phrase dite et écrite dans le journal, **sans dialogue** : le jeu continue. À préférer pour « bravo » et les rappels.
- **`attack`** : un combat, comme avant.

Un choix de dialogue peut avoir `effects`, dont **`{ "type": "skipEvents", "prefix": "tuto-" }`** : tous les évènements de la carte dont
l'id commence par `tuto-` sont passés. Ils n'écoutent plus rien et ne se déclencheront jamais (ceux qui les attendaient, hors préfixe,
se mettent alors à écouter).

## Les textes : langue et touches

Les textes sont dans `src/locales/<langue>/events.json`, **dans chaque langue** (le test de parité l'exige) :

```json
"tuto-intro": {
  "title": "Bienvenue",
  "text": "Pour choisir un ouvrier, appuyez sur {key:select-next}. Puis {key:F2} ouvre le menu de ses actions.",
  "options": [ { "label": "Continuer" }, { "label": "Passer le tutoriel", "result": "Tutoriel passé." } ]
},
"tuto-select": { "text": "Ouvrier choisi. {key:F2} : ses actions." }
```

`{key:select-next}` donne le nom de la touche **dans la langue en cours** (« Alt + flèche droite » / « Alt + right arrow »). On écrit
l'identifiant de l'action de `input/keymap.ts` (`harvest`, `build`, `select-next`, `pause`…), ou `{key:F1}`, `{key:F2}`, `{key:Escape}`.
Remappage : changer les `keys` dans `keymap.ts` **et** le `shown` dans `locales/<langue>/keymap.json` ; tous les textes suivent.
`signals.test.ts` vérifie que chaque `{key:…}` des textes du jeu existe, dans chaque langue.

## Exemple : un début de tutoriel

```json
"events": [
  { "id": "tuto-1", "event": "tuto-intro",  "at": 1 },
  { "id": "tuto-2", "event": "tuto-select", "on": "select", "match": { "kind": "ouvrier" }, "after": "tuto-1" },
  { "id": "tuto-3", "event": "tuto-menu",   "on": "menu.open", "match": { "menu": "actions" }, "after": "tuto-2" },
  { "id": "tuto-4", "event": "tuto-bravo",  "on": "harvest.start", "after": "tuto-2" },
  { "id": "tuto-5", "event": "tuto-depot",  "on": "harvest.deposit", "after": "tuto-4" }
]
```

**Conseil** : ne mettre dans `after` que ce qui est **indispensable**. Ici `tuto-4` attend `tuto-2` (un ouvrier est choisi), pas `tuto-3` :
une joueuse qui lance la récolte avec la touche R, sans passer par F2, ne doit pas bloquer le tutoriel. `tuto-3` est un simple
indice facultatif.

## Performance

- les évènements à l'heure sont triés : un tick ne regarde que le premier ;
- les évènements à signal sont rangés par nom : émettre un signal que personne n'écoute ne coûte qu'une lecture ;
- un évènement dont `after` n'est pas satisfait n'écoute rien ; un évènement déclenché ou passé est retiré de toutes les listes ;
- le registre est construit une fois par carte, et refait après un chargement à partir de `world.fired`.

Debug : `cdebug` (console) affiche chaque signal reçu et l'évènement qu'il réveille.
