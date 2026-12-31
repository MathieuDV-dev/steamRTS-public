/*
 * SYSTÈME : JOKERS — le côté "non punitif mais avec du challenge".
 * Un joker est un objet à usage unique (stock de viande, cadeau diplomatique…) qui évite une situation
 * difficile. Les évènements (data/json/events.json > joker) proposent de le dépenser.
 */
import type { GameContext } from "../context";
import type { Id } from "../types";

export const jokerCount = (ctx: GameContext, id: Id): number => ctx.state.jokers[id] ?? 0;

/** Dépense un joker. Retourne false s'il n'en reste plus. */
export function spendJoker(ctx: GameContext, id: Id): boolean {
	if (jokerCount(ctx, id) <= 0) return false;
	ctx.state.jokers[id] -= 1;
	return true;
}

export function giveJoker(ctx: GameContext, id: Id, count = 1): void {
	ctx.state.jokers[id] = jokerCount(ctx, id) + count;
}
