/*
 * MENUS — de simples DONNÉES (aucun React ici). L'interface les affiche, le moteur les construit.
 *
 *  - actionMenu : touche F2. Ne propose QUE les actions possibles pour l'unité sélectionnée, à cet instant.
 *  - buildMenu / goToMenu / harvestMenu : sous-menus.
 *  - gameMenu : touche Échap (reprendre, sauvegarder, charger).
 *
 * `shortcut` : la lettre ou le chiffre qui lance directement l'entrée une fois le menu ouvert (F2 puis R).
 * `askText`  : l'entrée ouvre une saisie de texte (ex. nom d'une sauvegarde) ; l'interface s'en charge.
 *
 * Pour ajouter une action à l'ouvrier : ajouter un `items.push(...)` dans actionMenu(), avec sa condition.
 * Les TEXTES lus sont dans src/locales/<langue>/menus.json (appelés par t("menus:…")).
 */
import { groupActionMenu, groupGoToMenu } from "./groupMenus";
import { selectedGroup } from "./systems/groups";
import { selectedUnit } from "./commands/orders";
import type { Game } from "./game";
import { formatCost } from "./describe";
import { cellLabel, sameCell } from "./grid";
import { gatherPlan } from "./systems/harvest";
import { canUseTool, toolEffectText, toolProblem } from "./systems/tools";
import { describeModifier } from "./systems/stats";
import { recruitProblem, recruitableKinds } from "./systems/recruit";
import { buyUpgrade, ownedUpgrades, upgradeKinds, upgradeOwned, upgradeProblem } from "./systems/upgrades";
import type { Id, ResourceNode, Unit } from "./types";
import { unitKindsMenu } from "./kindSheets";
import { ordersEntry } from "./ordersMenu";
import { buildMenu } from "./buildMenu";
import { listPlaces } from "./state";
import { travelSeconds } from "./systems/travel";
import { isDiscovered } from "./systems/discovery";
import { heroEntries } from "./heroMenu";
import { formatDateTime, joinList, lower, t } from "../i18n";
import { optionsEntry } from "./optionsMenu";

export interface MenuItem {
	label: string;
	description?: () => string | undefined;
	disabled?: () => boolean;
	shortcut?: string;
	run?: () => void;
	submenu?: () => Menu;
	askText?: { title: string; label: string; initial?: string; onSubmit: (text: string) => void };
}
/** Ancienne forme d'un menu à onglets. Les menus de catégories actuels utilisent des sous-menus. */
export interface MenuTab {
	id: string;
	label: string;
	items: MenuItem[];
}
export interface Menu {
	/** @deprecated Les catégories doivent être des `MenuItem` avec `submenu`. */
	tabs?: MenuTab[];
	title: string;
	/** Lu à l'ouverture. Si le menu est vide, ce texte est dit à la place. */
	text?: string;
	/** Lignes d'information sans action, rendues en vraie liste plutôt qu'en boutons. */
	information?: string[];
	items: MenuItem[];
}

export const findByShortcut = (m: Menu, key: string): MenuItem | undefined => m.items.find((i) => i.shortcut === key.toLowerCase());
const digit = (i: number) => String(i + 1);

/** Des phrases entières mises bout à bout, séparées par une espace (les phrases vides sont ignorées). */
const sentences = (...parts: string[]): string => parts.filter(Boolean).join(" ");

/** « Or 12, bois 5. » : ce que la joueuse a en poche, en tête du texte des menus d'achat. */
const purse = (game: Game): string => t("menus:purse", { gold: game.state.stock.gold ?? 0, wood: game.state.stock.wood ?? 0 });

/**
 * Une ligne du menu Récolter. Avec une unité sélectionnée, on ajoute ce que rapporte un ouvrier sur ce gisement, marche
 * comprise : sa distance du campement et son rendement par minute (une décimale).
 */
function harvestLabel(game: Game, r: ResourceNode, u?: Unit): string {
	const label = game.data.resources[r.kind].label;
	if (!u) return t("menus:harvest.line", { name: r.name, cell: cellLabel(r.cell), amount: r.amount, label });
	const plan = gatherPlan(game, u, r);
	const town = game.world.town;
	const walk = travelSeconds(game, u, town, r.cell);
	const trip = walk + travelSeconds(game, u, r.cell, town) + plan.seconds;
	const rate = Math.round((trip > 0 ? (plan.amount / trip) * 60 : 0) * 10) / 10;
	const seconds = Math.round(walk);
	const vars = { name: r.name, cell: cellLabel(r.cell), amount: r.amount, label, rate, duration: t("common:seconds", { count: seconds }) };
	return t(seconds === 0 ? "menus:harvest.lineHere" : "menus:harvest.lineAway", vars);
}

