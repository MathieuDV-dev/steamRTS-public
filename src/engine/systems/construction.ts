/*
 * SYSTÈME : CONSTRUCTION
 *
 * Règles :
 *  - c'est un OUVRIER (canBuild) qui construit ;
 *  - l'ordre peut être donné D'N'IMPORTE OÙ : l'ouvrier va tout seul sur le bon LIEU (comme pour la récolte), puis construit.
 *    Le lieu est la case du campement, sauf pour les bâtiments listés dans data/json/terrains.json > buildable (la ferme se construit
 *    sur le champ fertile). S'il y a plusieurs cases possibles, c'est la plus proche (ou celle où l'ouvrier se trouve déjà) ;
 *  - le coût est payé et l'emplacement réservé DÈS L'ORDRE ; la construction commence à l'arrivée (task.phase : "toSite" puis
 *    "working" ; une sauvegarde ancienne n'a pas de phase : elle travaille) ;
 *  - l'ouvrier reste occupé jusqu'à la fin ; s'il est arrêté (S), même pendant le trajet, le coût est remboursé ;
 *  - le nombre de bâtiments par type est limité par le niveau du campement (data/json/town.json),
 *    constructions en cours (trajet compris) comprises : "Ferme en construction : 2 sur 3".
 */
import type { GameContext } from "../context";
import { cellLabel, parseCell, sameCell } from "../grid";
import { TERRAINS, buildSites, zonesOf } from "../terrain";
import { isDiscovered } from "./discovery";
import { describeEffects } from "./effectText";
import { effectsOf, effectsOfType, requirementProblem } from "./effects";
import { followRoute } from "./movement";
import { invalidateRoutes } from "./routeCache";
import { canReopen, reopenAt } from "./nodes";
import { supplyOf } from "./supply";
import { slotLimit } from "./town";
import { recordSite } from "./scope";
import { signal } from "./signals";
import { planRoute, routeCells, stepFn, travelSeconds } from "./travel";
import type { BuildTask, Cell, Id, Unit, World } from "../types";
import { joinList, lower, orList, t } from "../../i18n";

export const countBuilt = (w: World, key: Id): number => w.buildings.filter((b) => b === key).length;
export const countInProgress = (w: World, key: Id): number => w.units.filter((u) => u.task?.type === "build" && u.task.building === key).length;

/** Les cases (connues) où ce bâtiment peut se construire : le campement, ou les cases des terrains autorisés. */
function siteCells(ctx: GameContext, key: Id): Cell[] {
	const w = ctx.world;
	if (effectsOfType(effectsOf(ctx.data.buildings[key]), "reopen").length > 0) return w.resources.filter((r) => canReopen(w, r.cell) && isDiscovered(w, r.cell)).map((r) => r.cell); // un puits : sur un gisement épuisé
	const sites = buildSites(key);
	if (sites.length === 0) return [w.town];
	return zonesOf(w.def)
		.filter((z) => sites.includes(z.kind))
		.flatMap((z) => z.cells.map(parseCell))
		.filter((c) => isDiscovered(w, c));
}

/**
 * Où l'ouvrier va construire : sa case si elle convient et qu'il est à l'arrêt, sinon la case possible la plus proche
 * (en temps de trajet, depuis la fin de son pas en cours). null : aucune case possible ou atteignable. Sans effet de bord.
 */
export function siteTarget(ctx: GameContext, u: Unit, key: Id): Cell | null {
	const cells = siteCells(ctx, key);
	if (u.path.length === 0 && cells.some((c) => sameCell(c, u.cell))) return u.cell;
	const from = u.path.length ? u.path[0] : u.cell;
	let best: Cell | null = null;
	let bestSeconds = Infinity;
	for (const c of cells) {
		if (!routeCells(ctx, u, from, c)) continue;
		const seconds = travelSeconds(ctx, u, from, c);
		if (seconds < bestSeconds) {
			best = c;
			bestSeconds = seconds;
		}
	}
	return best;
}

/** Pourquoi aucun lieu ne convient. */
function noSiteText(ctx: GameContext, key: Id): string {
	if (effectsOfType(effectsOf(ctx.data.buildings[key]), "reopen").length > 0) return t("nodes:noDepleted");
	const sites = buildSites(key);
	if (sites.length === 0) return t("world:noRoute", { cell: cellLabel(ctx.world.town) });
	return t("buildMenu:noSite", { building: ctx.data.buildings[key].label, sites: orList(sites.map((k) => lower(TERRAINS[k].label))) });
}

/**
 * Pourquoi cette unité ne peut pas construire ce bâtiment maintenant (null = elle peut).
 * `short` : la phrase SANS le nom du bâtiment (« Il manque 10 or. »), pour une liste où le nom vient d'être lu.
 */
