/*
 * SYSTÈME : GROUPES MILITAIRES
 *
 * Un groupe réunit 1 à N unités « groupables » (units.json > groupable : fantassin, fusillier…). Il se déplace d'un bloc,
 * défend d'un bloc, et se sélectionne comme une seule entrée (Alt + flèches). Les ouvriers, perce-brume… restent seuls.
 *
 * Taille maximale : game.json > combat.rows (première ligne + arrière, soit 3 + 1 = 4) : un groupe EST l'équipe de combat.
 *
 * Données (types.ts) : `world.groups` = la liste des groupes (id, numéro, nom), `unit.groupId` = le groupe d'une unité.
 * Une seule source de vérité : les membres d'un groupe sont les unités dont `groupId` vaut son id (pas de liste à tenir à jour).
 *
 * Règles :
 *  - une unité est dans 0 ou 1 groupe ; un groupe vide disparaît ;
 *  - les membres d'un groupe sont toujours sur la même case : on ne transfère qu'entre groupes immobiles de la même case ;
 *  - un soldat recruté rejoint le premier groupe de sa case qui a de la place, sinon il en crée un ;
 *  - le nom par défaut est « Groupe 3 » ; la joueuse peut en donner un (les noms sont uniques).
 *
 * Ce fichier ne dépend QUE des types et de la grille : on peut le tester sans lancer le jeu.
 */
import { sameCell } from "../grid";
import type { Cell, GameData, Group, Id, Unit, World } from "../types";
import { t } from "../../i18n";

/** Longueur maximale d'un nom de groupe. */
export const MAX_NAME = 40;

/** Résultat d'une opération sur les groupes : `text` est la phrase à dire (réussite ou raison du refus). */
export interface Outcome {
	ok: boolean;
	text: string;
}

/* ---------- Lecture ---------- */

/** Les groupes de la carte (la liste est créée au besoin : une ancienne sauvegarde n'en a pas). */
export const groupsOf = (w: World): Group[] => (w.groups ??= []);

/** Ce type d'unité peut-il être mis dans un groupe ? (units.json > groupable) */
export const isGroupable = (data: GameData, u: Unit): boolean => data.units[u.kind]?.groupable === true;

/** Nombre maximal d'unités par groupe : les places de combat (première ligne + arrière). */
export function groupCapacity(data: GameData): number {
	const rows = data.game?.combat?.rows;
	const n = (rows?.front ?? 0) + (rows?.back ?? 0);
	return n > 0 ? n : 4;
}

/** Le nom lu à voix haute : celui de la joueuse, sinon « Groupe 3 ». */
export const defaultGroupName = (number: number): string => t("groups:defaultName", { n: number });
export const groupName = (g: Group): string => g.name ?? defaultGroupName(g.number);

export const findGroup = (w: World, id: Id | null | undefined): Group | undefined => (id ? groupsOf(w).find((g) => g.id === id) : undefined);
export const groupOf = (w: World, u: Unit): Group | undefined => findGroup(w, u.groupId);
export const membersOf = (w: World, g: Group): Unit[] => w.units.filter((u) => u.groupId === g.id);
export const selectedGroup = (w: World): Group | undefined => findGroup(w, w.selectedGroup);
export const groupCell = (w: World, g: Group): Cell | undefined => membersOf(w, g)[0]?.cell;
export const isMoving = (w: World, g: Group): boolean => membersOf(w, g).some((u) => u.path.length > 0);
export const isFull = (w: World, data: GameData, g: Group): boolean => membersOf(w, g).length >= groupCapacity(data);

/** « 3 unités » / « 1 unité ». */
export const unitCount = (n: number): string => t("groups:unitCount", { count: n });

/* ---------- Création et entretien ---------- */

/** Le numéro que prendra le prochain groupe (le plus petit au-dessus des existants, dont le nom par défaut est libre). */
export function nextGroupNumber(w: World): number {
	const groups = groupsOf(w);
	let n = Math.max(0, ...groups.map((g) => g.number)) + 1;
	while (groups.some((g) => groupName(g) === defaultGroupName(n))) n++; // une joueuse a pu appeler un groupe « Groupe 4 »
	return n;
}

function newGroup(w: World): Group {
	const number = nextGroupNumber(w);
	const g: Group = { id: `groupe-${number}`, number, name: null };
	groupsOf(w).push(g);
	return g;
}

