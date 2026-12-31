import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { MemoryStore } from "../../save/storage";
import { Game } from "../game";

/** Une partie prête à jouer (on répond aux éventuels écrans de départ). */
function started(): Game {
	const g = new Game(GAME_DATA, { store: new MemoryStore(), rng: () => 0.5 });
	for (let i = 0; i < 5 && g.promptOpen; i++) g.answerPrompt(0);
	return g;
}

describe("modifications non sauvegardées (avertissement du navigateur)", () => {
	it("rien à perdre au départ, puis la partie qui avance est « non sauvegardée »", () => {
		const g = started();
		expect(g.unsavedChanges).toBe(false);
		g.tick(1);
		expect(g.unsavedChanges).toBe(true);
	});

	it("une sauvegarde manuelle remet le compteur à zéro", () => {
		const g = started();
		g.tick(1);
		g.saveAs("essai");
		expect(g.unsavedChanges).toBe(false);
	});

	it("en pause, le temps ne compte pas, mais un ordre donné si", () => {
		const g = started();
		g.saveAs("essai");
		g.togglePause();
		g.tick(5);
		expect(g.unsavedChanges).toBe(false);
		g.select(1);
		g.stop(); // un ordre (refusé ou non : il passe par order())
		expect(g.unsavedChanges).toBe(true);
	});
});
