/*
 * SYSTÈME : AMÉLIORATIONS — un achat équipe TOUTES les unités du type, présentes et futures.
 *
 * Une amélioration est un objet de data/json/tools.json qui s'achète (pas de `"buyable": false`). On l'achète une seule fois,
 * au campement (touche U), sans avoir à sélectionner d'unité. À l'achat :
 *   - toutes les unités qui peuvent l'utiliser (tools.json > units) le reçoivent tout de suite ; il remplace l'objet de
 *     niveau inférieur du même emplacement, et n'enlève jamais un objet meilleur ;
 *   - les recrues suivantes l'ont dès leur arrivée (voir kitWithUpgrades, appelée par systems/recruit.ts).
 * Les héros auront leur propre équipement, individuel (systems/tools.ts) : leur type ne figure pas dans `units`.
 *
 * Mémoire : world.upgrades (ids de tools.json), propre à chaque carte comme le stock.
 * Pour des améliorations communes à toutes les cartes : ne changer que ownedUpgrades() et la ligne qui l'allonge dans buyUpgrade().
 */
import type { GameContext } from "../context";
import type { Id } from "../types";
import { itemDef, itemLevel } from "./inventory";
import { toolEffectText } from "./tools";
import { joinList, t } from "../../i18n";

/** Les améliorations déjà achetées sur cette carte (ids de tools.json), dans l'ordre d'achat. */
export const ownedUpgrades = (ctx: GameContext): Id[] => ctx.world.upgrades ?? [];

/** Types d'unités qui reçoivent cet objet : tools.json > units, sinon ceux qui récoltent. Vide : ce n'est pas une amélioration. */
export function upgradeKinds(ctx: GameContext, id: Id): Id[] {
	const tool = itemDef(ctx.data, id);
	if (!tool || tool.buyable === false) return [];
	return Object.keys(ctx.data.units).filter((kind) => (tool.units ? tool.units.includes(kind) : ctx.data.units[kind].canHarvest));
}

/** Cette carte a-t-elle déjà cette amélioration, ou une meilleure du même emplacement pour les mêmes types d'unités ? */
export function upgradeOwned(ctx: GameContext, id: Id): boolean {
	const tool = itemDef(ctx.data, id);
	if (!tool) return false;
	const kinds = upgradeKinds(ctx, id);
	return ownedUpgrades(ctx).some((o) => {
		const d = itemDef(ctx.data, o);
		return !!d && d.slot === tool.slot && itemLevel(d) >= itemLevel(tool) && upgradeKinds(ctx, o).some((k) => kinds.includes(k));
	});
}

/** Pourquoi on ne peut pas acheter cette amélioration maintenant (null = on peut). */
export function upgradeProblem(ctx: GameContext, id: Id): string | null {
	const tool = itemDef(ctx.data, id);
	if (!tool || !upgradeKinds(ctx, id).length) return t("upgrades:unknown");
	if (upgradeOwned(ctx, id)) return t("upgrades:owned", { label: tool.label });
	const missing = Object.entries(tool.cost)
		.filter(([k, n]) => (ctx.state.stock[k] ?? 0) < n)
		.map(([k, n]) => t("common:amountOf", { amount: n - (ctx.state.stock[k] ?? 0), label: ctx.data.resources[k].label }));
	if (missing.length) return t("common:missing", { label: tool.label, items: joinList(missing) });
	return null;
}

/** La liste d'objets avec `id` à la place de l'objet de niveau inférieur du même emplacement ; inchangée (même tableau) si elle a déjà mieux. */
export function withItem(ctx: GameContext, tools: Id[], id: Id): Id[] {
	const tool = itemDef(ctx.data, id);
	if (!tool) return tools;
	const same = tools.find((x) => itemDef(ctx.data, x)?.slot === tool.slot);
	const have = same ? itemDef(ctx.data, same) : undefined;
	if (have && itemLevel(have) >= itemLevel(tool)) return tools;
	return [...tools.filter((x) => x !== same), id];
}

/** Les objets d'une nouvelle recrue : son kit de départ, puis toutes les améliorations déjà achetées pour son type. */
export function kitWithUpgrades(ctx: GameContext, kind: Id, kit: Id[]): Id[] {
	return ownedUpgrades(ctx)
		.filter((id) => upgradeKinds(ctx, id).includes(kind))
		.reduce((tools, id) => withItem(ctx, tools, id), kit);
}

/** Achète : paie une fois, équipe tout de suite chaque unité concernée, et le dit. Retourne false si c'est refusé (la raison est dite). */
export function buyUpgrade(ctx: GameContext, id: Id): boolean {
	const problem = upgradeProblem(ctx, id);
	if (problem) {
		ctx.fail(problem);
		return false;
	}
	const tool = itemDef(ctx.data, id)!;
	for (const [k, n] of Object.entries(tool.cost)) ctx.state.stock[k] -= n;
	const kinds = upgradeKinds(ctx, id);
	let equipped = 0;
	for (const u of ctx.world.units) {
		if (!kinds.includes(u.kind)) continue;
		const next = withItem(ctx, u.tools, id);
		if (next !== u.tools) {
			u.tools = next;
			equipped++;
		}
	}
	ctx.world.upgrades = [...ownedUpgrades(ctx), id];
	const effects = toolEffectText(tool);
	const bought = t(effects ? "upgrades:boughtEffects" : "upgrades:bought", { label: tool.label, level: itemLevel(tool), effects });
	const who = equipped ? t("upgrades:equipped", { count: equipped }) : t("upgrades:equippedNone");
	ctx.say(`${bought} ${who}`); // deux phrases entières, mises bout à bout
	return true;
}
