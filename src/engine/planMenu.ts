/*
 * MENU DES ORDRES EN ATTENTE (touche P) — de simples données, comme les autres menus (voir menus.ts).
 * Chaque ordre donné pendant la pause est une ligne que NVDA lit avec les flèches ; la dernière entrée annule
 * le dernier ordre. Le carnet lui-même est dans systems/planning.ts.
 * Les TEXTES lus sont dans src/locales/<langue>/planMenu.json.
 */
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { t } from "../i18n";

export function planMenu(game: Game): Menu {
	const labels = game.planner.labels();
	if (labels.length === 0) {
		return {
			title: t("planMenu:title"),
			text: game.paused ? t("planMenu:none") : t("planMenu:noneHint"),
			items: [],
		};
	}
	const items: MenuItem[] = labels.map((label, i) => ({ label: t("planMenu:item", { n: i + 1, label }), run: () => undefined }));
	items.push({ label: t("planMenu:undo"), shortcut: "z", run: () => game.undoOrder() });
	return {
		title: t("planMenu:title"),
		text: t("planMenu:text", { count: labels.length }),
		items,
	};
}
