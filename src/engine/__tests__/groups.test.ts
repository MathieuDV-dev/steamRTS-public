// Groupes militaires : logique pure (systems/groups.ts), sans lancer le jeu.
import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { createWorld } from "../state";
import {
	autoAssign,
	groupCapacity,
	groupName,
	groupOf,
	groupsOf,
	membersOf,
	normalizeGroups,
	renameGroup,
	selectables,
	shouldAnnounce,
	splitOff,
	swapUnits,
	transferUnit,
} from "../systems/groups";
import type { Unit, World } from "../types";

/** Le départ de test (voir src/test/fixtures.ts). */
const DATA = classicData();

/** La base du jeu : 2 ouvriers, un fantassin, un fusillier (les deux soldats sont groupables). */
const world = (): World => createWorld(DATA.scenarios.base, DATA);
const unit = (w: World, name: string): Unit => w.units.find((u) => u.name === name)!;
/** Un soldat de plus, sur le campement, sans groupe. */
const addSoldier = (w: World, n: number): Unit => {
	const u: Unit = { ...structuredClone(unit(w, "Fantassin 1")), id: `fantassin-${n}`, name: `Fantassin ${n}`, groupId: null };
	w.units.push(u);
	return u;
};

describe("création des groupes", () => {
	it("les soldats du départ sont rangés dans un groupe ; les ouvriers restent seuls", () => {
		const w = world();
		normalizeGroups(w, DATA);
		expect(groupsOf(w)).toHaveLength(1);
		expect(membersOf(w, groupsOf(w)[0]).map((u) => u.name)).toEqual(["Fantassin 1", "Fusillier 1"]);
		expect(groupOf(w, unit(w, "Ouvrier 1"))).toBeUndefined();
	});

	it("un groupe a 4 places au plus : le cinquième en crée un autre", () => {
		const w = world();
		normalizeGroups(w, DATA);
		expect(groupCapacity(DATA)).toBe(4);
		for (let n = 2; n <= 5; n++) autoAssign(w, DATA, addSoldier(w, n));
		expect(groupsOf(w).map((g) => membersOf(w, g).length)).toEqual([4, 2]);
		expect(groupsOf(w).map(groupName)).toEqual(["Groupe 1", "Groupe 2"]);
	});

	it("un soldat qui n'est pas sur la même case ou qui bouge ne rejoint pas ce groupe", () => {
		const w = world();
		normalizeGroups(w, DATA);
		const far = addSoldier(w, 2);
		far.cell = { x: far.cell.x + 1, y: far.cell.y };
		autoAssign(w, DATA, far);
		expect(groupOf(w, far)).toBe(groupsOf(w)[1]);
	});

	it("un groupe vide disparaît", () => {
		const w = world();
		normalizeGroups(w, DATA);
		w.units = w.units.filter((u) => !u.groupId);
		normalizeGroups(w, DATA);
		expect(groupsOf(w)).toHaveLength(0);
	});
});

describe("noms", () => {
	it("on peut nommer un groupe ; vide ou « Groupe 1 » rend le nom par défaut", () => {
		const w = world();
		normalizeGroups(w, DATA);
		const g = groupsOf(w)[0];
		expect(renameGroup(w, g, "  Les   Ramoneurs ").ok).toBe(true);
		expect(groupName(g)).toBe("Les Ramoneurs");
		renameGroup(w, g, "");
		expect(groupName(g)).toBe("Groupe 1");
		renameGroup(w, g, "Les Ramoneurs");
		renameGroup(w, g, "Groupe 1");
		expect(g.name).toBeNull();
	});

	it("deux groupes ne peuvent pas avoir le même nom (majuscules comprises)", () => {
		const w = world();
		normalizeGroups(w, DATA);
		const extra = splitOff(w, DATA, unit(w, "Fusillier 1")).group!;
		renameGroup(w, groupsOf(w)[0], "Garde");
		const result = renameGroup(w, extra, "garde");
		expect(result.ok).toBe(false);
		expect(extra.name).toBeNull();
	});
});

describe("transferts", () => {
	it("transférer une unité vers un autre groupe ; le groupe vidé disparaît et la sélection le suit", () => {
		const w = world();
		normalizeGroups(w, DATA);
		const [first] = groupsOf(w);
		const second = splitOff(w, DATA, unit(w, "Fusillier 1")).group!;
		w.selectedGroup = second.id;
		const result = transferUnit(w, DATA, unit(w, "Fusillier 1"), first);
		expect(result.ok).toBe(true);
		expect(groupsOf(w)).toHaveLength(1);
		expect(w.selectedGroup).toBe(first.id);
	});

	it("refuse si le groupe d'arrivée est plein, ou pas sur la même case", () => {
		const w = world();
		normalizeGroups(w, DATA);
		for (let n = 2; n <= 3; n++) autoAssign(w, DATA, addSoldier(w, n));
		const [full] = groupsOf(w);
		expect(membersOf(w, full)).toHaveLength(4);
		const lone = addSoldier(w, 4);
		autoAssign(w, DATA, lone); // le groupe 1 est plein : un nouveau groupe
		expect(groupOf(w, lone)).not.toBe(full);
		expect(transferUnit(w, DATA, lone, full).text).toContain("plein");
		lone.cell = { x: 4, y: 4 };
		expect(transferUnit(w, DATA, lone, full).ok).toBe(false); // pas la même case
	});

	it("échange deux unités de deux groupes", () => {
		const w = world();
		normalizeGroups(w, DATA);
		const [first] = groupsOf(w);
		const second = splitOff(w, DATA, unit(w, "Fusillier 1")).group!;
		const result = swapUnits(w, unit(w, "Fantassin 1"), unit(w, "Fusillier 1"));
		expect(result.ok).toBe(true);
		expect(groupOf(w, unit(w, "Fantassin 1"))).toBe(second);
		expect(groupOf(w, unit(w, "Fusillier 1"))).toBe(first);
	});

	it("on ne sort pas la dernière unité d'un groupe pour en refaire un", () => {
		const w = world();
		normalizeGroups(w, DATA);
		splitOff(w, DATA, unit(w, "Fusillier 1"));
		expect(splitOff(w, DATA, unit(w, "Fusillier 1")).ok).toBe(false);
	});
});

describe("sélection", () => {
	it("un groupe compte pour une seule entrée, à la place de son premier membre", () => {
		const w = world();
		const list = selectables(w, DATA);
		expect(list.map((s) => (s.type === "group" ? groupName(s.group) : s.unit.name))).toEqual(["Ouvrier 1", "Ouvrier 2", "Groupe 1"]);
	});
});

describe("annonces", () => {
	it("un groupe n'annonce qu'une fois par case et par instant ; une unité seule toujours", () => {
		const w = world();
		normalizeGroups(w, DATA);
		const ctx = { state: {}, world: w };
		const [a, b] = membersOf(w, groupsOf(w)[0]);
		expect(shouldAnnounce(ctx, a, "arrive")).toBe(true);
		expect(shouldAnnounce(ctx, b, "arrive")).toBe(false);
		expect(shouldAnnounce(ctx, b, "explore")).toBe(true); // autre sujet
		w.time += 1;
		expect(shouldAnnounce(ctx, b, "arrive")).toBe(true); // autre instant
		const worker = unit(w, "Ouvrier 1");
		expect(shouldAnnounce(ctx, worker, "arrive")).toBe(true);
		expect(shouldAnnounce(ctx, worker, "arrive")).toBe(true);
	});
});