function problemOf(ctx: GameContext, u: Unit, key: Id, short: boolean): string | null {
	const w = ctx.world;
	const def = ctx.data.buildings[key];
	if (!ctx.data.units[u.kind].canBuild) return t("construction:cannot", { name: u.name });
	if (u.task?.type === "build") return t("construction:busy", { name: u.name });
	const locked = requirementProblem(ctx, key);
	if (locked) return locked;
	const used = countBuilt(w, key) + countInProgress(w, key);
	const limit = slotLimit(ctx, w, key);
	if (used >= limit) return short ? t("buildMenu:noSlot") : t("construction:noSlot", { label: def.label, used, limit });
	const missing = Object.entries(def.cost)
		.filter(([k, n]) => (ctx.state.stock[k] ?? 0) < n)
		.map(([k, n]) => t("common:amountOf", { amount: n - (ctx.state.stock[k] ?? 0), label: ctx.data.resources[k].label }));
	if (missing.length) return short ? t("buildMenu:missing", { items: joinList(missing) }) : t("common:missing", { label: def.label, items: joinList(missing) });
	if (!siteTarget(ctx, u, key)) return noSiteText(ctx, key);
	return null;
}

/** Phrase complète (avec le nom du bâtiment) : celle que dit un ordre refusé. */
export const buildProblem = (ctx: GameContext, u: Unit, key: Id): string | null => problemOf(ctx, u, key, false);

/** Phrase courte (sans le nom du bâtiment) : celle des lignes du menu Construire. */
export const buildProblemShort = (ctx: GameContext, u: Unit, key: Id): string | null => problemOf(ctx, u, key, true);

export function startBuild(ctx: GameContext, u: Unit, key: Id): void {
	const problem = buildProblem(ctx, u, key);
	if (problem) return ctx.fail(problem);
	const def = ctx.data.buildings[key];
	const target = siteTarget(ctx, u, key)!; // buildProblem vient de vérifier qu'il existe
	const here = u.path.length === 0 && sameCell(u.cell, target);
	let travel = 0;
	if (!here) {
		const plan = planRoute(ctx, u, target); // avant de payer : un refus ne coûte rien
		if ("problem" in plan) return ctx.fail(plan.problem);
		travel = Math.round(travelSeconds(ctx, u, u.path.length ? u.path[0] : u.cell, target));
		followRoute(u, plan.path, stepFn(ctx, u));
	}
	for (const [k, n] of Object.entries(def.cost)) ctx.state.stock[k] -= n;
	u.task = { type: "build", building: key, timer: 0, duration: def.seconds, phase: here ? "working" : "toSite" };
	const used = countBuilt(ctx.world, key) + countInProgress(ctx.world, key);
	const vars = { name: u.name, label: def.label, used, limit: slotLimit(ctx, ctx.world, key), duration: t("common:seconds", { count: def.seconds }) };
	ctx.say(here ? t("construction:start", vars) : t("buildMenu:start", { ...vars, travel: t("common:seconds", { count: travel }) }));
}

/** Annule la construction en cours (en route ou au travail) et rembourse. */
export function cancelBuild(ctx: GameContext, u: Unit): void {
	const task = u.task;
	if (task?.type !== "build") return;
	for (const [k, n] of Object.entries(ctx.data.buildings[task.building].cost)) ctx.state.stock[k] += n;
	u.task = null;
}

/** L'ouvrier arrive sur le lieu : le chantier commence. */
export function arrive(ctx: GameContext, u: Unit, task: BuildTask): void {
	task.phase = "working";
	task.timer = 0;
	ctx.emit({ type: "note", text: t("buildMenu:started", { name: u.name, label: ctx.data.buildings[task.building].label }), cue: "arrive" });
}

/** Appelé à chaque tick pendant qu'une unité construit (et qu'elle est immobile). */
export function update(ctx: GameContext, u: Unit, task: BuildTask, dt: number): void {
	if (task.phase === "toSite") {
		if (u.path.length === 0) arrive(ctx, u, task); // filet : il est déjà immobile (le trajet s'est arrêté)
		return;
	}
	task.timer += dt;
	if (task.timer < task.duration) return;
	const w = ctx.world;
	const def = ctx.data.buildings[task.building];
	w.buildings.push(task.building);
	recordSite(w, task.building, u.cell);
	invalidateRoutes(w); // un bâtiment peut changer les chemins (futurs ponts) : systems/routeCache.ts
	u.task = null;
	let text = t("construction:done", { label: def.label, n: countBuilt(w, task.building), max: slotLimit(ctx, w, task.building) });
	for (const e of effectsOfType(effectsOf(def), "reopen")) {
		const node = reopenAt(w, u.cell, e); // la case de l'ouvrier est le lieu de construction
		if (node) text += ` ${t("nodes:reopened", { name: node.name })}`;
	}
	if (effectsOf(def).some((e) => e.type === "food")) {
		const s = supplyOf(ctx);
		text += ` ${t("construction:food", { perFarm: s.perFarm, food: s.perFarm > 1 ? s.food.plural : s.food.label, cap: s.cap })}`;
	}
	const extra = describeEffects(ctx, def);
	if (extra) text += ` ${extra}`;
	ctx.emit({ type: "note", text, cue: "built" });
	signal(ctx, "build.done", { building: task.building }); // évènements à signal et objectifs comptés (systems/signals.ts)
}