/** Récolter : choisir la ressource (mine, bois…). Le rythme affiché tient compte des outils de l'unité. */
export function harvestMenu(game: Game): Menu {
	const u = selectedUnit(game);
	const items = game.world.resources
		.filter((r) => r.amount > 0 && isDiscovered(game.world, r.cell))
		.map((r, i) => ({
			label: harvestLabel(game, r, u),
			shortcut: digit(i),
			run: () => game.harvest(r.id),
		}));
	return { title: t("menus:harvest.title"), text: items.length ? undefined : t("menus:harvest.none"), items };
}

/** Aller vers : les lieux d'intérêt (le "graphe" : campement, mine, bois…), sauf celui où l'on est déjà. */
export function goToMenu(game: Game): Menu {
	const group = selectedGroup(game.world);
	if (group) return groupGoToMenu(game, group);
	const u = selectedUnit(game);
	if (!u) return { title: t("menus:goTo.title"), text: t("common:noUnitSelectedHint"), items: [] };
	const items = listPlaces(game.world)
		.filter((p) => !(sameCell(u.cell, p.cell) && !u.path.length))
		.map((p, i) => ({
			label: t("menus:goTo.item", {
				place: p.label,
				cell: cellLabel(p.cell),
				duration: t("common:seconds", { count: Math.round(travelSeconds(game, u, u.cell, p.cell)) }),
			}),
			shortcut: digit(i),
			run: () => game.goTo(p.id),
		}));
	return { title: t("menus:goTo.title"), text: items.length ? undefined : t("menus:goTo.none"), items };
}

/** Construire : voir buildMenu.ts (catégories, puis bâtiments, tous visibles partout). */
export { buildMenu };

/** Recruter : les unités que les bâtiments permettent de recruter ; les raisons des refus sont dans le texte du menu. */
export function recruitMenu(game: Game): Menu {
	const items: Menu["items"] = [];
	const reasons: string[] = [];
	for (const kind of recruitableKinds(game)) {
		const problem = recruitProblem(game, kind);
		if (problem) {
			reasons.push(problem);
			continue;
		}
		const def = game.data.units[kind];
		const mods = (def.modifiers ?? []).map((m) => describeModifier(m));
		const details = joinList([formatCost(game, def.cost ?? {}), ...(def.seconds ? [t("common:seconds", { count: def.seconds })] : [])]);
		items.push({
			label: mods.length
				? t("menus:recruit.itemMods", { label: def.label, details, mods: joinList(mods) })
				: t("menus:recruit.item", { label: def.label, details }),
			shortcut: digit(items.length),
			run: () => game.recruit(kind),
		});
	}
	// Les fiches (histoire, caractéristiques) se lisent AVANT de recruter, même pour une unité qu'on ne peut pas encore payer.
	if (recruitableKinds(game).length) items.push({ label: t("menus:recruit.sheets"), shortcut: "f", submenu: () => unitKindsMenu(game) });
	const queue = game.world.recruits ?? [];
	const waiting = queue.length ? t("menus:recruit.waiting", { count: queue.length }) : "";
	return { title: t("menus:recruit.title"), text: sentences(purse(game), waiting, ...reasons), items };
}

/** Équiper : uniquement les outils possibles ; les raisons des autres sont dans le texte du menu. */
export function equipUnitMenu(game: Game): Menu {
	const u = selectedUnit(game);
	if (!u) return { title: t("menus:equipUnit.title"), text: t("common:noUnitSelected"), items: [] };
	const usable = Object.keys(game.data.tools).filter((id) => canUseTool(game, u, id));
	if (!usable.length) return { title: t("menus:equipUnit.title"), text: t("menus:equipUnit.cannot", { name: u.name }), items: [] };
	const items = [];
	const reasons: string[] = [];
	for (const id of usable) {
		const problem = toolProblem(game, u, id);
		if (problem) {
			reasons.push(problem);
			continue;
		}
		const tool = game.data.tools[id];
		items.push({
			label: t("menus:equipUnit.item", { label: tool.label, cost: formatCost(game, tool.cost), effects: toolEffectText(tool) }),
			shortcut: digit(items.length),
			run: () => game.equip(id),
		});
	}
	return { title: t("menus:equipUnit.title"), text: sentences(purse(game), ...reasons), items };
}

/** Achat d'une amélioration : immédiat, jamais noté dans le carnet de la pause (il touche toutes les unités du type). */
function buyUpgradeNow(game: Game, id: Id): void {
	game.runInstant(() => {
		const pending = game.planner.labels().length;
		if (!buyUpgrade(game, id) || !pending) return;
		game.planner.begin(); // le carnet repart de zéro : annuler (Z) un ordre plus ancien défairait aussi l'achat
		game.say(t("menus:upgrades.plannerReset"));
	});
}

