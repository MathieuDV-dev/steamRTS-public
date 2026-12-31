import { describe, expect, it } from "vitest";
import { rawData, rawHeroData } from "../../data";
import { mergeHeroes, mergePatch, withHeroData } from "../../data/heroData";
import { loadGameData } from "../../data/loader";
import { localizeUnits } from "../../data/localize";
import { i18n } from "../../i18n";
import { createWorld } from "../state";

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

describe("mergePatch (JSON Merge Patch, RFC 7386)", () => {
	it("les objets se fusionnent, le reste remplace, null supprime", () => {
		expect(mergePatch({ a: "b" }, { a: "c" })).toEqual({ a: "c" });
		expect(mergePatch({ a: "b" }, { b: "c" })).toEqual({ a: "b", b: "c" });
		expect(mergePatch({ a: "b" }, { a: null })).toEqual({});
		expect(mergePatch({ a: { b: "c" } }, { a: { b: "d", c: null } })).toEqual({ a: { b: "d" } });
		expect(mergePatch({ a: ["b", "c"] }, { a: ["d"] })).toEqual({ a: ["d"] }); // un tableau est remplacé en entier
		expect(mergePatch({ a: "c" }, { a: ["b"] })).toEqual({ a: ["b"] });
		expect(mergePatch({}, { a: { bb: { ccc: null } } })).toEqual({ a: { bb: {} } });
	});

	it("ne modifie jamais ses arguments", () => {
		const base = { a: { b: 1 } };
		mergePatch(base, { a: { b: 2 } });
		expect(base).toEqual({ a: { b: 1 } });
	});
});