/**
 * Remet de l'ordre : retire les rattachements orphelins et les groupes vides, oublie une sélection disparue,
 * et rattache les unités groupables restées seules (soldats du départ, cheats, vieilles sauvegardes).
 * Appelée avant toute lecture des groupes par le joueur : elle ne coûte presque rien.
 */
export function normalizeGroups(w: World, data: GameData): void {
	const groups = groupsOf(w);
	for (const u of w.units) if (u.groupId && !groups.some((g) => g.id === u.groupId)) u.groupId = null;
	for (let i = groups.length - 1; i >= 0; i--) {
		if (!w.units.some((u) => u.groupId === groups[i].id)) groups.splice(i, 1);
	}
	if (w.selectedGroup && !groups.some((g) => g.id === w.selectedGroup)) w.selectedGroup = null;
	for (const u of w.units) if (!u.groupId && isGroupable(data, u)) autoAssign(w, data, u);
}

/**
 * Rattache une unité à un groupe : le premier de SA case, immobile, qui a de la place ; sinon un nouveau groupe.
 * Rend le groupe (null si ce type d'unité n'est pas groupable).
 */
export function autoAssign(w: World, data: GameData, u: Unit): Group | null {
	if (!isGroupable(data, u)) return null;
	const cap = groupCapacity(data);
	const host = groupsOf(w).find((g) => {
		const others = membersOf(w, g).filter((m) => m !== u);
		return others.length > 0 && others.length < cap && others.every((m) => sameCell(m.cell, u.cell) && m.path.length === 0);
	});
	const group = host ?? newGroup(w);
	u.groupId = group.id;
	return group;
}

/** Retire un groupe devenu vide. Si c'était le groupe sélectionné, la sélection passe à `heir`. Rend une phrase (ou ""). */
function dropIfEmpty(w: World, g: Group | undefined, heir?: Group): string {
	if (!g || membersOf(w, g).length > 0) return "";
	const groups = groupsOf(w);
	groups.splice(groups.indexOf(g), 1);
	if (w.selectedGroup === g.id) w.selectedGroup = heir?.id ?? null;
	return ` ${t("groups:gone", { name: groupName(g) })}`;
}

/* ---------- Transferts ---------- */

/** Pourquoi `u` ne peut pas passer dans `target` maintenant (null = possible). Ne regarde pas la place disponible. */
export function transferProblem(w: World, u: Unit, target: Group): string | null {
	if (u.groupId === target.id) return t("groups:problem.already", { name: u.name, group: groupName(target) });
	const there = membersOf(w, target);
	const together = u.path.length === 0 && there.every((m) => m.path.length === 0 && sameCell(m.cell, u.cell));
	return together ? null : t("groups:problem.apart", { group: groupName(target), name: u.name });
}

/** Passe `u` dans `target` (qui doit avoir de la place : sinon, échanger avec swapUnits). */
export function transferUnit(w: World, data: GameData, u: Unit, target: Group): Outcome {
	const problem = transferProblem(w, u, target);
	if (problem) return { ok: false, text: problem };
	if (isFull(w, data, target)) return { ok: false, text: t("groups:full", { group: groupName(target), max: groupCapacity(data) }) };
	const from = groupOf(w, u);
	u.groupId = target.id;
	return { ok: true, text: `${t("groups:joined", { name: u.name, group: groupName(target) })}${dropIfEmpty(w, from, target)}` };
}

/** Échange deux unités de deux groupes différents (utile quand le groupe d'arrivée est plein). */
export function swapUnits(w: World, a: Unit, b: Unit): Outcome {
	const ga = groupOf(w, a);
	const gb = groupOf(w, b);
	if (!ga || !gb || ga === gb) return { ok: false, text: t("groups:swap.same") };
	if (a.path.length > 0 || b.path.length > 0 || !sameCell(a.cell, b.cell)) return { ok: false, text: t("groups:swap.apart", { a: a.name, b: b.name }) };
	a.groupId = gb.id;
	b.groupId = ga.id;
	return { ok: true, text: t("groups:swap.done", { a: a.name, groupB: groupName(gb), b: b.name, groupA: groupName(ga) }) };
}

/** Sort `u` de son groupe pour en former un nouveau. */
export function splitOff(w: World, data: GameData, u: Unit): Outcome & { group?: Group } {
	if (!isGroupable(data, u)) return { ok: false, text: t("groups:split.notGroupable", { name: u.name }) };
	const from = groupOf(w, u);
	if (from && membersOf(w, from).length === 1) return { ok: false, text: t("groups:split.alone", { name: u.name, group: groupName(from) }) };
	if (u.path.length > 0) return { ok: false, text: t("groups:split.moving", { name: u.name }) };
	const group = newGroup(w);
	u.groupId = group.id;
	return { ok: true, group, text: t("groups:split.done", { name: u.name, group: groupName(group) }) };
}

