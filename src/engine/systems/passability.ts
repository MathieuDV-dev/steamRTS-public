/*
 * SYSTÈME : FRANCHISSEMENT — où CETTE unité peut-elle poser le pied ?
 *
 * Un obstacle (une rivière dans terrains.json, une vapeur dans veils.json) est infranchissable quand il a
 * `walkable: false`. Une unité le franchit quand même si elle liste son id dans units.json > canCross
 * (ex. le perce-brume : "canCross": ["vapeur-epaisse"] ; voir stats.ts > canCross). Aucune autre règle à écrire :
 * pour qu'une unité traverse un nouvel obstacle, on ajoute son id à sa liste.
 *
 * Ce que la joueuse ne connaît pas reste caché : sur une case INCONNUE, seule la vapeur compte. Le terrain qu'elle
 * cache (une rivière…) se découvre en butant dessus, quand la route passe par là (revealHidden) : le perce-brume,
 * qui traverse la vapeur, bute donc sur une rivière cachée comme n'importe qui.
 */
import type { GameContext } from "../context";
import { cellLabel, inBounds } from "../grid";
import { terrainAt } from "../terrain";
import type { Cell, Unit } from "../types";
import { isDiscovered, markDiscovered, veilOf } from "./discovery";
import { canCross } from "./stats";
import { t } from "../../i18n";

/** Pourquoi cette unité ne peut pas entrer sur cette case (phrase pour NVDA), ou null si elle peut. Sans effet de bord. */
export function blockReason(ctx: GameContext, u: Unit, cell: Cell): string | null {
	const w = ctx.world;
	if (!inBounds(cell, w.def.width, w.def.height)) return t("common:mapEdge");
	if (!isDiscovered(w, cell)) {
		// Case inconnue : on ne sait que la vapeur qui la cache (ce qu'elle cache reste caché).
		const veil = veilOf(w, cell);
		if (!veil || veil.walkable || canCross(ctx.data, u, w.veils[cellLabel(cell)])) return null;
		return veil.blockedText ?? t("world:veilBlocked", { cell: cellLabel(cell), label: veil.label });
	}
	const ground = terrainAt(w, cell);
	if (!ground || ground.def.walkable || canCross(ctx.data, u, ground.zone.kind)) return null;
	return ground.def.blockedText ?? t("world:blocked", { cell: cellLabel(cell) });
}

export const canEnter = (ctx: GameContext, u: Unit, cell: Cell): boolean => blockReason(ctx, u, cell) === null;

/**
 * Une route passe-t-elle par un terrain infranchissable caché sous une vapeur qui laisse passer ?
 * Alors l'unité « bute dessus » : la case se découvre et la phrase dit ce que c'est (effet de bord voulu).
 * La joueuse redonne son ordre : la case est connue, le chemin la contourne.
 */
export function revealHidden(ctx: GameContext, u: Unit, route: Cell[]): string | null {
	const w = ctx.world;
	for (const cell of route) {
		if (isDiscovered(w, cell)) continue;
		const ground = terrainAt(w, cell);
		if (!ground || ground.def.walkable || canCross(ctx.data, u, ground.zone.kind)) continue;
		markDiscovered(w, cell);
		ctx.emit({ type: "cue", cue: "discover" });
		const text = ground.def.blockedText ?? t("world:blocked", { cell: cellLabel(cell) });
		return t("world:hiddenFound", { cell: cellLabel(cell), terrain: ground.def.label, text });
	}
	return null;
}
