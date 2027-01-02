/*
 * MENUS DU COMMERCE : M > Comptoir > Commerce avec… > Vendre / Acheter / Convois en route.
 * Seulement des menus (pas de panneau) : le choix d'une quantité se fait parmi les lots du partenaire (partners.json > lots),
 * chacun annonçant ce qu'il rapporte et le temps de l'aller-retour. Les règles sont dans systems/trade.ts.
 */
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { describeDuration } from "./systems/distance";
import { effectsOf, effectsOfType } from "./systems/effects";
import {
	amountsFor, buy, buyProblem, convoyLines, describePartner, partnerBuys, partnerName, partnerSells, purchaseGold, roundTripOf, sell, sellProblem, saleGold, unitPrice,
} from "./systems/trade";
import type { Id } from "./types";
import { ordersEntry } from "./ordersMenu";
import { num, t } from "../i18n";

type Mode = "sell" | "buy";

/** Entrée du comptoir dans la fiche d'un bâtiment : une ligne par partenaire qu'il permet de joindre. */
export function tradeEntries(game: Game, building: Id): MenuItem[] {
	const partners = effectsOfType(effectsOf(game.data.buildings[building]), "trade").flatMap((e) => e.partners);
	return partners.map((partner, i) => ({
		label: t("trade:entry", { partner: partnerName(partner) }),
		shortcut: i === 0 ? "c" : undefined,
		submenu: () => partnerMenu(game, partner),
	}));
}

function partnerMenu(game: Game, partner: Id): Menu {
	return {
		title: t("trade:title", { partner: partnerName(partner) }),
		text: describePartner(game, partner),
		items: [
			{ label: t("trade:sell"), shortcut: "v", submenu: () => goodsMenu(game, partner, "sell") },
			{ label: t("trade:buy"), shortcut: "a", submenu: () => goodsMenu(game, partner, "buy") },
			{ label: t("trade:convoys", { count: game.state.convoys?.length ?? 0 }), shortcut: "c", submenu: () => convoysMenu(game) },
			...ordersEntry(game),
		],
	};
}

/** Les ressources qu'on peut vendre (celles qu'on a en stock) ou acheter (celles que le partenaire vend), avec leur prix. */
function goodsMenu(game: Game, partner: Id, mode: Mode): Menu {
	const stock = (res: Id) => game.state.stock[res] ?? 0;
	const list = mode === "sell" ? partnerBuys(game, partner).filter((r) => stock(r) > 0) : partnerSells(partner);
	const items: MenuItem[] = list.map((res, i) => ({
		label: t(mode === "sell" ? "trade:goodSell" : "trade:goodBuy", { label: game.data.resources[res].label, have: stock(res), price: num(unitPrice(game, partner, res, mode)) }),
		shortcut: String(i + 1),
		submenu: () => amountsMenu(game, partner, mode, res),
	}));
	return { title: t(mode === "sell" ? "trade:sell" : "trade:buy"), text: items.length ? undefined : t(mode === "sell" ? "trade:nothingToSell" : "trade:nothingToBuy"), items };
}

/** Les lots proposés : chacun dit ce qu'il rapporte (ou coûte) et le temps de l'aller-retour. Un lot impossible dit pourquoi. */
function amountsMenu(game: Game, partner: Id, mode: Mode, res: Id): Menu {
	const label = game.data.resources[res].label;
	const max = mode === "sell" ? (game.state.stock[res] ?? 0) : maxAffordable(game, partner, res);
	const time = describeDuration(game, roundTripOf(game, partner));
	const items: MenuItem[] = amountsFor(partner, max).map((amount, i) => {
		const gold = mode === "sell" ? saleGold(game, partner, res, amount) : purchaseGold(game, partner, res, amount);
		const problem = mode === "sell" ? sellProblem(game, partner, res, amount) : buyProblem(game, partner, res, amount);
		const text = t(mode === "sell" ? "trade:lotSell" : "trade:lotBuy", { amount, label, gold, time });
		return {
			label: problem ? t("trade:lotProblem", { lot: text, problem }) : text,
			shortcut: String(i + 1),
			run: () =>
				game.runInstant(() => {
					if (mode === "sell") sell(game, partner, res, amount);
					else buy(game, partner, res, amount);
					game.planner.begin(); // Z ne doit pas défaire un départ de convoi
				}),
		};
	});
	return { title: t("trade:lotsTitle", { label }), text: items.length ? undefined : t("trade:noLot", { label }), items };
}

/** Combien d'unités on peut acheter avec l'or qu'on a (au plus 1000 : le plus gros lot proposé reste lisible). */
function maxAffordable(game: Game, partner: Id, res: Id): number {
	const gold = game.state.stock.gold ?? 0;
	let n = 0;
	while (n < 1000 && purchaseGold(game, partner, res, n + 1) <= gold) n++;
	return n;
}

/** Les convois en route : une phrase chacun (lecture seule). */
function convoysMenu(game: Game): Menu {
	const lines = convoyLines(game);
	return { title: t("trade:convoysTitle"), text: lines.length ? undefined : t("trade:noConvoy"), items: lines.map((label) => ({ label })) };
}
