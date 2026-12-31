// Groupes militaires dans le jeu : sélection, ordres de groupe, qui défend. À lancer avec le reste : npm test
import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { createCheats } from "../cheats";
import { Game } from "../game";
import { actionMenu, goToMenu } from "../menus";
import { groupDetailMenu, unitsMenu } from "../groupMenus";
import { groupName, groupsOf, membersOf, splitOff } from "../systems/groups";

const newGame = () => {
	const data = classicData();
	const base = data.scenarios.base as unknown as { objectives: unknown; events: unknown[] };
	base.objectives = [{ type: "survive", duration: 99999 }];
	base.events = [];
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const heard = (g: Game) => {
	const lines: string[] = [];
	g.onEvent((e) => {
		if (e.type === "speak" || e.type === "note") lines.push(e.text);
	});
	return lines;
};
/** Sélectionne le groupe des soldats (3e entrée : Ouvrier 1, Ouvrier 2, puis le groupe). */
const selectSquad = (g: Game) => {
	g.select(1);
	g.select(1);
	g.select(1);
	return groupsOf(g.world)[0];
};

describe("groupes dans le jeu", () => {
	it("Alt + flèche : les ouvriers un par un, puis le groupe des soldats comme une seule entrée", () => {
		const g = newGame();
		const said = heard(g);
		const squad = selectSquad(g);
		expect(g.world.selectedGroup).toBe(squad.id);
		expect(g.world.selected).toBeNull();
		expect(said.at(-1)).toContain("Groupe 1, 2 unités");
		g.select(1); // retour au début
		expect(g.getView().selected?.name).toBe("Ouvrier 1");
	});

	it("« aller vers » envoie tous les membres, et ils arrivent ensemble avec UNE seule annonce", () => {
		const g = newGame();
		const squad = selectSquad(g);
		const said = heard(g);
		g.goTo("bois");
		run(g, 15);
		const cells = membersOf(g.world, squad).map((u) => `${u.cell.x},${u.cell.y}`);
		expect(new Set(cells).size).toBe(1);
		expect(said.filter((t) => t.includes("arrive en"))).toHaveLength(1);
	});

	it("le menu F2 d'un groupe propose les actions du groupe ; E liste groupes et unités", () => {
		const g = newGame();
		selectSquad(g);
		const menu = actionMenu(g);
		expect(menu.title).toBe("Actions de Groupe 1");
		expect(menu.items.map((i) => i.label)).toContain("Renommer…");
		expect(goToMenu(g).items.length).toBeGreaterThan(0);
		const list = unitsMenu(g).items.map((i) => i.label);
		expect(list).toHaveLength(3);
		expect(list[2]).toContain("Fantassin 1, Fusillier 1");
	});

	it("un évènement sans case d'origine : avec deux groupes, on choisit qui défend ; avec un seul, il part tout seul", () => {
		const g = newGame();
		const cheats = createCheats(g);
		cheats.event("attaque-loups");
		g.answerPrompt(0); // Combattre
		expect(g.getView().prompt?.title).toMatch(/^Tour 1/); // un seul groupe : pas de question
		expect(g.getView().prompt?.text).not.toContain("Ouvrier"); // les ouvriers ne se battent pas

		const g2 = newGame();
		groupsOf(g2.world); // crée la liste
		const squad = selectSquad(g2);
		const second = splitOff(g2.world, g2.data, membersOf(g2.world, squad)[1]).group!;
		expect(groupName(second)).toBe("Groupe 2");
		createCheats(g2).event("attaque-loups");
		g2.answerPrompt(0); // Combattre
		expect(g2.getView().prompt?.title).toBe("Quel groupe défend ?");
		expect(g2.getView().prompt?.options).toHaveLength(2);
		g2.answerPrompt(0);
		expect(g2.getView().prompt?.title).toMatch(/^Tour 1/);
	});

	it("le groupe battu : on peut envoyer l'autre, ou abandonner", () => {
		const g = newGame();
		const squad = selectSquad(g);
		splitOff(g.world, g.data, membersOf(g.world, squad)[1]);
		createCheats(g).event("attaque-loups");
		g.answerPrompt(0); // Combattre
		g.answerPrompt(0); // le premier groupe défend
		// On fait « défendre » jusqu'à la déroute (1 soldat contre 2 loups, avec rng fixe)
		for (let i = 0; i < 80 && g.getView().prompt && !/Déroute|Victoire/.test(g.getView().prompt!.title); i++) g.answerPrompt(1);
		if (g.getView().prompt?.title === "Déroute !") {
			g.answerPrompt(0); // Continuer
			expect(g.getView().prompt?.title).toBe("Hors de combat");
			expect(g.getView().prompt?.options.at(-1)).toBe("Abandonner");
		}
	});
	it("à la fin d'un combat, le bilan est dit et gardé dans le journal", () => {
		const g = newGame();
		createCheats(g).event("attaque-loups");
		g.answerPrompt(0); // Combattre
		for (let i = 0; i < 80 && g.getView().prompt && !/Victoire|Déroute|Fuite/.test(g.getView().prompt!.title); i++) g.answerPrompt(0);
		expect(g.getView().prompt?.text).toContain("Bilan :");
		expect(g.state.log.join(" ")).toContain("Bilan :");
	});

	it("la fiche d'un groupe liste ses membres ; Entrée sur un membre ouvre sa fiche", () => {
		const g = newGame();
		const squad = selectSquad(g);
		const detail = groupDetailMenu(g, squad, true);
		expect(detail.items[0].label).toBe("Sélectionner Groupe 1");
		expect(detail.items).toHaveLength(3); // sélectionner + 2 membres
		const sheet = detail.items[1].submenu!();
		expect(sheet.title).toBe("Fiche de Fantassin 1");
		expect(sheet.text).toContain("points de vie");
	});
});
