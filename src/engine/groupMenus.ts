/*
 * MENUS DES GROUPES — de simples données, comme les autres menus (voir menus.ts).
 *
 *   F2 sur un groupe : Aller vers · Rejoindre un groupe · Transférer une unité · Voir les membres · Renommer · Arrêter
 *   E                : la liste de tout ce qu'on peut sélectionner : les groupes (avec leurs membres) puis les unités seules.
 *                      Entrée OUVRE la ligne : un groupe montre ses membres, une unité sa fiche (vie, portée, équipement).
 *                      Dans une fiche ou un groupe, « Sélectionner » en tête de liste donne la main sur la ligne.
 *
 * Le transfert suit le chemin : quelle unité ? → vers quel groupe ? → (si le groupe est plein) échanger avec qui ?
 * Il n'est proposé que pour les groupes de la MÊME case (les membres d'un groupe sont toujours ensemble).
 * Les transferts ne sont pas des ordres du carnet de la pause : ils s'appliquent tout de suite (Game.runInstant).
 *
 * Les TEXTES lus sont dans src/locales/<langue>/groupMenus.json (et menus.json pour « Aller vers »).
 */
import { hpOf, maxHpOf } from "./systems/health";
import { heroEntries } from "./heroMenu";
import * as groupOrders from "./commands/groupOrders";
import { describeActivity } from "./describe";
import { cellLabel, sameCell } from "./grid";
import type { Game } from "./game";
import type { Menu, MenuItem } from "./menus";
import { loreItem } from "./loreMenu";
import { listPlaces } from "./state";
import { equippedItems, inventoryLines, unitSummary } from "./systems/inventory";
import {
	groupCapacity,
	groupCell,
	groupName,
	groupOf,
	groupsOf,
	isFull,
	isMoving,
	membersOf,
	renameGroup,
	selectables,
	splitOff,
	swapUnits,
	transferProblem,
	transferUnit,
	unitCount,
	type Outcome,
	type Selectable,
} from "./systems/groups";
import { travelSeconds } from "./systems/travel";
import { farModifiers } from "./systems/scope";
import type { Group, Unit } from "./types";
import { joinList, lower, t } from "../i18n";

const digit = (i: number): string | undefined => (i < 9 ? String(i + 1) : undefined);

/** Applique un changement de groupe tout de suite et dit le résultat (ou la raison du refus). */
function apply(game: Game, change: () => Outcome): void {
	game.runInstant(() => {
		const result = change();
		if (result.ok) game.say(result.text);
		else game.fail(result.text);
	});
}

/** « 3 sur 4 » : les places prises dans un groupe. */
const seatsOf = (game: Game, g: Group): string => t("groupMenus:seats", { n: membersOf(game.world, g).length, max: groupCapacity(game.data) });

/** « 4 points de vie » (« 1 point de vie » pour le perce-brume). */
const hpText = (hp: number): string => t("groupMenus:hp", { count: hp });
/** Les points de vie d'une unité : « 40 points de vie », ou « 12 points de vie sur 40 » si elle est blessée. */
const unitHp = (game: Game, u: Unit): string => {
	const hp = hpOf(game.data, u);
	const max = maxHpOf(game.data, u);
	return hp < max ? t("groupMenus:hpOf", { count: hp, max }) : hpText(max);
};

/* ---------- Aller vers / rejoindre ---------- */

/** « Aller vers » pour un groupe : les lieux d'intérêt, avec la durée du plus lent. */
export function groupGoToMenu(game: Game, g: Group): Menu {
	const w = game.world;
	const members = membersOf(w, g);
	const items: MenuItem[] = listPlaces(w)
		.filter((p) => !members.every((m) => sameCell(m.cell, p.cell) && m.path.length === 0))
		.map((p, i) => {
			const seconds = Math.round(Math.max(...members.map((m) => travelSeconds(game, m, m.cell, p.cell))));
			return { label: t("menus:goTo.item", { place: p.label, cell: cellLabel(p.cell), duration: t("common:seconds", { count: seconds }) }), shortcut: digit(i), run: () => game.goTo(p.id) };
		});
	return { title: t("menus:goTo.title"), text: items.length ? undefined : t("menus:goTo.none"), items };
}

/** Les autres groupes qu'on peut aller rejoindre (ceux qui ne sont pas déjà avec nous). */
function joinMenu(game: Game, g: Group): Menu {
	const w = game.world;
	const here = groupCell(w, g);
	const items: MenuItem[] = groupsOf(w)
		.filter((o) => o !== g && groupCell(w, o) && !(here && sameCell(groupCell(w, o)!, here) && !isMoving(w, o)))
		.map((o, i) => ({
			label: t("groupMenus:join.item", { group: groupName(o), cell: cellLabel(groupCell(w, o)!), seats: seatsOf(game, o) }),
			shortcut: digit(i),
			run: () => game.runOrder(() => groupOrders.join(game, o.id)),
		}));
	return { title: t("groupMenus:join.title"), text: items.length ? undefined : t("groupMenus:join.none"), items };
}

