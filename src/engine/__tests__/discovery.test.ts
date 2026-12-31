import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { classicData } from "../../test/fixtures";
import { exportState, importState } from "../../save/serialize";
import { MemoryStore } from "../../save/storage";
import { createCheats } from "../cheats";
import { describeCell, describeLook } from "../describe";
import { Game } from "../game";
import { parseCell } from "../grid";
import { createWorld, listPlaces } from "../state";
import { describeUnknownAround, dissipate, isDiscovered, unknownCount } from "../systems/discovery";

/** Une base calme : ni loups, ni objectif atteignable, ni tuiles (seul le comportement des cases inconnues est testé). */
const calm = (radius?: number) => {
	const data = classicData();
	const base = data.scenarios.base as unknown as {
		objectives: unknown;
		events: unknown[];
		tiles: unknown[];
		veils?: { kind: string; cells: string[] }[];
		exploration?: { radius: number };
	};
	base.objectives = [{ type: "survive", duration: 99999 }];
	base.events = [];
	base.tiles = [];
	base.veils = (base.veils ?? []).map((v) => ({ ...v, cells: v.cells.filter((c) => c !== "C6") })); // ces tests ne dépendent pas de la vapeur épaisse de test en C6 (base.json)
	if (radius !== undefined) base.exploration = { radius };
	return data;
};
const newGame = (data = calm()) => {
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	g.select(1); // Ouvrier 1, au campement C3
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
/** Un pas dans la direction du pavé numérique, puis le temps de l'effectuer. */
const step = (g: Game, n: number) => {
	g.moveDir(n);
	run(g, 2.2);
};
const hear = (g: Game) => {
	const said: string[] = [];
	g.onEvent((e) => {
		if (e.type === "speak") said.push(e.text);
	});
	return said;
};
const cell = (label: string) => parseCell(label);

describe("carte 6 x 8 avec cases inconnues", () => {
	it("la base fait A1-F8 ; seule A1-E5 est connue au départ", () => {
		const g = newGame();
		expect(g.world.def.width).toBe(6);
		expect(g.world.def.height).toBe(8);
		expect(isDiscovered(g.world, cell("E5"))).toBe(true);
		expect(isDiscovered(g.world, cell("A6"))).toBe(false);
		expect(isDiscovered(g.world, cell("F1"))).toBe(false);
		expect(unknownCount(g.world)).toBe(48 - 25);
	});

	it("une case inconnue ne révèle rien : ni lieu, ni lecture de la carte, ni description", () => {
		const g = newGame();
		expect(listPlaces(g.world).map((p) => p.id)).not.toContain("mine-or-2");
		expect(describeLook(g)).not.toContain("C7");
		expect(describeLook(g)).toContain("23 cases à découvrir");
		expect(describeCell(g, cell("C7"))).toBe("C7 : case inconnue");
		expect(g.getView().resources.some((r) => r.id === "mine-or-2")).toBe(false);
		expect(g.getView().unknownCells).toContain("C7");
	});

	it("un scénario sans `discovered` est entièrement connu (size: 3 reste accepté)", () => {
		const w = createWorld(GAME_DATA.scenarios.survie, GAME_DATA);
		expect(w.def.width).toBe(3);
		expect(w.def.height).toBe(3);
		expect(unknownCount(w)).toBe(0);
		expect(w.veils).toEqual({});
	});
});

describe("découverte", () => {
	it("entrer sur une case inconnue la découvre pour toujours, elle seule", () => {
		const g = newGame();
		const said = hear(g);
		step(g, 2);
		step(g, 2); // C5, connue
		expect(isDiscovered(g.world, cell("C6"))).toBe(false);
		g.moveDir(2);
		expect(said.join(" ")).toContain("part vers C6, case inconnue"); // prévenue avant de partir
		run(g, 2.2);
		expect(isDiscovered(g.world, cell("C6"))).toBe(true);
		expect(isDiscovered(g.world, cell("B6"))).toBe(false);
		expect(isDiscovered(g.world, cell("D6"))).toBe(false);
		expect(g.world.veils.C6).toBeUndefined();
		expect(g.world.veils.B6).toBe("vapeur-legere");
		expect(said.join(" ")).toContain("Nouvelle case découverte. C6 : case vide.");
	});

	it("l'arrivée près de cases inconnues dit lesquelles, par direction", () => {
		const g = newGame();
		const said = hear(g);
		step(g, 2);
		step(g, 2);
		step(g, 2); // C6
		expect(said.join(" ")).toContain("Attention, case inconnue à l'est, au sud-est, au sud, au sud-ouest et à l'ouest.");
	});

	it("la touche 5 prévient aussi", () => {
		const g = newGame();
		const said = hear(g);
		step(g, 3);
		step(g, 3); // E5, au bord de la vapeur épaisse
		said.length = 0;
		g.info("cell");
		expect(said.join(" ")).toContain("Attention, vapeur épaisse");
	});

	it("les vapeurs sont annoncées avec leur mot, directions regroupées", () => {
		const g = newGame();
		expect(describeUnknownAround(g.world, cell("E5"))).toBe("Attention, vapeur épaisse au nord-est, à l'est et au sud-est, case inconnue au sud et au sud-ouest.");
		expect(describeUnknownAround(g.world, cell("C3"))).toBe("");
	});

	it("exploration.radius découvre aussi les cases autour", () => {
		const g = newGame(calm(1));
		const said = hear(g);
		step(g, 2);
		step(g, 2);
		step(g, 2); // C6
		expect(isDiscovered(g.world, cell("D7"))).toBe(true);
		expect(isDiscovered(g.world, cell("B6"))).toBe(true);
		expect(isDiscovered(g.world, cell("E7"))).toBe(false);
		expect(unknownCount(g.world)).toBe(23 - 6);
		expect(said.join(" ")).toContain("5 cases autour se découvrent aussi.");
		expect(listPlaces(g.world).map((p) => p.id)).toContain("mine-or-2"); // C7 est maintenant connue
	});

	it("la découverte est sauvegardée", () => {
		const g = newGame();
		step(g, 2);
		step(g, 2);
		step(g, 2);
		const back = importState(JSON.parse(JSON.stringify(exportState(g.state))), g.data);
		expect(back.worlds.base.discovered).toContain("C6");
		expect(back.worlds.base.veils.C6).toBeUndefined();
	});

	it("le cheat creveal découvre toute la carte", () => {
		const g = newGame();
		createCheats(g).reveal();
		expect(unknownCount(g.world)).toBe(0);
		expect(g.world.veils).toEqual({});
	});
});

describe("vapeur", () => {
	it("une vapeur épaisse refuse le passage et la case reste inconnue", () => {
		const g = newGame();
		const said = hear(g);
		step(g, 3);
		step(g, 3); // E5
		g.moveDir(6); // vers F5
		expect(said.join(" ")).toContain("Une vapeur épaisse bloque le passage.");
		expect(isDiscovered(g.world, cell("F5"))).toBe(false);
		expect(g.world.units[0].path).toHaveLength(0);
	});

	it("une rivière sous une vapeur légère se découvre en butant dessus, et reste infranchissable", () => {
		const g = newGame();
		const said = hear(g);
		step(g, 3);
		step(g, 3); // E5
		step(g, 2); // E6, découverte
		expect(isDiscovered(g.world, cell("E7"))).toBe(false);
		g.moveDir(2); // vers E7 : la rivière
		expect(said.join(" ")).toContain("Case E7 découverte : rivière.");
		expect(said.join(" ")).toContain("La rivière est infranchissable");
		expect(isDiscovered(g.world, cell("E7"))).toBe(true);
		expect(g.world.units[0].cell).toEqual(cell("E6"));
	});

	it("dissiper : épaisse -> légère -> disparue, la case reste inconnue jusqu’à ce qu’on y entre", () => {
		const g = newGame();
		const said = hear(g);
		step(g, 3);
		step(g, 3); // E5
		expect(dissipate(g, ["F5"])).toBe(1);
		expect(g.world.veils.F5).toBe("vapeur-legere");
		expect(said.join(" ")).toContain("La vapeur épaisse se dissipe en F5.");
		expect(isDiscovered(g.world, cell("F5"))).toBe(false); // toujours inconnue
		expect(dissipate(g, ["F5"])).toBe(1);
		expect(g.world.veils.F5).toBeUndefined();
		expect(dissipate(g, ["F5"])).toBe(0); // plus rien à dissiper
		step(g, 6); // on peut entrer
		expect(g.world.units[0].cell).toEqual(cell("F5"));
		expect(isDiscovered(g.world, cell("F5"))).toBe(true);
	});

	it("le cheat cdissipe dissipe une zone", () => {
		const g = newGame();
		const n = dissipate(g, ["F1:F8"]);
		expect(n).toBe(8);
		expect(g.world.veils.F8).toBe("vapeur-legere");
		expect(createCheats(g).dissipate()).toContain("indiquez des cases");
	});
});
