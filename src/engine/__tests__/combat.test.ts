import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { answerCombat, combatPrompt, createCombat, listFighters, targetsFor, type Fighter } from "../combat";
import { createWorld } from "../state";

/** Le départ de test (voir src/test/fixtures.ts). */
const DATA = classicData();

const units = () => createWorld(DATA.scenarios.base, DATA).units;
const s = DATA.game.combat;

describe("combat", () => {
	it("se termine par une victoire avec un tirage neutre", () => {
		const c = createCombat(units(), DATA, "loup", 2);
		let outcome = null;
		for (let i = 0; i < 50 && !outcome; i++) {
			combatPrompt(c, s);
			outcome = answerCombat(c, 0, s, () => 0.5);
		}
		expect(outcome).toBe("victory");
	});

	it("propose le choix de la cible quand il y a plusieurs loups", () => {
		const c = createCombat(units(), DATA, "loup", 2);
		answerCombat(c, 0, s, () => 0.5);
		expect(c.choosingTarget).toBe(true);
		expect(combatPrompt(c, s).options).toHaveLength(3); // Loup 1, Loup 2 et Retour
	});
});

describe("combat sur deux lignes", () => {
	const fighter = (name: string, row: "front" | "back", reach: "melee" | "ranged" | "flying"): Fighter => ({
		name,
		hp: 10,
		maxHp: 10,
		attack: 5,
		defending: false,
		row,
		reach,
	});

	it("chaque unité se place dans sa ligne : le fusillier à l'arrière, les autres devant", () => {
		const c = createCombat(units(), DATA, "loup", 2);
		const row = (n: string) => c.allies.find((f) => f.name.startsWith(n))!.row;
		expect(row("Fusillier")).toBe("back");
		expect(row("Fantassin")).toBe("front");
		expect(row("Ouvrier")).toBe("front");
		expect(c.allies[c.allies.length - 1].name).toBe("Fusillier 1"); // la première ligne joue d'abord
	});

	it("un corps à corps ne vise que la première ligne tant qu'elle existe ; distance et volant visent partout", () => {
		const front = fighter("Loup", "front", "melee");
		const back = fighter("Archer", "back", "ranged");
		expect(targetsFor(fighter("F", "front", "melee"), [front, back])).toEqual([front]);
		expect(targetsFor(fighter("T", "back", "ranged"), [front, back])).toEqual([front, back]);
		expect(targetsFor(fighter("V", "front", "flying"), [front, back])).toEqual([front, back]);
		// première ligne tombée (donc absente de la liste des vivants) : l'arrière devient atteignable
		expect(targetsFor(fighter("F", "front", "melee"), [back])).toEqual([back]);
	});

	it("les loups (corps à corps) ne touchent pas le fusillier tant que la première ligne tient", () => {
		const c = createCombat(units(), DATA, "loup", 2);
		const fusillier = c.allies.find((f) => f.name.startsWith("Fusillier"))!;
		// Tout le monde se défend pendant 3 tours, avec toutes sortes de tirages
		for (const r of [0, 0.3, 0.6, 0.99, 0.5, 0.1]) {
			for (let i = 0; i < c.allies.length; i++) {
				if (c.choosingTarget) break;
				combatPrompt(c, s);
				answerCombat(c, 1, s, () => r);
			}
		}
		expect(fusillier.hp).toBe(fusillier.maxHp);
	});

	it("le fusillier peut viser un ennemi à l'arrière ; le fantassin non", () => {
		const c = createCombat(units(), DATA, "loup", 2);
		c.foes[1].row = "back"; // un loup passe à l'arrière (cas d'un futur ennemi protégé)
		c.actor = 0; // le fantassin
		answerCombat(c, 0, s, () => 0.5);
		expect(c.choosingTarget).toBe(false); // un seul loup à sa portée : il attaque directement
		expect(c.foes[0].hp).toBeLessThan(c.foes[0].maxHp);
		expect(c.foes[1].hp).toBe(c.foes[1].maxHp);
	});

	it("la capacité des lignes est réglable : back = 0 renvoie tout le monde devant", () => {
		const data = structuredClone(DATA);
		data.game.combat.rows = { front: 4, back: 0 };
		const c = createCombat(createWorld(data.scenarios.base, data).units, data, "loup", 1);
		expect(c.allies.every((f) => f.row === "front")).toBe(true);
	});
});

describe("journal de combat et listes de combattants", () => {
	it("le journal garde chaque action avec ses conséquences : dégâts et points de vie restants", () => {
		const c = createCombat(units(), DATA, "loup", 2);
		combatPrompt(c, s);
		answerCombat(c, 0, s, () => 0.5); // le fantassin attaque : plusieurs cibles, on choisit
		combatPrompt(c, s);
		answerCombat(c, 0, s, () => 0.5); // cible 1
		expect(c.history[0]).toBe("Le combat commence !");
		expect(c.history).toContain("Tour 1.");
		const hit = c.history.find((l) => l.startsWith("Fantassin 1 attaque Loup 1"))!;
		expect(hit).toBe("Fantassin 1 attaque Loup 1. 9 dégâts. Loup 1, 9 points de vie sur 18.");
	});

	it("l'historique garde tout, même quand les messages du dialogue sont vidés", () => {
		const c = createCombat(units(), DATA, "loup", 1);
		combatPrompt(c, s); // vide c.messages
		answerCombat(c, 1, s, () => 0.5);
		expect(c.messages.length).toBeGreaterThan(0);
		combatPrompt(c, s);
		expect(c.messages).toEqual([]);
		expect(c.history.join(" ")).toContain("se met en garde");
	});

	it("listFighters : une ligne par combattant, avec ligne et portée ; les vaincus à la fin", () => {
		const c = createCombat(units(), DATA, "loup", 2);
		expect(listFighters(c, "allies", s)).toEqual([
			"Fantassin 1, 40 points de vie sur 40, première ligne, corps à corps",
			"Ouvrier 1, 20 points de vie sur 20, première ligne, corps à corps",
			"Ouvrier 2, 20 points de vie sur 20, première ligne, corps à corps",
			"Fusillier 1, 25 points de vie sur 25, arrière, à distance",
		]);
		c.foes[0].hp = 0;
		const foes = listFighters(c, "foes", s);
		expect(foes).toEqual(["Loup 2, 18 points de vie sur 18, première ligne, corps à corps", "Loup 1, vaincu"]);
	});

	it('les ennemis en trop sont signalés "en réserve"', () => {
		const data = structuredClone(DATA);
		data.game.combat.rows = { front: 1, back: 1 };
		const c = createCombat(units(), data, "loup", 3);
		const lines = listFighters(c, "foes", data.game.combat);
		expect(lines.filter((l) => l.endsWith("en réserve"))).toHaveLength(2);
	});
});
