/* SYSTÈME : MAIRIE — niveau du campement et emplacements de bâtiments autorisés (data/json/town.json). */
import type { GameContext } from "../context";
import type { Id, TownLevelDef, World } from "../types";

export function townLevel(ctx: GameContext, w: World = ctx.world): TownLevelDef {
	return ctx.data.town.find((l) => l.level === w.townLevel) ?? ctx.data.town[0];
}

/** Nombre maximum de bâtiments de ce type à ce niveau de campement. */
export const slotLimit = (ctx: GameContext, w: World, key: Id): number => townLevel(ctx, w).slots[key] ?? 0;
