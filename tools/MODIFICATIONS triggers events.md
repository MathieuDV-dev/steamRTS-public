# Lot « signaux » : modifications des fichiers existants

**Fichiers fournis en entier (à copier par-dessus) :**
`src/engine/context.ts`, `src/engine/systems/events.ts`, `src/engine/systems/rewards.ts`.

**Fichiers nouveaux :** `src/engine/systems/signals.ts`, `src/engine/keyText.ts`, `src/data/validateTriggers.ts`,
`src/engine/__tests__/signals.test.ts`, `src/data/SIGNAUX.md`.

**Aucun texte à traduire** : le lot n'ajoute aucune clé dans `src/locales` (ni fr ni en).

Ci-dessous, chaque modification : « Chercher » (texte exact du fichier actuel) puis « Remplacer par ». Les fichiers du moteur sont indentés
avec des **tabulations**, ceux de `input/` et `App.tsx` avec des espaces. `npx tsc --noEmit` signale tout oubli.

---

## 1. `src/engine/types.ts` (4 endroits)

**a.** Chercher :
```ts
	/** Absent : un seul bouton « Continuer ». */
	options?: ChoiceOptionDef[];
}
export type EventDef = AttackEventDef | DialogEventDef;
```
Remplacer par :
```ts
	/** Absent : un seul bouton « Continuer ». */
	options?: ChoiceOptionDef[];
	/** true : titre et texte sont aussi écrits dans le journal (touche J) : utile pour un tutoriel. */
	log?: boolean;
}
/** Indice : une phrase dite et écrite dans le journal, sans dialogue (le temps ne s'arrête pas). `title` facultatif. */
export interface HintEventDef {
	type: "hint";
	title?: string;
	text: string;
}
export type EventDef = AttackEventDef | DialogEventDef | HintEventDef;
```

**b.** Chercher : `| { type: "xp"; amount: number };` (dans `RewardDef`) → remplacer par :
`| { type: "xp"; amount: number } | { type: "skipEvents"; prefix: string };`

**c.** Chercher : `	events: { id: string; event: Id; at: number }[];` → remplacer par :
```ts
	/**
	 * Évènements du scénario : à l'heure (`at`) OU sur un signal (`on`, `match`, `after`) : voir engine/systems/signals.ts.
	 * `after` : id(s) d'évènements qui doivent s'être déjà déclenchés. Un évènement ne se déclenche qu'une fois.
	 */
	events: { id: string; event: Id; at?: number; on?: string; match?: Record<string, string | number | (string | number)[]>; after?: Id | Id[] }[];
```

---

## 2. `src/engine/game.ts` (7 endroits)

**a. Imports.** Chercher : `import { checkEvents } from "./systems/events";` → remplacer par :
```ts
import { checkEvents, dispatchSignal } from "./systems/events";
import { IMMEDIATE_SIGNALS, type LazyParams } from "./systems/signals";
```

**b. Champs.** Chercher :
```ts
	private prompt: Prompt | null = null; // dialogue bloquant en cours (jamais sauvegardé)
```
Ajouter juste après :
```ts
	/** Dialogues en attente : un dialogue ouvert pendant qu'un autre l'est, ou réveillé pendant qu'un menu est ouvert. Jamais sauvegardé. */
	private queue: Prompt[] = [];
	/** Vrai pendant l'émission d'un signal reçu quand un menu de l'interface est ouvert : les dialogues qu'il réveille attendent la fermeture. */
	private deferring = false;
```

**c. `ask`.** Chercher :
```ts
	ask(prompt: Prompt): void {
		this.prompt = prompt;
		this.refresh();
	}
```
Remplacer par :
```ts
	ask(prompt: Prompt): void {
		if (this.prompt || this.deferring) this.queue.push(prompt); // un dialogue à la fois : les autres attendent leur tour
		else this.prompt = prompt;
		this.refresh();
	}

	/** Ouvre le prochain dialogue en attente, s'il n'y en a pas d'ouvert et qu'aucun menu de l'interface ne l'est. */
	private showNext(): void {
		if (this.prompt || this.uiPaused) return;
		this.prompt = this.queue.shift() ?? null;
	}

	/**
	 * Un fait de jeu vient d'avoir lieu : réveille les évènements qui l'attendent (systems/signals.ts).
	 * Pendant la pause, seuls les signaux de navigation passent (ce ne sont pas des ordres annulables avec Z).
	 * Quand un menu est ouvert (signaux de l'interface), un DIALOGUE réveillé attend la fermeture du menu ; un indice est dit tout de suite.
	 */
	signal(name: string, params: LazyParams = {}): void {
		if (this.paused && !IMMEDIATE_SIGNALS.has(name)) return;
		this.deferring = this.uiPaused;
		try {
			dispatchSignal(this, name, params);
		} finally {
			this.deferring = false;
		}
	}
```

