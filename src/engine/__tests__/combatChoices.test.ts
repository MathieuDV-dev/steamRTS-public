import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { answerCombat, combatPrompt, createCombat } from "../combat";
import { createWorld } from "../state";

const units = () => createWorld(GAME_DATA.scenarios.base, GAME_DATA).units;
const s = GAME_DATA.game.combat;

describe("choix du tour de combat", () => {
	it("le menu du tour propose Attaquer, Défendre et Fuir", () => {
		const c = createCombat(units(), GAME_DATA, "loup", 2);
		expect(combatPrompt(c, s).options).toEqual(["Attaquer", "Défendre", "Fuir"]);
	});

	it("Fuir met fin au combat, sans perte", () => {
		const c = createCombat(units(), GAME_DATA, "loup", 2);
		combatPrompt(c, s);
		expect(answerCombat(c, 2, s, () => 0.5)).toBe("fled");
		expect(c.history.at(-1)).toContain("fuite");
		expect(c.allies.every((f) => f.hp === f.maxHp)).toBe(true);
	});

	it("le choix de la cible se termine par Retour, qui revient au menu sans rien faire", () => {
		const c = createCombat(units(), GAME_DATA, "loup", 2);
		answerCombat(c, 0, s, () => 0.5);
		const targets = combatPrompt(c, s).options;
		expect(targets).toHaveLength(3); // Loup 1, Loup 2, Retour
		expect(targets.at(-1)).toBe("Retour");
		const actor = c.actor;
		const historyBefore = c.history.length;
		expect(answerCombat(c, 2, s, () => 0.5)).toBeNull();
		expect(c.choosingTarget).toBe(false);
		expect(c.actor).toBe(actor);
		expect(c.history).toHaveLength(historyBefore);
		expect(c.foes.every((f) => f.hp === f.maxHp)).toBe(true);
		expect(combatPrompt(c, s).options).toEqual(["Attaquer", "Défendre", "Fuir"]);
	});
});
