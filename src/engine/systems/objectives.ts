/*
 * SYSTÈME : OBJECTIFS
 *
 * Un scénario a une LISTE d'objectifs (data/json/scenarios/*.json > objectives) et une règle de victoire (`victory` : "all" = tous, défaut ;
 * "any" = un seul suffit). Chaque objectif accompli est mémorisé (world.objectivesDone) : il le reste, même si le stock baisse ensuite.
 *
 * Deux familles :
 *  - objectifs d'ÉTAT, regardés à chaque tick : build (bâtiments construits), survive (temps de la carte), stock (une ressource en stock) ;
 *  - objectifs COMPTÉS, qui écoutent un SIGNAL du jeu (systems/signals.ts) : recruit (signal « recruit »), defeat (« combat.end »),
 *    reach (« arrive »), et `signal` qui écoute n'importe lequel (`on`, `match`, `count`). Le compteur est world.objectiveProgress.
 *    Un signal qui n'est pas encore émis par le jeu (une expédition, plus tard) s'écrit déjà avec `signal` : aucun code à ajouter.
 *
 * Pour ajouter un type d'objectif :
 *   1. l'ajouter à `ObjectiveDef` (types.ts) ;
 *   2. d'état : un `case` dans isMet() ; compté : un `case` dans counting() ;
 *   3. un `case` dans describeItem() + le texte dans src/locales/<langue>/objectives.json (item.<type>), dans CHAQUE langue ;
 *   4. sa validation dans data/loader.ts.
 */
import type { GameContext } from "../context";
import type { ObjectiveDef, SignalMatch, World } from "../types";
import { matches, type LazyParams, type Lineage, type SignalParams } from "./signals";
import { joinList, t } from "../../i18n";
import { phaseTime } from "../phaseTime";

/** Le nom d'un objectif : son `id`, sinon son numéro dans la liste ("1", "2"…). */
export const objectiveId = (o: ObjectiveDef, index: number): string => o.id ?? String(index + 1);

/** Le signal qu'écoute un objectif compté (et combien de fois il faut le voir), ou null pour un objectif d'état. */
export function counting(o: ObjectiveDef): { on: string; match?: SignalMatch; count: number } | null {
	switch (o.type) {
		case "recruit":
			return { on: "recruit", match: { unit: o.unit }, count: o.count ?? 1 };
		case "defeat":
			return { on: "combat.end", match: { outcome: "victory", ...(o.enemy ? { enemy: o.enemy } : {}) }, count: o.count ?? 1 };
		case "reach":
			return { on: "arrive", match: { cell: o.cell.toUpperCase(), ...(o.unit ? { unit: o.unit } : {}) }, count: 1 };
		case "signal":
			return { on: o.on, match: o.match, count: o.count ?? 1 };
		default:
			return null;
	}
}

const isDone = (w: World, id: string): boolean => w.objectivesDone?.includes(id) ?? false;
const progressOf = (w: World, id: string): number => w.objectiveProgress?.[id] ?? 0;
const builtCount = (w: World, building: string): number => w.buildings.filter((b) => b === building).length;

/** Les conditions de l'objectif sont-elles remplies à cet instant ? (le résultat est mémorisé par updateObjectives) */
function isMet(w: World, o: ObjectiveDef, id: string): boolean {
	switch (o.type) {
		case "build":
			return builtCount(w, o.building) >= (o.count ?? 1);
		case "survive":
			return phaseTime(w) >= o.duration;
		case "stock":
			return (w.stock[o.resource] ?? 0) >= o.amount;
		default:
			return progressOf(w, id) >= (counting(o)?.count ?? 1);
	}
}

/** La victoire du scénario : tous les objectifs accomplis (`all`), ou au moins un (`any`). */
export function isWon(w: World): boolean {
	const list = w.def.objectives;
	const n = list.filter((o, i) => isDone(w, objectiveId(o, i))).length;
	return w.def.victory === "any" ? n > 0 : n === list.length;
}

/**
 * Un signal du jeu vient d'avoir lieu (appelé par Game.signal) : les objectifs comptés qui l'écoutent avancent.
 * Les paramètres ne sont calculés que si un objectif écoute ce signal.
 */
export function countSignal(w: World, name: string, params: LazyParams, lineage?: Lineage): void {
	if (w.objectiveDone) return;
	let p: SignalParams | undefined;
	w.def.objectives.forEach((o, i) => {
		const c = counting(o);
		const id = objectiveId(o, i);
		if (!c || c.on !== name || isDone(w, id)) return;
		p ??= typeof params === "function" ? params() : params;
		if (!matches(c.match, p, lineage)) return;
		(w.objectiveProgress ??= {})[id] = progressOf(w, id) + 1;
	});
}

