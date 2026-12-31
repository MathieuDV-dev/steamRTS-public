import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { MemoryStore } from "../../save/storage";
import { classicData } from "../../test/fixtures";
import { answerCombat, combatPrompt, createCombat } from "../combat";
import { Game } from "../game";
import { buildMenu } from "../menus";
import { createWorld } from "../state";
import { describeEffects } from "../systems/effectText";
import { requirementProblem } from "../systems/effects";
import { forceWin } from "../systems/scenario";
import { choiceOf, setChoice } from "../systems/story";

/**
 * L'histoire de la base (voir src/data/docs/HISTOIRE-DE-BASE.md) :
 * base (phase 1) → tuto de combat → base (phase 2) → rebouteux → base (phase 3, dispensaire).
 */

const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const prompt = (g: Game) => g.getView().prompt;
const labels = (g: Game) => prompt(g)?.options ?? [];
/** Les catégories du menu Construire (Ressources, Militaire, Soins…). */
const categoriesOf = (g: Game) => buildMenu(g).items.map((i) => i.label);

/** Une partie de test, avec des unités sur la carte d'un scénario d'expédition (qui n'en a pas : on les envoie). */
const gameAt = (scenario: "tuto-combat" | "rebouteux", units = { ouvrier: 1, fantassin: 2 }) => {
	const data = classicData();
	(data.scenarios[scenario] as { units: Record<string, number> }).units = units;
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	g.state.worlds[scenario] = createWorld(data.scenarios[scenario], data);
	g.state.currentId = scenario;
	return g;
};
/** Sélectionne l'unité n (1 = la première de la liste). */
const select = (g: Game, n: number) => {
	g.deselect();
	for (let i = 0; i < n; i++) g.select(1);
};

describe("les données de l'histoire", () => {
	it("la base lance le tuto par expédition ; ses phases s'enchaînent vers le rebouteux puis le dispensaire", () => {
		const base = GAME_DATA.scenarios.base as unknown as { next: string; nextBy: string };
		expect(base.next).toBe("tuto-combat");
		expect(base.nextBy).toBe("expedition");
		expect(GAME_DATA.scenarios.base.objectives.map((o) => o.type === "build" && o.building)).toContain("guilde-explorateurs");
		expect(GAME_DATA.phases?.base[2].next).toBe("rebouteux");
		expect(GAME_DATA.phases?.base[3].objectives).toEqual([{ type: "build", building: "dispensaire" }]);
	});

	it("deux cartes de 2 x 2 ; l'ours fait 0 dégât et a 250 PV ; la victoire contre les bandits, par combat ou joker, mène aux traces", () => {
		expect([GAME_DATA.scenarios["tuto-combat"].width, GAME_DATA.scenarios["tuto-combat"].height]).toEqual([2, 2]);
		expect([GAME_DATA.scenarios.rebouteux.width, GAME_DATA.scenarios.rebouteux.height]).toEqual([2, 2]);
		expect(GAME_DATA.enemies["ours-malade"]).toMatchObject({ hp: 250, attack: 0 });
		const bandits = GAME_DATA.events["rebouteux-bandits"] as { joker: string; then: { victory: string; joker: string } };
		expect(bandits.joker).toBe("contrebandier");
		expect(bandits.then).toEqual({ victory: "rebouteux-traces", joker: "rebouteux-traces" });
	});

	it("le dispensaire soigne 1 PV par jour de jeu (8 secondes) et exige le choix `dispensaire`", () => {
		expect(GAME_DATA.buildings.dispensaire.effects).toEqual([{ type: "heal", amount: 1, everySeconds: 8 }]);
		expect(GAME_DATA.buildings.dispensaire.requires).toEqual({ if: { choice: "dispensaire" } });
	});
});

