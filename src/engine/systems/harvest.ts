/*
 * SYSTÈME : RÉCOLTE — le cycle de l'ouvrier.
 *
 * Temps de récolte d'UNE unité = gatherSeconds de la ressource (resources.json, ou du gisement) / vitesse de travail.
 * La vitesse de travail dépend des objets portés (la hache accélère le bois, la pioche l'or : voir systems/inventory.ts).
 * Ex. l'or : 10 s avec une vitesse de 1, 5 s avec une vitesse de 2. Un voyage récolte `capacity` unités
 * (ex. 2 avec un sac), puis l'ouvrier doit rapporter le tout au campement.
 *
 *   toResource  : marche vers la mine / le bois
 *   gathering   : récolte (durée = quantité x temps par unité)
 *   toTown      : rapporte au campement ; le dépôt se fait en arrivant sur la case du campement
 *   ... puis recommence jusqu'à épuisement de la ressource ou ordre contraire.
 *
 * Chaque trajet (aller ET retour) passe par walkTo : le chemin le plus rapide qui évite ce que l'ouvrier ne peut pas
 * franchir (vapeur épaisse, rivière…). S'il n'y en a plus, l'ouvrier s'arrête et le dit.
 */
import { sameCell } from "../grid";
import type { GameContext } from "../context";
import { followRoute } from "./movement";
import { syncNodeName } from "./nodes";
import { depositCarried } from "./storage";
import { workStats } from "./tools";
import { planRoute, stepFn } from "./travel";
import type { Cell, HarvestTask, ResourceNode, Unit } from "../types";
import { t } from "../../i18n";

/** 'moving' : en route · 'there' : déjà sur place · 'blocked' : aucun chemin (la tâche est abandonnée, la joueuse prévenue). */
type Walk = "moving" | "there" | "blocked";

function walkTo(ctx: GameContext, u: Unit, to: Cell): Walk {
	const plan = planRoute(ctx, u, to);
	if ("problem" in plan) {
		u.task = null;
		ctx.fail(t("orders:harvest.stopped", { name: u.name, problem: plan.problem }));
		return "blocked";
	}
	return followRoute(u, plan.path, stepFn(ctx, u)) ? "moving" : "there";
}

/** Lance le cycle de récolte sur une ressource. Retourne false si l'unité ne trouve aucun chemin (elle l'a dit). */
export function startHarvest(ctx: GameContext, u: Unit, r: ResourceNode): boolean {
	const task: HarvestTask = { type: "harvest", resourceId: r.id, phase: "toResource", timer: 0, duration: 0 };
	u.task = task;
	if (u.carrying) {
		// L'unité porte déjà quelque chose : elle le dépose d'abord.
		task.phase = "toTown";
		const go = walkTo(ctx, u, ctx.world.town);
		if (go === "there") arrive(ctx, u, task);
		return go !== "blocked";
	}
	const go = walkTo(ctx, u, r.cell);
	if (go === "there") beginGathering(ctx, u, task, r);
	return go !== "blocked";
}

/** Secondes pour récolter une unité de ce gisement à vitesse de travail 1. */
export function gatherSecondsFor(ctx: GameContext, r: ResourceNode): number {
	return r.gatherSeconds ?? ctx.world.def.resources.find((n) => n.id === r.id)?.gatherSeconds ?? ctx.data.resources[r.kind].gatherSeconds;
}

/** Ce que cette unité récolterait en un voyage sur ce gisement : quantité, secondes par unité, durée totale. */
export function gatherPlan(ctx: GameContext, u: Unit, r: ResourceNode) {
	const { capacity, speed } = workStats(ctx, u, r.kind);
	const amount = Math.min(capacity, r.amount);
	const perUnit = gatherSecondsFor(ctx, r) / speed;
	return { amount, perUnit, seconds: amount * perUnit };
}

/** Dépose ce que porte l'unité si elle est sur la case du campement. */
export function depositIfAtTown(ctx: GameContext, u: Unit): void {
	if (!u.carrying || !sameCell(u.cell, ctx.world.town)) return;
	depositCarried(ctx, u);
}

/** Appelé quand l'unité arrive au bout de son chemin pendant une récolte. */
export function arrive(ctx: GameContext, u: Unit, task: HarvestTask): void {
	depositIfAtTown(ctx, u);
	if (!u.task) return; // stock plein : la récolte s'est arrêtée (voir storage.ts)
	const r = ctx.world.resources.find((x) => x.id === task.resourceId);
	if (!r) {
		u.task = null;
		return;
	}
	if (task.phase === "toResource") beginGathering(ctx, u, task, r);
	else if (task.phase === "toTown") continueHarvest(ctx, u, task, r);
}

/** Appelé à chaque tick pendant que l'unité est immobile avec une tâche de récolte. */
export function update(ctx: GameContext, u: Unit, task: HarvestTask, dt: number): void {
	if (task.phase !== "gathering") return;
	task.timer += dt;
	if (task.timer >= task.duration) finishGathering(ctx, u, task);
}

function beginGathering(ctx: GameContext, u: Unit, task: HarvestTask, r: ResourceNode): void {
	if (r.amount <= 0) {
		u.task = null;
		ctx.emit({ type: "note", text: t("orders:harvest.depleted", { name: r.name }), cue: "depleted" });
		return;
	}
	task.phase = "gathering";
	task.timer = 0;
	task.duration = gatherPlan(ctx, u, r).seconds;
}

function finishGathering(ctx: GameContext, u: Unit, task: HarvestTask): void {
	const r = ctx.world.resources.find((x) => x.id === task.resourceId)!;
	const amount = gatherPlan(ctx, u, r).amount;
	r.amount -= amount;
	u.carrying = { kind: r.kind, amount };
	ctx.emit({ type: "note", text: t("orders:harvest.gathered", { name: u.name, amount, label: ctx.data.resources[r.kind].label }), cue: "gathered" });
	if (r.amount <= 0) ctx.emit({ type: "note", text: t("orders:harvest.depleted", { name: r.name }), cue: "depleted" });
	syncNodeName(ctx.world, r); // APRÈS les phrases ci-dessus : « Mine d'or est épuisée » garde son ancien nom
	task.phase = "toTown";
	if (walkTo(ctx, u, ctx.world.town) === "there") arrive(ctx, u, task);
}

function continueHarvest(ctx: GameContext, u: Unit, task: HarvestTask, r: ResourceNode): void {
	if (r.amount <= 0) {
		u.task = null; // plus rien à récolter : l'ouvrier s'arrête au campement
		return;
	}
	task.phase = "toResource";
	if (walkTo(ctx, u, r.cell) === "there") beginGathering(ctx, u, task, r);
}
