/*
 * SYSTÈME : COMMANDES DE LA MÉTROPOLE — des demandes de ressources et de soldats pour soutenir l'effort de guerre.
 * Les réglages sont dans data/json/orders.json ; voir data/docs/COMMANDES.md. Le menu et la missive : engine/ordersMenu.ts.
 *
 * Deux sources, une même mécanique :
 *   - le CHRONO : un compte à rebours caché (state.orders.next), qui dépend de la jauge de crise (crisis.ts) ; il ne tourne que
 *     quand la guerre est là (orders.json > active) et sur la base (pendant une expédition, tout s'arrête) ;
 *   - les MOMENTS PRÉCIS : la récompense { type: order, order: <id> } ouvre une commande tout de suite, même si une autre est déjà
 *     ouverte et même hors guerre (tutoriel). Le chrono repart de zéro.
 *
 * Une commande se LIVRE par un convoi d'aller simple (state.convoys, orderSeq) : le trajet compte dans le délai. Arrivé avant la fin du
 * délai : récompenses onTime. Délai écoulé (convoi parti ou non) : récompenses failure, la commande est close.
 * Les convois de commande avancent sur toutes les cartes ; les délais et le chrono seulement sur la base.
 */
import type { GameContext } from "../context";
import type { Convoy, Id, OpenOrder, OrdersState } from "../types";
import { describeDuration, secondsPerDay } from "./distance";
import { describeCrisis, driftCrisis, nextDelaySeconds, warOn } from "./crisis";
import { buildItems, missingItems, takeItems } from "./orderItems";
import { askOrder, describeOrders, orderTitle } from "./ordersDialog";
import { ORDERS, ORDERS_CFG, type OrderTemplate } from "./ordersConfig";
import { holds } from "./conditions";
import { applyReward } from "./rewards";
import { signal } from "./signals";
import { tripOf } from "./trade";
import { andList, t } from "../../i18n";

export const ordersOf = (ctx: GameContext): OrdersState => (ctx.state.orders ??= { next: null, seq: 0, open: [] });

/** Sur la base : c'est là que le chrono et les délais tournent, et d'où partent les convois de commande. */
export const atHome = (ctx: GameContext): boolean => ctx.state.currentId === ORDERS_CFG.homeWorld;

/** Le modèle d'une commande (ou erreur claire si un id de données est faux). */
const templateOf = (id: Id): OrderTemplate => ORDERS[id];

/** Ouvre une commande et lit la missive. `manual` : même hors guerre, sans attendre la précédente. */
export function openOrder(ctx: GameContext, id: Id, manual = false): OpenOrder {
	const st = ordersOf(ctx);
	const tpl = templateOf(id);
	const order: OpenOrder = { seq: ++st.seq, id, ...buildItems(ctx, tpl), left: tpl.deadlineDays * secondsPerDay(ctx) };
	st.open.push(order);
	st.next = null; // le chrono repart de zéro
	askOrder(ctx, order, manual, { trip: tripOf(ctx, tpl.partner), send: () => sendOrder(ctx, order), delay: () => delayOrder(ctx, order) });
	return order;
}

/** Les commandes qui peuvent être tirées AUJOURD'HUI (automatiques, et dont la condition est vraie). */
const drawable = (ctx: GameContext): Id[] => Object.keys(ORDERS).filter((id) => ORDERS[id].auto !== false && holds(ctx, ORDERS[id].if));

/** Tirage pondéré. */
function draw(ctx: GameContext): Id | null {
	const ids = drawable(ctx);
	const total = ids.reduce((n, id) => n + (ORDERS[id].weight ?? 1), 0);
	let pick = ctx.rng() * total;
	for (const id of ids) {
		pick -= ORDERS[id].weight ?? 1;
		if (pick < 0) return id;
	}
	return ids[ids.length - 1] ?? null;
}

/** Règle la commande : récompenses, signal, elle quitte la liste. */
function settle(ctx: GameContext, order: OpenOrder, ok: boolean): void {
	const st = ordersOf(ctx);
	st.open = st.open.filter((o) => o !== order);
	const tpl = templateOf(order.id);
	for (const r of (ok ? tpl.onTime : tpl.failure) ?? []) applyReward(ctx, r, ctx.world.def);
	if (ok) st.next = Math.max(st.next ?? 0, ORDERS_CFG.cadence.restDays * secondsPerDay(ctx)); // répit garanti
	signal(ctx, "order.done", { order: order.id, result: ok ? "done" : "failed" });
}