describe("un ennemi qui attaque à 0 fait 0 dégât (l'ours malade)", () => {
	it("le combat contre l'ours se gagne sans que personne ne perde un point de vie", () => {
		const data = classicData();
		const c = createCombat(createWorld(data.scenarios.base, data).units, data, "ours-malade", 1);
		const s = data.game.combat;
		let outcome = null;
		for (let i = 0; i < 200 && !outcome; i++) {
			combatPrompt(c, s);
			outcome = answerCombat(c, 0, s, () => 0.5);
		}
		expect(outcome).toBe("victory");
		expect(c.allies.every((a) => a.hp === a.maxHp)).toBe(true);
	});
});

describe("le dispensaire : proposé seulement après le rebouteux", () => {
	const classic = () => {
		const g = new Game(classicData(), { rng: () => 0.5, store: new MemoryStore() });
		g.answerPrompt(0);
		g.select(1);
		g.state.stock.gold = 100;
		g.state.stock.wood = 100;
		return g;
	};

	it("caché du menu Construire tant que le choix n'est pas fait", () => {
		const g = classic();
		expect(requirementProblem(g, "dispensaire")).toBe("Dispensaire : pas encore disponible.");
		expect(categoriesOf(g)).not.toContain("Soins");
	});

	it("proposé ensuite, dans « Soins », avec son coût et ce qu'il fait", () => {
		const g = classic();
		setChoice(g, "dispensaire", "oui");
		expect(requirementProblem(g, "dispensaire")).toBeNull();
		const care = buildMenu(g).items.find((i) => i.label === "Soins")!.submenu!();
		expect(care.items.map((i) => i.label)).toEqual(["Dispensaire, 40 or, 30 bois"]);
		expect(describeEffects(g, g.data.buildings.dispensaire)).toBe("Les unités du campement regagnent des points de vie : 1 toutes les 8 secondes.");
	});
});

describe("Survie - tuto de combat (2 x 2)", () => {
	it("l'expédition se présente, et « Passer le tutoriel » est proposé", () => {
		const g = gameAt("tuto-combat");
		run(g, 1.4);
		expect(prompt(g)?.title).toBe("Une expédition");
		expect(labels(g)).toEqual(["Continuer", "Passer le tutoriel"]);
	});

	it("marcher sur B1 réveille l'ours ; « Terminer le tuto » + 3 pierres : scénario terminé, retour à la base", () => {
		const g = gameAt("tuto-combat");
		run(g, 1.4);
		g.answerPrompt(0); // Continuer
		select(g, 2); // le fantassin
		g.moveDir(8); // A2 -> A1
		run(g, 3);
		g.moveDir(6); // A1 -> B1 : l'ours
		run(g, 3);
		expect(prompt(g)?.title).toBe("Un ours !");
		expect(labels(g)).toEqual(["Le combattre", "Terminer le tuto"]);
		g.answerPrompt(1); // Terminer le tuto
		expect(prompt(g)).toBeNull();
		run(g, 1); // l'ours est rencontré, mais il n'y a pas encore de pierre
		expect(prompt(g)).toBeNull();
		g.state.stock.stone = 3;
		run(g, 0.4);
		expect(prompt(g)?.title).toBe("Scénario terminé !");
		g.answerPrompt(0);
		expect(g.state.currentId).toBe("base");
	});

	it("« Le combattre » lance le combat contre le vieil ours malade, sans menu de joker", () => {
		const g = gameAt("tuto-combat");
		run(g, 1.4);
		g.answerPrompt(0);
		select(g, 2);
		g.moveDir(8);
		run(g, 3);
		g.moveDir(6);
		run(g, 3);
		g.answerPrompt(0); // Le combattre
		expect(JSON.stringify(prompt(g))).toContain("Vieil ours malade");
		expect(JSON.stringify(prompt(g))).not.toContain("Contrebandier");
	});

	it("« Passer le tutoriel » fait taire les conseils suivants, pas l'ours", () => {
		const g = gameAt("tuto-combat");
		run(g, 1.4);
		g.answerPrompt(1); // Passer le tutoriel
		g.state.log.length = 0;
		select(g, 1); // l'ouvrier
		g.harvest("pierre-tuto");
		run(g, 12);
		expect(g.state.log.some((l) => l.includes("L'ouvrier récolte, puis rapporte"))).toBe(false);
	});
});

