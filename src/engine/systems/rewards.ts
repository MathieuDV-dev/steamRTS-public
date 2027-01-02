/*
 * SYSTÈME : RÉCOMPENSES DE SCÉNARIO
 *
 * Chaque scénario liste ses récompenses (data/json/scenarios/*.json > rewards). Elles sont appliquées quand son
 * objectif est atteint. Chaque scénario peut donc donner autre chose : revenu, joker, et plus tard
 * bonus débloqué, niveau de campement, etc.
 * Les choix d'un évènement (events.json > options > effects) utilisent les mêmes récompenses : { "type": "xp", "amount": 30 }
 * donne de l'expérience à tous les héros de la carte (une récompense de scénario peut aussi en donner).
 * { "type": "skipEvents", "prefix": "tuto-" } passe tous les évènements de la carte dont l'id commence par « tuto- » (bouton
 * « Passer le tutoriel ») : ils n'écoutent plus rien (voir signals.ts). Ce n'est pas une récompense à annoncer.
 *
 * { "type": "units", "kind": "ouvrier", "count": 2 } fait arriver des renforts au campement de la carte en cours (systems/grant.ts).
 *
 * { "type": "order", "order": "premiere-commande" } ouvre tout de suite une commande de la métropole (systems/orders.ts).
 *
 * Pour ajouter un type de récompense :
 *   1. l'ajouter à `RewardDef` (types.ts)
 *   2. ajouter un `case` dans applyReward() ET describeReward() ci-dessous.
 */
import type { GameContext } from "../context";
import { giveXpToHeroes } from "./heroes/xp";
import { addIncome } from "./incomes";
import { grantUnits } from "./grant";
import { giveJoker } from "./jokers";
import { openOrder } from "./orders";
import { skipEvents } from "./signals";
import { addScore, setChoice } from "./story";
import { transformUnit } from "./transform";
import type { RewardDef, ScenarioDef } from "../types";
import { joinList, t } from "../../i18n";

export function applyReward(ctx: GameContext, r: RewardDef, scenario: ScenarioDef): void {
	switch (r.type) {
		case "income":
			return addIncome(ctx, scenario.id, r.resource, r.amount, r.everySeconds);
		case "joker":
			return giveJoker(ctx, r.joker, r.count);
		case "xp":
			return giveXpToHeroes(ctx, r.amount);
		case "skipEvents":
			return void skipEvents(ctx.world, r.prefix);
		case "setChoice":
			setChoice(ctx, r.choice, r.option);
			return;
		case "addScore":
			addScore(ctx, r.score, r.amount);
			return;
		case "transformUnit":
			transformUnit(ctx, r.from, r.to);
			return;
		case "music":
			return ctx.setMusic?.("scene", r.playlist);
		case "units":
			return grantUnits(ctx, r.kind, r.count);
		case "order":
			return void openOrder(ctx, r.order, true);
	}
}

/** La phrase d'une récompense (vide pour celles qui ne sont pas à annoncer). */
export function describeReward(ctx: GameContext, r: RewardDef): string {
	switch (r.type) {
		case "income":
			return t("rewards:income", { amount: r.amount, label: ctx.data.resources[r.resource].label, every: t("common:seconds", { count: r.everySeconds }) });
		case "joker":
			return t("rewards:joker", { n: r.count, label: ctx.data.jokers[r.joker].label });
		case "order":
			return t("rewards:order");
		case "units": {
			const def = ctx.data.units[r.kind];
			return t("rewards:units", { count: r.count, label: r.count > 1 ? (def.labelPlural ?? def.label) : def.label });
		}
		case "xp":
			return t("rewards:xp", { amount: r.amount });
		case "skipEvents":
		case "setChoice":
		case "addScore":
		case "transformUnit":
		case "music":
			return "";
	}
}

/** "Récompense : 10 or toutes les 60 secondes." (vide s'il n'y en a pas) */
export function describeRewards(ctx: GameContext, scenario: ScenarioDef): string {
	const list = scenario.rewards.map((r) => describeReward(ctx, r)).filter(Boolean);
	if (!list.length) return "";
	return t("rewards:line", { list: joinList(list) });
}
