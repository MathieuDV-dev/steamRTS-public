import { describe, expect, it } from "vitest";
import { activeFoes, combatPrompt } from "../../engine/combat";
import { classicData } from "../../test/fixtures";
import { makeCombat, makeUnits, rootChoices, runSeries } from "../simulate";
import { AIS } from "../simulate";
import { expandSpec, runSpec } from "../spec";

/*
 * Ces tests utilisent le départ de test (classicData) et comparent des valeurs LUES dans les données, jamais des chiffres
 * écrits en dur : régler les PV d'un loup ou les dégâts d'une épée ne les casse pas.
 */

describe("ennemis en réserve", () => {
	it("seuls les ennemis de la ligne tiennent dans le combat ; un ennemi qui tombe est remplacé par le suivant", () => {
		const d = classicData();
		const units = makeUnits(d, { fantassin: { count: 2 } });
		const c = makeCombat(d, units, [{ enemy: "loup", count: 30 }]);
		expect(c.foes).toHaveLength(30);
		expect(activeFoes(c, d.game.combat)).toHaveLength(d.game.combat.rows.front); // les loups sont en première ligne
		c.foes[0].hp = 0;
		expect(activeFoes(c, d.game.combat).map((f) => f.name)).toContain("Loup 4");
	});

	it("un combat contre des loups très faibles les fait tous tomber, réserve comprise", () => {
		const r = runSpec(classicData(), { runs: 20, set: { "enemies.loup.hp": 1 }, allies: { fantassin: 2 }, foes: [{ enemy: "loup", count: 6 }] });
		expect(r.results[0].outcomes.victory).toBe(20);
		expect(r.results[0].killedSum).toBeCloseTo(20);
		expect(r.results[0].notes.join(" ")).toContain("réserve");
	});
});

describe("ennemis de plusieurs types", () => {
	it("les combattants de chaque type sont mis bout à bout", () => {
		const d = classicData();
		d.enemies.golem = { ...d.enemies.loup, label: "Golem" };
		const units = makeUnits(d, { fantassin: { count: 1 } });
		const c = makeCombat(d, units, [
			{ enemy: "loup", count: 2 },
			{ enemy: "golem", count: 1, row: "back" },
		]);
		expect(c.foes.map((f) => f.name)).toEqual(["Loup 1", "Loup 2", "Golem 1"]);
		expect(c.foes[2].row).toBe("back");
	});
});

