import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { parseCell } from "../grid";
import { createWorld, listPlaces } from "../state";
import { TERRAINS, blockedCell, buildSites, terrainAt, zonesOf } from "../terrain";

const world = () => createWorld(GAME_DATA.scenarios.base, GAME_DATA);
const at = (label: string) => parseCell(label);

describe("terrain", () => {
	it("chaque zone de chaque scénario a un type connu et reste dans la carte", () => {
		for (const s of Object.values(GAME_DATA.scenarios)) {
			for (const z of zonesOf(s)) {
				expect(TERRAINS[z.kind], `${s.id} > ${z.id}`).toBeDefined();
				for (const c of z.cells) {
					const p = parseCell(c);
					expect(p.x, `${s.id} > ${c}`).toBeLessThan(s.width);
					expect(p.y, `${s.id} > ${c}`).toBeLessThan(s.height);
				}
			}
		}
	});

	it("la base : rivière en A1 et A2, champ fertile en A3, forêt en E1 à E3", () => {
		const w = world();
		expect(terrainAt(w, at("A1"))?.zone.kind).toBe("riviere");
		expect(terrainAt(w, at("A2"))?.zone.kind).toBe("riviere");
		expect(terrainAt(w, at("A3"))?.zone.kind).toBe("champ");
		for (const c of ["E1", "E2", "E3"]) expect(terrainAt(w, at(c))?.zone.kind).toBe("foret");
		expect(terrainAt(w, at("C3"))).toBeUndefined();
	});

	it("la forêt porte du bois en E1, E2 et E3", () => {
		const w = world();
		for (const c of ["E1", "E2", "E3"]) {
			expect(
				w.resources.some((r) => r.kind === "wood" && r.cell.x === at(c).x && r.cell.y === at(c).y),
				c,
			).toBe(true);
		}
	});

	it("la rivière bloque la route, pas les autres cases", () => {
		const w = world();
		expect(blockedCell(w, at("C3"), at("A1"))).toEqual(at("A1")); // B2 puis A1
		expect(blockedCell(w, at("C3"), at("B2"))).toBeUndefined();
		expect(blockedCell(w, at("C3"), at("A3"))).toBeUndefined(); // le champ est atteignable
	});

	it("la ferme se construit sur le champ fertile, les autres bâtiments au campement", () => {
		expect(buildSites("ferme")).toEqual(["champ"]);
		expect(buildSites("caserne")).toEqual([]);
	});

	it("« Aller vers » propose le campement, les ressources, puis le champ fertile", () => {
		const ids = listPlaces(world()).map((p) => p.id);
		expect(ids[0]).toBe("campement");
		expect(ids.at(-1)).toBe("champ");
	});
});