/* ---------- Transfert ---------- */

/** Échanger `u` contre un membre d'un groupe plein. */
function swapMenu(game: Game, u: Unit, target: Group): Menu {
	const items: MenuItem[] = membersOf(game.world, target).map((m, i) => ({
		label: t("groupMenus:swap.item", { name: m.name, activity: describeActivity(game, m) }),
		shortcut: digit(i),
		run: () => apply(game, () => swapUnits(game.world, u, m)),
	}));
	return { title: t("groupMenus:swap.title", { name: u.name }), text: t("groupMenus:swap.text", { group: groupName(target) }), items };
}

/** Où envoyer `u` : un autre groupe de la même case, ou un nouveau groupe (qu'on peut nommer tout de suite). */
function destinationMenu(game: Game, from: Group, u: Unit): Menu {
	const w = game.world;
	const items: MenuItem[] = [];
	for (const o of groupsOf(w)) {
		if (o === from || transferProblem(w, u, o)) continue;
		if (isFull(w, game.data, o)) {
			items.push({ label: t("groupMenus:destination.full", { group: groupName(o) }), shortcut: digit(items.length), submenu: () => swapMenu(game, u, o) });
		} else {
			items.push({
				label: t("groupMenus:destination.item", { group: groupName(o), seats: seatsOf(game, o) }),
				shortcut: digit(items.length),
				run: () => apply(game, () => transferUnit(w, game.data, u, o)),
			});
		}
	}
	if (membersOf(w, from).length > 1) {
		items.push({
			label: t("groupMenus:destination.new"),
			shortcut: digit(items.length),
			askText: {
				title: t("groupMenus:destination.new"),
				label: t("groupMenus:nameLabel"),
				initial: "",
				onSubmit: (name) =>
					apply(game, () => {
						const split = splitOff(w, game.data, u);
						if (!split.ok || !split.group) return split;
						if (name.trim() === "") return split;
						const named = renameGroup(w, split.group, name);
						// Le même texte que splitOff, mais avec le nom choisi ; si le nom est refusé, on garde la raison du refus.
						return named.ok ? { ok: true, text: t("groups:split.done", { name: u.name, group: groupName(split.group) }) } : { ok: true, text: `${split.text} ${named.text}` };
					}),
			},
		});
	}
	return { title: t("groupMenus:destination.title", { name: u.name }), text: items.length ? undefined : t("groupMenus:destination.none"), items };
}

/** Quelle unité transférer ? */
function transferMenu(game: Game, g: Group): Menu {
	const items: MenuItem[] = membersOf(game.world, g).map((u, i) => ({
		label: u.name,
		shortcut: digit(i),
		submenu: () => destinationMenu(game, g, u),
	}));
	return { title: t("groupMenus:transfer.title"), items };
}

/** Y a-t-il quelque part où envoyer une unité de ce groupe ? */
function canTransfer(game: Game, g: Group): boolean {
	const w = game.world;
	const members = membersOf(w, g);
	if (members.length > 1) return true; // un nouveau groupe
	return members.length === 1 && groupsOf(w).some((o) => o !== g && !transferProblem(w, members[0], o));
}

/* ---------- Fiches : ouvrir un groupe, entrer dans une unité ---------- */

/** « première ligne, corps à corps » */
const combatPlace = (game: Game, u: Unit): string => {
	const c = game.data.units[u.kind].combat;
	return t("groupMenus:combatPlace", { row: t(`groupMenus:row.${c?.row ?? "front"}`), reach: t(`groupMenus:reach.${c?.reach ?? "melee"}`) });
};

/** Ce qu'on sélectionne pour « donner la main » à cette unité : son groupe si elle en a un (jamais une unité groupée seule). */
const selectionFor = (game: Game, u: Unit): Selectable => {
	const g = groupOf(game.world, u);
	return g ? { type: "group", group: g } : { type: "unit", unit: u };
};

/** La fiche d'une unité : vie, place au combat, statistiques, puis un objet par ligne. */
export function unitSheetMenu(game: Game, u: Unit, withSelect: boolean): Menu {
	const g = groupOf(game.world, u);
	const def = game.data.units[u.kind];
	const lines = inventoryLines(game.data, u);
	const objects = lines.length ? t("groupMenus:sheet.objects", { count: lines.length }) : t("groupMenus:sheet.noObjects");
	const items: MenuItem[] = [];
	if (withSelect) {
		items.push({
			label: g ? t("groupMenus:sheet.selectGroup", { group: groupName(g) }) : t("groupMenus:sheet.selectUnit"),
			shortcut: "s",
			run: () => groupOrders.pick(game, selectionFor(game, u)),
		});
	}
	items.push(...heroEntries(game, [u]));
	items.push(loreItem(def.label, def.lore));
	items.push(...lines.map((label) => ({ label })));
	const vars = {
		name: u.name,
		cell: cellLabel(u.cell),
		activity: describeActivity(game, u),
		hp: unitHp(game, u),
		place: combatPlace(game, u),
		summary: unitSummary(game.data, u, game.world.buildings, farModifiers(game, u)),
		objects,
	};
	return {
		title: t("groupMenus:sheet.title", { name: u.name }),
		text: g ? t("groupMenus:sheet.textGroup", { ...vars, group: groupName(g) }) : t("groupMenus:sheet.text", vars),
		items,
	};
}

