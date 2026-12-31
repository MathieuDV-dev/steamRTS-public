import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { createCheats } from "../cheats";
import { Game } from "../game";

const setup = (data = classicData()) => {
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	return { g, c: createCheats(g) };
};
const prompt = (g: Game) => g.getView().prompt;

describe("cheats : ressources", () => {
	it("addgold et addwood : 100 par défaut, un nombre ou un texte numérique", () => {
		const { g, c } = setup();
		c.addgold();
		c.addwood("7");
		c.addgold(50);
		expect(g.state.stock.gold).toBe(150);
		expect(g.state.stock.wood).toBe(7);
		expect(g.state.log.at(-1)).toContain("Triche");
	});
	it("refuse une quantité invalide, et ne descend jamais sous zéro", () => {
		const { g, c } = setup();
		expect(c.addgold("abc")).toContain("invalide");
		expect(g.state.stock.gold).toBe(0);
		c.addgold(-500);
		expect(g.state.stock.gold).toBe(0);
	});
});

describe("cheats : évènements", () => {
	it('event("help") liste les ids sans rien déclencher', () => {
		const { g, c } = setup();
		expect(c.event("help")).toContain("attaque-loups (Attaque de loups !)");
		expect(prompt(g)).toBeNull();
	});
	it("event() déclenche l'attaque des loups tout de suite, et event('id') un évènement précis", () => {
		const { g, c } = setup();
		c.event();
		expect(prompt(g)?.title).toBe("Attaque de loups !");
		expect(g.world.time).toBe(0); // immédiat, sans attendre les 30 s
	});
	it("un id inconnu est refusé avec la liste des ids ; pas de cheat pendant un dialogue", () => {
		const { g, c } = setup();
		expect(c.event("xyz")).toContain("inconnu");
		expect(c.event("xyz")).toContain("attaque-loups");
		c.event();
		expect(c.event()).toContain("dialogue est ouvert");
		expect(c.win()).toContain("dialogue est ouvert");
		expect(prompt(g)?.title).toBe("Attaque de loups !");
	});
});

describe("cheats : win", () => {
	it("déclenche la victoire du scénario en cours puis passe au suivant", () => {
		const { g, c } = setup();
		c.win();
		expect(prompt(g)?.title).toBe("Objectif accompli !");
		g.answerPrompt(0);
		expect(g.getView().scenarioName).toBe("Scénario 1 : Survie");
		c.win(); // survie : victoire -> retour à la base avec la récompense
		expect(prompt(g)?.title).toBe("Scénario terminé !");
		g.answerPrompt(0);
		expect(g.getView().scenarioName).toBe("La Base");
		expect(g.state.incomes).toHaveLength(1);
	});
	it("refuse si l'objectif est déjà accompli", () => {
		const { g, c } = setup();
		c.win();
		g.answerPrompt(0);
		c.win();
		g.answerPrompt(0);
		if (prompt(g)) g.answerPrompt(0); // le dialogue de la nouvelle phase
		expect(g.getView().scenarioName).toBe("La Base");
		expect(c.win()).toContain("déjà accompli");
	});
});

describe("panneaux d'information pendant un combat", () => {
	it("journal, ennemis et troupes sont disponibles dans chaque dialogue du combat", () => {
		const { g, c } = setup();
		c.event();
		expect(g.promptInfo("j")).toBeNull(); // pas encore en combat : le dialogue des loups n'en a pas
		g.answerPrompt(0); // combattre
		const keys = prompt(g)!.infos.map((i) => i.key);
		expect(keys).toEqual(["j", "e", "a"]);
		expect(g.promptInfo("e")!.lines).toEqual([
			"Loup 1, 18 points de vie sur 18, première ligne, corps à corps",
			"Loup 2, 18 points de vie sur 18, première ligne, corps à corps",
		]);
		// seul le groupe se bat (le fantassin et le fusillier) : les ouvriers restent au campement
		expect(g.promptInfo("a")!.lines).toEqual([
			"Fantassin 1, 40 points de vie sur 40, première ligne, corps à corps",
			"Fusillier 1, 25 points de vie sur 25, arrière, à distance",
		]);
		g.answerPrompt(1); // le fantassin se défend
		g.answerPrompt(1); // le fusillier aussi : tour des ennemis joué
		const journal = g.promptInfo("j")!.lines;
		expect(journal[0]).toBe("Tour 2."); // le plus récent d'abord
		expect(journal.some((l) => l.includes("se met en garde"))).toBe(true);
		expect(journal.some((l) => /^Loup \d attaque .*\. \d+ dégâts/.test(l))).toBe(true);
	});
});

describe("documentation F1 pilotée par help.json", () => {
	it("un texte modifié dans les données apparaît dans l'aide, avec ses variables", () => {
		const data = classicData();
		data.help.unit.sections[0].lines.push({ when: "idle+atTown", text: "TEST {unit} au campement en {cell}." });
		const { g } = setup(data);
		g.select(1);
		const texts = g.help().sections.flatMap((s) => s.lines);
		expect(texts).toContain("TEST Ouvrier 1 au campement en C3.");
		g.goTo("mine-or");
		expect(g.help().sections.flatMap((s) => s.lines)).not.toContain("TEST Ouvrier 1 au campement en C3."); // condition fausse
	});
	it("l'écran de départ vient de help.json", () => {
		expect(GAME_DATA.help.intro).toContain("F1 : aide");
		const g = new Game(GAME_DATA, { store: new MemoryStore() });
		expect(g.getView().prompt?.text).toBe(GAME_DATA.help.intro);
	});
});
