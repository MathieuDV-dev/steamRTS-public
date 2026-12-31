/*
 * HÉROS : CODES DE TRICHE (appelés par engine/cheats.ts, liés à la console dans input/consoleCheats.ts).
 *   cxp(n)        : n niveaux d'un coup (1 par défaut) aux héros sélectionnés : le héros choisi, ou ceux du groupe choisi
 *   cheros("id")  : ajoute un héros (défaut : le premier) sur le campement de la carte en cours, dans un groupe s'il y a de la place
 */
import { isKind } from "../kinds";
import { selectedUnit } from "../../commands/orders";
import type { GameContext } from "../../context";
import { pickUnitGender } from "../../gender";
import type { Unit } from "../../types";
import { autoAssign, findGroup, membersOf } from "../groups";
import { startKit } from "../inventory";
import { groupMates } from "./group";
import { heroInit, heroStateOf, isHero, unitName } from "./state";
import { addXp, xpNeeded } from "./xp";

type Say = (text: string) => string;

/** Les héros concernés : ceux du groupe sélectionné, ou le héros sélectionné et les héros de son groupe. */
export function selectedHeroes(ctx: GameContext): Unit[] {
	const w = ctx.world;
	const group = w.selectedGroup ? findGroup(w, w.selectedGroup) : undefined;
	const chosen = group ? membersOf(w, group) : [selectedUnit(ctx)].filter((u): u is Unit => !!u);
	return [...new Set(chosen.flatMap((u) => groupMates(w.units, u)))].filter((u) => isHero(ctx.data, u));
}

export function giveXpCheat(ctx: GameContext, ok: Say, ko: Say, levels = 1): string {
	const heroes = selectedHeroes(ctx);
	if (heroes.length === 0) return ko("sélectionnez d'abord un héros, ou un groupe qui en compte un (Alt + flèche droite ou gauche).");
	const lines: string[] = [];
	for (const hero of heroes) {
		const h = heroStateOf(ctx.data, hero)!;
		if (xpNeeded(ctx.data, h.level) === null) lines.push(`${hero.name} est déjà au niveau maximum.`);
		for (let i = 0; i < Math.max(1, Math.trunc(levels)); i++) {
			const need = xpNeeded(ctx.data, h.level);
			if (need === null) break;
			lines.push(addXp(ctx.data, hero, need - h.xp));
		}
	}
	return ok(lines.join(" "));
}

export function giveHeroCheat(ctx: GameContext, ok: Say, ko: Say, id?: string): string {
	const heroIds = Object.keys(ctx.data.units).filter((k) => ctx.data.units[k].hero);
	const kind = id ?? heroIds[0];
	if (!kind || !heroIds.includes(kind)) return ko(`héros inconnu « ${id} ». Héros disponibles : ${heroIds.join(", ")}.`);
	const w = ctx.world;
	if (w.units.some((u) => isKind(ctx.data, u.kind, kind))) return ko(`${ctx.data.units[kind].label} est déjà sur cette carte.`);
	const gender = pickUnitGender(ctx.data, kind, () => ctx.rng());
	const unit: Unit = {
		id: `${kind}-1`,
		kind,
		name: unitName(ctx.data, kind, 1, gender),
		gender,
		cell: { ...w.town },
		path: [],
		stepLeft: 0,
		carrying: null,
		task: null,
		tools: startKit(ctx.data, kind),
		...heroInit(ctx.data, kind),
	};
	w.units.push(unit);
	const group = autoAssign(w, ctx.data, unit);
	return ok(`${unit.name} rejoint le campement${group ? `, dans ${group.name ?? `Groupe ${group.number}`}` : ""}.`);
}
