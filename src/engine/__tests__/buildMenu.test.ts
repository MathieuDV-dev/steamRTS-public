import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { Game } from "../game";
import { buildMenu } from "../menus";

const newGame = () => {
	const g = new Game(classicData(), { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	g.select(1); // Ouvrier 1, au campement
	g.state.stock.gold = 100;
	g.state.stock.wood = 100;
	return g;
};
const categories = (g: Game) => buildMenu(g).items;
const buildings = (g: Game, category: number) => categories(g)[category].submenu!();
const labels = (g: Game, category: number) => buildings(g, category).items.map((i) => i.label);

describe("menu Construire : catégories puis bâtiments, lignes courtes", () => {
	it("titre, chapo sans les ressources, et une catégorie par bouton", () => {
		const g = newGame();
		const menu = buildMenu(g);
		expect(menu.title).toBe("Ouvrier 1 construit");
		expect(menu.text).toBe("Choisir une catégorie. Entrée ou flèche droite : ouvrir. Échap ou flèche gauche : revenir.");
		expect(menu.text).not.toContain("Or");
		expect(categories(g).map((category) => category.label)).toEqual(["Ressources", "Militaire"]);
	});

	it("un bâtiment possible : « nom, coût » (rien d'autre), même depuis le campement pour la ferme", () => {
		const g = newGame();
		expect(labels(g, 0)).toContain("Ferme, 10 or, 5 bois");
		expect(labels(g, 1)).toContain("Caserne, 20 or, 10 bois");
	});

	it("impossible : « nom. raison courte » (sans répéter le nom)", () => {
		const g = newGame();
		g.state.stock.gold = 0;
		g.state.stock.wood = 0;
		expect(labels(g, 0)).toContain("Ferme. Il manque 10 or, 5 bois.");
		g.state.stock.gold = 100;
		g.state.stock.wood = 100;
		g.world.buildings.push("ferme", "ferme", "ferme");
		expect(labels(g, 0)).toContain("Ferme. Limite maximum atteinte pour la taille de ce campement.");
	});

	it("Entrée sur un bâtiment impossible redit la raison complète", () => {
		const g = newGame();
		g.state.stock.wood = 0;
		buildings(g, 0).items.find((i) => i.label.startsWith("Ferme"))!.run!();
		expect(g.state.log.at(-1)).toContain("il manque");
	});

	it("sans unité sélectionnée, le menu le dit", () => {
		const g = newGame();
		g.deselect();
		expect(buildMenu(g).items).toHaveLength(0);
	});
});
