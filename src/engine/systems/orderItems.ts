/*
 * COMMANDES — ce qui est demandé : calcul des quantités, vérification du stock, prélèvement, phrases.
 * Les quantités suivent le JEU, pas un chiffre figé : { resource, share } = une part du STOCKAGE MAX de la base (jamais de quantité démesurée
 * au début), arrondie au pas (step). Une quantité fixe s'écrit { resource, amount } ; des soldats, { unit, count }.
 */
import type { GameContext } from "../context";
import type { Id, OpenOrder } from "../types";
import { normalizeGroups } from "./groups";
import { heroDef } from "./heroes/state";
import { removeUnit } from "./health";
import { storageCap } from "./storage";
import { stopUnit } from "./units";
import type { ItemSpec, OrderTemplate } from "./ordersConfig";
import { andList, lower, t } from "../../i18n";

/** La quantité d'une ressource demandée par cet élément. */
function quantity(ctx: GameContext, it: ItemSpec): number {
	if (it.amount !== undefined) return it.amount;
	const cap = storageCap(ctx, it.resource!, ctx.state.worlds[ctx.state.currentId]);
	const step = it.step ?? 5;
	const raw = Number.isFinite(cap) ? (it.share ?? 0) * cap : 0;
	return Math.max(it.min ?? step, Math.min(it.max ?? Infinity, Math.round(raw / step) * step));
}

/** Construit ce que demande ce modèle aujourd'hui : { items: ressources, units: soldats }. */
export function buildItems(ctx: GameContext, tpl: OrderTemplate): Pick<OpenOrder, "items" | "units"> {
	const items: Record<Id, number> = {};
	const units: Record<Id, number> = {};
	for (const it of tpl.items) {
		if (it.unit) units[it.unit] = (units[it.unit] ?? 0) + (it.count ?? 1);
		else if (it.resource) items[it.resource] = (items[it.resource] ?? 0) + quantity(ctx, it);
	}
	return { items, units };
}

/** Les soldats de ce type qu'on peut envoyer (pas les héros), les derniers recrutés d'abord. */
const sendable = (ctx: GameContext, kind: Id) => ctx.world.units.filter((u) => u.kind === kind && !heroDef(ctx.data, u.kind)).reverse();

/** Ce qui manque pour envoyer cette commande (liste de phrases ; vide = tout est là). */
export function missingItems(ctx: GameContext, o: Pick<OpenOrder, "items" | "units">): string[] {
	const out: string[] = [];
	for (const [res, n] of Object.entries(o.items)) {
		const lack = n - (ctx.state.stock[res] ?? 0);
		if (lack > 0) out.push(t("common:amountOf", { amount: lack, label: ctx.data.resources[res].label }));
	}
	for (const [kind, n] of Object.entries(o.units)) {
		const lack = n - sendable(ctx, kind).length;
		if (lack > 0) out.push(t("common:amountOf", { amount: lack, label: unitLabel(ctx, kind, lack) }));
	}
	return out;
}

function unitLabel(ctx: GameContext, kind: Id, n: number): string {
	const def = ctx.data.units[kind];
	return lower(n > 1 ? (def.labelPlural ?? def.label) : def.label);
}

/** Retire du stock et du campement ce qui part avec le convoi. Suppose missingItems() vide. */
export function takeItems(ctx: GameContext, o: Pick<OpenOrder, "items" | "units">): void {
	for (const [res, n] of Object.entries(o.items)) ctx.state.stock[res] = (ctx.state.stock[res] ?? 0) - n;
	for (const [kind, n] of Object.entries(o.units)) {
		for (const u of sendable(ctx, kind).slice(0, n)) {
			stopUnit(ctx, u); // un chantier en cours est remboursé
			removeUnit(ctx.world, u);
		}
	}
	normalizeGroups(ctx.world, ctx.data);
}

/** « 40 bois, 20 pierre et 2 fantassins » */
export function describeItems(ctx: GameContext, o: Pick<OpenOrder, "items" | "units">): string {
	const goods = Object.entries(o.items).map(([res, n]) => t("common:amountOf", { amount: n, label: ctx.data.resources[res].label }));
	const men = Object.entries(o.units).map(([kind, n]) => t("common:amountOf", { amount: n, label: unitLabel(ctx, kind, n) }));
	return andList([...goods, ...men]);
}