/** Demander un délai : une seule fois par commande, un peu de crise en plus. */
export function delayOrder(ctx: GameContext, order: OpenOrder): boolean {
	if (order.delayed || order.sent) return (ctx.fail(t("orders:noDelay")), false);
	order.delayed = true;
	order.left += ORDERS_CFG.delay.days * secondsPerDay(ctx);
	applyReward(ctx, { type: "addScore", score: ORDERS_CFG.crisis.score, amount: ORDERS_CFG.delay.crisis }, ctx.world.def);
	ctx.say(t("orders:delayed", { time: describeDuration(ctx, order.left) }));
	return true;
}

/** Ce que la commande demande, ce qui manque, et si le convoi arrivera à temps. */
export const lateBy = (ctx: GameContext, order: OpenOrder): number => tripOf(ctx, templateOf(order.id).partner) - order.left;

/** Envoie le convoi de la commande : ce qui est demandé part maintenant. */
export function sendOrder(ctx: GameContext, order: OpenOrder): boolean {
	if (!atHome(ctx)) return (ctx.fail(t("orders:notHome")), false);
	if (order.sent) return (ctx.fail(t("orders:alreadySent")), false);
	const missing = missingItems(ctx, order);
	if (missing.length) return (ctx.fail(t("orders:missing", { items: andList(missing) })), false);
	takeItems(ctx, order);
	order.sent = true;
	const partner = templateOf(order.id).partner;
	const trip = tripOf(ctx, partner);
	ctx.state.convoySeq = (ctx.state.convoySeq ?? 0) + 1;
	(ctx.state.convoys ??= []).push({ id: `convoi-${ctx.state.convoySeq}`, partner, home: ctx.world.id, give: order.items, take: {}, phase: "out", timer: 0, outSeconds: trip, backSeconds: 0, orderSeq: order.seq });
	ctx.say(t("orders:sent", { time: describeDuration(ctx, trip), late: lateBy(ctx, order) > 0 ? t("orders:lateWarning") : "" }).trim());
	return true;
}

/** Un convoi de commande arrive : à temps si la commande est encore ouverte. */
function arrived(ctx: GameContext, c: Convoy): void {
	ctx.state.convoys = (ctx.state.convoys ?? []).filter((x) => x !== c);
	const order = ordersOf(ctx).open.find((o) => o.seq === c.orderSeq);
	if (!order) return ctx.emit({ type: "note", text: t("orders:tooLate"), cue: "alert" });
	ctx.emit({ type: "note", text: t("orders:arrived", { title: orderTitle(order.id) }), cue: "deposit" });
	settle(ctx, order, true);
}

/** Les convois de commande avancent partout (même pendant une expédition). */
function moveConvoys(ctx: GameContext, dt: number): void {
	for (const c of [...(ctx.state.convoys ?? [])]) {
		if (c.orderSeq === undefined) continue;
		c.timer += dt;
		if (c.timer >= c.outSeconds) arrived(ctx, c);
	}
}

/** Les délais courent : une commande dont le temps est écoulé échoue. */
function runDeadlines(ctx: GameContext, dt: number): void {
	for (const o of [...ordersOf(ctx).open]) {
		o.left -= dt;
		if (o.left > 0) continue;
		ctx.emit({ type: "note", text: t("orders:failed", { title: orderTitle(o.id) }), cue: "alert" });
		settle(ctx, o, false);
	}
}

/** Le chrono : quand il sonne (et qu'aucune commande n'est ouverte), une commande est tirée. */
function runChrono(ctx: GameContext, dt: number): void {
	const st = ordersOf(ctx);
	if (st.open.length) return;
	st.next ??= st.seq === 0 ? ORDERS_CFG.cadence.firstDays * secondsPerDay(ctx) : nextDelaySeconds(ctx);
	st.next -= dt;
	if (st.next > 0) return;
	const id = draw(ctx);
	if (id) openOrder(ctx, id);
	else st.next = nextDelaySeconds(ctx);
}

/** À chaque tick (voir game.ts). */
export function updateOrders(ctx: GameContext, dt: number): void {
	moveConvoys(ctx, dt);
	if (!atHome(ctx)) return; // en expédition, tout s'arrête (la base est gelée) ; seuls les convois roulent
	runDeadlines(ctx, dt); // les délais courent toujours, même pour une commande manuelle hors guerre
	if (!warOn(ctx)) return; // hors guerre : ni chrono ni montée de la crise
	driftCrisis(ctx, dt);
	runChrono(ctx, dt);
}

/** Ce que lit la touche O après l'objectif : la métropole (en mots) et les commandes ouvertes. */
export const describeOrdersNow = (ctx: GameContext): string =>
	describeOrders(ctx, ordersOf(ctx).open, (id) => tripOf(ctx, ORDERS[id].partner), warOn(ctx), describeCrisis(ctx));