/**
 * À chaque tick : marque les objectifs nouvellement accomplis et le dit (sauf quand c'est la victoire : la fin du scénario
 * l'annonce). Retourne vrai si le scénario est gagné.
 */
export function updateObjectives(ctx: GameContext, w: World): boolean {
	const done = (w.objectivesDone ??= []);
	const fresh: { o: ObjectiveDef; id: string }[] = [];
	w.def.objectives.forEach((o, i) => {
		const id = objectiveId(o, i);
		if (done.includes(id) || !isMet(w, o, id)) return;
		done.push(id);
		fresh.push({ o, id });
	});
	const won = isWon(w);
	if (!won)
		for (const { o, id } of fresh) {
			const left = w.def.objectives.length - done.length;
			ctx.say(t("objectives:done", { objective: describeItem(ctx, w, o, id, false), left: t("objectives:left", { count: left }) }));
		}
	return won;
}

/* ---------- Textes ---------- */

/** Un objectif en une proposition (« construire 1 ferme (10 or, 5 bois chacune) »), avec où il en est si `progress`. */
function describeItem(ctx: GameContext, w: World, o: ObjectiveDef, id: string, progress: boolean): string {
	const text = itemText(ctx, o, id);
	const more = progress ? progressText(w, o, id) : "";
	return more ? t("objectives:withProgress", { objective: text, progress: more }) : text;
}

function itemText(ctx: GameContext, o: ObjectiveDef, id: string): string {
	if (o.text) return o.text; // un texte écrit pour ce scénario (src/locales/<langue>/scenarios.json > objectives.<id>.text)
	switch (o.type) {
		case "build": {
			const b = ctx.data.buildings[o.building];
			const cost = joinList(Object.entries(b.cost).map(([k, n]) => t("common:amountOf", { amount: n, label: ctx.data.resources[k].label })));
			return t("objectives:item.build", { n: o.count ?? 1, building: b.label, cost });
		}
		case "survive":
			return t("objectives:item.survive", { duration: t("common:seconds", { count: o.duration }) });
		case "stock":
			return t("objectives:item.stock", { amount: o.amount, resource: ctx.data.resources[o.resource].label });
		case "recruit": {
			const count = o.count ?? 1;
			const u = ctx.data.units[o.unit];
			return t("objectives:item.recruit", { count, unit: count > 1 ? (u.labelPlural ?? u.label) : u.label });
		}
		case "defeat": {
			const count = o.count ?? 1;
			return o.enemy ? t("objectives:item.defeatEnemy", { count, enemy: ctx.data.enemies[o.enemy].label }) : t("objectives:item.defeat", { count });
		}
		case "reach":
			return o.unit
				? t("objectives:item.reachUnit", { cell: o.cell.toUpperCase(), unit: ctx.data.units[o.unit].label })
				: t("objectives:item.reach", { cell: o.cell.toUpperCase() });
		case "signal":
			return t("objectives:item.signal", { id }); // pas de texte écrit pour ce scénario : à défaut, son nom
	}
}

/** « il reste 8 secondes », « 1 sur 3 »… ; vide quand il n'y a rien à ajouter. */
function progressText(w: World, o: ObjectiveDef, id: string): string {
	switch (o.type) {
		case "survive":
			return t("objectives:progress.left", { left: t("common:seconds", { count: Math.max(0, Math.ceil(o.duration - phaseTime(w))) }) });
		case "stock":
			return t("objectives:progress.count", { done: Math.min(w.stock[o.resource] ?? 0, o.amount), total: o.amount });
		case "build": {
			const total = o.count ?? 1;
			return total > 1 ? t("objectives:progress.count", { done: Math.min(builtCount(w, o.building), total), total }) : "";
		}
		default: {
			const total = counting(o)?.count ?? 1;
			return total > 1 ? t("objectives:progress.count", { done: Math.min(progressOf(w, id), total), total }) : "";
		}
	}
}

/** Ce que dit la touche O : l'objectif (un seul), ou la liste avec ce qui est fait. */
export function describeObjective(ctx: GameContext, w: World): string {
	if (w.objectiveDone) return t("objectives:none");
	const list = w.def.objectives;
	if (list.length === 1) return t("objectives:single", { objective: describeItem(ctx, w, list[0], objectiveId(list[0], 0), true) });
	const entries = list.map((o, i) => {
		const id = objectiveId(o, i);
		return isDone(w, id)
			? t("objectives:entryDone", { n: i + 1, objective: describeItem(ctx, w, o, id, false) })
			: t("objectives:entry", { n: i + 1, objective: describeItem(ctx, w, o, id, true) });
	});
	return t(w.def.victory === "any" ? "objectives:any" : "objectives:all", { list: entries.join(" ") });
}
