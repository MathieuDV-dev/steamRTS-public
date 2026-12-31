/*
 * MENU CONSTRUIRE (touche B, ou F2 > Construire) — catégories puis bâtiments, depuis n'importe où sur la carte.
 *
 *   « Ouvrier 1 construit. Choisir une catégorie… » (titre, chapo)
 *   « Ressources. Choisir un bâtiment… »             Entrée / droite : entrer ; Échap / gauche : revenir
 *   « Ferme, 10 or, 5 bois »                         Entrée : construire
 *   « Entrepôt. Il manque 20 bois. »                 un bâtiment impossible reste dans la liste, avec la raison courte
 *
 * Tout est volontairement court : pas de position, pas de durée, pas d'effets (ils sont dans la fiche : touche M).
 * Un bâtiment impossible : Entrée redit la raison complète (c'est game.build qui refuse).
 * Cachés : les bâtiments pas encore accessibles (campement de niveau trop bas) et ceux sans emplacement (town.json).
 *
 * AJOUTER UN BÂTIMENT : buildings.json (avec "category") + town.json (slots). Une NOUVELLE catégorie : son nom dans
 * src/locales/<langue>/buildMenu.json > categories (sans nom, l'identifiant est lu tel quel). Les catégories sont
 * dans l'ordre où elles apparaissent la première fois dans buildings.json. Sans "category" : « other » (Autres).
 */
import { selectedUnit } from "./commands/orders";
import { formatCost } from "./describe";
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { buildProblemShort, countBuilt } from "./systems/construction";
import { requirementProblem } from "./systems/effects";
import { slotLimit } from "./systems/town";
import type { BuildingDef, Id, Unit } from "./types";
import { t } from "../i18n";

export interface BuildCategory {
	id: string;
	label: string;
	keys: Id[];
}

const categoryOf = (def: BuildingDef): string => (def as BuildingDef & { category?: string }).category ?? "other";

/** Les catégories et leurs bâtiments (dans l'ordre de buildings.json). */
export function buildCategories(game: Game): BuildCategory[] {
	const byCategory = new Map<string, Id[]>();
	for (const key of Object.keys(game.data.buildings)) {
		if (requirementProblem(game, key)) continue; // pas encore accessible : on n'en parle pas
		if (slotLimit(game, game.world, key) <= 0 && countBuilt(game.world, key) === 0) continue; // aucun emplacement à ce niveau
		const id = categoryOf(game.data.buildings[key]);
		byCategory.set(id, [...(byCategory.get(id) ?? []), key]);
	}
	return [...byCategory].map(([id, keys]) => ({ id, label: t(`buildMenu:categories.${id}`, { defaultValue: id }), keys }));
}

/** Une ligne : « Ferme, 10 or, 5 bois », ou « Ferme. Il manque 10 or. » */
function buildingItem(game: Game, u: Unit, key: Id): MenuItem {
	const b = game.data.buildings[key];
	const problem = buildProblemShort(game, u, key);
	const cost = formatCost(game, b.cost);
	const label = problem ? t("buildMenu:problem", { label: b.label, problem }) : cost ? t("buildMenu:item", { label: b.label, cost }) : b.label;
	return { label, run: () => game.build(key) }; // impossible : game.build redit la raison complète
}

/** Touche B : la liste des catégories, chacune ouvrant la liste de ses bâtiments. */
export function buildMenu(game: Game): Menu {
	const u = selectedUnit(game);
	if (!u) return { title: t("menus:build.title"), text: t("common:noUnitSelected"), items: [] };
	const items: MenuItem[] = buildCategories(game).map((category) => ({
		label: category.label,
		submenu: () => ({
			title: category.label,
			text: t("buildMenu:categoryText"),
			items: category.keys.map((key) => buildingItem(game, u, key)),
		}),
	}));
	return { title: t("buildMenu:title", { name: u.name }), text: t("buildMenu:text"), items };
}
