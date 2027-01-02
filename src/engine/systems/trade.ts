/*
 * SYSTÈME : COMMERCE — échanger avec un partenaire (la métropole, plus tard d'autres communautés). Tout est décrit dans
 * data/json/partners.json ; la monnaie est l'OR.
 *
 *   VENDRE   : les marchandises quittent le stock tout de suite, le convoi arrive, et revient avec l'or.
 *   ACHETER  : l'or quitte le stock tout de suite, le convoi arrive, et revient avec les marchandises.
 *
 * Le prix est fixé au DÉPART (on sait ce qu'on aura) : valeur de la ressource (resources.json > value) x taux du partenaire.
 * Quand on VEND, chaque unité baisse un peu le prix (saturation), qui remonte avec le temps : la métropole est une soupape pour
 * le trop-plein de ressources, pas une machine à or.
 *
 * Les convois (state.convoys) avancent À CHAQUE TICK, quelle que soit la carte en cours : un convoi continue de rouler pendant
 * qu'on est sur une expédition. Au retour, la livraison va sur la carte d'où il est parti (convoy.home), au-delà du plafond de
 * stockage (on ne perd jamais ce qu'on reçoit).
 * La durée du trajet vient de la distance du partenaire : voir systems/distance.ts.
 */
import raw from "../../data/json/partners.json";
import type { GameContext } from "../context";
import type { Convoy, Id } from "../types";
import { describeDuration, roundTripSeconds, secondsPerDay, tripSeconds } from "./distance";
import { signal } from "./signals";
import { andList, t } from "../../i18n";

export interface PartnerCfg {
	distance: number;
	convoySpeed: number;
	sells: Id[];
	buys: Id[] | "all";
	sellRate: number;
	buyRate: number;
	saturation: { perUnit: number; min: number; recoverPerDay: number };
	lots: number[];
}
const DATA = Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("_"))) as unknown as Record<Id, PartnerCfg>;
export const PARTNERS = DATA;

export const partnerName = (id: Id): string => t(`trade:partners.${id}`);
const GOLD = "gold";

/* ---------- Ce qui se vend et s'achète ---------- */

/** Ce que le partenaire VEND au joueur. */
export const partnerSells = (partner: Id): Id[] => PARTNERS[partner].sells;

/** Ce que le partenaire ACHÈTE au joueur (jamais l'or : c'est la monnaie). */
export function partnerBuys(ctx: GameContext, partner: Id): Id[] {
	const b = PARTNERS[partner].buys;
	return (b === "all" ? Object.keys(ctx.data.resources) : b).filter((r) => r !== GOLD);
}

/* ---------- Prix ---------- */

/** Le prix du partenaire pour cette ressource : 1 = normal, plus bas quand on a trop vendu (jamais sous saturation.min). */
export const priceLevel = (ctx: GameContext, partner: Id, res: Id): number => ctx.state.market?.[partner]?.[res] ?? 1;

const valueOf = (ctx: GameContext, res: Id): number => ctx.data.resources[res].value;

/** Or reçu en vendant `qty` unités : chacune est payée un peu moins que la précédente (saturation). Arrondi à l'unité inférieure. */
export function saleGold(ctx: GameContext, partner: Id, res: Id, qty: number): number {
	const p = PARTNERS[partner];
	let level = priceLevel(ctx, partner, res);
	let total = 0;
	for (let i = 0; i < qty; i++) {
		total += valueOf(ctx, res) * p.sellRate * level;
		level = Math.max(p.saturation.min, level - p.saturation.perUnit);
	}
	return Math.floor(total);
}

/** Or payé en achetant `qty` unités (arrondi à l'unité supérieure). Le prix d'achat ne bouge pas. */
export const purchaseGold = (ctx: GameContext, partner: Id, res: Id, qty: number): number => Math.ceil(valueOf(ctx, res) * PARTNERS[partner].buyRate * qty);

