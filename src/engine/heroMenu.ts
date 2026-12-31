/*
 * MENU DU HÉROS — de simples données, comme les autres menus (voir menus.ts).
 *
 * On y arrive de trois façons, toutes par heroEntries() : F2 sur un héros seul, F2 sur un groupe qui compte un héros,
 * et la fiche d'une unité (E, puis le groupe, puis Entrée sur l'unité). Entrée « Fiche de Garreth… » :
 *
 *   Fiche de Garreth  (lue à l'ouverture : niveau, expérience, points, pv, dégâts, endurance, supervision)
 *   ├─ Compétences de combat…   (liste informative : coût et effet de chaque compétence)
 *   ├─ Arbre de compétences…    (branches > nœuds : Entrée demande confirmation avant la dépense)
 *   └─ Superviser une activité… / Arrêter de superviser
 *
 * Les TEXTES lus sont dans src/locales/<langue>/heroMenu.json ; ceux des compétences et de la supervision viennent de
 * systems/heroes/describe.ts et supervise.ts.
 */
import type { Game } from "./game";
import { cellLabel } from "./grid";
import type { Menu, MenuItem } from "./menus";
import { isDiscovered } from "./systems/discovery";
import { describeNode, describeSkill, heroSummary } from "./systems/heroes/describe";
import { heroSkillIds } from "./systems/heroes/skills";
import { heroDef, heroStateOf, isHero } from "./systems/heroes/state";
import { canSupervise, describeSupervision, stopSupervising, superviseOrder } from "./systems/heroes/supervise";
import { nodeProblem, spendPoint, treeNodes } from "./systems/heroes/tree";
import type { Unit } from "./types";
import { t } from "../i18n";

const digit = (i: number) => (i < 9 ? String(i + 1) : undefined);
/** « 2 points de compétence » */
const points = (n: number): string => t("heroMenu:points", { count: n });

/** Compétences de combat : liste informative, sans action hors combat. */
function skillsMenu(game: Game, u: Unit): Menu {
	const information = heroSkillIds(game.data, u).map((id) => describeSkill(game.data, id));
	return {
		title: t("heroMenu:skills.title", { name: u.name }),
		text: information.length ? t("heroMenu:skills.text") : t("heroMenu:skills.none"),
		information,
		items: [],
	};
}

function confirmSpendPoint(game: Game, u: Unit, id: string): void {
	const node = treeNodes(heroDef(game.data, u.kind)!).find((n) => n.id === id);
	if (!node || nodeProblem(game.data, u, id)) return;
	game.ask({
		title: t("heroMenu:tree.confirmTitle"),
		text: t("heroMenu:tree.confirmText", { label: node.def.label }),
		options: [
			{
				label: t("heroMenu:tree.confirm"),
				run: () =>
					game.runInstant(() => {
						if (!nodeProblem(game.data, u, id)) spendPoint(game, u, id);
					}),
			},
			{ label: t("heroMenu:tree.cancel"), run: () => {} },
		],
	});
}

function branchMenu(game: Game, u: Unit, branch: string): Menu {
	const def = heroDef(game.data, u.kind)!;
	const nodes = treeNodes(def).filter((n) => n.branch === branch);
	return {
		title: def.tree[branch].label,
		text: t("heroMenu:branch.text", { points: points(u.hero?.points ?? 0) }),
		items: nodes.map((n, i) => ({
			label: describeNode(game.data, u, n),
			description: () => nodeProblem(game.data, u, n.id) ?? undefined,
			disabled: () => nodeProblem(game.data, u, n.id) !== null,
			shortcut: digit(i),
			run: () => confirmSpendPoint(game, u, n.id),
		})),
	};
}

function treeMenu(game: Game, u: Unit): Menu {
	const def = heroDef(game.data, u.kind)!;
	const items: MenuItem[] = Object.entries(def.tree).map(([id, b], i) => ({
		label: t("heroMenu:tree.branch", { label: b.label, count: Object.keys(b.nodes).length }),
		shortcut: digit(i),
		submenu: () => branchMenu(game, u, id),
	}));
	return { title: t("heroMenu:tree.title"), text: t("heroMenu:tree.text", { points: points(u.hero?.points ?? 0) }), items };
}

/** Où superviser : les ressources connues et non épuisées. */
function superviseMenu(game: Game, u: Unit): Menu {
	const items: MenuItem[] = game.world.resources
		.filter((r) => r.amount > 0 && isDiscovered(game.world, r.cell))
		.map((r, i) => ({ label: t("heroMenu:supervise.item", { name: r.name, cell: cellLabel(r.cell) }), shortcut: digit(i), run: () => superviseOrder(game, u, r.id) }));
	const state = describeSupervision(game, u);
	return {
		title: t("heroMenu:supervise.title"),
		text: items.length ? t(u.groupId ? "heroMenu:supervise.textGroup" : "heroMenu:supervise.text", { state }) : t("heroMenu:supervise.none"),
		items,
	};
}

/** La fiche d'un héros. */
export function heroMenu(game: Game, u: Unit): Menu {
	if (!isHero(game.data, u) || !heroStateOf(game.data, u)) return { title: t("heroMenu:notHero.title"), text: t("heroMenu:notHero.text", { name: u.name }), items: [] };
	const items: MenuItem[] = [
		{ label: t("heroMenu:menu.skills"), shortcut: "c", submenu: () => skillsMenu(game, u) },
		{ label: t("heroMenu:menu.tree"), shortcut: "a", submenu: () => treeMenu(game, u) },
	];
	if (canSupervise(game.data, u)) items.push({ label: t(u.hero?.assignment ? "heroMenu:menu.superviseElsewhere" : "heroMenu:menu.supervise"), shortcut: "s", submenu: () => superviseMenu(game, u) });
	if (u.hero?.assignment) items.push({ label: t("heroMenu:menu.stopSupervising"), shortcut: "x", run: () => stopSupervising(game, u) });
	return { title: t("heroMenu:menu.title", { name: u.name }), text: `${heroSummary(game, u)} ${describeSupervision(game, u)}`, items };
}

/**
 * Les entrées de menu « Fiche de Garreth… » pour les héros de `units` (rien s'il n'y en a pas). Le raccourci H va au premier.
 * Appelée par menus.ts (F2 d'une unité), groupMenus.ts (F2 d'un groupe, fiche d'une unité).
 */
export function heroEntries(game: Game, units: Unit[]): MenuItem[] {
	return units
		.filter((u) => isHero(game.data, u))
		.map((u, i) => ({ label: t("heroMenu:entry", { name: u.name }), shortcut: i === 0 ? "h" : undefined, submenu: () => heroMenu(game, u) }));
}
