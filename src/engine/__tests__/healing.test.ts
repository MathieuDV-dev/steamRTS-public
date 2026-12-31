import { describe, expect, it } from "vitest";
import { MemoryStore } from "../../save/storage";
import { classicData } from "../../test/fixtures";
import { Game } from "../game";
import { statOf } from "../systems/stats";
import type { EffectScope } from "../types";

const newGame = (scope?: EffectScope) => {
	const data = classicData();
	data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
	data.scenarios.base.events = [];
	const heal = data.buildings.dispensaire.effects![0];
	if (scope && heal.type === "heal") heal.scope = scope;
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	const u = g.world.units.find((x) => x.kind === "fantassin")!;
	u.wounds = 3;
	return { g, u };
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const elsewhere = { x: 3, y: 2 };

describe("dispensaire", () => {
	it("rend 1 point de vie par jour (8 s) sur sa case, jusqu'à guérison", () => {
		const { g, u } = newGame();
		g.world.buildings.push("dispensaire");
		run(g, 7.8);
		expect(u.wounds).toBe(3);
		run(g, 0.2);
		expect(u.wounds).toBe(2);
		run(g, 16);
		expect(u.wounds).toBeUndefined();
		expect(g.state.log.join(" ")).toContain("est complètement soigné");
	});

	it("suit le bâtiment : ailleurs qu'au campement, seules les unités de sa case sont soignées", () => {
		const { g, u } = newGame();
		g.world.buildings.push("dispensaire");
		g.world.buildingSites = [{ key: "dispensaire", cell: elsewhere }];
		run(g, 8);
		expect(u.wounds).toBe(3);
		u.cell = { ...elsewhere };
		run(g, 8);
		expect(u.wounds).toBe(2);
	});

	it("portée « region » : toute la carte", () => {
		const { g, u } = newGame("region");
		g.world.buildings.push("dispensaire");
		u.cell = { ...elsewhere };
		run(g, 8);
		expect(u.wounds).toBe(2);
	});

	it("la case du chantier est notée à la fin de la construction", () => {
		const { g } = newGame();
		g.state.story = { choices: { dispensaire: "oui" }, scores: {} };
		g.state.stock.gold = 100;
		g.state.stock.wood = 100;
		g.select(1);
		g.build("dispensaire");
		run(g, 20.4);
		expect(g.world.buildingSites).toEqual([{ key: "dispensaire", cell: g.world.town }]);
	});

	it("un modificateur « local » n'agit que sur la case du bâtiment", () => {
		const { g, u } = newGame();
		g.data.buildings.dispensaire.effects = [{ type: "modifier", stat: "moveSpeed", op: "mul", value: 2, scope: "local" }];
		g.world.buildings.push("dispensaire");
		expect(statOf(g, u, "moveSpeed")).toBe(2);
		u.cell = { ...elsewhere };
		expect(statOf(g, u, "moveSpeed")).toBe(1);
	});
});
