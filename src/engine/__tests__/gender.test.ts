import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { labelFor, pickGender, pickUnitGender, pronom, Pronom } from "../gender";
import { answerCombat, combatPrompt, createCombat } from "../combat";
import { createWorld } from "../state";
import { unitName } from "../systems/heroes/state";

describe("genre des unités", () => {
	it("le féminin est écrit dans la langue, unité par unité ; sans forme, le nom de base sert", () => {
		expect(["ouvrier", "fusillier", "fantassin", "percebrume"].map((k) => labelFor(GAME_DATA.units[k], "female"))).toEqual(["Ouvrière", "Fusillière", "Fantassine", "Perce-brume"]);
		expect(labelFor({ label: "Ingénieur", labelFemale: "Ingénieure" }, "female")).toBe("Ingénieure");
		expect(labelFor({ label: "Ouvrier" }, "neutral")).toBe("Ouvrier"); // le neutre vaut le masculin, sauf labelNeutral
	});

	it("pronoms : il, elle, iel", () => {
		expect([pronom("male"), pronom("female"), pronom("neutral"), pronom(undefined)]).toEqual(["il", "elle", "iel", "il"]);
		expect(Pronom("female")).toBe("Elle");
	});

	it("« random » tire féminin ou masculin ; un genre fixé ou une liste sont respectés ; sans tirage, masculin (reproductible)", () => {
		expect([0, 0.49, 0.5, 0.99].map((r) => pickGender("random", () => r))).toEqual(["female", "female", "male", "male"]);
		expect(pickGender(undefined)).toBe("male");
		expect(pickGender("neutral", () => 0)).toBe("neutral");
		expect([0, 0.5, 0.99].map((r) => pickGender(["female", "neutral"], () => r))).toEqual(["female", "neutral", "neutral"]);
	});

	it("le nom suit le genre ; un héros garde son nom et son genre choisi", () => {
		expect(unitName(GAME_DATA, "ouvrier", 2, "female")).toBe("Ouvrière 2");
		expect(unitName(GAME_DATA, "ouvrier", 2, "male")).toBe("Ouvrier 2");
		expect(unitName(GAME_DATA, "garreth", 1, "neutral")).toBe("Garreth");
		expect(pickUnitGender(GAME_DATA, "garreth", () => 0)).toBe("neutral");
	});

	it("une carte créée avec un tirage bas a des ouvrières ; sans tirage, tout le monde est masculin", () => {
		const w = createWorld(GAME_DATA.scenarios.base, GAME_DATA, () => 0.1);
		const workers = w.units.filter((u) => u.kind === "ouvrier");
		expect(workers.map((u) => u.name)).toEqual(["Ouvrière 1", "Ouvrière 2"]);
		expect(workers.every((u) => u.gender === "female")).toBe(true);
		expect(createWorld(GAME_DATA.scenarios.base, GAME_DATA).units.filter((u) => u.kind === "ouvrier").map((u) => u.name)).toEqual(["Ouvrier 1", "Ouvrier 2"]);
	});

	it("au combat, le rappel de portée s'accorde : il, elle ou iel", () => {
		const hint = (g: "male" | "female" | "neutral") => {
			const w = createWorld(GAME_DATA.scenarios.base, GAME_DATA);
			const soldier = w.units.find((u) => u.kind === "fantassin")!;
			soldier.gender = g;
			const c = createCombat([soldier], GAME_DATA, "loup", 1);
			return combatPrompt(c, GAME_DATA.game.combat).text;
		};
		expect(hint("male")).toContain(": il ne peut viser");
		expect(hint("female")).toContain(": elle ne peut viser");
		expect(hint("neutral")).toContain(": iel ne peut viser");
		void answerCombat;
	});

	it("les données refusent un genre inconnu", async () => {
		const { withHeroData } = await import("../../data/heroData");
		const { rawHeroData } = await import("../../data");
		const bad = structuredClone(GAME_DATA);
		(bad.units.ouvrier as { gender?: unknown }).gender = "homme";
		expect(() => withHeroData(bad, rawHeroData)).toThrow(/units\.json > ouvrier : gender doit être/);
	});
});
