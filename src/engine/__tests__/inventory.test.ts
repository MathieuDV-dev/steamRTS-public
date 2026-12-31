import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { createWorld } from "../state";
import { combatStats, inventoryLines, moveSpeed, startKit, workStatsOf } from "../systems/inventory";

/** Le départ de test (voir src/test/fixtures.ts). */
const DATA = classicData();

const units = () => createWorld(DATA.scenarios.base, DATA).units;
const of = (prefix: string) => units().find((u) => u.name.startsWith(prefix))!;

describe("équipement de départ", () => {
	it("les ouvriers ont une pioche et une hache", () => {
		expect(of("Ouvrier").tools.sort()).toEqual(["hache", "pioche"]);
	});
	it("les fantassins ont une épée, une armure en cuir et un bouclier ; les fusiliers un fusil", () => {
		expect(of("Fantassin").tools).toEqual(["epee", "armure-cuir", "bouclier"]);
		expect(of("Fusillier").tools).toEqual(["fusil"]);
	});
	it("startKit ne donne que des objets qui existent", () => {
		for (const kind of Object.keys(DATA.units)) {
			for (const id of startKit(DATA, kind)) expect(DATA.tools[id], id).toBeDefined();
		}
	});
});

describe("propriétés des objets", () => {
	it("l'équipement de départ garde les dégâts d'avant (fantassin 9, fusillier 7) et ajoute la défense", () => {
		expect(combatStats(DATA, of("Fantassin"))).toEqual({ attack: 9, defense: 2 });
		expect(combatStats(DATA, of("Fusillier"))).toEqual({ attack: 7, defense: 0 });
	});
	it("la hache en acier double le bois mais pas l'or", () => {
		const u = of("Ouvrier");
		u.tools = ["hache-acier", "pioche"];
		expect(workStatsOf(DATA, u, "wood").speed).toBe(2);
		expect(workStatsOf(DATA, u, "gold").speed).toBe(1);
	});
	it("les outils de départ ne changent pas la vitesse de base", () => {
		const u = of("Ouvrier");
		expect(workStatsOf(DATA, u, "wood")).toEqual({ capacity: 1, speed: 1 });
		expect(workStatsOf(DATA, u, "gold")).toEqual({ capacity: 1, speed: 1 });
	});
	it("les bottes accélèrent le déplacement", () => {
		const u = of("Ouvrier");
		expect(moveSpeed(DATA, u)).toBe(1);
		u.tools.push("bottes");
		expect(moveSpeed(DATA, u)).toBe(1.25);
	});
	it("inventoryLines : une ligne par objet, avec son niveau et ses effets", () => {
		const lines = inventoryLines(DATA, of("Fantassin"));
		expect(lines).toHaveLength(3);
		expect(lines[0]).toContain("Épée, niveau 1, dégâts +4");
		expect(lines[1]).toContain("défense +1");
	});
});
