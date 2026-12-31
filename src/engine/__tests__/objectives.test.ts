import { describe, expect, it } from "vitest";
import { rawData } from "../../data";
import { DataError, loadGameData } from "../../data/loader";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { Game } from "../game";
import type { ObjectiveDef } from "../types";

/** La base de test, sans loups, avec les objectifs voulus (et de la place pour recruter). */
const gameWith = (objectives: ObjectiveDef[], victory?: "all" | "any", events = false) => {
	const d = classicData();
	d.scenarios.base.objectives = objectives;
	d.scenarios.base.victory = victory;
	d.scenarios.base.baseSupply = 20;
	if (!events) d.scenarios.base.events = [];
	const g = new Game(d, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const prompt = (g: Game) => g.getView().prompt;
/** Tout ce que la joueuse entend. */
const heard = (g: Game) => {
	const lines: string[] = [];
	g.onEvent((e) => {
		if (e.type === "speak") lines.push(e.text);
	});
	return lines;
};
const NEVER: ObjectiveDef = { type: "survive", duration: 99999 };

describe("plusieurs objectifs : tous, ou un seul", () => {
	it("par défaut il faut les accomplir TOUS : la victoire attend le dernier, et chaque objectif accompli est annoncé", () => {
		const g = gameWith([
			{ type: "survive", duration: 5 },
			{ type: "stock", resource: "gold", amount: 10 },
		]);
		const said = heard(g);
		run(g, 5.4);
		expect(prompt(g)).toBeNull();
		expect(said.join(" ")).toContain("Objectif accompli : survivre 5 secondes. Il reste 1 objectif.");
		g.state.stock.gold = 10;
		run(g, 0.4);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});

	it("« any » : un seul objectif suffit", () => {
		const g = gameWith([{ type: "survive", duration: 5 }, NEVER], "any");
		run(g, 5.4);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});

	it("un objectif accompli le reste : le stock qui baisse ensuite ne le défait pas", () => {
		const g = gameWith([{ type: "stock", resource: "gold", amount: 5 }, NEVER]);
		g.state.stock.gold = 5;
		run(g, 0.4);
		g.state.stock.gold = 0;
		run(g, 0.4);
		expect(g.world.objectivesDone).toEqual(["1"]);
		expect(g.getView().objective).toContain("1. Fait : avoir 5 or en stock.");
	});

	it("un seul objectif se dit comme avant ; plusieurs : la liste, avec ce qui est fait et où on en est", () => {
		const one = gameWith([{ type: "build", building: "ferme", count: 1 }]);
		expect(one.getView().objective).toBe("Objectif : construire 1 ferme (10 or, 5 bois chacune).");

		const g = gameWith([
			{ type: "build", building: "ferme" },
			{ type: "recruit", unit: "ouvrier", count: 2 },
			{ type: "stock", resource: "gold", amount: 10 },
		]);
		g.state.stock.gold = 4;
		expect(g.getView().objective).toBe(
			"Objectifs, tous à accomplir. 1. construire 1 ferme (10 or, 5 bois chacune). 2. recruter 2 ouvriers, 0 sur 2. 3. avoir 10 or en stock, 4 sur 10.",
		);
		const any = gameWith([{ type: "build", building: "ferme" }, NEVER], "any");
		expect(any.getView().objective).toContain("Objectifs, un seul suffit.");
	});

	it("la touche O dit les objectifs", () => {
		const g = gameWith([{ type: "survive", duration: 30 }, NEVER]);
		const said = heard(g);
		g.info("objective");
		expect(said.join(" ")).toContain("Objectifs, tous à accomplir. 1. survivre 30 secondes, il reste 30 secondes.");
	});
});

describe("objectifs comptés (signaux)", () => {
	it("recruter une unité : le compteur avance quand elle arrive, pas quand l'ordre est donné", () => {
		const g = gameWith([{ type: "recruit", unit: "ouvrier", count: 2 }]);
		g.state.stock.gold = 100;
		g.recruit("ouvrier");
		expect(g.world.objectiveProgress?.["1"]).toBeUndefined(); // en cours de recrutement
		run(g, 8.4);
		expect(g.world.objectiveProgress?.["1"]).toBe(1);
		expect(prompt(g)).toBeNull();
		g.recruit("ouvrier");
		run(g, 8.4);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});

	it("un autre type d'unité ne compte pas", () => {
		const g = gameWith([{ type: "recruit", unit: "fantassin" }, NEVER]);
		g.state.stock.gold = 100;
		g.recruit("ouvrier");
		run(g, 8.4);
		expect(g.world.objectiveProgress?.["1"]).toBeUndefined();
	});

	it("atteindre une case : une unité arrive sur B2 (la mine)", () => {
		const g = gameWith([{ type: "reach", cell: "B2" }]);
		g.select(1);
		g.goTo("mine-or");
		run(g, 6);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});

	it("vaincre : un vrai combat gagné contre les loups termine le scénario", () => {
		const g = gameWith([{ type: "defeat", enemy: "loup" }], "all", true);
		run(g, 30.2);
		g.answerPrompt(0);
		for (let i = 0; i < 40 && prompt(g) && prompt(g)!.title !== "Victoire !"; i++) g.answerPrompt(0);
		expect(prompt(g)?.title).toBe("Victoire !");
		g.answerPrompt(0); // Continuer : le combat est fini, le signal part
		run(g, 0.4);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});

	it("`signal` : n'importe quel signal, avec un filtre `match` et un nombre de fois (c'est ainsi qu'on écrira une expédition)", () => {
		const g = gameWith([{ type: "signal", on: "build.done", match: { building: ["ferme", "entrepot"] }, count: 2 }]);
		g.signal("build.done", { building: "caserne" }); // pas le bon bâtiment
		g.signal("build.done", { building: "ferme" });
		run(g, 0.4);
		expect(prompt(g)).toBeNull();
		g.signal("build.done", { building: "entrepot" });
		run(g, 0.4);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});

	it("un objectif `signal` sans texte écrit se dit par son nom ; avec un texte de la langue, par ce texte", () => {
		const g = gameWith([{ id: "expedition", type: "signal", on: "arrive" }, NEVER]);
		expect(g.getView().objective).toContain("1. objectif expedition.");
		g.world.def.objectives[0].text = "lancer l'expédition";
		expect(g.getView().objective).toContain("1. lancer l'expédition.");
	});

	it("pendant la pause, un signal ne compte pas (comme pour les évènements)", () => {
		const g = gameWith([{ type: "signal", on: "build.done" }]);
		g.togglePause();
		g.signal("build.done", { building: "ferme" });
		expect(g.world.objectiveProgress?.["1"]).toBeUndefined();
	});
});

describe("construire un bâtiment parmi d'autres objectifs", () => {
	it("la ferme ET un recrutement : le premier est annoncé, la victoire vient avec le second", () => {
		const g = gameWith([
			{ type: "build", building: "ferme" },
			{ type: "recruit", unit: "ouvrier" },
		]);
		const said = heard(g);
		g.state.stock.gold = 1000;
		g.state.stock.wood = 1000;
		g.select(1);
		g.goTo("champ");
		run(g, 4.4);
		g.build("ferme");
		run(g, 5.2);
		expect(said.join(" ")).toContain("Objectif accompli : construire 1 ferme");
		expect(prompt(g)).toBeNull();
		g.recruit("ouvrier");
		run(g, 8.4);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});
});

describe("le jeu émet les signaux que les objectifs écoutent", () => {
	it("« build.done » part quand une ferme est terminée", () => {
		const g = gameWith([{ type: "signal", on: "build.done", match: { building: "ferme" } }]);
		g.state.stock.gold = 1000;
		g.state.stock.wood = 1000;
		g.select(1);
		g.goTo("champ");
		run(g, 4.4);
		g.build("ferme");
		run(g, 4.8);
		expect(g.world.objectiveProgress?.["1"]).toBeUndefined(); // pas encore terminée
		run(g, 0.8);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});
});

describe("validation des objectifs dans les données", () => {
	const load = (objectives: unknown, extra: Record<string, unknown> = {}) => {
		const raw = structuredClone(rawData) as typeof rawData;
		Object.assign(raw.scenarios.base as unknown as Record<string, unknown>, { objectives, ...extra });
		return () => loadGameData(raw);
	};

	it("des objectifs corrects sont acceptés", () => {
		expect(
			load(
				[
					{ type: "build", building: "ferme" },
					{ type: "recruit", unit: "ouvrier", count: 2 },
					{ type: "stock", resource: "gold", amount: 50 },
					{ type: "defeat", enemy: "loup" },
					{ type: "reach", cell: "B2" },
					{ id: "exp", type: "signal", on: "arrive", match: { cell: "C5" } },
				],
				{ victory: "any" },
			),
		).not.toThrow();
	});

	it("l'ancien `objective` (un seul) est converti en liste", () => {
		const raw = structuredClone(rawData) as typeof rawData;
		const base = raw.scenarios.base as unknown as Record<string, unknown>;
		delete base.objectives;
		base.objective = { type: "survive", duration: 7 };
		expect(loadGameData(raw).scenarios.base.objectives).toEqual([{ type: "survive", duration: 7 }]);
	});

	it("chaque erreur est signalée avec l'objectif fautif", () => {
		expect(load([])).toThrow(/au moins un objectif/);
		expect(load([{ type: "nimporte" }])).toThrow(/objectif "1" : type d'objectif inconnu "nimporte"/);
		expect(load([{ type: "build", building: "zzz" }])).toThrow(/bâtiment inconnu "zzz"/);
		expect(load([{ type: "recruit", unit: "zzz" }])).toThrow(/unité inconnue "zzz"/);
		expect(load([{ type: "reach", cell: "Z99" }])).toThrow(/hors de la carte/);
		expect(load([{ type: "signal", on: "nimporte" }])).toThrow(/signal inconnu « nimporte »/);
		expect(load([{ type: "survive", duration: 5, count: 0 }])).toThrow(/count doit être un entier/);
		expect(
			load([
				{ id: "a", type: "survive", duration: 5 },
				{ id: "a", type: "survive", duration: 6 },
			]),
		).toThrow(/id en double/);
		expect(load([NEVER], { victory: "peut-etre" })).toThrow(DataError);
	});
});