**d. `setUiPaused`.** Chercher :
```ts
		if (this.uiPaused === v) return;
		this.uiPaused = v;
		this.refresh();
```
Remplacer par :
```ts
		if (this.uiPaused === v) return;
		this.uiPaused = v;
		if (!v) this.showNext(); // le menu est fermé : un dialogue qui l'attendait s'ouvre
		this.refresh();
```

**e. `answerPrompt`.** Chercher : `		p.options[index]?.run();\n		this.refresh();` (dans `answerPrompt`) → remplacer par :
```ts
		p.options[index]?.run();
		this.showNext(); // le suivant, s'il y en a un et si la réponse n'en a pas ouvert un elle-même
		this.refresh();
```

**f. `load`.** Chercher (3 lignes) :
```ts
			this.dirty = false;
			this.paused = false;
```
Ajouter juste après : `			this.queue = [];`

---

## 3. Émission des signaux (une ligne chacun, plus l'import `signal`)

Dans chaque fichier : `import { signal } from "./signals";` (ou `"../systems/signals"` pour `commands/`, `"./signals"` pour `systems/`).

**`systems/harvest.ts`**
- `beginGathering` : chercher `	task.duration = gatherPlan(ctx, u, r).seconds;` → ajouter après :
  `	signal(ctx, "harvest.start", { unit: u.kind, resource: r.kind, node: r.id });`
- `depositIfAtTown` : remplacer la fonction par :
```ts
export function depositIfAtTown(ctx: GameContext, u: Unit): void {
	if (!u.carrying || !sameCell(u.cell, ctx.world.town)) return;
	const carried = u.carrying;
	depositCarried(ctx, u);
	// Quelque chose est entré au stock (pas tout, si le stock était presque plein) : « harvest.deposit »
	if (!u.carrying || u.carrying.amount < carried.amount) signal(ctx, "harvest.deposit", { unit: u.kind, resource: carried.kind });
}
```

**`systems/construction.ts`**
- `update` : chercher `	task.timer += dt;\n	if (task.timer < task.duration) return;` → remplacer par :
```ts
	if (task.timer === 0) signal(ctx, "build.start", { building: task.building, unit: u.kind }); // premier tick de travail : le chantier démarre vraiment
	task.timer += dt;
	if (task.timer < task.duration) return;
```
- chercher `	ctx.emit({ type: "note", text, cue: "built" });` → ajouter après :
  `	signal(ctx, "build.done", { building: task.building });`

**`systems/recruit.ts`** : chercher `	ctx.say(t(joined ? "recruit:joinedGroup" : "recruit:joined", vars));` → ajouter après :
`	signal(ctx, "recruit", { unit: kind });`

**`systems/upgrades.ts`** : chercher `	ctx.say(`${bought} ${who}`); // deux phrases entières, mises bout à bout` → ajouter après :
`	signal(ctx, "upgrade", { tool: id });`

