import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { MemoryStore } from "../../save/storage";
import { classicData } from "../../test/fixtures";
import { Game } from "../game";
import { KINDS, SEARCHES, adjustCargo, cargoLines, emptyCargo, initialCargo, launchSite } from "../systems/expeditions";
import type { ExpeditionSite } from "../types";

const rebouteux: ExpeditionSite = { id: "r", search: "histoire", kind: "histoire", scenario: "rebouteux", distance: 2 };
const gisement: ExpeditionSite = { id: "g", search: "pierre-petit", kind: "gisement", resource: "stone", amount: 100, distance: 2 };

/** La base de test, avec une guilde des explorateurs et Garreth. */
const newGame = () => {
	const data = classicData();
	data.scenarios.base.units = { ouvrier: 2, fantassin: 1, garreth: 1 };
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	g.world.buildings.push("guilde-explorateurs");
	g.world.found = [rebouteux, gisement];
	return g;
};
const unitLine = (g: Game, site: ExpeditionSite, id: string) => cargoLines(g, emptyCargo(), site).find((l) => l.section === "units" && l.id === id)!;

describe("unités obligatoires", () => {
	it("Garreth est prérempli et ne se retire pas", () => {
		const g = newGame();
		const cargo = initialCargo(g, rebouteux);
		expect(cargo.units.garreth).toBe(1);
		expect(adjustCargo(cargo, unitLine(g, rebouteux, "garreth"), -1).units.garreth).toBe(1);
	});

	it("sans Garreth, l'expédition ne part pas", () => {
		const g = newGame();
		g.world.units = g.world.units.filter((u) => u.kind !== "garreth");
		expect(launchSite(g, "r", { ...emptyCargo(), units: { fantassin: 1 } })).toBe(false);
		expect(g.state.currentId).toBe("base");
	});

	it("avec Garreth, elle part", () => {
		const g = newGame();
		expect(launchSite(g, "r", initialCargo(g, rebouteux))).toBe(true);
		expect(g.world.units.map((u) => u.kind)).toEqual(["garreth"]);
	});

	it("chaque scénario visé par une recherche n'impose que ce que son type de lieu permet d'envoyer", () => {
		for (const search of Object.values(SEARCHES)) {
			const needs = search.scenario ? GAME_DATA.scenarios[search.scenario].expedition : undefined;
			for (const list of [needs?.required, needs?.suggested]) {
				for (const section of Object.keys(list ?? {})) expect(KINDS[search.kind].cargo).toContain(section);
			}
		}
	});
});

describe("petit gisement", () => {
	it("ne prend que les ouvriers au repos", () => {
		const g = newGame();
		const [busy, idle] = g.world.units.filter((u) => u.kind === "ouvrier");
		busy.task = { type: "craft", building: "charbonniere", timer: 0, duration: 10 };
		expect(unitLine(g, gisement, "ouvrier").max).toBe(1);
		expect(launchSite(g, "g", { ...emptyCargo(), units: { ouvrier: 1 } })).toBe(true);
		expect(g.world.deposits![0].workers.map((u) => u.id)).toEqual([idle.id]);
		expect(g.world.units).toContain(busy);
	});
});
