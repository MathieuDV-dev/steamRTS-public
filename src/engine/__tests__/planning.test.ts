// Pause active : les ordres donnés pendant la pause sont notés, relisibles et annulables (systems/planning.ts).
import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { selectedUnit } from "../commands/orders";
import { Game } from "../game";

/** Une base calme (ni évènement ni objectif atteignable) avec de quoi payer. */
const newGame = () => {
	const data = classicData();
	const base = data.scenarios.base as unknown as { objectives: unknown; events: unknown[] };
	base.objectives = [{ type: "survive", duration: 99999 }];
	base.events = [];
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	g.select(1); // Ouvrier 1, au campement
	// de quoi payer une caserne, SANS dépasser la capacité du campement (100) : un stock plein refuse la récolte
	g.state.stock.gold = 50;
	g.state.stock.wood = 50;
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
/** Tout ce que la joueuse entend. */
const heard = (g: Game) => {
	const lines: string[] = [];
	g.onEvent((e) => {
		if (e.type === "speak") lines.push(e.text);
	});
	return lines;
};
/**
 * L'état du jeu, sans le journal (qui grossit à chaque phrase dite) et sans la file de recrutement quand elle est vide :
 * elle n'apparaît dans l'état qu'une fois touchée (une annulation la crée), et « absente » ou « vide » sont le même état.
 */
const snap = (g: Game) => JSON.stringify({ ...g.state, log: [] }, (key, value) => (key === "recruits" && Array.isArray(value) && value.length === 0 ? undefined : value));

describe("pause active", () => {
	it("en pause l'ordre est noté mais l'unité ne bouge pas ; à la reprise elle part", () => {
		const g = newGame();
		const start = { ...selectedUnit(g)!.cell };
		const field = g.places().find((p) => p.id === "champ")!.cell;
		g.togglePause();
		g.goTo("champ");
		expect(g.planner.labels()).toHaveLength(1);
		run(g, 10);
		expect(selectedUnit(g)!.cell).toEqual(start);
		g.togglePause();
		run(g, 6);
		expect(selectedUnit(g)!.cell).toEqual(field);
	});

	const ORDERS: [string, (g: Game) => void][] = [
		["aller au champ", (g) => g.goTo("champ")],
		["récolter", (g) => g.harvest(g.world.resources.find((r) => r.amount > 0)!.id)],
		["construire", (g) => g.build("caserne")],
	];
	it.each(ORDERS)("annuler « %s » remet exactement l'état d'avant", (_name, give) => {
		const g = newGame();
		g.togglePause();
		const before = snap(g);
		give(g);
		expect(g.planner.labels()).toHaveLength(1); // l'ordre a bien été pris
		expect(snap(g)).not.toBe(before);
		g.undoOrder();
		expect(snap(g)).toBe(before); // si ça échoue ici : l'ordre modifie autre chose que l'unité et le stock
		expect(g.planner.labels()).toHaveLength(0);
	});

	it("plusieurs annulations remontent dans l’ordre inverse, stock compris", () => {
		const g = newGame();
		g.togglePause();
		const before = snap(g);
		g.build("caserne");
		g.stop(); // arrête la construction : coût remboursé
		expect(g.planner.labels()).toHaveLength(2);
		g.undoOrder(); // annule « arrêter » : la construction est de nouveau en cours
		expect(selectedUnit(g)!.task?.type).toBe("build");
		g.undoOrder();
		expect(snap(g)).toBe(before);
	});

	it("un ordre refusé n'est pas noté", () => {
		const g = newGame();
		g.state.stock.gold = 0;
		g.state.stock.wood = 0;
		g.togglePause();
		g.build("caserne"); // pas de quoi payer
		g.goTo("campement"); // déjà là
		expect(g.planner.labels()).toHaveLength(0);
	});

	it("hors pause, rien n'est noté ni annulable", () => {
		const g = newGame();
		g.goTo("champ");
		expect(g.planner.labels()).toHaveLength(0);
		const before = snap(g);
		g.undoOrder();
		expect(snap(g)).toBe(before);
	});

	it("chaque ordre est confirmé, et la reprise vide le carnet", () => {
		const g = newGame();
		const said = heard(g);
		g.togglePause();
		g.goTo("champ");
		g.togglePause();
		expect(said).toContain("Noté. 1 ordre en attente.");
		expect(said).toContain("Reprise, 1 ordre lancé.");
		g.togglePause();
		expect(g.planner.labels()).toHaveLength(0);
	});
});
