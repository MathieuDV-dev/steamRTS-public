/*
 * SYSTÈME : RECRUTEMENT — créer une unité au campement.
 *
 * Quelles unités : celles listées par les effets "recruit" des bâtiments construits (guilde des explorateurs : perce-brume).
 * Le campement recrute aussi, sans bâtiment : town.json > levels[].recruit (ex. l'ouvrier).
 * Combien ça coûte : units.json > cost. La population maximale (nourriture) est respectée (systems/supply.ts).
 * Durée : units.json > seconds. Les recrutements attendent dans une file (world.recruits), un par un, dans l'ordre.
 */
import { autoAssign, groupName } from "./groups";
import type { GameContext } from "../context";
import type { Id, Unit } from "../types";
import { builtEffects, effectsOfType } from "./effects";
import { pickUnitGender } from "../gender";
import { unitName } from "./heroes/state";
import { startKit } from "./inventory";
import { signal } from "./signals";
import { canAddUnit, supplyOf } from "./supply";
import { townLevel } from "./town";
import { kitWithUpgrades } from "./upgrades";
import { joinList, t } from "../../i18n";

/** Les unités qu'on peut recruter maintenant (sans doublon). */
export function recruitableKinds(ctx: GameContext): Id[] {
	const open = effectsOfType(builtEffects(ctx), "recruit").filter((e) => (e.requires?.phase ?? 1) <= (ctx.world.phase ?? 1));
	return [...new Set([...(townLevel(ctx).recruit ?? []), ...open.flatMap((e) => e.units)])];
}

/** Pourquoi on ne peut pas recruter cette unité maintenant (null = on peut). */
export function recruitProblem(ctx: GameContext, kind: Id): string | null {
	const def = ctx.data.units[kind];
	if (!recruitableKinds(ctx).includes(kind)) return t("recruit:noBuilding", { label: def.label });
	if (!roomFor(ctx, kind)) {
		const s = supplyOf(ctx);
		return t("recruit:full", { used: s.used + queuedFood(ctx), cap: s.cap, label: def.label });
	}
	const missing = Object.entries(def.cost ?? {})
		.filter(([k, n]) => (ctx.state.stock[k] ?? 0) < n)
		.map(([k, n]) => t("common:amountOf", { amount: n - (ctx.state.stock[k] ?? 0), label: ctx.data.resources[k].label }));
	if (missing.length) return t("common:missing", { label: def.label, items: joinList(missing) });
	return null;
}

/** Une nouvelle unité sur le campement, avec un numéro libre ("Perce-brume 2"). */
export function newUnit(ctx: GameContext, kind: Id): Unit {
	const taken = ctx.world.units.filter((u) => u.kind === kind).map((u) => Number(u.id.slice(kind.length + 1)) || 0);
	const n = Math.max(0, ...taken) + 1;
	const gender = pickUnitGender(ctx.data, kind, () => ctx.rng());
	return {
		id: `${kind}-${n}`,
		kind,
		name: unitName(ctx.data, kind, n, gender),
		gender,
		cell: { ...ctx.world.town },
		path: [],
		stepLeft: 0,
		carrying: null,
		task: null,
		tools: kitWithUpgrades(ctx, kind, startKit(ctx.data, kind)),
	};
}

/** Nourriture des unités en cours de recrutement : elles comptent dans la population dès l'ordre donné. */
export const queuedFood = (ctx: GameContext): number => (ctx.world.recruits ?? []).reduce((n, j) => n + ctx.data.units[j.kind].food, 0);

/** Reste-t-il de la place pour cette unité, recrutements en cours compris ? */
function roomFor(ctx: GameContext, kind: Id): boolean {
	const s = supplyOf(ctx);
	return canAddUnit(ctx, kind) && s.used + queuedFood(ctx) + ctx.data.units[kind].food <= s.cap;
}

/**
 * Recrute : le prix est payé tout de suite, puis l'unité arrive après sa durée (units.json > seconds).
 * Sans durée (absente ou 0), elle arrive tout de suite. Les recrutements se font UN PAR UN, dans l'ordre :
 * la file est world.recruits (sauvegardée avec la partie, annulable avec Z pendant la pause : voir systems/planning.ts).
 */
export function recruitUnit(ctx: GameContext, kind: Id): void {
	const seconds = ctx.data.units[kind].seconds ?? 0;
	if (seconds <= 0) return recruitNow(ctx, kind);
	const problem = recruitProblem(ctx, kind);
	if (problem) return ctx.fail(problem);
	for (const [k, n] of Object.entries(ctx.data.units[kind].cost ?? {})) ctx.state.stock[k] -= n;
	const queue = (ctx.world.recruits = ctx.world.recruits ?? []);
	const wait = queue.reduce((n, j) => n + j.duration - j.timer, seconds);
	queue.push({ kind, timer: 0, duration: seconds });
	const label = ctx.data.units[kind].label;
	ctx.say(
		queue.length === 1
			? t("recruit:queuedFirst", { label, duration: t("common:seconds", { count: seconds }) })
			: t("recruit:queuedMore", { label, count: queue.length, duration: t("common:seconds", { count: Math.round(wait) }) }),
	);
}

/** À chaque tick : fait avancer le premier recrutement de la file ; quand il est prêt, l'unité arrive sur le campement. */
export function updateRecruits(ctx: GameContext, dt: number): void {
	const queue = ctx.world.recruits;
	const job = queue?.[0];
	if (!queue || !job) return;
	job.timer += dt;
	if (job.timer < job.duration) return;
	queue.shift();
	// Le prix a été payé à l'ordre : on le rend, puis recruitNow le reprend. Une seule règle de création d'unité, avec ses vérifications.
	for (const [k, n] of Object.entries(ctx.data.units[job.kind].cost ?? {})) ctx.state.stock[k] += n;
	recruitNow(ctx, job.kind);
}

/** Recrute tout de suite : paie, crée l'unité sur le campement et le dit. Sans durée : celle-ci est gérée par recruitUnit, plus haut. */
export function recruitNow(ctx: GameContext, kind: Id): void {
	const problem = recruitProblem(ctx, kind);
	if (problem) return ctx.fail(problem);
	for (const [k, n] of Object.entries(ctx.data.units[kind].cost ?? {})) ctx.state.stock[k] -= n;
	const unit = newUnit(ctx, kind);
	ctx.world.units.push(unit);
	const joined = autoAssign(ctx.world, ctx.data, unit); // un soldat rejoint un groupe (systems/groups.ts)
	const s = supplyOf(ctx);
	ctx.emit({ type: "cue", cue: "built" });
	const vars = { name: unit.name, group: joined ? groupName(joined) : "", used: s.used, cap: s.cap };
	ctx.say(t(joined ? "recruit:joinedGroup" : "recruit:joined", vars));
	signal(ctx, "recruit", { unit: kind }); // évènements à signal et objectifs comptés (systems/signals.ts)
}