/** Prix d'UNE unité (pour dire « 0,08 or l'unité »), d'après un lot de dix. */
export const unitPrice = (ctx: GameContext, partner: Id, res: Id, mode: "sell" | "buy"): number =>
	mode === "sell" ? valueOf(ctx, res) * PARTNERS[partner].sellRate * priceLevel(ctx, partner, res) : valueOf(ctx, res) * PARTNERS[partner].buyRate;

/** Les prix remontent avec le temps (à chaque tick). */
function recoverPrices(ctx: GameContext, dt: number): void {
	const market = ctx.state.market;
	if (!market) return;
	for (const [partner, table] of Object.entries(market)) {
		const gain = (PARTNERS[partner]?.saturation.recoverPerDay ?? 0) * (dt / secondsPerDay(ctx));
		for (const res of Object.keys(table)) {
			table[res] = Math.min(1, table[res] + gain);
			if (table[res] >= 1) delete table[res];
		}
	}
}

/* ---------- Convois ---------- */

/** Durée d'un aller du convoi vers ce partenaire. */
export const tripOf = (ctx: GameContext, partner: Id): number => tripSeconds(ctx, PARTNERS[partner].distance, PARTNERS[partner].convoySpeed, partner);

/** Durée de l'aller-retour (ce qu'on annonce avant d'envoyer). */
export const roundTripOf = (ctx: GameContext, partner: Id): number => roundTripSeconds(ctx, PARTNERS[partner].distance, PARTNERS[partner].convoySpeed, partner);

const listOf = (ctx: GameContext, items: Record<Id, number>): string =>
	andList(Object.entries(items).map(([k, n]) => t("common:amountOf", { amount: n, label: ctx.data.resources[k].label })));

/** Secondes avant le retour d'un convoi. */
export const remaining = (c: Convoy): number => (c.phase === "out" ? c.outSeconds - c.timer + c.backSeconds : c.backSeconds - c.timer);

/** Une phrase par convoi en route (pour le menu). */
export const convoyLines = (ctx: GameContext): string[] =>
	(ctx.state.convoys ?? []).map((c) => c.orderSeq !== undefined ? t("trade:orderConvoyLine", { partner: partnerName(c.partner), give: listOf(ctx, c.give), time: describeDuration(ctx, Math.max(0, c.outSeconds - c.timer)) }) : t("trade:convoyLine", { partner: partnerName(c.partner), give: listOf(ctx, c.give), take: listOf(ctx, c.take), time: describeDuration(ctx, remaining(c)) }));

function dispatch(ctx: GameContext, partner: Id, give: Record<Id, number>, take: Record<Id, number>): void {
	const w = ctx.world;
	const state = ctx.state;
	for (const [res, n] of Object.entries(give)) state.stock[res] = (state.stock[res] ?? 0) - n;
	state.convoySeq = (state.convoySeq ?? 0) + 1;
	const trip = tripOf(ctx, partner);
	(state.convoys ??= []).push({ id: `convoi-${state.convoySeq}`, partner, home: w.id, give, take, phase: "out", timer: 0, outSeconds: trip, backSeconds: trip });
}

/** Pourquoi on ne peut pas vendre ce lot (null = on peut). */
export function sellProblem(ctx: GameContext, partner: Id, res: Id, qty: number): string | null {
	const label = ctx.data.resources[res].label;
	if (!partnerBuys(ctx, partner).includes(res)) return t("trade:notBought", { partner: partnerName(partner), label });
	if ((ctx.state.stock[res] ?? 0) < qty) return t("trade:noStock", { label });
	if (saleGold(ctx, partner, res, qty) < 1) return t("trade:worthless", { amount: qty, label });
	return null;
}

/** Pourquoi on ne peut pas acheter ce lot (null = on peut). */
export function buyProblem(ctx: GameContext, partner: Id, res: Id, qty: number): string | null {
	const label = ctx.data.resources[res].label;
	if (!partnerSells(partner).includes(res)) return t("trade:notSold", { partner: partnerName(partner), label });
	const gold = purchaseGold(ctx, partner, res, qty);
	if ((ctx.state.stock[GOLD] ?? 0) < gold) return t("trade:noGold", { gold });
	return null;
}

