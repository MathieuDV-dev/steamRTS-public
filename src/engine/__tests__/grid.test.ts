import { describe, expect, it } from "vitest";
import { buildPath, cellLabel, expandCells, inBounds, numpadDelta, parseCell } from "../grid";

describe("grid", () => {
	it("convertit les cases", () => {
		expect(parseCell("C3")).toEqual({ x: 2, y: 2 });
		expect(cellLabel({ x: 1, y: 1 })).toBe("B2");
	});
	it("trace un chemin diagonale puis ligne droite", () => {
		expect(buildPath({ x: 2, y: 2 }, { x: 0, y: 1 })).toEqual([
			{ x: 1, y: 1 },
			{ x: 0, y: 1 },
		]);
	});
	it("mappe le pavé numérique", () => {
		expect(numpadDelta(7)).toEqual({ x: -1, y: -1 });
		expect(numpadDelta(3)).toEqual({ x: 1, y: 1 });
		expect(numpadDelta(8)).toEqual({ x: 0, y: -1 });
	});
	it("inBounds accepte une carte rectangulaire (6 colonnes, 8 lignes)", () => {
		expect(inBounds({ x: 5, y: 7 }, 6, 8)).toBe(true);
		expect(inBounds({ x: 6, y: 0 }, 6, 8)).toBe(false);
		expect(inBounds({ x: 0, y: 8 }, 6, 8)).toBe(false);
		expect(inBounds({ x: 2, y: 2 }, 3)).toBe(true); // carrée : un seul nombre
		expect(inBounds({ x: 3, y: 0 }, 3)).toBe(false);
	});
	it("expandCells développe les cases et les zones, sans doublon", () => {
		expect(expandCells(["F3"])).toEqual(["F3"]);
		expect(expandCells(["A1:B2"])).toEqual(["A1", "B1", "A2", "B2"]);
		expect(expandCells(["B2:A1"])).toEqual(["A1", "B1", "A2", "B2"]); // l'ordre des coins n'importe pas
		expect(expandCells(["A1:A2", "A2:A3"])).toEqual(["A1", "A2", "A3"]);
		expect(expandCells(["A1:E5"])).toHaveLength(25);
	});
});
