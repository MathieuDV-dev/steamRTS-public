/*
 * POINTS DE VIE HORS COMBAT — les blessures restent d'un combat à l'autre.
 *
 * On mémorise les points de vie PERDUS (unit.wounds, sauvegardé ; absent = indemne) et non les points de vie restants : un héros
 * qui monte de niveau gagne son point de vie tout de suite, et une ancienne sauvegarde n'a rien à convertir.
 *
 * Une unité tombée à 0 en combat :
 *   - une unité ordinaire meurt (game.json > combat.permadeath ; false : elle se relève à 1 point de vie) ;
 *   - un héros se relève toujours à 1 point de vie (sa mort est une affaire de scénario).
 *
 * Les soins : systems/healing.ts (effet de bâtiment « heal »).
 */
import type { GameContext } from "../context";
import type { GameData, Unit, World } from "../types";
import type { CombatState } from "../combat";
import { normalizeGroups } from "./groups";
import { heroDef, levelBonus } from "./heroes/state";
import { stopUnit } from "./units";
import { t } from "../../i18n";

export const maxHpOf = (data: GameData, u: Unit): number => data.units[u.kind].hp + levelBonus(data, u).hp;
export const hpOf = (data: GameData, u: Unit): number => Math.max(1, maxHpOf(data, u) - (u.wounds ?? 0));

function setHp(data: GameData, u: Unit, hp: number): void {
	const lost = maxHpOf(data, u) - hp;
	if (lost > 0) u.wounds = lost;
	else delete u.wounds;
}

/** Retire une unité de la carte en gardant la sélection cohérente. */
export function removeUnit(w: World, u: Unit): void {
	const idx = w.units.indexOf(u);
	if (idx < 0) return;
	w.units.splice(idx, 1);
	if (w.selected === idx) w.selected = null;
	else if (w.selected !== null && w.selected > idx) w.selected -= 1;
}

/** Fin d'un combat : reporte les points de vie sur les unités, retire les mortes. Renvoie les phrases à lire. */
export function applyCombatHealth(ctx: GameContext, combat: CombatState): string[] {
	const lines: string[] = [];
	const permadeath = ctx.data.game.combat.permadeath !== false;
	for (const f of combat.allies) {
		const u = ctx.world.units.find((x) => x.id === f.unitId);
		if (!u) continue;
		if (f.hp > 0) setHp(ctx.data, u, f.hp);
		else if (permadeath && !heroDef(ctx.data, u.kind)) {
			stopUnit(ctx, u); // un chantier en cours est remboursé
			removeUnit(ctx.world, u);
			lines.push(t("recap:dead", { name: u.name, context: u.gender ?? "male" }));
		} else {
			setHp(ctx.data, u, 1);
			lines.push(t("recap:recovers", { name: u.name }));
		}
	}
	normalizeGroups(ctx.world, ctx.data); // un groupe vidé disparaît
	return lines;
}
