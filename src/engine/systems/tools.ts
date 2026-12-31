/*
 * SYSTÈME : OUTILS (achat et équipement au campement) — les statistiques viennent de systems/inventory.ts.
 *
 * Un objet s'achète au campement. Un seul objet par emplacement (slot) et par unité, SAUF amélioration :
 * un objet de niveau supérieur remplace celui de son emplacement (hache -> hache en acier).
 * Les objets de départ (buyable: false) ne se vendent pas : ils sont donnés à la création de l'unité.
 */
import type { GameContext } from "../context";
import { sameCell } from "../grid";
import type { Id, ToolDef, Unit } from "../types";
import { itemDef, itemEffects, itemLevel, workStatsOf } from "./inventory";
import type { ItemDef } from "./inventory";
import { statOf } from "./stats";
import { joinList, t } from "../../i18n";

export interface WorkStats {
	capacity: number;
	speed: number;
}

/** Statistiques de travail effectives (pour la ressource `kind` si elle est donnée : la hache ne joue que sur le bois). */
export function workStats(ctx: GameContext, u: Unit, kind?: Id): WorkStats {
	const base = workStatsOf(ctx.data, u, kind); // objets (anciens champs) ; les modificateurs s'ajoutent par-dessus
	return {
		capacity: Math.max(1, Math.floor(statOf(ctx, u, "capacity", base.capacity, kind))),
		speed: statOf(ctx, u, "workSpeed", base.speed, kind),
	};
}

/** "capacité x2" / "dégâts +4, défense +1" */
export const toolEffectText = (tool: ToolDef): string => joinList(itemEffects(tool as ItemDef));

/** Cette unité peut-elle utiliser (et acheter) cet objet ? */
export function canUseTool(ctx: GameContext, u: Unit, id: Id): boolean {
	const tool = itemDef(ctx.data, id);
	if (!tool || tool.buyable === false) return false;
	return tool.units ? tool.units.includes(u.kind) : ctx.data.units[u.kind].canHarvest;
}

/** Le nom d'un emplacement d'objet (equip.json > slot) ; à défaut, son identifiant. */
const slotLabel = (slot: string): string => t(`equip:slot.${slot}`, { defaultValue: slot });

/** Pourquoi cette unité ne peut pas s'équiper de cet objet maintenant (null = elle peut). */
export function toolProblem(ctx: GameContext, u: Unit, id: Id): string | null {
	const tool = itemDef(ctx.data, id)!;
	if (!canUseTool(ctx, u, id)) return t("equip:cannotUse", { name: u.name, label: tool.label });
	const same = u.tools.map((x) => itemDef(ctx.data, x)).find((x) => x && x.slot === tool.slot);
	if (same && itemLevel(same) >= itemLevel(tool)) return t("equip:alreadyHas", { name: u.name, label: same.label, slot: slotLabel(tool.slot) });
	if (u.task?.type === "build") return t("equip:busy", { name: u.name });
	if (u.path.length > 0 || !sameCell(u.cell, ctx.world.town)) return t("equip:atTown", { name: u.name });
	const missing = Object.entries(tool.cost)
		.filter(([k, n]) => (ctx.state.stock[k] ?? 0) < n)
		.map(([k, n]) => t("common:amountOf", { amount: n - (ctx.state.stock[k] ?? 0), label: ctx.data.resources[k].label }));
	if (missing.length) return t("common:missing", { label: tool.label, items: joinList(missing) });
	return null;
}

/** Équipe l'unité (paie le coût ; remplace l'objet de niveau inférieur du même emplacement). */
export function equipTool(ctx: GameContext, u: Unit, id: Id): void {
	const problem = toolProblem(ctx, u, id);
	if (problem) return ctx.fail(problem);
	const tool = itemDef(ctx.data, id)!;
	for (const [k, n] of Object.entries(tool.cost)) ctx.state.stock[k] -= n;
	const old = u.tools.find((x) => itemDef(ctx.data, x)?.slot === tool.slot);
	if (old) u.tools = u.tools.filter((x) => x !== old);
	u.tools.push(id);
	const effects = toolEffectText(tool);
	const replaced = old ? itemDef(ctx.data, old)!.label : "";
	// Une phrase = une clé : les variantes (avec / sans « à la place de », avec / sans effets) sont des clés différentes.
	const vars = { name: u.name, label: tool.label, level: itemLevel(tool), replaced, effects };
	ctx.say(t(replaced ? (effects ? "equip:doneReplaceEffects" : "equip:doneReplace") : effects ? "equip:doneEffects" : "equip:done", vars));
}