/** Vend `qty` unités : elles partent maintenant, l'or revient avec le convoi. */
export function sell(ctx: GameContext, partner: Id, res: Id, qty: number): boolean {
	const problem = sellProblem(ctx, partner, res, qty);
	if (problem) return (ctx.fail(problem), false);
	const gold = saleGold(ctx, partner, res, qty);
	const p = PARTNERS[partner];
	const table = ((ctx.state.market ??= {})[partner] ??= {});
	table[res] = Math.max(p.saturation.min, priceLevel(ctx, partner, res) - qty * p.saturation.perUnit);
	dispatch(ctx, partner, { [res]: qty }, { [GOLD]: gold });
	ctx.say(t("trade:sold", { partner: partnerName(partner), amount: qty, label: ctx.data.resources[res].label, gold, time: describeDuration(ctx, roundTripOf(ctx, partner)) }));
	return true;
}

/** Achète `qty` unités : l'or part maintenant, les marchandises reviennent avec le convoi. */
export function buy(ctx: GameContext, partner: Id, res: Id, qty: number): boolean {
	const problem = buyProblem(ctx, partner, res, qty);
	if (problem) return (ctx.fail(problem), false);
	const gold = purchaseGold(ctx, partner, res, qty);
	dispatch(ctx, partner, { [GOLD]: gold }, { [res]: qty });
	ctx.say(t("trade:bought", { partner: partnerName(partner), amount: qty, label: ctx.data.resources[res].label, gold, time: describeDuration(ctx, roundTripOf(ctx, partner)) }));
	return true;
}

/** Le convoi est rentré : ce qu'il rapporte va sur la carte d'où il est parti (au-delà du plafond de stockage si besoin). */
function deliver(ctx: GameContext, c: Convoy): void {
	const home = ctx.state.worlds[c.home] ?? ctx.world;
	for (const [res, n] of Object.entries(c.take)) home.stock[res] = (home.stock[res] ?? 0) + n;
	ctx.emit({ type: "note", text: t("trade:delivered", { partner: partnerName(c.partner), items: listOf(ctx, c.take) }), cue: "deposit" });
	signal(ctx, "trade.done", { partner: c.partner, resource: Object.keys(c.take)[0], gold: c.take[GOLD] ?? 0 });
}

/** À chaque tick (voir game.ts) : les convois avancent, les prix remontent. */
export function updateTrade(ctx: GameContext, dt: number): void {
	recoverPrices(ctx, dt);
	const convoys = ctx.state.convoys;
	if (!convoys?.length) return;
	for (const c of [...convoys]) {
		if (c.orderSeq !== undefined) continue; // convoi de commande : systems/orders.ts
		c.timer += dt;
		if (c.phase === "out" && c.timer >= c.outSeconds) {
			c.timer -= c.outSeconds;
			c.phase = "back"; // arrivé : l'échange est fait, le convoi repart avec sa cargaison
		}
		if (c.phase === "back" && c.timer >= c.backSeconds) {
			ctx.state.convoys = (ctx.state.convoys ?? []).filter((x) => x !== c);
			deliver(ctx, c);
		}
	}
}

/** Les montants proposés dans les menus : les lots du partenaire qui tiennent dans `max`, puis « tout » (sans doublon). */
export function amountsFor(partner: Id, max: number): number[] {
	const lots = PARTNERS[partner].lots.filter((n) => n <= max);
	return max > 0 && !lots.includes(max) ? [...lots, max] : lots;
}

/** Une phrase décrivant le partenaire : sa distance, ce qu'il vend et ce qu'il achète. */
export function describePartner(ctx: GameContext, partner: Id): string {
	const names = (ids: Id[]) => andList(ids.map((r) => ctx.data.resources[r].label));
	const away = describeDuration(ctx, tripOf(ctx, partner));
	return t("trade:partnerText", { partner: partnerName(partner), time: away, sells: names(partnerSells(partner)), buys: names(partnerBuys(ctx, partner)) });
}

