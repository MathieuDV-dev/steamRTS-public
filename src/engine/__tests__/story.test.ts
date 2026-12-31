import { describe, expect, it, vi } from "vitest";
import { exportState, importState } from "../../save/serialize";
import { MemoryStore } from "../../save/storage";
import { classicData } from "../../test/fixtures";
import type { GameContext } from "../context";
import { Game } from "../game";
import { holds } from "../systems/conditions";
import { triggerEventById } from "../systems/events";
import type { ScenarioEvent } from "../systems/signals";
import { globalStatOf } from "../systems/stats";
import { addScore, choiceOf, scoreOf, setChoice } from "../systems/story";
import { workStats } from "../systems/tools";
import type { Condition, EventDef, StoryState } from "../types";

/** Une base calme avec les évènements voulus ; `defs` ajoute des définitions à events.json. */
const newGame = (events: ScenarioEvent[] = [], defs: Record<string, EventDef> = {}) => {
	const data = classicData();
	data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
	data.scenarios.base.events = events;
	Object.assign(data.events, defs);
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const heard = (g: Game) => {
	const lines: string[] = [];
	g.onEvent((e) => {
		if (e.type === "speak") lines.push(e.text);
	});
	return lines;
};
const ctxOf = (story: StoryState | undefined, phase?: number) => ({ state: { story }, world: { phase } }) as unknown as GameContext;

const DIALOG: EventDef = {
	type: "dialog",
	title: "T",
	text: "x",
	options: [{ label: "A", id: "a" }, { label: "B", id: "b", if: { choice: "heures-sup", is: "oui" } }],
};
const HINT_A: EventDef = { type: "hint", text: "A" };
const HINT_B: EventDef = { type: "hint", text: "B" };

describe("conditions", () => {
	it("choice, score, phase et leurs combinaisons", () => {
		const ctx = ctxOf({ choices: { garreth: "robot" }, scores: { demon: 3 } }, 2);
		const yes: Condition[] = [
			{ choice: "garreth" },
			{ choice: "garreth", is: "robot" },
			{ choice: "garreth", is: ["daemon", "robot"] },
			{ score: "demon", gte: 3 },
			{ score: "demon", lte: 3 },
			{ phase: 2 },
			{ not: { choice: "garreth", is: "daemon" } },
			{ all: [{ phase: 1 }, { score: "demon", gte: 1 }] },
			{ any: [{ phase: 9 }, { score: "demon", gte: 1 }] },
			{ all: [] },
		];
		const no: Condition[] = [
			{ choice: "percebrume-demasque" },
			{ choice: "garreth", is: "daemon" },
			{ score: "demon", gte: 4 },
			{ phase: 3 },
			{ all: [{ phase: 1 }, { phase: 3 }] },
			{ any: [] },
		];
		yes.forEach((c) => expect(holds(ctx, c), JSON.stringify(c)).toBe(true));
		no.forEach((c) => expect(holds(ctx, c), JSON.stringify(c)).toBe(false));
		expect(holds(ctx, undefined)).toBe(true);
	});

	it("sans mémoire (ancienne sauvegarde) : valeurs par défaut, rien ne plante", () => {
		const ctx = ctxOf(undefined);
		expect(holds(ctx, { choice: "garreth" })).toBe(false);
		expect(holds(ctx, { choice: "heures-sup", is: "non" })).toBe(true); // la loi a une option par défaut
		expect(holds(ctx, { score: "demon", lte: 0 })).toBe(true);
	});
});

describe("choix et jauges", () => {
	it("un choix verrouillé ne se réécrit pas (sauf cheat), un choix inconnu est refusé", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const g = newGame();
		expect(setChoice(g, "garreth", "robot")).toBe(true);
		expect(setChoice(g, "garreth", "daemon")).toBe(false);
		expect(choiceOf(g.state, "garreth")).toBe("robot");
		expect(setChoice(g, "garreth", "daemon", true)).toBe(true);
		expect(setChoice(g, "inconnu", "x")).toBe(false);
		warn.mockRestore();
	});

	it("une loi (non verrouillée) se change à volonté", () => {
		const g = newGame();
		expect(choiceOf(g.state, "heures-sup")).toBe("non");
		setChoice(g, "heures-sup", "oui");
		setChoice(g, "heures-sup", "non");
		expect(choiceOf(g.state, "heures-sup")).toBe("non");
	});

	it("une jauge reste dans ses bornes", () => {
		const g = newGame();
		expect(addScore(g, "demon", 2)).toBe(2);
		expect(addScore(g, "demon", -5)).toBe(0); // min 0
		expect(scoreOf(g.state, "demon")).toBe(0);
	});

	it("les choix et les jauges sont sauvegardés", () => {
		const g = newGame();
		setChoice(g, "garreth", "daemon");
		addScore(g, "demon", 2);
		const back = importState(JSON.parse(JSON.stringify(exportState(g.state))), g.data);
		expect(choiceOf(back, "garreth")).toBe("daemon");
		expect(scoreOf(back, "demon")).toBe(2);
	});
});

