import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { MemoryStore } from "../../save/storage";
import { FALLBACK, LANGUAGES, PSEUDO, getLanguage } from "../../i18n";
import { initialLanguage } from "../../i18n/startup";
import { OPTIONS_KEY } from "../../options/options";
import { Game } from "../game";
import { languageEntry, languageMenu } from "../languageMenu";
import { unitName } from "../systems/heroes/state";

/** Joue `fn` avec ces langues « livrées » (le français seul, ou le français et la langue de test), puis remet les vraies. */
function withLanguages(list: string[], fn: () => void): void {
	const saved = [...LANGUAGES];
	LANGUAGES.splice(0, LANGUAGES.length, ...list);
	try {
		fn();
	} finally {
		LANGUAGES.splice(0, LANGUAGES.length, ...saved);
	}
}

/** La langue mémorisée dans les options du magasin (null : aucun choix). */
const storedLanguage = (store: MemoryStore): string | null => JSON.parse(store.get(OPTIONS_KEY) ?? "{}").language ?? null;

const newGame = () => {
	const store = new MemoryStore();
	const g = new Game(GAME_DATA, { rng: () => 0.5, store });
	g.answerPrompt(0); // l'écran de départ
	return { g, store };
};

describe("menu de la langue", () => {
	it("avec une seule langue livrée, le menu du jeu ne change pas", () => {
		const { g } = newGame();
		withLanguages([FALLBACK], () => expect(languageEntry(g)).toEqual([]));
	});

	it("avec plusieurs langues : une entrée « Langue… » (touche L) ; chaque langue y est nommée, la langue actuelle est annoncée", () => {
		const { g } = newGame();
		withLanguages([FALLBACK, PSEUDO], () => {
			const [entry] = languageEntry(g);
			expect(entry.label).toBe("Langue…");
			expect(entry.shortcut).toBe("l");
			const menu = languageMenu(g);
			expect(menu.items.map((i) => i.label)).toEqual(["Français, langue actuelle", PSEUDO]);
			expect(menu.items.map((i) => i.shortcut)).toEqual(["1", "2"]);
		});
	});
});

describe("changer de langue en cours de partie", () => {
	it("les noms écrits dans l'état sont refaits, dans les deux sens, et le choix est mémorisé dans les options", () => {
		const { g, store } = newGame();
		const names = () => g.world.units.map((u) => u.name);
		const expected = () => g.world.units.map((u) => unitName(GAME_DATA, u.kind, Number(u.id.slice(u.kind.length + 1)) || 1, u.gender));
		const before = names();
		expect(before).toEqual(expected());

		g.changeLanguage(PSEUDO);
		expect(getLanguage()).toBe(PSEUDO);
		expect(names().every((n) => n.startsWith("⟦"))).toBe(true); // refaits dans la langue de test
		expect(g.world.resources.every((r) => r.name.startsWith("⟦"))).toBe(true);
		expect(storedLanguage(store)).toBe(PSEUDO);

		g.changeLanguage(FALLBACK);
		expect(names()).toEqual(before); // retour exact au français
		expect(storedLanguage(store)).toBe(FALLBACK);
	});

	it("la phrase dite après le changement est dans la NOUVELLE langue ; redemander la même langue le dit", () => {
		const { g } = newGame();
		const said: string[] = [];
		g.onEvent((e) => e.type === "speak" && said.push(e.text));
		g.changeLanguage(PSEUDO);
		expect(said.at(-1)).toBe("⟦Langue : fr-x-qps.⟧");
		g.changeLanguage(PSEUDO);
		expect(said.at(-1)).toBe("⟦La langue est déjà : fr-x-qps.⟧");
	});

	it("un stockage qui refuse l'écriture ne bloque pas le changement", () => {
		const store = new MemoryStore();
		store.set = () => {
			throw new Error("quota");
		};
		const g = new Game(GAME_DATA, { rng: () => 0.5, store });
		g.answerPrompt(0);
		g.changeLanguage(PSEUDO);
		expect(getLanguage()).toBe(PSEUDO);
	});
});

describe("langue au démarrage", () => {
	const browser = ["fr-FR"];
	it("l'adresse (?lang=) passe avant la mémoire, qui passe avant le navigateur", () => {
		expect(initialLanguage({ search: "?lang=fr-x-qps", stored: "fr", browser })).toBe(PSEUDO);
		expect(initialLanguage({ search: "", stored: PSEUDO, browser })).toBe(PSEUDO);
		expect(initialLanguage({ search: "", stored: null, browser })).toBe("fr");
	});
	it("une langue inconnue est ignorée", () => {
		expect(initialLanguage({ search: "?lang=klingon", stored: null, browser: ["zz"] })).toBe("fr");
	});
});
