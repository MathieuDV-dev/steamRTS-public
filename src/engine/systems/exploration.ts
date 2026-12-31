/*
 * SYSTÈME : EXPLORATION — ce qui se passe quand une unité ENTRE sur une case (appelé par units.ts, avant les tuiles).
 *
 *  1. si la case est inconnue, elle devient connue pour toujours (plus la couronne `exploration.radius` du scénario) :
 *     « Nouvelle case découverte. C6 : forêt. » + son de découverte ;
 *  2. à l'arrêt, on prévient s'il reste des cases inconnues autour : « Attention, case inconnue au sud et à l'ouest. »
 *     (pas pour une unité qui fait ses allers-retours de récolte : elle passerait son temps à le répéter).
 * Tout est dit en UNE phrase. Le nom de l'unité est ajouté si ce n'est pas l'unité sélectionnée.
 *
 * La couronne `radius` ne se découvre QUE si la case où l'on entre était inconnue. Sinon, en marchant sur des cases
 * connues, on révélerait des cases voisines sans le dire, et « Nouvelle case découverte » ne serait jamais annoncé.
 */
import { announcerPrefix, shouldAnnounce } from "./groups";
import type { GameContext } from "../context";
import { describeCell } from "../describe";
import { inBounds } from "../grid";
import type { Cell, Unit } from "../types";
import { describeUnknownAround, markDiscovered, veilOf } from "./discovery";
import { discoveryXp } from "./heroes/xp";
import { t } from "../../i18n";

/** Découvre les cases autour de `center` (rayon `radius`) et renvoie celles qui étaient inconnues. */
function revealAround(ctx: GameContext, center: Cell, radius: number): Cell[] {
	const w = ctx.world;
	const fresh: Cell[] = [];
	for (let dy = -radius; dy <= radius; dy++) {
		for (let dx = -radius; dx <= radius; dx++) {
			if (dx === 0 && dy === 0) continue;
			const c = { x: center.x + dx, y: center.y + dy };
			if (!inBounds(c, w.def.width, w.def.height)) continue;
			// Une vapeur épaisse ne se lève pas parce qu'on passe à côté (seule la case où l'on entre se découvre toujours).
			if (veilOf(w, c)?.walkable === false) continue;
			if (markDiscovered(w, c)) fresh.push(c);
		}
	}
	return fresh;
}

export function enterCell(ctx: GameContext, u: Unit, stopped: boolean): void {
	const w = ctx.world;
	const radius = Math.max(0, w.def.exploration?.radius ?? 0);
	const isNew = markDiscovered(w, u.cell); // la case où l'on entre se découvre toujours
	const around = isNew ? revealAround(ctx, u.cell, radius).length : 0;

	const parts: string[] = [];
	if (isNew) {
		ctx.emit({ type: "cue", cue: "discover" });
		parts.push(t("world:newCell", { cell: describeCell(ctx, u.cell, false, false) }));
		if (around > 0) parts.push(t("world:around", { count: around }));
		parts.push(...discoveryXp(ctx, u));
	}
	if (stopped && (isNew || !u.task)) {
		const warning = describeUnknownAround(w, u.cell);
		if (warning) parts.push(warning);
	}
	if (parts.length === 0) return;

	if (!shouldAnnounce(ctx, u, "explore")) return;
	ctx.say(`${announcerPrefix(ctx, u)}${parts.join(" ")}`);
}