describe("une loi est un simple modificateur", () => {
	it("heures supplémentaires : les ouvriers travaillent plus vite, l'attractivité baisse, et tout revient en changeant de loi", () => {
		const g = newGame();
		const worker = g.world.units.find((u) => u.kind === "ouvrier")!;
		const soldier = g.world.units.find((u) => u.kind === "fantassin")!;
		expect(workStats(g, worker).speed).toBe(1);
		setChoice(g, "heures-sup", "oui");
		expect(workStats(g, worker).speed).toBeCloseTo(1.25);
		expect(workStats(g, soldier).speed).toBe(1); // units: ["ouvrier"]
		expect(globalStatOf(g, "attractiveness", 10)).toBeCloseTo(9.5);
		setChoice(g, "heures-sup", "non");
		expect(workStats(g, worker).speed).toBe(1);
		expect(globalStatOf(g, "attractiveness", 10)).toBe(10);
	});

	it("les effets de plusieurs lois s'additionnent", () => {
		const g = newGame();
		setChoice(g, "heures-sup", "oui");
		setChoice(g, "levee-en-masse", "oui");
		expect(globalStatOf(g, "attractiveness", 0)).toBeCloseTo(-1.5);
		expect(globalStatOf(g, "recruitSpeed", 1)).toBe(2);
	});
});

describe("dialogues : options conditionnelles et option choisie", () => {
	it("une option n'est proposée que si sa condition est vraie", () => {
		const g = newGame([], { "t-d": DIALOG });
		triggerEventById(g, "t-d");
		expect(g.getView().prompt?.options).toEqual(["A"]);
		g.answerPrompt(0);
		setChoice(g, "heures-sup", "oui");
		triggerEventById(g, "t-d");
		expect(g.getView().prompt?.options).toEqual(["A", "B"]);
	});

	it("si toutes les options sont filtrées, un bouton Continuer reste", () => {
		const only: EventDef = { type: "dialog", title: "T", text: "x", options: [{ label: "B", if: { choice: "garreth", is: "robot" } }] };
		const g = newGame([], { "t-d": only });
		triggerEventById(g, "t-d");
		expect(g.getView().prompt?.options).toEqual(["Continuer"]);
	});

	it("un choix de dialogue peut changer l'histoire, et event.done dit quelle option a été prise", () => {
		const fork: EventDef = {
			type: "dialog",
			title: "T",
			text: "x",
			options: [
				{ label: "Lier", id: "daemon", effects: [{ type: "setChoice", choice: "garreth", option: "daemon" }, { type: "addScore", score: "demon", amount: 2 }] },
				{ label: "Robotiser", id: "robot", effects: [{ type: "setChoice", choice: "garreth", option: "robot" }] },
			],
		};
		const g = newGame(
			[{ id: "r", event: "t-a", on: "event.done", match: { event: "t-d", option: "daemon" } }],
			{ "t-d": fork, "t-a": HINT_A },
		);
		const said = heard(g);
		triggerEventById(g, "t-d");
		g.answerPrompt(0);
		expect(choiceOf(g.state, "garreth")).toBe("daemon");
		expect(scoreOf(g.state, "demon")).toBe(2);
		expect(said).toContain("A");
	});

	it("choice.set réveille un évènement qui écoute ce choix précis", () => {
		const g = newGame([{ id: "g", event: "t-a", on: "choice.set", match: { choice: "garreth", option: "robot" } }], { "t-a": HINT_A });
		const said = heard(g);
		setChoice(g, "garreth", "daemon");
		expect(said).not.toContain("A");
		setChoice(g, "garreth", "robot", true);
		expect(said).toContain("A");
	});
});

describe("évènements de scénario conditionnels", () => {
	it("à l'heure : une condition fausse fait passer l'évènement sans bloquer le suivant", () => {
		const events: ScenarioEvent[] = [
			{ id: "a", event: "t-a", at: 1, if: { choice: "garreth", is: "robot" } },
			{ id: "b", event: "t-b", at: 1 },
		];
		const g = newGame(events, { "t-a": HINT_A, "t-b": HINT_B });
		const said = heard(g);
		run(g, 1.4);
		expect(said).toContain("B");
		expect(said).not.toContain("A");
		expect(g.world.fired).toContain("a");
	});

	it("à l'heure : une condition vraie le déclenche", () => {
		const g = newGame([{ id: "a", event: "t-a", at: 1, if: { choice: "garreth", is: "robot" } }], { "t-a": HINT_A });
		setChoice(g, "garreth", "robot");
		const said = heard(g);
		run(g, 1.4);
		expect(said).toContain("A");
	});

	it("sur signal : tant que la condition est fausse l'évènement attend, puis se déclenche", () => {
		const g = newGame([{ id: "s", event: "t-a", on: "discover", if: { choice: "garreth", is: "robot" } }], { "t-a": HINT_A });
		const said = heard(g);
		g.signal("discover", {});
		expect(said).not.toContain("A");
		expect(g.world.fired).not.toContain("s");
		setChoice(g, "garreth", "robot");
		g.signal("discover", {});
		expect(said).toContain("A");
	});
});
