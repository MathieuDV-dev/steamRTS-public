/*
 * SYSTÈME : REVENUS RÉGULIERS (ex. "+10 or par minute" gagnés grâce à un scénario terminé).
 * Un revenu est créé par une récompense de scénario (systems/rewards.ts) et vit dans state.incomes.
 *
 * `source` ne doit PAS contenir de texte traduit (il est sauvegardé, et la langue peut changer) : on y met l'ID du scénario
 * qui a donné le revenu. Le nom lu à voix haute est refait à chaque fois par incomeSourceName(). Une source qui n'est pas un id
 * de scénario (texte libre, anciens revenus) est lue telle quelle.
 */
import type { GameContext } from "../context";
import type { Id } from "../types";
import { addStock } from "./storage";
import { t } from "../../i18n";

/** Le nom lisible d'une source de revenu, dans la langue en cours : le nom du scénario si c'est un id, sinon le texte tel quel. */
export const incomeSourceName = (ctx: GameContext, source: string): string => ctx.data.scenarios[source]?.name ?? source;

/** `source` : l'id du scénario qui donne ce revenu (voir plus haut). */
export function addIncome(ctx: GameContext, source: string, resource: Id, amount: number, everySeconds: number): void {
	ctx.state.incomes.push({ id: `${source}:${resource}:${ctx.state.incomes.length}`, source, resource, amount, everySeconds, timer: 0 });
}

/** Fait avancer tous les revenus ; verse la ressource quand le délai est écoulé. */
export function updateIncomes(ctx: GameContext, dt: number): void {
	for (const inc of ctx.state.incomes) {
		inc.timer += dt;
		while (inc.timer >= inc.everySeconds) {
			inc.timer -= inc.everySeconds;
			addStock(ctx, inc.resource, inc.amount, true); // une récompense n'est jamais perdue, même au-dessus du plafond
			const label = ctx.data.resources[inc.resource].label;
			ctx.emit({ type: "note", text: t("incomes:pays", { source: incomeSourceName(ctx, inc.source), amount: inc.amount, label, total: ctx.state.stock[inc.resource] }), cue: "income" });
		}
	}
}
