import { describe, expect, it } from "vitest";
import { MemoryStore } from "../../save/storage";
import { classicData } from "../../test/fixtures";
import { selectedUnit } from "../commands/orders";
import { Game } from "../game";
import { syncNodeName } from "../systems/nodes";

/** Une base calme, avec un « puits de mine » qui rouvre le gisement épuisé de la case où l'ouvrier le construit. */
const newGame = () => {
	const data = classicData();
	const base = data.scenarios.base;
	base.objectives = [{ type: "survive", duration: 99999 }];
	base.events = [];
	base.baseSupply = 20;
	data.buildings["puits-mine"] = { label: "Puits de mine", cost: {}, seconds: 2, effects: [{ type: "reopen", amount: 50, gatherSeconds: 3 }] };
	data.town[0].slots["puits-mine"] = 1;
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	g.select(1); // Ouvrier 1, au campement C3 ; la mine d'or est en B2
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};

describe("effet reopen : rouvrir un gisement épuisé", () => {
	it("refusé tant qu'aucun gisement n'est épuisé, sans rien payer ni envoyer l'ouvrier", () => {
		const g = newGame();
		g.build("puits-mine");
		expect(selectedUnit(g)!.task).toBeNull();
		expect(g.state.log.at(-1)).toContain("Aucun gisement épuisé");
	});

	it("un gisement épuisé change de nom ; le puits le rouvre, avec sa quantité, son rythme et un nouveau nom", () => {
		const g = newGame();
		const node = g.world.resources.find((r) => r.id === "mine-or")!;
		node.amount = 0;
		syncNodeName(g.world, node);
		expect(node.name).toBe("Ancien gisement superficiel d'or");

		g.build("puits-mine");
		expect(selectedUnit(g)!.task).toMatchObject({ type: "build", phase: "toSite" });
		run(g, 6);
		expect(g.world.buildings).toContain("puits-mine");
		expect(node).toMatchObject({ amount: 50, reopened: true, gatherSeconds: 3, name: "Puits de mine d'or" });
		expect(g.state.log.join(" ")).toContain("Gisement rouvert");
	});

	it("un gisement ne se rouvre qu'une fois : épuisé de nouveau, il ne peut plus recevoir de puits", () => {
		const g = newGame();
		const node = g.world.resources.find((r) => r.id === "mine-or")!;
		node.amount = 0;
		g.build("puits-mine");
		run(g, 6);
		node.amount = 0;
		g.world.buildings.length = 0; // de la place pour un second essai
		g.build("puits-mine");
		expect(selectedUnit(g)!.task).toBeNull();
	});
});
