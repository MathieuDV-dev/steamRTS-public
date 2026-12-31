/*
 * SYSTÈME : SOINS — l'effet de bâtiment { "type": "heal", "amount": 1, "everySeconds": 8 } (8 secondes = 1 jour de jeu).
 *
 * Une unité blessée, à l'arrêt et à portée d'un soin (par défaut : sur la case du bâtiment), regagne `amount` points de vie
 * toutes les `everySeconds` secondes. Elle doit y rester : partir remet le compteur à zéro. Plusieurs soins s'additionnent.
 * Comme le reste du jeu, seule la carte en cours avance.
 */
import type { GameContext } from "../context";
import type { Unit } from "../types";
import { effectsReaching } from "./scope";
import { t } from "../../i18n";

/** Points de vie rendus par seconde à cette unité. */
const healRate = (ctx: GameContext, u: Unit): number =>
	effectsReaching(ctx, "heal", u).reduce((n, { effect }) => n + effect.amount / effect.everySeconds, 0);

export function updateHealing(ctx: GameContext, dt: number): void {
	for (const u of ctx.world.units) {
		const rate = u.wounds && u.path.length === 0 ? healRate(ctx, u) : 0;
		if (!rate) {
			delete u.healing;
			continue;
		}
		let progress = (u.healing ?? 0) + rate * dt;
		const points = Math.floor(progress + 1e-9); // 40 pas de 0,2 s font bien 8 s
		progress -= points;
		u.healing = progress;
		if (points < u.wounds!) {
			u.wounds! -= points;
			continue;
		}
		delete u.wounds;
		delete u.healing;
		ctx.emit({ type: "note", text: t("heal:healed", { name: u.name, context: u.gender ?? "male" }), cue: "deposit" });
	}
}
