import { describe, expect, it } from "vitest";
import { rawData, rawHeroData } from "../../data";
import { mergeHeroes, withHeroData } from "../../data/heroData";
import { loadGameData } from "../../data/loader";
import { i18n } from "../../i18n";
import { MemoryStore } from "../../save/storage";
import { classicOf } from "../../test/classic";
import { Game } from "../game";
import { normalizeGroups } from "../systems/groups";
import { statOfData } from "../systems/stats";
import { transformUnit } from "../systems/transform";
import type { GameData } from "../types";

/** Remplace temporairement le fichier de textes « units » de la langue de secours, puis le remet. */
function withUnitTexts<T>(texts: object, fn: () => T): T {
	const saved = structuredClone(i18n.getResourceBundle("fr", "units"));
	try {
		i18n.addResourceBundle("fr", "units", texts, true, true);
		return fn();
	} finally {
		i18n.removeResourceBundle("fr", "units");
		i18n.addResourceBundle("fr", "units", saved);
	}
}

/**
 * De VRAIES variantes de Garreth, fabriquées par mergeHeroes (donc avec leurs textes hérités et leurs objets) :
 *  - garreth-robot  : n'est plus groupable, perd « Pied sûr » et toute la branche « Campement » (la supervision) ;
 *  - garreth-daemon : ne change que ses points de vie.
 */
function withVariants<T>(fn: (data: GameData) => T): T {
	return withUnitTexts({ "garreth-robot": { label: "Garreth robotisé" }, "garreth-daemon": { label: "Garreth lié" } }, () => {
		const { units, tools } = mergeHeroes(rawData.units as object, rawData.tools as object, {
			"garreth-robot": { extends: "garreth", hp: 45, groupable: false, hero: { tree: { deplacement: { nodes: { "pied-sur": null } }, campement: null } } },
			"garreth-daemon": { extends: "garreth", hp: 35 },
		});
		const loaded = withHeroData(loadGameData({ ...structuredClone(rawData), units, tools } as typeof rawData), rawHeroData);
		const data = classicOf(loaded);
		data.scenarios.base.units = { ouvrier: 1, fantassin: 2, garreth: 1 };
		data.scenarios.base.events = [];
		data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
		return fn(data);
	});
}

const newGame = (data: GameData) => {
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	normalizeGroups(g.world, g.data);
	return g;
};
const garreth = (g: Game) => g.world.units.find((u) => u.id.startsWith("garreth"))!;

describe("transformUnit : Garreth devient une variante", () => {
	it("change de type et de nom, garde son identité et son niveau, et se sert encore de son fusil", () => {
		withVariants((data) => {
			const g = newGame(data);
			const u = garreth(g);
			const id = u.id;
			u.hero!.level = 4;
			u.hero!.xp = 12;
			expect(transformUnit(g, "garreth", "garreth-robot")).toBe(1);
			expect(u.kind).toBe("garreth-robot");
			expect(u.id).toBe(id);
			expect(u.name).toBe("Garreth robotisé");
			expect(u.hero).toMatchObject({ level: 4, xp: 12 });
			expect(u.tools).toContain("fusil-long-canon");
			expect(data.tools["fusil-long-canon"].units).toEqual(["garreth", "garreth-robot", "garreth-daemon"]);
			expect(transformUnit(g, "garreth", "garreth-robot")).toBe(0); // déjà fait : rien à transformer
		});
	});

	it("les points dépensés dans des nœuds qui n'existent plus sont rendus", () => {
		withVariants((data) => {
			const g = newGame(data);
			const u = garreth(g);
			u.hero!.ranks = { "allure-soutenue": 3, "pied-sur": 1, "supervision-travaux": 1 };
			u.hero!.points = 0;
			transformUnit(g, "garreth", "garreth-robot");
			expect(u.hero!.ranks).toEqual({ "allure-soutenue": 3 }); // les deux autres nœuds n'existent plus chez le robot
			expect(u.hero!.points).toBe(2);
		});
	});

	it("quitte son groupe si la variante n'est pas groupable, y reste sinon", () => {
		withVariants((data) => {
			const robot = newGame(data);
			expect(garreth(robot).groupId).toBeTruthy();
			transformUnit(robot, "garreth", "garreth-robot");
			expect(garreth(robot).groupId).toBeNull();

			const daemon = newGame(data);
			const group = garreth(daemon).groupId;
			transformUnit(daemon, "garreth", "garreth-daemon");
			expect(garreth(daemon).groupId).toBe(group);
		});
	});

	it("la supervision tombe si la variante n'a plus la compétence, et reste sinon", () => {
		withVariants((data) => {
			const assign = (g: Game) => {
				const u = garreth(g);
				u.hero!.ranks = { "supervision-travaux": 1 };
				u.hero!.assignment = { resourceId: "bois", cell: { x: 2, y: 1 } };
				return u;
			};
			const robot = newGame(data);
			const lost = assign(robot);
			transformUnit(robot, "garreth", "garreth-robot");
			expect(lost.hero!.assignment).toBeNull();

			const daemon = newGame(data);
			const kept = assign(daemon);
			transformUnit(daemon, "garreth", "garreth-daemon");
			expect(kept.hero!.assignment).toMatchObject({ resourceId: "bois" });
			expect(kept.hero!.ranks).toEqual({ "supervision-travaux": 1 });
		});
	});

	it("une règle écrite pour « garreth » vaut aussi pour sa variante", () => {
		withVariants((data) => {
			data.buildings.forge = { label: "Forge", cost: {}, seconds: 1, effects: [{ type: "modifier", stat: "moveSpeed", op: "mul", value: 2, units: ["garreth"] }] };
			const g = newGame(data);
			const u = garreth(g);
			expect(statOfData(data, u, "moveSpeed", 1, ["forge"])).toBe(2);
			transformUnit(g, "garreth", "garreth-daemon");
			expect(statOfData(data, u, "moveSpeed", 1, ["forge"])).toBe(2);
		});
	});
});
