// Bilan de fin de combat (systems/battleRecap.ts) : pur, sans lancer le jeu.
import { describe, expect, it } from "vitest";
import type { CombatState, Fighter } from "../combat";
import { battleRecap } from "../systems/battleRecap";

const fighter = (name: string, hp: number, maxHp: number): Fighter => ({ name, hp, maxHp, attack: 5, defending: false, row: "front", reach: "melee" });
const combat = (allies: Fighter[], foes: Fighter[], turn = 3): CombatState => ({ turn, allies, foes, actor: 0, choosingTarget: false, messages: [], history: [], sounds: [] });

describe("bilan de combat", () => {
	it("victoire : les points de vie restants de chaque unité, et les ennemis vaincus", () => {
		const recap = battleRecap(combat([fighter("Fusillier 1", 12, 25), fighter("Fantassin 1", 0, 40)], [fighter("Loup 1", 0, 18)]), "victory");
		expect(recap).toEqual(["Bilan : 3 tours.", "Fusillier 1, 12 points de vie sur 25.", "Fantassin 1, à terre.", "Tous les ennemis sont vaincus."]);
	});

	it("déroute : les ennemis qui tiennent encore sont détaillés", () => {
		const recap = battleRecap(combat([fighter("Fusillier 1", 0, 25)], [fighter("Loup 1", 9, 18), fighter("Loup 2", 0, 18)], 1), "defeat");
		expect(recap).toEqual(["Bilan : 1 tour.", "Fusillier 1, à terre.", "1 ennemi tient encore.", "Loup 1, 9 points de vie sur 18."]);
	});
});
