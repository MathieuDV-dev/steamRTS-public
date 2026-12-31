/*
 * SYSTÈME : PORTÉE DES EFFETS DE BÂTIMENT — où se trouve chaque bâtiment, et jusqu'où son effet agit.
 *
 *   "local"  : les unités qui sont sur la case du bâtiment ;
 *   "region" : toute la carte du bâtiment ;
 *   "global" : toutes les cartes de la partie.
 *
 * Seuls les effets qui visent des unités ont une portée : heal (défaut « local ») et modifier (défaut « region »).
 * Les autres (stockage, recrutement, commerce…) restent ceux de la carte ; le chargeur refuse un `scope` sur eux.
 *
 * La case d'un bâtiment est notée à la fin du chantier (world.buildingSites, sauvegardé). Un bâtiment sans case notée
 * (ancienne sauvegarde, cargaison d'expédition) est considéré au campement.
 */
import type { GameContext } from "../context";
import { sameCell } from "../grid";
import type { BuildingEffect, Cell, EffectScope, Id, Unit, World } from "../types";
import { effectsOf } from "./effects";
import type { SourcedModifier } from "./stats";

export const DEFAULT_SCOPE = { heal: "local", modifier: "region" } as const;
type Scoped = keyof typeof DEFAULT_SCOPE;

/** Note la case d'un bâtiment qui vient d'être construit. */
export function recordSite(w: World, key: Id, cell: Cell): void {
	(w.buildingSites ??= []).push({ key, cell: { ...cell } });
}

/** Chaque bâtiment construit de la carte, avec sa case. */
export function placedBuildings(w: World): { key: Id; cell: Cell }[] {
	const sites = [...(w.buildingSites ?? [])];
	return w.buildings.map((key) => {
		const i = sites.findIndex((s) => s.key === key);
		return { key, cell: i < 0 ? w.town : sites.splice(i, 1)[0].cell };
	});
}

export interface Reaching<T extends Scoped> {
	building: Id;
	scope: EffectScope;
	effect: Extract<BuildingEffect, { type: T }>;
}

/** Les effets de ce type qui atteignent l'unité `u` de la carte en cours (sans unité : les effets « local » sont ignorés). */
export function effectsReaching<T extends Scoped>(ctx: GameContext, type: T, u?: Unit): Reaching<T>[] {
	const here = ctx.world;
	const others = Object.values(ctx.state?.worlds ?? {}).filter((w) => w !== here);
	const out: Reaching<T>[] = [];
	for (const w of [here, ...others]) {
		for (const { key, cell } of placedBuildings(w)) {
			for (const e of effectsOf(ctx.data.buildings[key])) {
				if (e.type !== type) continue;
				const effect = e as Extract<BuildingEffect, { type: T }>;
				const scope: EffectScope = (effect as { scope?: EffectScope }).scope ?? DEFAULT_SCOPE[type];
				const reaches = scope === "global" || (w === here && (scope === "region" || (!!u && sameCell(u.cell, cell))));
				if (reaches) out.push({ building: key, scope, effect });
			}
		}
	}
	return out;
}

/** Les modificateurs « local » et « global » (ceux de portée « region » passent par la liste des bâtiments de la carte). */
export const farModifiers = (ctx: GameContext, u: Unit): SourcedModifier[] =>
	effectsReaching(ctx, "modifier", u)
		.filter((r) => r.scope !== "region")
		.map((r) => ({ source: ctx.data.buildings[r.building].label, mod: r.effect }));
