import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { selectedUnit } from "../commands/orders";
import { Game } from "../game";

/** Une base calme (ni évènement ni objectif atteignable), de quoi payer, Ouvrier 1 sélectionné au campement C3. */
const newGame = () => {
	const data = classicData();
	data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
	data.scenarios.base.events = [];
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	g.select(1);
	g.state.stock.gold = 100;
	g.state.stock.wood = 100;
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};

describe("construire depuis n'importe où : l'ouvrier va sur place", () => {
	it("la ferme : paie tout de suite, marche jusqu'au champ (A3), puis construit", () => {
		const g = newGame();
		g.build("ferme");
		expect(g.state.stock.gold).toBe(90); // payée dès l'ordre
		const u = selectedUnit(g)!;
		expect(u.task).toMatchObject({ type: "build", phase: "toSite" });
		expect(u.path.length).toBeGreaterThan(0);
		run(g, 4.4); // deux pas de 2 s : C3 -> B3 -> A3
		expect(u.cell).toEqual({ x: 0, y: 2 });
		expect(u.task).toMatchObject({ type: "build", phase: "working" });
		expect(g.world.buildings).toHaveLength(0);
		run(g, 5.4);
		expect(g.world.buildings).toEqual(["ferme"]);
		expect(u.task).toBeNull();
	});

	it("S pendant le trajet rembourse, et l'emplacement est libéré", () => {
		const g = newGame();
		g.build("ferme");
		run(g, 1);
		g.stop();
		expect(g.state.stock.gold).toBe(100);
		expect(g.state.stock.wood).toBe(100);
		expect(selectedUnit(g)!.task).toBeNull();
	});

	it("la caserne, au campement : l'ouvrier est déjà sur place, il construit tout de suite", () => {
		const g = newGame();
		g.build("caserne");
		expect(selectedUnit(g)!.task).toMatchObject({ type: "build", phase: "working" });
		expect(selectedUnit(g)!.path).toHaveLength(0);
	});

	it("depuis une case quelconque, une caserne le fait revenir au campement", () => {
		const g = newGame();
		g.goTo("mine-or");
		run(g, 2.4);
		g.build("caserne");
		expect(selectedUnit(g)!.task).toMatchObject({ type: "build", phase: "toSite" });
		run(g, 2.4);
		expect(selectedUnit(g)!.cell).toEqual(g.world.town);
		expect(selectedUnit(g)!.task).toMatchObject({ phase: "working" });
	});
});
