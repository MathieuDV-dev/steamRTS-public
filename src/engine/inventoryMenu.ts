/*
 * INVENTAIRE D'UNE UNITÉ (touche V) — une liste parcourable ligne par ligne avec NVDA : un objet par ligne.
 * Le texte lu à l'ouverture résume les statistiques de l'unité (dégâts, défense, portage, déplacement), bonus des
 * bâtiments compris.
 *
 * Le DÉTAIL (d'où vient chaque bonus : « Moto à vapeur : x1,5 ») n'est JAMAIS lu tout seul : il faut choisir
 * « Détail… » en fin de liste (raccourci D ou T). Ainsi NVDA n'est pas noyé, mais la joueuse peut toujours demander pourquoi.
 * Les propriétés des objets sont dans data/json/tools.json ; les calculs dans systems/inventory.ts et systems/stats.ts.
 * Les TEXTES lus sont dans src/locales/<langue>/inventoryMenu.json.
 */
import { selectedUnit } from "./commands/orders";
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { equippedItems, inventoryLines, moveSpeed, unitSummary } from "./systems/inventory";
import { explainStat, statOfData } from "./systems/stats";
import { farModifiers } from "./systems/scope";
import type { Unit } from "./types";
import { t } from "../i18n";

/** Une liste de lignes lisibles avec les flèches, dans un petit menu. */
const detailMenu = (title: string, text: string, lines: string[]): Menu => ({
	title,
	text,
	items: (lines.length ? lines : [t("inventoryMenu:noBonus")]).map((label) => ({ label })),
});

/** Les entrées « Détail… » de l'inventaire. */
function detailItems(game: Game, u: Unit): MenuItem[] {
	const buildings = game.world.buildings;
	const items: MenuItem[] = [];

	const speedLines = explainStat(game.data, u, "moveSpeed", buildings, farModifiers(game, u));
	const terrainLines = explainStat(game.data, u, "terrainPenalty", buildings, farModifiers(game, u));
	const total = statOfData(game.data, u, "moveSpeed", moveSpeed(game.data, u), buildings, undefined, farModifiers(game, u));
	if (speedLines.length || terrainLines.length) {
		items.push({
			label: t("inventoryMenu:detail.speed"),
			shortcut: "d",
			submenu: () =>
				detailMenu(t("inventoryMenu:detail.speedTitle"), t("inventoryMenu:detail.speedText", { name: u.name, value: total }), [
					...speedLines,
					...terrainLines.map((line) => t("inventoryMenu:detail.terrain", { line })),
				]),
		});
	}

	if (game.data.units[u.kind].canHarvest) {
		const workLines = explainStat(game.data, u, "workSpeed", buildings, farModifiers(game, u)).map((line) => t("inventoryMenu:detail.workLine", { line }));
		const carryLines = explainStat(game.data, u, "capacity", buildings, farModifiers(game, u)).map((line) => t("inventoryMenu:detail.carryLine", { line }));
		if (workLines.length || carryLines.length) {
			items.push({
				label: t("inventoryMenu:detail.work"),
				shortcut: "t",
				submenu: () => detailMenu(t("inventoryMenu:detail.workTitle"), t("inventoryMenu:detail.workText", { name: u.name }), [...workLines, ...carryLines]),
			});
		}
	}
	return items;
}

export function inventoryMenu(game: Game): Menu {
	const u = selectedUnit(game);
	if (!u) return { title: t("inventoryMenu:noUnitTitle"), text: t("common:noUnitSelectedHint"), items: [] };
	const lines = inventoryLines(game.data, u);
	const summary = unitSummary(game.data, u, game.world.buildings, farModifiers(game, u));
	const details = detailItems(game, u);
	const hint = details.length ? t("inventoryMenu:hint") : "";
	const title = t("inventoryMenu:title", { name: u.name });
	if (equippedItems(game.data, u).length === 0) {
		return { title, text: [summary, t("inventoryMenu:noItems"), hint].filter(Boolean).join(" "), items: details };
	}
	return {
		title,
		text: [summary, t("inventoryMenu:items", { count: lines.length }), hint].filter(Boolean).join(" "),
		items: [...lines.map((label) => ({ label })), ...details],
	};
}
