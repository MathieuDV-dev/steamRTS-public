/*
 * SYSTÈME : NOURRITURE / POPULATION
 *
 * Comme dans Warcraft ou StarCraft, la nourriture n'est pas un stock qui coule : c'est une LIMITE
 * du nombre d'unités. Population maximale = population de base du campement (ou du scénario)
 *                                         + (nombre de fermes x ce que donne une ferme sur cette carte).
 * La fertilité dépend de la carte (data/json/scenarios/*.json > fertility) : pomme de terre ici, foin ailleurs.
 */
import type { GameContext } from "../context";
import { builtEffects, effectsOfType } from "./effects";
import { townLevel } from "./town";
import type { World } from "../types";
import { t } from "../../i18n";

export function supplyOf(ctx: GameContext, w: World = ctx.world) {
	const base = w.def.baseSupply ?? townLevel(ctx, w).baseSupply;
	const farms = effectsOfType(builtEffects(ctx, w), "food").length;
	const food = ctx.data.foods[w.def.fertility.food];
	return {
		used: w.units.reduce((sum, u) => sum + ctx.data.units[u.kind].food, 0),
		cap: base + farms * w.def.fertility.perFarm,
		food,
		perFarm: w.def.fertility.perFarm,
	};
}

/** "Population : 3 sur 4 (pommes de terre)." */
export function describeSupply(ctx: GameContext): string {
	const s = supplyOf(ctx);
	return t("supply:line", { used: s.used, cap: s.cap, food: s.food.plural });
}

/** Pour plus tard (casernes) : y a-t-il de la place pour une unité de ce type ? */
export function canAddUnit(ctx: GameContext, kind: string): boolean {
	const s = supplyOf(ctx);
	return s.used + ctx.data.units[kind].food <= s.cap;
}
