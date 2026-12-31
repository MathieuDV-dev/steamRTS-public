/* MENUS DES EXPÉDITIONS : M > Guilde des explorateurs > Expéditions. */
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { effectsOf } from "./systems/effects";
import { KINDS, SEARCHES, canSendExpeditions, explore, oddsOf, searchProblem, searchesOf, siteName } from "./systems/expeditions";
import type { Id } from "./types";
import { t } from "../i18n";

/** Une entrée qui ouvre le panneau de préparation d'un lieu découvert (voir App.tsx). `adventure` : l'id du lieu. */
export interface AdventureItem extends MenuItem {
	adventure: Id;
}
export const isAdventureItem = (item: MenuItem): item is AdventureItem => "adventure" in item;

function explorationMenu(game: Game): Menu {
	const items: MenuItem[] = searchesOf(game).map((id, i) => {
		const name = t(`expeditions:searches.${id}`);
		const kind = SEARCHES[id].kind;
		const label = KINDS[kind].odds ? t("expeditions:searchOdds", { label: name, chance: oddsOf(game.world, kind) }) : name;
		const problem = searchProblem(game, id);
		return {
			label: problem ? t("expeditions:choice", { label, problem }) : label,
			shortcut: String(i + 1),
			run: () =>
				game.runInstant(() => {
					explore(game, id);
					game.planner.begin(); // Z ne doit pas défaire un départ
				}),
		};
	});
	return { title: t("expeditions:exploration"), items };
}

/** Les lieux découverts (gisements, missions, raids…), à titre d'information et pour y envoyer une expédition. */
function adventureMenu(game: Game): Menu {
	const items: AdventureItem[] = (game.world.found ?? []).map((site) => ({ label: siteName(game, site), adventure: site.id }));
	return { title: t("expeditions:adventure"), text: items.length ? undefined : t("expeditions:none"), items };
}

export function expeditionEntries(game: Game, building: Id): MenuItem[] {
	if (!effectsOf(game.data.buildings[building]).some((e) => e.type === "expedition") || !canSendExpeditions(game)) return [];
	const menu = (): Menu => ({
		title: t("expeditions:title"),
		items: [
			{ label: t("expeditions:exploration"), shortcut: "e", submenu: () => explorationMenu(game) },
			{ label: t("expeditions:adventure"), shortcut: "a", submenu: () => adventureMenu(game) },
		],
	});
	return [{ label: t("expeditions:entry"), shortcut: "x", submenu: menu }];
}