/** Un groupe ouvert : ses membres, un par ligne (Entrée sur un membre : sa fiche). */
export function groupDetailMenu(game: Game, g: Group, withSelect: boolean): Menu {
	const w = game.world;
	const members = membersOf(w, g);
	const items: MenuItem[] = [];
	if (withSelect) items.push({ label: t("groupMenus:sheet.selectGroup", { group: groupName(g) }), shortcut: "s", run: () => groupOrders.pick(game, { type: "group", group: g }) });
	members.forEach((m, i) => {
		const gear = equippedItems(game.data, m).map((e) => lower(e.def.label));
		const vars = { name: m.name, place: combatPlace(game, m), hp: unitHp(game, m) };
		items.push({
			label: gear.length ? t("groupMenus:detail.memberGear", { ...vars, gear: joinList(gear) }) : t("groupMenus:detail.member", vars),
			shortcut: digit(i),
			submenu: () => unitSheetMenu(game, m, false),
		});
	});
	const cell = members[0]?.cell;
	const parts = [unitCount(members.length)];
	if (cell) parts.push(t("groups:inCell", { cell: cellLabel(cell) }));
	if (members[0]) parts.push(describeActivity(game, members[0]));
	return { title: groupName(g), text: t("groupMenus:detail.text", { parts: joinList(parts) }), items };
}

/* ---------- F2 d'un groupe ---------- */

export function groupActionMenu(game: Game, g: Group): Menu {
	const w = game.world;
	const members = membersOf(w, g);
	const items: MenuItem[] = [];
	if (groupGoToMenu(game, g).items.length) items.push({ label: t("menus:actions.goTo"), shortcut: "a", submenu: () => groupGoToMenu(game, g) });
	if (joinMenu(game, g).items.length) items.push({ label: t("groupMenus:actions.join"), shortcut: "j", submenu: () => joinMenu(game, g) });
	if (!isMoving(w, g) && canTransfer(game, g)) items.push({ label: t("groupMenus:actions.transfer"), shortcut: "t", submenu: () => transferMenu(game, g) });
	items.push(...heroEntries(game, members));
	items.push({ label: t("groupMenus:actions.members"), shortcut: "v", submenu: () => groupDetailMenu(game, g, false) });
	items.push({
		label: t("groupMenus:actions.rename"),
		shortcut: "n",
		askText: {
			title: t("groupMenus:rename.title"),
			label: t("groupMenus:nameLabel"),
			initial: g.name ?? "",
			onSubmit: (name) => apply(game, () => renameGroup(w, g, name)),
		},
	});
	if (members.some((m) => m.task || m.path.length > 0)) items.push({ label: t("menus:actions.stop"), shortcut: "s", run: () => game.stop() });
	return {
		title: t("menus:actions.title", { name: groupName(g) }),
		text: t("groupMenus:actions.text", { units: unitCount(members.length), names: joinList(members.map((m) => m.name)) }),
		items,
	};
}

/* ---------- E : tout ce qu'on peut sélectionner ---------- */

/** Les groupes (avec leurs membres), puis les unités seules. Entrée ouvre la ligne. */
export function unitsMenu(game: Game): Menu {
	const w = game.world;
	const list = selectables(w, game.data);
	if (list.length === 0) return { title: t("groupMenus:units.title"), text: t("common:noUnits"), items: [] };
	const groups = list.filter((s) => s.type === "group").length;
	const singles = list.length - groups;
	const items: MenuItem[] = list.map((s, i) => {
		if (s.type === "group") {
			const members = membersOf(w, s.group);
			const cell = members[0]?.cell;
			const parts = [groupName(s.group)];
			if (cell) parts.push(t("groups:inCell", { cell: cellLabel(cell) }));
			parts.push(seatsOf(game, s.group));
			if (members[0]) parts.push(describeActivity(game, members[0]));
			return {
				label: t("groupMenus:units.group", { parts: joinList(parts), names: joinList(members.map((m) => m.name)) }),
				shortcut: digit(i),
				submenu: () => groupDetailMenu(game, s.group, true),
			};
		}
		return {
			label: t("describe:units.line", { name: s.unit.name, cell: cellLabel(s.unit.cell), activity: describeActivity(game, s.unit) }),
			shortcut: digit(i),
			submenu: () => unitSheetMenu(game, s.unit, true),
		};
	});
	return {
		title: t("groupMenus:units.title"),
		text: t("groupMenus:units.text", { groups: t("groupMenus:units.groups", { count: groups }), singles: t("groupMenus:units.singles", { count: singles }) }),
		items,
	};
}
