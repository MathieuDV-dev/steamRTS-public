import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { FALLBACK, LANGUAGES, PSEUDO, getLanguage } from "../../i18n";
import { OPTIONS_KEY, OptionsStore } from "../../options/options";
import { MemoryStore } from "../../save/storage";
import { Game } from "../game";
import { isPanelItem, optionRows, optionsEntry } from "../optionsMenu";

/** Joue `fn` avec ces langues « livrées », puis remet les vraies. */
function withLanguages(list: string[], fn: () => void): void {
	const saved = [...LANGUAGES];
	LANGUAGES.splice(0, LANGUAGES.length, ...list);
	try {
		fn();
	} finally {
		LANGUAGES.splice(0, LANGUAGES.length, ...saved);
	}
}

const newGame = (store = new MemoryStore()) => {
	const g = new Game(GAME_DATA, { rng: () => 0.5, store });
	g.answerPrompt(0);
	return g;
};
const heard = (g: Game) => {
	const said: string[] = [];
	g.onEvent((e) => e.type === "speak" && said.push(e.text));
	return said;
};
const row = (g: Game, start: string) => optionRows(g).find((r) => r.label.startsWith(start))!;

describe("entrée « Options… » du menu du jeu", () => {
	it("ouvre un panneau de l'interface (touche O), pas un sous-menu", () => {
		const [entry] = optionsEntry(newGame());
		expect(entry.label).toBe("Options…");
		expect(entry.shortcut).toBe("o");
		expect(isPanelItem(entry)).toBe(true);
		expect(isPanelItem({ label: "Reprendre la partie" })).toBe(false);
	});
});

describe("lignes du panneau", () => {
	it("la langue d'abord (s'il y en a au moins deux), puis un volume par canal, tous au maximum au départ", () => {
		withLanguages([FALLBACK, PSEUDO], () => {
			expect(optionRows(newGame()).map((r) => r.label)).toEqual([
				"Langue",
				"Volume des pas",
				"Volume du travail",
				"Volume des effets",
				"Volume des signaux sonores",
				"Volume de l'ambiance",
				"Volume de la musique",
			]);
			expect(optionRows(newGame()).map((r) => r.description)).toEqual(["Français", "5", "5", "5", "5", "5", "5"]);
		});
	});

	it("avec une seule langue livrée, il n'y a pas de ligne de langue", () => {
		withLanguages([FALLBACK], () => expect(optionRows(newGame()).map((r) => r.id)).not.toContain("language"));
	});

	it("les valeurs pour le regard : 0 à 5, avec le niveau actuel marqué", () => {
		const g = newGame();
		g.options.setVolume("movement", 3);
		const choices = row(g, "Volume des pas").choices;
		expect(choices.map((c) => c.text)).toEqual(["0", "1", "2", "3", "4", "5"]);
		expect(choices.filter((c) => c.current).map((c) => c.text)).toEqual(["3"]);
	});
});

describe("modifier une option avec les flèches gauche / droite", () => {
	it("un volume baisse ou monte d'un niveau, est mémorisé, et est dit", () => {
		const store = new MemoryStore();
		const g = newGame(store);
		const said = heard(g);
		row(g, "Volume des pas").change(-1);
		expect(g.options.volume("movement")).toBe(4);
		expect(said.at(-1)).toBe("4");
		expect(new OptionsStore(store).volume("movement")).toBe(4); // retrouvé au lancement suivant
		row(g, "Volume des pas").change(1);
		expect(said.at(-1)).toBe("5");
	});

	it("le niveau 0 désactive le canal ; aux bornes rien ne change mais la valeur est redite", () => {
		const g = newGame();
		const said = heard(g);
		g.options.setVolume("music", 1);
		row(g, "Volume de la musique").change(-1);
		expect(g.options.volume("music")).toBe(0);
		expect(g.options.gain("music")).toBe(0);
		expect(said.at(-1)).toBe("0");
		row(g, "Volume de la musique").change(-1);
		expect(g.options.volume("music")).toBe(0);
		expect(said.at(-1)).toBe("0");
		row(g, "Volume des pas").change(1);
		expect(g.options.volume("movement")).toBe(5);
		expect(said.at(-1)).toBe("5");
	});

	it("la langue passe à la suivante (ou la précédente) en bouclant, et est mémorisée dans les options", () => {
		const store = new MemoryStore();
		const g = newGame(store);
		withLanguages([FALLBACK, PSEUDO], () => {
			optionRows(g)[0].change(1);
			expect(getLanguage()).toBe(PSEUDO);
			expect(JSON.parse(store.get(OPTIONS_KEY)!).language).toBe(PSEUDO);
			optionRows(g)[0].change(1); // après la dernière : retour à la première
			expect(getLanguage()).toBe(FALLBACK);
			optionRows(g)[0].change(-1); // avant la première : la dernière
			expect(getLanguage()).toBe(PSEUDO);
		});
	});

	it("régler une option n'est pas une modification de la partie", () => {
		const g = newGame();
		row(g, "Volume des effets").change(-1);
		expect(g.unsavedChanges).toBe(false);
	});

	it("les options ne sont pas dans les sauvegardes : charger une partie ne les change pas", () => {
		const g = newGame();
		g.options.setVolume("movement", 1);
		g.saveAs("essai");
		g.options.setVolume("movement", 4);
		g.load(g.saves.list()[0].id);
		expect(g.options.volume("movement")).toBe(4);
	});
});