describe("mergeHeroes : extends", () => {
	const parent = {
		_comment: "ignoré",
		hp: 30,
		groupable: true,
		combat: { row: "back", reach: "ranged" },
		startTools: ["gun"],
		hero: {
			stamina: 100,
			skills: ["tromblon"],
			tree: {
				distance: { nodes: { lunette: { maxLevel: 3, effects: [{ stat: "damage" }] } } },
				deplacement: { nodes: { allure: { maxLevel: 3 }, pied: { maxLevel: 1, requires: [{ node: "allure", level: 3 }] } } },
			},
		},
		items: { gun: { slot: "arme", units: ["parent"], bound: true, attack: 7 } },
	};
	const child = {
		extends: "parent",
		hp: 40,
		combat: { reach: "melee" },
		hero: { skills: ["autre"], tree: { distance: null, deplacement: { nodes: { pied: null, neuf: { maxLevel: 2 } } } } },
		items: { "gun-2": { slot: "arme", units: ["child"], attack: 9 } },
		startTools: ["gun-2"],
	};

	it("l'enfant n'écrit que ce qui change : le reste vient du parent, sans le modifier", () => {
		const { units } = mergeHeroes({}, {}, { parent, child });
		const c = units.child as Record<string, any>;
		expect(c.hp).toBe(40);
		expect(c.combat).toEqual({ row: "back", reach: "melee" });
		expect(c.groupable).toBe(true);
		expect(c.extends).toBe("parent");
		expect(c.hero.stamina).toBe(100);
		expect(c.hero.skills).toEqual(["autre"]);
		expect(c.hero.tree.distance).toBeUndefined();
		expect(Object.keys(c.hero.tree.deplacement.nodes)).toEqual(["allure", "neuf"]);
		expect(c.items).toBeUndefined();
		expect((units.parent as Record<string, any>).hero.tree.distance.nodes.lunette.maxLevel).toBe(3);
	});

	it("les objets : hérités sans copie, ajoutés par l'enfant, l'id de l'enfant rejoint `units` de ceux qu'il hérite", () => {
		const { tools } = mergeHeroes({}, {}, { parent, child, twin: { extends: "parent" } });
		expect(Object.keys(tools).sort()).toEqual(["gun", "gun-2"]);
		expect((tools.gun as Record<string, any>).units).toEqual(["parent", "child", "twin"]);
		expect((tools["gun-2"] as Record<string, any>).units).toEqual(["child"]);
	});

	it("on peut hériter d'une unité de units.json, et ne pas toucher aux tables d'origine", () => {
		const base = { ouvrier: { hp: 20 } };
		const { units } = mergeHeroes(base, {}, { forte: { extends: "ouvrier", hp: 25 } });
		expect((units.forte as Record<string, any>).hp).toBe(25);
		expect(base).toEqual({ ouvrier: { hp: 20 } });
	});

	it("chaque faute est signalée avec le fichier", () => {
		const fails = (files: Record<string, unknown>, re: RegExp) => expect(() => mergeHeroes({}, {}, files)).toThrow(re);
		fails({ a: { extends: "b" }, b: { extends: "a" } }, /héritage en boucle/);
		fails({ a: { extends: "a" } }, /héritage en boucle/);
		fails({ a: { extends: "zzz" } }, /heroes\/a\.json : extends « zzz » n'existe pas/);
		fails({ a: { extends: 5 } }, /extends doit être/);
		fails({ p: parent, a: { extends: "p", items: { gun: { attack: 1 } } } }, /l'objet « gun » est hérité de « p »/);
		expect(() => mergeHeroes({ garreth: {} }, {}, { garreth: {} })).toThrow(/existe déjà/);
	});

	it('un objet hérité se retire avec null (l\'enfant n\'y a plus accès)', () => {
		const { tools } = mergeHeroes({}, {}, { parent, child: { extends: "parent", items: { gun: null } } });
		expect((tools.gun as Record<string, any>).units).toEqual(["parent"]);
	});
});

describe("héros dérivé : de bout en bout", () => {
	it("passe la validation, hérite des textes de l'arbre, peut se servir de l'arme de son parent, et naît sur la carte", () => {
		withUnitTexts({ "garreth-robot": { label: "Garreth robotisé" } }, () => {
			const { units, tools } = mergeHeroes(rawData.units as object, rawData.tools as object, {
				"garreth-robot": {
					extends: "garreth",
					hp: 45,
					hero: { tree: { deplacement: { nodes: { "pied-sur": null, "allure-soutenue": { maxLevel: 5 } } } } },
				},
			});
			const data = withHeroData(loadGameData({ ...structuredClone(rawData), units, tools } as typeof rawData), rawHeroData);

			const robot = data.units["garreth-robot"];
			expect(robot.label).toBe("Garreth robotisé");
			expect(robot.hp).toBe(45);
			expect(robot.hero!.stamina).toBe(100);
			const deplacement = robot.hero!.tree.deplacement;
			expect(deplacement.label).toBe("Déplacement"); // texte hérité du parent
			expect(deplacement.nodes["allure-soutenue"].label).toBe("Allure soutenue");
			expect(deplacement.nodes["allure-soutenue"].maxLevel).toBe(5);
			expect(deplacement.nodes["pied-sur"]).toBeUndefined();
			expect(data.units.garreth.hero!.tree.deplacement.nodes["pied-sur"]).toBeDefined(); // le parent n'a pas bougé
			expect(data.tools["fusil-long-canon"].units).toEqual(["garreth", "garreth-robot"]);

			const world = createWorld({ ...data.scenarios.base, units: { "garreth-robot": 1 } }, data);
			expect(world.units[0].name).toBe("Garreth robotisé");
			expect(world.units[0].hero).toMatchObject({ level: 1, xp: 0 });
			expect(world.units[0].tools).toContain("fusil-long-canon");
		});
	});
});

describe("textes d'un héros dérivé", () => {
	it("les champs sont hérités un par un, sauf les formes du nom : celles-ci viennent toutes du même héritier", () => {
		withUnitTexts(
			{ "x-parent": { label: "Ouvrier", label_female: "Ouvrière", help: "Aide du parent", lore: "Histoire du parent" }, "x-fils": { label: "Manoeuvre", lore: "Sa propre histoire" } },
			() => {
				const units: Record<string, any> = { "x-parent": {}, "x-fils": { extends: "x-parent" } };
				localizeUnits(units);
				expect(units["x-fils"].label).toBe("Manoeuvre");
				expect(units["x-fils"].labelFemale).toBeUndefined(); // pas « Ouvrière » : le fils a son propre nom
				expect(units["x-fils"].help).toBe("Aide du parent");
				expect(units["x-fils"].lore).toBe("Sa propre histoire");
				expect(units["x-parent"].labelFemale).toBe("Ouvrière");
			},
		);
	});
});
