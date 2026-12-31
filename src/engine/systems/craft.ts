/*
 * SYSTÈME : ARTISANAT — des unités occupent les postes d'un bâtiment (effet "craft") et transforment des ressources.
 * Le bâtiment est au campement. Les ingrédients sont pris à la FIN de la fournée : arrêter ou déplacer l'unité ne fait rien perdre.
 * Vitesse : units.json > workSpeed, puis objets et modificateurs "workSpeed".
 */
import type { GameContext } from "../context";
import { sameCell } from "../grid";
import type { CraftRecipe, CraftTask, Id, Unit } from "../types";
import { effectsOf, effectsOfType } from "./effects";
import { workStatsOf } from "./inventory";
import { followRoute } from "./movement";
import { statOf } from "./stats";
import { addStock, storageRoom } from "./storage";
import { depositIfAtTown } from "./harvest";
import { planRoute, stepFn } from "./travel";
import { joinList, t } from "../../i18n";

export const recipeOf = (ctx: GameContext, building: Id): CraftRecipe | undefined => effectsOfType(effectsOf(ctx.data.buildings[building]), "craft")[0];

export const workersAt = (ctx: GameContext, building: Id): Unit[] => ctx.world.units.filter((u) => u.task?.type === "craft" && u.task.building === building);

export const slotsOf = (ctx: GameContext, building: Id): number => (recipeOf(ctx, building)?.slots ?? 0) * ctx.world.buildings.filter((b) => b === building).length;

export function canCraft(ctx: GameContext, u: Unit, building: Id): boolean {
	const r = recipeOf(ctx, building);
	return !!r && (r.units ? r.units.includes(u.kind) : ctx.data.units[u.kind].canHarvest);
}

/** Envoie l'unité à un poste libre. */
export function assignCraft(ctx: GameContext, u: Unit, building: Id): void {
	const r = recipeOf(ctx, building);
	if (!r || !canCraft(ctx, u, building) || u.task?.type === "build") return ctx.fail(t("craft:cannot", { name: u.name }));
	const label = ctx.data.buildings[building].label;
	if (workersAt(ctx, building).length >= slotsOf(ctx, building)) return ctx.fail(t("craft:full", { label }));
	const plan = planRoute(ctx, u, ctx.world.town);
	if ("problem" in plan) return ctx.fail(plan.problem);
	u.task = null;
	if (!followRoute(u, plan.path, stepFn(ctx, u)) && sameCell(u.cell, ctx.world.town)) depositIfAtTown(ctx, u);
	u.task = { type: "craft", building, timer: 0, duration: r.seconds };
	ctx.say(t("craft:assigned", { name: u.name, label }));
}

/** À chaque tick, quand l'unité est immobile à son poste. */
export function update(ctx: GameContext, u: Unit, task: CraftTask, dt: number): void {
	const r = recipeOf(ctx, task.building);
	if (!r || !sameCell(u.cell, ctx.world.town)) return;
	const out = Object.keys(r.output)[0];
	task.timer = Math.min(task.duration, task.timer + dt * statOf(ctx, u, "workSpeed", workStatsOf(ctx.data, u).speed, out));
	if (task.timer < task.duration) return;

	const label = (k: Id) => ctx.data.resources[k].label;
	const missing = Object.entries(r.input).filter(([k, n]) => (ctx.state.stock[k] ?? 0) < n).map(([k]) => label(k));
	const full = Object.entries(r.output).filter(([k, n]) => storageRoom(ctx, k) < n).map(([k]) => label(k));
	if (missing.length || full.length) {
		if (!task.waiting) ctx.say(t(missing.length ? "craft:missing" : "craft:storageFull", { name: u.name, items: joinList(missing.length ? missing : full) }));
		task.waiting = true;
		return;
	}
	for (const [k, n] of Object.entries(r.input)) ctx.state.stock[k] -= n;
	for (const [k, n] of Object.entries(r.output)) {
		addStock(ctx, k, n);
		ctx.emit({ type: "note", text: t("craft:produced", { name: u.name, amount: n, label: label(k), total: ctx.state.stock[k] }), cue: "gathered" });
	}
	task.timer = 0;
	task.waiting = false;
}
