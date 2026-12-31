/*
 * COMMANDES DE GROUPE : sélectionner (une unité OU un groupe), et donner des ordres au groupe sélectionné.
 *
 * Game.select / deselect / moveDir / goTo / stop passent par ici : si un groupe est sélectionné, c'est le groupe qui agit ;
 * sinon on retombe sur les ordres d'une unité (orders.ts), qui n'ont pas changé.
 *
 * Un groupe avance d'un bloc : chaque membre calcule SON chemin (il ne franchit pas forcément les mêmes obstacles),
 * mais tous marchent au rythme du plus lent. Ils entrent donc sur chaque case au même instant (et systems/groups.ts >
 * shouldAnnounce évite que NVDA lise la même phrase quatre fois).
 */
import type { GameContext } from "../context";
import { describeActivity, describeUnit } from "../describe";
import { cellLabel, inBounds, numpadDelta, sameCell } from "../grid";
import { listPlaces } from "../state";
import { isDiscovered } from "../systems/discovery";
import { signal } from "../systems/signals";
import {
	currentIndex,
	findGroup,
	groupCell,
	groupName,
	isMoving,
	membersOf,
	selectables,
	selectedGroup,
	unitCount,
	type Selectable,
} from "../systems/groups";
import { followRoute } from "../systems/movement";
import { planRoute, stepFn, travelSeconds } from "../systems/travel";
import { stopUnit } from "../systems/units";
import type { Cell, Group, Id, Unit } from "../types";
import * as orders from "./orders";
import { joinList, t } from "../../i18n";

type Step = ReturnType<typeof stepFn>;

/* ---------- Sélection ---------- */

/** Le groupe en une phrase : « Les Ramoneurs, 4 unités, en B2, au repos. » */
export function describeGroup(ctx: GameContext, g: Group): string {
	const members = membersOf(ctx.world, g);
	const cell = members[0]?.cell;
	const parts = [groupName(g), unitCount(members.length)];
	if (cell) parts.push(t("groups:inCell", { cell: cellLabel(cell) }));
	if (members[0]) parts.push(describeActivity(ctx, members[0]));
	return t("groups:describe", { parts: joinList(parts) });
}

/** Sélectionne une entrée de la liste et la lit. */
export function pick(ctx: GameContext, entry: Selectable): void {
	const w = ctx.world;
	let lead: Unit | undefined;
	if (entry.type === "unit") {
		w.selectedGroup = null;
		w.selected = w.units.indexOf(entry.unit);
		lead = entry.unit;
		ctx.say(describeUnit(ctx, entry.unit));
	} else {
		w.selected = null;
		w.selectedGroup = entry.group.id;
		lead = membersOf(w, entry.group)[0];
		ctx.say(describeGroup(ctx, entry.group));
	}
	const sound = lead && ctx.data.units[lead.kind].sounds?.select;
	if (sound) ctx.emit({ type: "sample", name: sound, x: lead!.cell.x });
	signal(ctx, "select", { kind: entry.type === "group" ? "group" : entry.unit.kind });
}

/** Alt + flèche droite (1) ou gauche (-1) : l'entrée suivante ou précédente (un groupe compte pour une seule). */
export function select(ctx: GameContext, delta: 1 | -1): void {
	const w = ctx.world;
	const list = selectables(w, ctx.data);
	if (list.length === 0) return ctx.fail(t("common:noUnits"));
	const now = currentIndex(w, list);
	const next = now < 0 ? (delta === 1 ? 0 : list.length - 1) : (now + delta + list.length) % list.length;
	pick(ctx, list[next]);
}

/** Retour arrière : plus rien n'est sélectionné. */
export function deselect(ctx: GameContext): void {
	if (selectedGroup(ctx.world)) {
		ctx.world.selectedGroup = null;
		return ctx.say(t("groups:deselected"));
	}
	orders.deselect(ctx);
}

/* ---------- Ordres ---------- */

/** Un seul rythme pour tout le groupe : celui du plus lent. */
function slowest(ctx: GameContext, members: Unit[]): Step {
	const steps = members.map((m) => stepFn(ctx, m));
	return ((...args: Parameters<Step>) => Math.max(...steps.map((s) => s(...args)))) as Step;
}

/** Le chemin de chaque membre vers `target`, ou la raison pour laquelle l'un d'eux ne peut pas y aller. */
function planAll(ctx: GameContext, members: Unit[], target: Cell): { paths: Cell[][] } | { problem: string } {
	const paths: Cell[][] = [];
	for (const m of members) {
		const plan = planRoute(ctx, m, target);
		if ("problem" in plan) return { problem: plan.problem };
		paths.push(plan.path);
	}
	return { paths };
}

