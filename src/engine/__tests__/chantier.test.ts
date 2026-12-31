import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { MemoryStore } from "../../save/storage";
import { Game } from "../game";

/** La vraie base (vapeur de test en C6 comprise), sans loups ni objectif atteignable : seul le chantier est testé. */
const newGame = () => {
	const data = structuredClone(GAME_DATA);
	data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
	data.scenarios.base.events = [];
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	g.state.stock.gold = 500;
	g.state.stock.wood = 500;
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const busy = (g: Game) => g.world.units.filter((u) => u.task?.type === "build").map((u) => u.name);

describe("chantier : deux ouvriers construisent en même temps", () => {
	it("une caserne (8 s) et une guilde des explorateurs (10 s) se terminent, et les ouvriers sont libérés", () => {
		const g = newGame();
		g.select(1); // Ouvrier 1
		g.build("caserne");
		g.select(1); // Ouvrier 2
		g.build("guilde-explorateurs");
		expect(busy(g)).toHaveLength(2);
		run(g, 8.4);
		expect(g.world.buildings).toContain("caserne");
		expect(busy(g)).toHaveLength(1);
		run(g, 2);
		expect(g.world.buildings).toContain("guilde-explorateurs");
		expect(busy(g)).toHaveLength(0);
	});

	it("même chose quand les deux ordres sont donnés pendant la pause (ordres notés, partis à la reprise)", () => {
		const g = newGame();
		g.togglePause();
		g.select(1);
		g.build("caserne");
		g.select(1);
		g.build("guilde-explorateurs");
		run(g, 20); // en pause : rien ne bouge
		expect(g.world.buildings).toHaveLength(0);
		g.togglePause();
		run(g, 10.4);
		expect(g.world.buildings).toEqual(expect.arrayContaining(["caserne", "guilde-explorateurs"]));
		expect(busy(g)).toHaveLength(0);
	});
});
