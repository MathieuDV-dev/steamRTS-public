/*
 * FICHES DES TYPES — ce qu'on lit AVANT de recruter une unité ou de construire un bâtiment, et ce que touche C et M ouvrent.
 *
 *   unitKindSheet      fiche d'un TYPE d'unité : vie, dégâts, place au combat, prix, durée, population, histoire, « Recruter »
 *   unitKindsMenu      la liste des unités qu'on peut recruter (menu Recruter > « Lire la fiche d'une unité… »)
 *   buildingSheet      fiche d'un bâtiment : nombre construit, coût, durée, effets, histoire
 *   buildingsMenu      touche M : la liste des bâtiments, Entrée ouvre la fiche
 *   selectedSheetMenu  touche C : la fiche de l'unité (ou du groupe) sélectionné, sans passer par la liste E
 *
 * La fiche d'une unité PRÉCISE (celle qu'on possède : équipement, case, activité) est dans groupMenus.ts (unitSheetMenu).
 * Le texte d'histoire vient de units.json / buildings.json > lore (voir loreMenu.ts).
 * Les TEXTES lus sont dans src/locales/<langue>/kindSheets.json.
 */
import { expeditionEntries } from "./expeditionMenu";
import { tradeEntries } from "./tradeMenu";
import { craftEntries } from "./craftMenu";
import { selectedUnit } from "./commands/orders";
import { formatCost } from "./describe";
import type { Game } from "./game";
import { groupDetailMenu, unitSheetMenu } from "./groupMenus";
import { loreItem } from "./loreMenu";
import type { Menu, MenuItem } from "./menus";
import { countBuilt } from "./systems/construction";
import { describeEffects } from "./systems/effectText";
import { groupsOf } from "./systems/groups";
import { recruitProblem, recruitableKinds } from "./systems/recruit";
import { slotLimit } from "./systems/town";
import type { Id } from "./types";
import { joinList, t } from "../i18n";

const digit = (i: number): string | undefined => (i < 9 ? String(i + 1) : undefined);

/** Place au combat d'un type d'unité : « première ligne, corps à corps » (les mots viennent de help.json > words). */
function combatWords(game: Game, kind: Id): string {
	const c = game.data.units[kind].combat;
	const words = game.data.help.words;
	return joinList([words[c?.row ?? "front"], words[c?.reach ?? "melee"]]);
}

/** Fiche d'un type d'unité. Si on peut le recruter maintenant : « Recruter » (R) ; sinon la raison est dans le texte. */
export function unitKindSheet(game: Game, kind: Id): Menu {
	const def = game.data.units[kind];
	const items: MenuItem[] = [];
	let why = "";
	if (recruitableKinds(game).includes(kind)) {
		const problem = recruitProblem(game, kind);
		if (problem) why = problem;
		else items.push({ label: t("kindSheets:unit.recruit"), shortcut: "r", run: () => game.recruit(kind) });
	}
	items.push(loreItem(def.label, def.lore));
	const vars = {
		label: def.label,
		hp: t("kindSheets:hp", { count: def.hp }),
		attack: def.attack,
		place: combatWords(game, kind),
		cost: formatCost(game, def.cost ?? {}),
		food: def.food,
	};
	const text = def.seconds ? t("kindSheets:unit.textTime", { ...vars, duration: t("common:seconds", { count: def.seconds }) }) : t("kindSheets:unit.text", vars);
	return {
		title: t("kindSheets:title", { label: def.label }),
		text: why ? `${text} ${why}` : text,
		items,
	};
}

/** Les unités qu'on peut recruter : Entrée sur une ligne ouvre sa fiche. */
export function unitKindsMenu(game: Game): Menu {
	const items: MenuItem[] = recruitableKinds(game).map((kind, i) => ({
		label: game.data.units[kind].label,
		shortcut: digit(i),
		submenu: () => unitKindSheet(game, kind),
	}));
	return { title: t("kindSheets:units.title"), text: items.length ? t("kindSheets:units.text") : t("kindSheets:units.none"), items };
}

/** Fiche d'un bâtiment. */
export function buildingSheet(game: Game, key: Id): Menu {
	const def = game.data.buildings[key];
	const w = game.world;
	const effects = describeEffects(game, def);
	const text = t("kindSheets:building.text", {
		label: def.label,
		built: countBuilt(w, key),
		max: slotLimit(game, w, key),
		cost: formatCost(game, def.cost),
		duration: t("common:seconds", { count: def.seconds }),
	});
	return {
		title: t("kindSheets:title", { label: def.label }),
		text: effects ? `${text} ${effects}` : text,
		items: [...craftEntries(game, key), ...expeditionEntries(game, key), ...tradeEntries(game, key), loreItem(def.label, def.lore)],
	};
}

/** M : les bâtiments de cette carte (ceux qu'on peut construire, ou qui existent), avec leur nombre. Entrée ouvre la fiche. */
export function buildingsMenu(game: Game): Menu {
	const w = game.world;
	const keys = Object.keys(game.data.buildings).filter((key) => slotLimit(game, w, key) > 0 || countBuilt(w, key) > 0);
	const items: MenuItem[] = keys.map((key, i) => ({
		label: t("kindSheets:buildings.item", { label: game.data.buildings[key].label, built: countBuilt(w, key), max: slotLimit(game, w, key) }),
		shortcut: digit(i),
		submenu: () => buildingSheet(game, key),
	}));
	return { title: t("kindSheets:buildings.title"), text: items.length ? t("kindSheets:buildings.text") : t("kindSheets:buildings.none"), items };
}

/** C : la fiche de l'unité sélectionnée (ou la liste des membres du groupe sélectionné). */
export function selectedSheetMenu(game: Game): Menu {
	const w = game.world;
	const group = groupsOf(w).find((g) => g.id === w.selectedGroup);
	if (group) return groupDetailMenu(game, group, false);
	const u = selectedUnit(game);
	if (u) return unitSheetMenu(game, u, false);
	return { title: t("kindSheets:selected.title"), text: t("kindSheets:selected.none"), items: [] };
}