/** Nomme un groupe. Un nom vide (ou « Groupe N » lui-même) rend le nom par défaut. Les noms sont uniques. */
export function renameGroup(w: World, g: Group, raw: string): Outcome {
	const name = raw.trim().replace(/\s+/g, " ");
	if (name === "" || name === defaultGroupName(g.number)) {
		g.name = null;
		return { ok: true, text: t("groups:rename.default", { group: groupName(g) }) };
	}
	if (name.length > MAX_NAME) return { ok: false, text: t("groups:rename.tooLong", { max: MAX_NAME }) };
	const clash = groupsOf(w).find((o) => o !== g && groupName(o).toLowerCase() === name.toLowerCase());
	if (clash) return { ok: false, text: t("groups:rename.taken", { group: groupName(clash) }) };
	g.name = name;
	return { ok: true, text: t("groups:rename.done", { name }) };
}

/* ---------- Sélection ---------- */

/** Une entrée de la liste Alt + flèches : un groupe (compté une fois) ou une unité seule. */
export type Selectable = { type: "unit"; unit: Unit } | { type: "group"; group: Group };

/** Les entrées sélectionnables, dans l'ordre des unités : le groupe prend la place de son premier membre. */
export function selectables(w: World, data: GameData): Selectable[] {
	normalizeGroups(w, data);
	const seen = new Set<Id>();
	const list: Selectable[] = [];
	for (const unit of w.units) {
		const group = groupOf(w, unit);
		if (!group) list.push({ type: "unit", unit });
		else if (!seen.has(group.id)) {
			seen.add(group.id);
			list.push({ type: "group", group });
		}
	}
	return list;
}

/** Position de la sélection actuelle dans la liste (-1 : rien n'est sélectionné). */
export function currentIndex(w: World, list: Selectable[]): number {
	if (w.selectedGroup) return list.findIndex((s) => s.type === "group" && s.group.id === w.selectedGroup);
	if (w.selected !== null && w.selected !== undefined) {
		const u = w.units[w.selected];
		return list.findIndex((s) => s.type === "unit" && s.unit === u);
	}
	return -1;
}

/* ---------- Annonces (NVDA) ---------- */

/** Qui « parle » : le nom du groupe pour un soldat groupé, le nom de l'unité sinon. */
export function subjectName(w: World, u: Unit): string {
	const g = groupOf(w, u);
	return g ? groupName(g) : u.name;
}

/**
 * Le début de phrase qui dit QUI vient de faire quelque chose : rien si c'est la sélection (on sait déjà de qui on parle),
 * sinon le nom du groupe ou de l'unité.
 */
export function announcerPrefix(ctx: { world: World }, u: Unit): string {
	const w = ctx.world;
	const g = groupOf(w, u);
	if (g) return w.selectedGroup === g.id ? "" : t("groups:prefix", { name: groupName(g) });
	const selected = w.selected === null || w.selected === undefined ? undefined : w.units[w.selected];
	return selected === u ? "" : t("groups:prefix", { name: u.name });
}

/** Mémoire des annonces déjà faites, par groupe et par instant de jeu (liée à la partie en cours). */
const announced = new WeakMap<object, Map<Id, { time: number; keys: Set<string> }>>();

/**
 * Les membres d'un groupe avancent au même rythme : ils entrent sur la même case au même instant. Sans ce filtre, NVDA
 * lirait quatre fois la même phrase. Pour un groupe, seul le PREMIER membre qui demande (même sujet, même case, même
 * instant) a le droit d'annoncer ; une unité seule annonce toujours.
 */
export function shouldAnnounce(ctx: { state: object; world: World }, u: Unit, key: string): boolean {
	if (!u.groupId) return true;
	let byGroup = announced.get(ctx.state);
	if (!byGroup) announced.set(ctx.state, (byGroup = new Map()));
	let entry = byGroup.get(u.groupId);
	if (!entry || entry.time !== ctx.world.time) byGroup.set(u.groupId, (entry = { time: ctx.world.time, keys: new Set() }));
	const k = `${key}|${u.cell.x},${u.cell.y}`;
	if (entry.keys.has(k)) return false;
	entry.keys.add(k);
	return true;
}
