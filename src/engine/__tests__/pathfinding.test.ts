import { describe, expect, it } from "vitest";
import { buildPath, cellLabel, parseCell } from "../grid";
import { findPath, findRoute, routeCost, type RouteRules } from "../pathfinding";
import type { Cell } from "../types";

/**
 * Une carte dessinée en texte, une chaîne par ligne (la ligne 1 en haut, la colonne A à gauche) :
 *   .  case libre      #  infranchissable      f  forêt (pas lent)
 */
function rules(rows: string[]): RouteRules {
	const at = (c: Cell) => rows[c.y]?.[c.x];
	return {
		width: rows[0].length,
		height: rows.length,
		canEnter: (c) => at(c) !== undefined && at(c) !== "#",
		stepCost: (c) => (at(c) === "f" ? 3 : 1),
	};
}
const labels = (path: Cell[] | null) => path?.map(cellLabel);
const go = (from: string, to: string, r: RouteRules) => findRoute(parseCell(from), parseCell(to), r);

describe("recherche de chemin", () => {
	it("terrain libre : le chemin est la ligne droite d’avant (diagonale puis ligne droite)", () => {
		const r = rules(["......", "......", "......", "......"]);
		expect(go("A1", "D4", r)).toEqual(buildPath(parseCell("A1"), parseCell("D4")));
		expect(go("C4", "C1", r)).toEqual(buildPath(parseCell("C4"), parseCell("C1")));
	});

	it("contourne une case infranchissable en gardant la même longueur quand c’est possible (C6 entre C7 et C3)", () => {
		// La base : six colonnes, huit lignes, une vapeur épaisse en C6.
		const r = rules(["......", "......", "......", "......", "......", "..#...", "......", "......"]);
		const path = go("C7", "C3", r)!;
		expect(labels(path)).not.toContain("C6");
		expect(path).toHaveLength(4); // aussi court que la ligne droite
		expect(cellLabel(path.at(-1)!)).toBe("C3");
	});

	it("passe en diagonale le long d’une case bloquée", () => {
		const r = rules(["...", ".#.", "..."]);
		expect(labels(go("A2", "C2", r))).toHaveLength(2); // A2 -> B1 (ou B3) -> C2
	});

	it("un mur plein oblige à faire le tour", () => {
		const r = rules(["..#..", "..#..", "..#..", "....."]);
		const path = go("A1", "E1", r)!;
		expect(labels(path)).not.toContain("C1");
		expect(path.length).toBeGreaterThan(4);
		expect(cellLabel(path.at(-1)!)).toBe("E1");
	});

	it("retourne null quand la destination est coupée du reste", () => {
		const r = rules(["..#..", "..#..", "..#.."]);
		expect(go("A1", "E3", r)).toBeNull();
	});

	it("retourne null quand la destination elle-même est bloquée", () => {
		expect(go("A1", "B1", rules([".#"]))).toBeNull();
	});

	it("ne se faufile pas en diagonale entre deux cases bloquées", () => {
		const r = rules([".#", "#."]);
		expect(findPath(parseCell("A1"), parseCell("B2"), r)).toBeNull();
	});

	it("déjà sur place : chemin vide", () => {
		expect(go("B2", "B2", rules(["...", "..."]))).toEqual([]);
	});

	it("préfère un détour libre à une traversée très lente", () => {
		const r = rules([".....", ".fff.", "....."]);
		const path = go("A2", "E2", r)!;
		expect(labels(path)).not.toContain("C2"); // la forêt coûte 3 : on la contourne
		expect(routeCost(parseCell("A2"), path, r)).toBeLessThan(routeCost(parseCell("A2"), buildPath(parseCell("A2"), parseCell("E2")), r)!);
	});

	it("garde la ligne droite si elle est aussi rapide que le détour", () => {
		const r = rules([".....", "....."]);
		expect(go("A1", "E1", r)).toEqual(buildPath(parseCell("A1"), parseCell("E1")));
	});

	it("routeCost refuse une route qui traverse un obstacle", () => {
		const r = rules([".#."]);
		expect(routeCost(parseCell("A1"), buildPath(parseCell("A1"), parseCell("C1")), r)).toBeNull();
	});
});