describe("armes et héros", () => {
	it("tools remplace l'équipement, sans toucher aux données", () => {
		const d = classicData();
		const attack = (tools?: string[]) => makeCombat(d, makeUnits(d, { fantassin: { count: 1, tools } }), [{ enemy: "loup", count: 1 }]).allies[0].attack;
		expect(attack()).toBe(d.units.fantassin.attack + (d.tools.epee.attack as number));
		expect(attack([])).toBe(d.units.fantassin.attack);
		expect(attack(["fusil"])).toBe(d.units.fantassin.attack + (d.tools.fusil.attack as number));
	});

	it("le niveau et les rangs d'un héros comptent", () => {
		const d = classicData();
		const attack = (a: object) => makeCombat(d, makeUnits(d, { garreth: { count: 1, ...a } }), [{ enemy: "loup", count: 1 }]).allies[0].attack;
		expect(attack({ level: 3, ranks: { "lunette-precision": 3 } })).toBeGreaterThan(attack({}));
	});

	it("un niveau, une compétence ou un objet inconnus sont refusés avec une phrase claire", () => {
		const d = classicData();
		expect(() => makeUnits(d, { garreth: { count: 1, ranks: { zzz: 1 } } })).toThrow(/compétence inconnue « zzz »/);
		expect(() => makeUnits(d, { garreth: { count: 1, level: 99 } })).toThrow(/level doit être/);
		expect(() => makeUnits(d, { fantassin: { count: 1, level: 2 } })).toThrow(/n'est pas un héros/);
		expect(() => makeUnits(d, { fantassin: { count: 1, tools: ["zzz"] } })).toThrow(/objet inconnu/);
	});
});

describe("IA", () => {
	it("« meilleure-competence » utilise le tromblon de Garreth face à plusieurs loups", () => {
		const d = classicData();
		const r = runSpec(d, { runs: 10, ai: "meilleure-competence", allies: { garreth: 1 }, foes: [{ enemy: "loup", count: 3 }] });
		expect(r.results[0].usage.tromblon?.uses).toBeGreaterThan(0);
		expect(r.results[0].outcomes.timeout).toBe(0);
	});

	it("le menu du tour reconstruit par le simulateur est celui de combat.ts (garde-fou si le menu change)", () => {
		const d = classicData();
		const c = makeCombat(d, makeUnits(d, { fantassin: { count: 1 }, garreth: { count: 1 } }), [{ enemy: "loup", count: 2 }]);
		for (let i = 0; i < c.allies.length; i++) {
			c.actor = i;
			expect(rootChoices(c.allies[i])).toHaveLength(combatPrompt(c, d.game.combat).options.length);
		}
	});

	it("toutes les IA terminent leurs combats", () => {
		const d = classicData();
		for (const id of Object.keys(AIS)) {
			const r = runSpec(d, { runs: 10, ai: id, allies: { fantassin: 1, garreth: 1 }, foes: [{ enemy: "loup", count: 2 }] });
			expect(r.results[0].outcomes.timeout, id).toBe(0);
		}
	});
});

describe("séries et reproductibilité", () => {
	it("une liste fait une série par valeur, et vary retouche une COPIE des données", () => {
		const d = classicData();
		const before = d.tools.epee.attack;
		const series = expandSpec(d, { allies: { fantassin: 2 }, foes: [{ enemy: "loup", count: [2, 5, 30] }], vary: { "tools.epee.attack": [2, 6] } });
		expect(series).toHaveLength(6);
		expect(series[0].label).toBe("2 loup | tools.epee.attack=2");
		expect(series[5].label).toBe("30 loup | tools.epee.attack=6");
		expect(series[5].data.tools.epee.attack).toBe(6);
		expect(d.tools.epee.attack).toBe(before);
	});

	it("même graine, mêmes résultats", () => {
		const spec = { runs: 30, seed: 7, allies: { fantassin: 2 }, foes: [{ enemy: "loup", count: 4 }] };
		expect(runSpec(classicData(), spec)).toEqual(runSpec(classicData(), spec));
	});

	it("des chemins ou des noms faux sont refusés", () => {
		const d = classicData();
		const foes = [{ enemy: "loup", count: 1 }];
		expect(() => runSpec(d, { allies: { zzz: 1 }, foes })).toThrow(/allié inconnu « zzz »/);
		expect(() => runSpec(d, { allies: { fantassin: 1 }, foes: [{ enemy: "zzz", count: 1 }] })).toThrow(/ennemi inconnu « zzz »/);
		expect(() => runSpec(d, { ai: "zzz", allies: { fantassin: 1 }, foes })).toThrow(/IA inconnue/);
		expect(() => runSpec(d, { allies: { fantassin: 1 }, foes, set: { "enemies.loup.hpp": 3 } })).toThrow(/n'existe pas/);
		expect(() => runSpec(d, { allies: { fantassin: 1 }, foes, vary: { "allies.fantasin.level": [1] } })).toThrow(/n'existe pas/);
	});

	it("runSeries compte chaque combat une fois", () => {
		const d = classicData();
		const [series] = expandSpec(d, { allies: { fantassin: 1 }, foes: [{ enemy: "loup", count: 1 }] });
		const r = runSeries(series, AIS["attaque-simple"], 25, 3);
		expect(Object.values(r.outcomes).reduce((a, b) => a + b, 0)).toBe(25);
	});
});
