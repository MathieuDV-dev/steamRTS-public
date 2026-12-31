import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { exportState, importState } from "../../save/serialize";
import { createCombat } from "../combat";
import { Game } from "../game";
import { applyCombatHealth } from "../systems/health";
import { isKind } from "../systems/kinds";
import { matches } from "../systems/signals";
import { lineageOf } from "../systems/kinds";
import { applyReward } from "../systems/rewards";
import { MemoryStore } from "../../save/storage";

const newGame = () => {
	const data = classicData();
	data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
	data.scenarios.base.events = [];
	data.scenarios.base.units = { ouvrier: 1, fantassin: 1, garreth: 1 };
	data.units["garreth-robot"] = { ...structuredClone(data.units.garreth), extends: "garreth", label: "Garreth robotisé" };
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	return g;
};
const unit = (g: Game, kind: string) => g.world.units.find((u) => u.kind === kind)!;
const fight = (g: Game) => createCombat(g.world.units, g.data, "loup", 1);

describe("points de vie après un combat", () => {
	it("les blessures restent au combat suivant et dans la sauvegarde", () => {
		const g = newGame();
		const c = fight(g);
		c.allies.find((f) => f.unitId === unit(g, "fantassin").id)!.hp = 12;
		applyCombatHealth(g, c);
		expect(fight(g).allies.find((f) => f.unitId === unit(g, "fantassin").id)).toMatchObject({ hp: 12, maxHp: 40 });
		const back = importState(JSON.parse(JSON.stringify(exportState(g.state))), g.data);
		expect(back.worlds.base.units.find((u) => u.kind === "fantassin")!.wounds).toBe(28);
	});

	it("à 0 : une unité ordinaire meurt, un héros se relève à 1", () => {
		const g = newGame();
		const c = fight(g);
		for (const f of c.allies) f.hp = 0;
		const lines = applyCombatHealth(g, c);
		expect(g.world.units.map((u) => u.kind)).toEqual(["garreth"]);
		expect(lines).toContain("Garreth se relève avec 1 point de vie.");
		expect(fight(g).allies[0].hp).toBe(1);
	});

	it("permadeath: false : personne ne meurt", () => {
		const g = newGame();
		g.data.game.combat.permadeath = false;
		const c = fight(g);
		for (const f of c.allies) f.hp = 0;
		applyCombatHealth(g, c);
		expect(g.world.units).toHaveLength(3);
	});
});

describe("Garreth transformé", () => {
	it("garde sa progression et reste « garreth » pour les données", () => {
		const g = newGame();
		const u = unit(g, "garreth");
		u.hero = { level: 3, xp: 7, points: 1, ranks: { "lunette-precision": 2 }, assignment: null };
		u.wounds = 5;
		applyReward(g, { type: "transformUnit", from: "garreth", to: "garreth-robot" }, g.world.def);
		expect(u).toMatchObject({ kind: "garreth-robot", name: "Garreth robotisé", wounds: 5 });
		expect(u.hero).toMatchObject({ level: 3, xp: 7, points: 1, ranks: { "lunette-precision": 2 } });
		expect(u.tools).toContain("fusil-long-canon");
		expect(isKind(g.data, u.kind, "garreth")).toBe(true);
		expect(isKind(g.data, "garreth", "garreth-robot")).toBe(false);
		expect(matches({ kind: "garreth" }, { kind: u.kind }, (k) => lineageOf(g.data, k))).toBe(true);
	});
});
