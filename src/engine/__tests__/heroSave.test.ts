import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { exportState, importState } from "../../save/serialize";
import { createInitialState, createWorld } from "../state";

/** Le départ de test (voir src/test/fixtures.ts). */
const DATA = classicData();

describe("sauvegarde des héros", () => {
	it("niveau, expérience, rangs de l'arbre et supervision survivent à une sauvegarde", () => {
		const state = createInitialState(DATA);
		const garreth = createWorld({ ...DATA.scenarios.base, units: { garreth: 1 } }, DATA).units[0];
		garreth.hero = { level: 4, xp: 12, points: 2, ranks: { "lunette-precision": 2 }, assignment: { resourceId: "mine-or-1", cell: { x: 1, y: 1 } } };
		state.worlds.base.units.push(garreth);
		const back = importState(JSON.parse(JSON.stringify(exportState(state))), DATA);
		const saved = back.worlds.base.units.find((u) => u.kind === "garreth")!;
		expect(saved.name).toBe("Garreth");
		expect(saved.hero).toEqual(garreth.hero);
	});
});