**`systems/exploration.ts`**
- import : `import { inBounds } from "../grid";` → `import { cellLabel, inBounds } from "../grid";`
- chercher :
```ts
	if (parts.length === 0) return;

	if (!shouldAnnounce(ctx, u, "explore")) return;
	ctx.say(`${announcerPrefix(ctx, u)}${parts.join(" ")}`);
}
```
remplacer par (le signal part APRÈS la phrase de découverte, pour que l'indice ne la précède pas) :
```ts
	if (parts.length > 0 && shouldAnnounce(ctx, u, "explore")) ctx.say(`${announcerPrefix(ctx, u)}${parts.join(" ")}`);
	if (isNew) signal(ctx, "discover", { cell: cellLabel(u.cell), unit: u.kind });
}
```

**`systems/units.ts`**
- imports à ajouter : `import { cellLabel, sameCell } from "../grid";`, `import { listPlaces } from "../state";`, `import { signal } from "./signals";`
- chercher `		if (entered) enterTile(ctx, u, moved === "arrived");` → ajouter après (les paramètres sont calculés seulement si quelqu'un écoute) :
```ts
		if (moved === "arrived") signal(ctx, "arrive", () => ({ unit: u.kind, cell: cellLabel(u.cell), place: listPlaces(ctx.world).find((p) => sameCell(p.cell, u.cell))?.id ?? "" }));
```

**`commands/groupOrders.ts`** : dans `pick`, chercher `	if (sound) ctx.emit({ type: "sample", name: sound, x: lead!.cell.x });` → ajouter après :
`	signal(ctx, "select", { kind: entry.type === "unit" ? entry.unit.kind : "group" });`

**`systems/battle.ts`** : dans `runBattle`, avant `const finish = …`, ajouter :
```ts
	/** Le combat est vraiment terminé (après « Continuer », et après un éventuel autre groupe) : signal, puis la suite de l'évènement. */
	const end = (outcome: CombatOutcome) => {
		signal(ctx, "combat.end", { outcome, enemy: enemyId });
		onEnd?.(outcome);
	};
```
puis dans `finish` : `if (outcome !== "defeat") return onEnd?.(outcome);` → `if (outcome !== "defeat") return end(outcome);`
et `() => onEnd?.(outcome)` → `() => end(outcome)`.

---

## 4. `src/data/loader.ts` (4 endroits)

**a.** Import : après `import { checkAudio, checkMap, checkVeils } from "./validateMap";` ajouter
`import { checkTriggers } from "./validateTriggers";`

**b.** Évènement `hint` et option `log` : chercher
```ts
		} else if (e.type === "dialog") {
			need(typeof e.title === "string" && typeof e.text === "string", `events.json : "${id}" doit avoir title et text`);
```
remplacer par :
```ts
		} else if (e.type === "hint") {
			need(typeof e.text === "string", `events.json : "${id}" (hint) doit avoir un text`);
		} else if (e.type === "dialog") {
			need(typeof e.title === "string" && typeof e.text === "string", `events.json : "${id}" doit avoir title et text`);
			need(e.log === undefined || typeof e.log === "boolean", `events.json : "${id}".log doit être true ou false`);
```

**c.** Effets de choix : chercher
```ts
					else if (r.type === "joker") need(has(jokers, r.joker), `events.json : "${id}" : effet joker, joker inconnu "${r.joker}"`);
					else need(false, `events.json : "${id}" : type d'effet inconnu "${r.type}"`);
```
remplacer par (l'effet `xp` documenté mais refusé jusqu'ici est accepté, et `skipEvents` aussi) :
```ts
					else if (r.type === "joker") need(has(jokers, r.joker), `events.json : "${id}" : effet joker, joker inconnu "${r.joker}"`);
					else if (r.type === "xp") need(typeof r.amount === "number", `events.json : "${id}" : effet xp, amount doit être un nombre`);
					else if (r.type === "skipEvents") need(typeof r.prefix === "string" && r.prefix !== "", `events.json : "${id}" : effet skipEvents, prefix doit être un texte non vide`);
					else need(false, `events.json : "${id}" : type d'effet inconnu "${r.type}"`);
```

**d.** Scénarios : chercher `		for (const ev of s.events ?? []) need(has(events, ev.event), `${at} : évènement inconnu "${ev.event}"`);` → ajouter après :
`		checkTriggers(s, at, need);`

---

## 5. `src/engine/menus.ts` (identifiant des menus, pour le signal `menu.open`)

- Interface : chercher `export interface Menu {\n	title: string;` → ajouter `	/** Identifiant facultatif : le signal « menu.open » le porte (systems/signals.ts). */\n	id?: string;` après `title`.
- Ajouter `id` dans le `return` final de ces cinq fonctions (la valeur après `return {`) :
  - `harvestMenu` : `return { id: "harvest", title: t("menus:harvest.title"), …`
  - `goToMenu` (le `return` final, pas ceux du groupe ni de « aucune unité ») : `return { id: "goto", title: t("menus:goTo.title"), …`
  - `buildMenu` : `return { id: "build", title: t("menus:build.title"), …`
  - `recruitMenu` : `return { id: "recruit", title: t("menus:recruit.title"), …`
  - `equipMenu` : `return { id: "upgrades", title: t("menus:upgrades.title"), …`

## 6. `src/App.tsx` (2 endroits)

**a. F2 porte l'id « actions ».** Chercher :
```tsx
  const onF2 = () => (overlay ? overlay.kind === 'menus' && close() : openMenu(actionMenu(game)));
```
Remplacer par :
```tsx
  const onF2 = () => (overlay ? overlay.kind === 'menus' && close() : openMenu({ ...actionMenu(game), id: 'actions' }));
```

**b. Signaux de l'interface.** Chercher :
```tsx
  useEffect(() => game.setUiPaused(overlay !== null), [game, overlay]);
```
Ajouter JUSTE APRÈS (l'ordre compte : `setUiPaused(true)` doit passer avant, pour que le dialogue réveillé attende la fermeture du menu) :
```tsx

  /* ---- Signaux de l'interface : un menu ou l'aide vient de s'ouvrir (voir engine/systems/signals.ts) ---- */
  const openMenuId = overlay?.kind === 'menus' ? overlay.stack[overlay.stack.length - 1]?.id : undefined;
  useEffect(() => {
    if (openMenuId) game.signal('menu.open', { menu: openMenuId });
  }, [game, openMenuId]);
  const helpOpen = overlay?.kind === 'help';
  useEffect(() => {
    if (helpOpen) game.signal('help.open');
  }, [game, helpOpen]);
```

---

## Tests déjà périmés à connaître

Aucun test existant ne devrait changer de résultat. Seuls les tests qui fabriquent un contexte minimal (`as unknown as GameContext`)
appellent `signal(...)` : il est sans effet si le contexte n'a pas de méthode `signal` (c'est voulu).
