/*
 * COMMANDES — la missive (dialogue qui met le jeu en pause) et la phrase qui décrit une commande ouverte.
 * Les actions (envoyer, demander un délai) sont passées par orders.ts : ce fichier ne connaît pas les règles.
 */
import type { GameContext } from "../context";
import type { Id, OpenOrder, PromptOption } from "../types";
import { describeDuration } from "./distance";
import { describeItems, missingItems } from "./orderItems";
import { andList, t } from "../../i18n";

export interface OrderActions {
	/** Secondes d'un trajet du convoi vers le partenaire. */
	trip: number;
	send(): boolean;
	delay(): boolean;
}

/** Le titre d'une commande : orders:titles.<id>, sinon un titre général. */
export const orderTitle = (id: Id): string => t(`orders:titles.${id}`, { defaultValue: t("orders:title") });

/** « La métropole réclame 40 bois et 2 fantassins. À livrer dans 12 jours (96 secondes)… » */
export function orderText(ctx: GameContext, order: OpenOrder, trip: number): string {
	const missing = missingItems(ctx, order);
	const depart = order.left - trip;
	return [
		t("orders:asks", { items: describeItems(ctx, order), time: describeDuration(ctx, order.left) }),
		order.sent
			? t("orders:onTheRoad")
			: depart > 0
				? t("orders:tripAndDeparture", { trip: describeDuration(ctx, trip), depart: describeDuration(ctx, depart) })
				: t("orders:tooLateToArrive", { trip: describeDuration(ctx, trip) }),
		order.sent ? "" : missing.length ? t("orders:youLack", { items: andList(missing) }) : t("orders:youHaveAll"),
	]
		.filter(Boolean)
		.join(" ");
}

/** La missive : arrive en pause, avec trois choix (envoyer si c'est possible, demander un délai, s'en occuper plus tard). */
export function askOrder(ctx: GameContext, order: OpenOrder, manual: boolean, a: OrderActions): void {
	ctx.emit({ type: "cue", cue: "alert" });
	const options: PromptOption[] = [];
	if (!missingItems(ctx, order).length) options.push({ label: t("orders:sendNow"), run: () => void a.send() });
	options.push({ label: t("orders:askDelay"), run: () => void a.delay() });
	options.push({ label: t("orders:later"), run: () => ctx.say(t("orders:laterSaid")) });
	const title = orderTitle(order.id);
	ctx.logOnly?.(`${title}. ${orderText(ctx, order, a.trip)}`);
	ctx.ask({ title: manual ? title : t("orders:missiveTitle", { title }), text: orderText(ctx, order, a.trip), options });
}

/** Ce que dit la touche O après l'objectif : l'état de la métropole et les commandes ouvertes (rien hors guerre et sans commande). */
export function describeOrders(ctx: GameContext, open: OpenOrder[], tripOf: (id: Id) => number, war: boolean, crisis: string): string {
	if (!open.length && !war) return "";
	const lines = open.map((o) => t("orders:line", { title: orderTitle(o.id), text: orderText(ctx, o, tripOf(o.id)) }));
	return [crisis, ...(lines.length ? lines : [t("orders:none")])].join(" ");
}