function start(ctx: GameContext, members: Unit[], paths: Cell[][]): void {
	const step = slowest(ctx, members);
	members.forEach((m, i) => {
		m.task = null;
		followRoute(m, paths[i], step);
	});
}

/** Flèches / pavé numérique : le groupe fait UN pas. */
export function moveDir(ctx: GameContext, n: number): void {
	const w = ctx.world;
	const g = selectedGroup(w);
	if (!g) return orders.moveDir(ctx, n);
	const members = membersOf(w, g);
	if (members.length === 0) return ctx.fail(t("groups:empty", { group: groupName(g) }));
	if (isMoving(w, g)) return ctx.fail(t("orders:alreadyMoving", { name: groupName(g) }));
	const d = numpadDelta(n);
	const from = members[0].cell;
	const target = { x: from.x + d.x, y: from.y + d.y };
	if (!inBounds(target, w.def.width, w.def.height)) return ctx.fail(t("common:mapEdge"));
	const plans = planAll(ctx, members, target);
	if ("problem" in plans) return ctx.fail(plans.problem);
	if (plans.paths.some((p) => p.length > 1)) return ctx.fail(t("orders:diagonalBlocked", { cell: cellLabel(target) }));
	start(ctx, members, plans.paths);
	ctx.say(t(isDiscovered(w, target) ? "orders:move.start" : "orders:move.startUnknown", { name: groupName(g), cell: cellLabel(target) }));
}

/** « Aller vers » un lieu d'intérêt (campement, mine, bois…). */
export function goTo(ctx: GameContext, placeId: Id): void {
	const w = ctx.world;
	const g = selectedGroup(w);
	if (!g) return orders.goTo(ctx, placeId);
	const place = listPlaces(w).find((p) => p.id === placeId);
	if (!place) return;
	const members = membersOf(w, g);
	if (members.every((m) => sameCell(m.cell, place.cell) && m.path.length === 0)) return ctx.fail(t("orders:alreadyThere", { name: groupName(g) }));
	const plans = planAll(ctx, members, place.cell);
	if ("problem" in plans) return ctx.fail(plans.problem);
	start(ctx, members, plans.paths);
	const seconds = Math.round(Math.max(...members.map((m) => travelSeconds(ctx, m, m.cell, place.cell))));
	const crossing = plans.paths[0].filter((c) => !isDiscovered(w, c)).length;
	const duration = t("common:seconds", { count: seconds });
	const name = groupName(g);
	ctx.say(crossing > 0 ? t("orders:goTo.startUnknown", { name, place: place.label, duration, crossing: t("common:unknownCells", { count: crossing }) }) : t("orders:goTo.start", { name, place: place.label, duration }));
}

/** S. */
export function stop(ctx: GameContext): void {
	const w = ctx.world;
	const g = selectedGroup(w);
	if (!g) return orders.stop(ctx);
	const busy = membersOf(w, g).filter((m) => m.task || m.path.length > 0);
	if (busy.length === 0) return ctx.fail(t("orders:stop.nothing", { name: groupName(g) }));
	busy.forEach((m) => stopUnit(ctx, m));
	ctx.say(t("orders:stop.done", { name: groupName(g) }));
}

/** Le groupe sélectionné marche jusqu'à un autre groupe (pour pouvoir ensuite se transférer des unités). */
export function join(ctx: GameContext, targetId: Id): void {
	const w = ctx.world;
	const g = selectedGroup(w);
	const target = findGroup(w, targetId);
	if (!g || !target) return;
	const dest = groupCell(w, target);
	if (!dest) return;
	if (isMoving(w, target)) return ctx.fail(t("groups:join.moving", { group: groupName(target) }));
	const members = membersOf(w, g);
	if (members.every((m) => sameCell(m.cell, dest) && m.path.length === 0)) return ctx.fail(t("groups:join.already", { group: groupName(g), target: groupName(target) }));
	const plans = planAll(ctx, members, dest);
	if ("problem" in plans) return ctx.fail(plans.problem);
	start(ctx, members, plans.paths);
	const seconds = Math.round(Math.max(...members.map((m) => travelSeconds(ctx, m, m.cell, dest))));
	ctx.say(t("groups:join.start", { group: groupName(g), target: groupName(target), cell: cellLabel(dest), duration: t("common:seconds", { count: seconds }) }));
}