/** Améliorations (touche U) : un achat équipe TOUTES les unités du type, présentes et futures. Aucune unité à sélectionner. */
export function equipMenu(game: Game): Menu {
	const items: Menu["items"] = [];
	const reasons: string[] = [];
	for (const id of Object.keys(game.data.tools)) {
		const kinds = upgradeKinds(game, id);
		if (!kinds.length || upgradeOwned(game, id)) continue;
		const problem = upgradeProblem(game, id);
		if (problem) {
			reasons.push(problem);
			continue;
		}
		const tool = game.data.tools[id];
		const who = joinList(kinds.map((k) => lower(game.data.units[k].label)));
		items.push({
			label: t("menus:upgrades.item", { label: tool.label, cost: formatCost(game, tool.cost), effects: toolEffectText(tool), who }),
			shortcut: digit(items.length),
			run: () => buyUpgradeNow(game, id),
		});
	}
	const owned = ownedUpgrades(game).map((id) => lower(game.data.tools[id].label));
	const parts = [purse(game)];
	if (owned.length) parts.push(t("menus:upgrades.owned", { items: joinList(owned) }));
	if (!items.length && !reasons.length) parts.push(t("menus:upgrades.none"));
	return { title: t("menus:upgrades.title"), text: sentences(...parts, ...reasons), items };
}

/** F2 : les actions possibles pour l'unité sélectionnée. */
export function actionMenu(game: Game): Menu {
	const group = selectedGroup(game.world);
	if (group) return groupActionMenu(game, group); // un groupe est sélectionné : ses propres actions (groupMenus.ts)
	const u = selectedUnit(game);
	if (!u) return { title: t("menus:actions.noTitle"), text: t("common:noUnitSelectedHint"), items: [] };
	const def = game.data.units[u.kind];
	const items: Menu["items"] = [];
	const title = t("menus:actions.title", { name: u.name });

	// Un ouvrier en train de construire ne peut rien faire d'autre qu'arrêter.
	if (u.task?.type === "build") {
		items.push({ label: t("menus:actions.stopBuild"), shortcut: "s", run: () => game.stop() });
		return { title, items };
	}

	if (def.canHarvest && !u.path.length) {
		const here = game.world.resources.find((r) => sameCell(r.cell, u.cell) && r.amount > 0);
		if (here) items.push({ label: t("menus:actions.harvestHere", { name: here.name }), shortcut: "r", run: () => game.harvest(here.id) });
		else if (harvestMenu(game).items.length) items.push({ label: t("menus:actions.harvest"), shortcut: "r", submenu: () => harvestMenu(game) });
	} else if (def.canHarvest && harvestMenu(game).items.length) {
		items.push({ label: t("menus:actions.harvest"), shortcut: "r", submenu: () => harvestMenu(game) });
	}
	if (goToMenu(game).items.length) items.push({ label: t("menus:actions.goTo"), shortcut: "a", submenu: () => goToMenu(game) });
	if (def.canBuild && buildMenu(game).items.length > 0) items.push({ label: t("menus:actions.build"), shortcut: "c", submenu: () => buildMenu(game) });
	if (equipMenu(game).items.length) items.push({ label: t("menus:actions.upgrades"), shortcut: "e", submenu: () => equipMenu(game) });
	if (!u.path.length && sameCell(u.cell, game.world.town) && recruitableKinds(game).length)
		items.push({ label: t("menus:actions.recruit"), shortcut: "p", submenu: () => recruitMenu(game) });
	items.push(...heroEntries(game, [u]));
	if (u.task || u.path.length) items.push({ label: t("menus:actions.stop"), shortcut: "s", run: () => game.stop() });
	return { title, items };
}

/** « 3 min 12 s » */
const fmtTime = (s: number): string => t("menus:load.duration", { min: Math.floor(s / 60), sec: Math.floor(s % 60) });

/** Échap : menu du jeu (sauvegardes). */
export function gameMenu(game: Game): Menu {
	return {
		title: t("menus:game.title"),
		items: [
			{ label: t("menus:game.resume"), shortcut: "r", run: () => undefined },
			{
				label: t("menus:game.save"),
				shortcut: "s",
				askText: {
					title: t("menus:game.saveTitle"),
					label: t("menus:game.saveLabel"),
					initial: game.world.def.name,
					onSubmit: (name) => game.saveAs(name),
				},
			},
			...ordersEntry(game),
			{ label: t("menus:game.load"), shortcut: "c", submenu: () => loadMenu(game) },
			...optionsEntry(game),
		],
	};
}

export function loadMenu(game: Game): Menu {
	const items = game.saves.list().map((m, i) => ({
		label: t("menus:load.item", { name: m.name, scenario: m.scenarioName, duration: fmtTime(m.playTime), date: formatDateTime(m.savedAt) }),
		shortcut: i < 9 ? digit(i) : undefined,
		run: () => game.confirmLoad(m.id),
	}));
	return { title: t("menus:load.title"), text: items.length ? t("menus:load.recent") : t("menus:load.none"), items };
}

/** Utilitaire pour les tests / l'UI : exécute l'entrée correspondant à une touche. */
export function runShortcut(menu: Menu, key: string): boolean {
	const item = findByShortcut(menu, key);
	item?.run?.();
	return !!item;
}