describe("Le rebouteux (2 x 2)", () => {
	it("scénario complet : bandits (joker), traces au sud, le rebouteux ; la récompense débloque le dispensaire", () => {
		const g = gameAt("rebouteux");
		run(g, 1.4);
		expect(prompt(g)?.title).toBe("Des réfugiés");
		g.answerPrompt(0);

		run(g, 10); // 10 s : les bandits
		expect(prompt(g)?.title).toBe("Des bandits !");
		g.state.jokers.contrebandier = 1;
		const joker = labels(g).findIndex((l) => l.includes("Contrebandier"));
		expect(joker).toBeGreaterThanOrEqual(0);

		// Arriver en B2 AVANT d'avoir vaincu les bandits ne trouve personne.
		g.answerPrompt(labels(g).findIndex((l) => l.startsWith("Fuir")));
		select(g, 2);
		g.moveDir(2); // A1 -> A2
		run(g, 3);
		g.moveDir(6); // A2 -> B2
		run(g, 3);
		expect(prompt(g)).toBeNull();
		expect(choiceOf(g.state, "rebouteux-bandits")).toBeUndefined();

		// Les bandits reviennent (toutes les 60 s, tant qu'ils ne sont pas vaincus) : cette fois, le joker.
		run(g, 60);
		expect(prompt(g)?.title).toBe("Des bandits !");
		g.answerPrompt(labels(g).findIndex((l) => l.includes("Contrebandier")));
		expect(prompt(g)?.title).toBe("Des traces au sud"); // le joker enchaîne comme une victoire
		g.answerPrompt(0);
		expect(choiceOf(g.state, "rebouteux-bandits")).toBe("vaincus");

		// Une unité arrive en B2 : le rebouteux.
		g.moveDir(4); // B2 -> A2
		run(g, 3);
		g.moveDir(6); // A2 -> B2
		run(g, 3);
		expect(prompt(g)?.title).toBe("Le rebouteux");
		g.answerPrompt(0);
		run(g, 0.4);
		expect(prompt(g)?.title).toBe("Scénario terminé !");
		g.answerPrompt(0);

		expect(g.state.currentId).toBe("base");
		expect(choiceOf(g.state, "dispensaire")).toBe("oui");
		expect(requirementProblem(g, "dispensaire")).toBeNull();
	});
});

describe("l'enchaînement des phases de la base", () => {
	it("base → tuto → phase 2 → rebouteux → phase 3 : le dispensaire apparaît avec la phase 3", () => {
		const data = classicData();
		const base = data.scenarios.base as unknown as { next: string; nextBy?: string };
		base.next = "tuto-combat";
		delete base.nextBy; // ici : on enchaîne directement, sans passer par une expédition
		data.scenarios.base.objectives = [{ type: "stock", resource: "gold", amount: 1 }];
		const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
		g.answerPrompt(0);

		forceWin(g); // objectifs de la base
		expect(prompt(g)?.title).toBe("Objectif accompli !");
		g.answerPrompt(0);
		expect(g.state.currentId).toBe("tuto-combat");
		forceWin(g);
		g.answerPrompt(0);

		expect(g.state.currentId).toBe("base");
		expect(g.world.phase).toBe(2);
		expect(g.world.def.next).toBe("rebouteux");
		expect(g.getView().objective).toContain("caserne");
		expect(categoriesOf(g)).not.toContain("Soins");

		g.answerPrompt(0); // le dialogue « Retour à la base » de la phase 2
		forceWin(g); // objectifs de la phase 2
		g.answerPrompt(0);
		expect(g.state.currentId).toBe("rebouteux");
		forceWin(g);
		g.answerPrompt(0);

		expect(g.state.currentId).toBe("base");
		expect(g.world.phase).toBe(3);
		expect(choiceOf(g.state, "dispensaire")).toBe("oui");
		expect(g.getView().objective).toContain("dispensaire");
	});
});
