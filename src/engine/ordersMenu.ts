/*
 * MENUS DES COMMANDES DE LA MÉTROPOLE : Échap > Commandes de la métropole (toujours joignable), et aussi dans le menu du comptoir.
 * Chaque commande s'ouvre sur sa missive ; on peut envoyer le convoi ou demander un délai. Règles : systems/orders.ts.
 */
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { describeDuration } from "./systems/distance";
import { atHome, delayOrder, ordersOf, sendOrder } from "./systems/orders";
import { ORDERS } from "./systems/ordersConfig";
import { orderText, orderTitle } from "./systems/ordersDialog";
import { tripOf } from "./systems/trade";
import type { OpenOrder } from "./types";
import { t } from "../i18n";

/** L'entrée « Commandes de la métropole (n)… » : seulement s'il y en a d'ouvertes. */
export function ordersEntry(game: Game): MenuItem[] {
	const count = ordersOf(game).open.length;
	return count ? [{ label: t("orders:menuEntry", { count }), shortcut: "m", submenu: () => ordersMenu(game) }] : [];
}

/** La liste des commandes ouvertes. */
export function ordersMenu(game: Game): Menu {
	const open = ordersOf(game).open;
	return {
		title: t("orders:menuTitle"),
		text: open.length ? undefined : t("orders:none"),
		items: open.map((o, i) => ({
			label: t("orders:menuItem", { title: orderTitle(o.id), time: describeDuration(game, o.left) }),
			shortcut: String(i + 1),
			submenu: () => orderMenu(game, o),
		})),
	};
}

/** Une commande : sa missive en texte, puis les actions possibles. */
function orderMenu(game: Game, order: OpenOrder): Menu {
	const trip = tripOf(game, ORDERS[order.id].partner);
	const items: MenuItem[] = [];
	if (!order.sent && atHome(game)) items.push({ label: t("orders:sendNow"), shortcut: "e", run: () => act(game, () => sendOrder(game, order)) });
	if (!order.sent && !order.delayed) items.push({ label: t("orders:askDelay"), shortcut: "d", run: () => act(game, () => delayOrder(game, order)) });
	return { title: orderTitle(order.id), text: orderText(game, order, trip), items };
}

/** Une action de commande : immédiate, jamais défaite par Z. */
function act(game: Game, action: () => boolean): void {
	game.runInstant(() => {
		action();
		game.planner.begin();
	});
}
