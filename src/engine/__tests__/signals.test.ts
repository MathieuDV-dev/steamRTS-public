import { describe, expect, it } from "vitest";
import { GAME_DATA, rawData } from "../../data";
import { classicData } from "../../test/fixtures";
import { DataError, loadGameData } from "../../data/loader";
import { LANGUAGES, setLanguage } from "../../i18n";
import { BINDINGS } from "../../input/keymap";
import { MemoryStore } from "../../save/storage";
import { Game } from "../game";
import { fillKeys, keyIdsIn, keyName } from "../keyText";
import { isListening, skipEvents, type ScenarioEvent } from "../systems/signals";
import type { EventDef } from "../types";

/* Des évènements de test, posés sur la base (sans loups ni objectif atteignable). Les textes sont écrits en clair : on teste le mécanisme. */
const A: EventDef = { type: "hint", text: "A" };
const B: EventDef = { type: "hint", text: "B" };
const D: EventDef = { type: "dialog", title: "Titre", text: "Texte", log: true };

const gameWith = (events: ScenarioEvent[], defs: Record<string, EventDef> = {}) => {
	const data = classicData();
	data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
	data.scenarios.base.events = events;
	Object.assign(data.events, { "t-a": A, "t-b": B, "t-d": D, ...defs });
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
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
const count = (lines: string[], text: string) => lines.filter((l) => l === text).length;

describe("évènements à l'heure (comme avant)", () => {
	it("« at » déclenche l'évènement une fois la carte à cette heure", () => {
		const g = gameWith([{ id: "a", event: "t-a", at: 1 }]);
		const said = heard(g);
		run(g, 0.6);
		expect(count(said, "A")).toBe(0);
		run(g, 1);
		expect(count(said, "A")).toBe(1);
		run(g, 3);
		expect(count(said, "A")).toBe(1); // une seule fois
		expect(g.world.fired).toContain("a");
	});
});

describe("signaux", () => {
	it("un signal réveille l'évènement, une seule fois", () => {
		const g = gameWith([{ id: "a", event: "t-a", on: "select" }]);
		const said = heard(g);
		g.select(1);
		g.select(1);
		expect(count(said, "A")).toBe(1);
	});

	it("« match » filtre sur les paramètres (une valeur, ou une liste)", () => {
		const g = gameWith([
			{ id: "a", event: "t-a", on: "select", match: { kind: "group" } },
			{ id: "b", event: "t-b", on: "select", match: { kind: ["percebrume", "garreth"] } },
		]);
		const said = heard(g);
		g.select(1); // Ouvrier 1
		g.select(1); // Ouvrier 2
		expect(count(said, "A") + count(said, "B")).toBe(0);
		g.select(1); // le groupe des soldats
		expect(count(said, "A")).toBe(1);
		g.select(1); // le perce-brume
		expect(count(said, "B")).toBe(1);
	});

	it("« after » : l'évènement n'écoute rien tant que son prérequis n'est pas déclenché, puis il écoute", () => {
		const g = gameWith([
			{ id: "b", event: "t-b", on: "select", after: "a" },
			{ id: "a", event: "t-a", at: 1 },
		]);
		const said = heard(g);
		expect(isListening(g.world, "select")).toBe(false); // en attente : aucune écoute
		g.select(1);
		expect(count(said, "B")).toBe(0);
		run(g, 1.4);
		expect(count(said, "A")).toBe(1);
		expect(isListening(g.world, "select")).toBe(true);
		g.select(1);
		expect(count(said, "B")).toBe(1);
		expect(isListening(g.world, "select")).toBe(false); // déclenché : il n'écoute plus
	});

	it("la récolte : le signal part quand l'ouvrier COMMENCE à récolter, pas quand on donne l'ordre", () => {
		const g = gameWith([{ id: "h", event: "t-a", on: "harvest.start", match: { resource: "gold" } }]);
		const said = heard(g);
		g.select(1);
		g.harvest("mine-or");
		expect(count(said, "A")).toBe(0); // l'ordre est donné, l'ouvrier marche
		run(g, 2.4);
		expect(count(said, "A")).toBe(1); // il est arrivé et récolte
	});

	it("un ordre donné en pause ne déclenche rien : le signal part à la reprise, quand l'ouvrier agit", () => {
		const g = gameWith([{ id: "h", event: "t-a", on: "harvest.start" }]);
		const said = heard(g);
		g.select(1);
		g.togglePause();
		g.harvest("mine-or");
		run(g, 5);
		expect(count(said, "A")).toBe(0);
		g.togglePause();
		run(g, 2.4);
		expect(count(said, "A")).toBe(1);
	});

	it("en pause, seuls les signaux de navigation passent", () => {
		const g = gameWith([
			{ id: "d", event: "t-a", on: "discover" },
			{ id: "s", event: "t-b", on: "select" },
		]);
		const said = heard(g);
		g.togglePause();
		g.signal("discover", {});
		g.signal("select", { kind: "ouvrier" });
		expect(count(said, "A")).toBe(0);
		expect(count(said, "B")).toBe(1);
		g.togglePause();
		g.signal("discover", {});
		expect(count(said, "A")).toBe(1);
	});

	it("l'évènement d'un dialogue peut en réveiller un autre avec « event.done »", () => {
		const g = gameWith([
			{ id: "a", event: "t-d", at: 1 },
			{ id: "b", event: "t-b", on: "event.done", match: { event: "t-d" } },
		]);
		const said = heard(g);
		run(g, 1.4);
		expect(g.getView().prompt?.title).toBe("Titre");
		expect(count(said, "B")).toBe(0);
		g.answerPrompt(0);
		expect(count(said, "B")).toBe(1);
	});

	it("une étape déjà franchie ne revient pas après un chargement", () => {
		const g = gameWith([{ id: "a", event: "t-a", on: "select" }]);
		const said = heard(g);
		g.select(1);
		expect(count(said, "A")).toBe(1);
		g.saveAs("x");
		g.load("manual:x");
		g.select(1);
		expect(count(said, "A")).toBe(1);
	});
});

describe("dialogues : file d'attente, report derrière un menu, journal", () => {
	const prompt = (title: string) => ({ title, text: "", options: [{ label: "Ok", run: () => undefined }] });

	it("un dialogue ouvert pendant qu'un autre l'est attend son tour au lieu de l'écraser", () => {
		const g = gameWith([]);
		g.ask(prompt("1"));
		g.ask(prompt("2"));
		expect(g.getView().prompt?.title).toBe("1");
		g.answerPrompt(0);
		expect(g.getView().prompt?.title).toBe("2");
		g.answerPrompt(0);
		expect(g.getView().prompt).toBeNull();
	});

	it("un dialogue réveillé pendant qu'un menu est ouvert attend sa fermeture ; un indice, lui, est dit tout de suite", () => {
		const g = gameWith([
			{ id: "m", event: "t-d", on: "menu.open", match: { menu: "actions" } },
			{ id: "h", event: "t-b", on: "menu.open" },
		]);
		const said = heard(g);
		g.setUiPaused(true); // le menu F2 est ouvert
		g.signal("menu.open", { menu: "actions" });
		expect(g.getView().prompt).toBeNull();
		expect(count(said, "B")).toBe(1);
		g.setUiPaused(false); // le menu est fermé
		expect(g.getView().prompt?.title).toBe("Titre");
	});

	it("« log: true » écrit le dialogue dans le journal", () => {
		const g = gameWith([{ id: "a", event: "t-d", at: 1 }]);
		run(g, 1.4);
		expect(g.state.log).toContain("Titre. Texte");
	});

	it("un indice est dit ET écrit dans le journal, sans dialogue", () => {
		const g = gameWith([{ id: "a", event: "t-a", on: "select" }]);
		g.select(1);
		expect(g.getView().prompt).toBeNull();
		expect(g.state.log).toContain("A");
	});
});

describe("passer un tutoriel", () => {
	it("skipEvents passe les évènements du préfixe : ils n'écoutent plus, les autres continuent", () => {
		const g = gameWith([
			{ id: "tuto-1", event: "t-a", at: 100 },
			{ id: "tuto-2", event: "t-a", on: "select", after: "tuto-1" },
			{ id: "autre", event: "t-b", on: "select" },
		]);
		const said = heard(g);
		expect(skipEvents(g.world, "tuto-")).toBe(2);
		expect(g.world.fired).toEqual(expect.arrayContaining(["tuto-1", "tuto-2"]));
		g.select(1);
		expect(count(said, "A")).toBe(0);
		expect(count(said, "B")).toBe(1);
		run(g, 101);
		expect(count(said, "A")).toBe(0); // l'heure de tuto-1 est passée, mais il est passé
	});

	it("le bouton « Passer » d'un dialogue fait la même chose (effet skipEvents)", () => {
		const skip: EventDef = { type: "dialog", title: "S", text: "x", options: [{ label: "Passer", effects: [{ type: "skipEvents", prefix: "tuto-" }] }] };
		const g = gameWith(
			[
				{ id: "tuto-0", event: "t-skip", at: 1 },
				{ id: "tuto-1", event: "t-a", on: "select" },
				{ id: "autre", event: "t-b", on: "select" },
			],
			{ "t-skip": skip },
		);
		const said = heard(g);
		run(g, 1.4);
		g.answerPrompt(0);
		expect(isListening(g.world, "select")).toBe(true); // « autre » écoute encore
		g.select(1);
		expect(count(said, "A")).toBe(0);
		expect(count(said, "B")).toBe(1);
	});
});

describe("validation des déclencheurs", () => {
	const load = (events: object[]) => {
		const raw = structuredClone(rawData) as typeof rawData;
		(raw.scenarios.base as { events: object[] }).events = events;
		return () => loadGameData(raw);
	};

	it("signal inconnu, prérequis inexistant, boucle, id en double, « at » absent : chacun est signalé", () => {
		const e = "attaque-loups";
		expect(load([{ id: "a", event: e, on: "nimporte" }])).toThrow(/évènement "a" : signal inconnu « nimporte »/);
		expect(load([{ id: "a", event: e, at: 1, after: "zzz" }])).toThrow(/after « zzz » n'existe pas/);
		expect(
			load([
				{ id: "a", event: e, on: "select", after: "b" },
				{ id: "b", event: e, on: "select", after: "a" },
			]),
		).toThrow(/boucle/);
		expect(load([{ id: "a", event: e, at: 1 }, { id: "a", event: e, at: 2 }])).toThrow(/id en double/);
		expect(load([{ id: "a", event: e }])).toThrow(/il faut "at"/);
		expect(load([{ id: "a", event: e, at: 1, on: "select" }])).toThrow(DataError);
	});

	it("des déclencheurs corrects sont acceptés", () => {
		expect(load([{ id: "a", event: "attaque-loups", at: 5 }, { id: "b", event: "attaque-loups", on: "harvest.start", match: { resource: ["gold", "wood"] }, after: ["a"] }])).not.toThrow();
	});
});

describe("noms des touches dans les textes : {key:…}", () => {
	it("{key:action} devient le nom de la touche dans la langue en cours", () => {
		expect(fillKeys("Appuyez sur {key:select-next}, puis {key:F2}.")).toBe(`Appuyez sur ${keyName("select-next")}, puis F2.`);
		expect(keyName("select-next")).toBe("Alt + flèche droite");
		expect(fillKeys("Rien à remplacer.")).toBe("Rien à remplacer.");
	});

	it("un indice écrit avec {key:…} dit le nom de la touche", () => {
		const g = gameWith([{ id: "a", event: "t-k", on: "select" }], { "t-k": { type: "hint", text: "Prochaine unité : {key:select-next}." } });
		const said = heard(g);
		g.select(1);
		expect(said).toContain("Prochaine unité : Alt + flèche droite.");
	});

	it("toutes les actions de keymap.ts et F1, F2, Échap ont un nom, dans CHAQUE langue ; un identifiant inconnu n'en a pas", () => {
		for (const lng of LANGUAGES) {
			setLanguage(lng);
			for (const b of BINDINGS) expect(keyName(b.action), `${lng} > ${b.action}`).toBeTruthy();
			for (const id of ["F1", "F2", "Escape"]) expect(keyName(id), `${lng} > ${id}`).toBeTruthy();
		}
		expect(keyName("n-existe-pas")).toBeNull();
	});

	it("tous les {key:…} des textes d'évènements du jeu existent, dans chaque langue", () => {
		for (const lng of LANGUAGES) {
			setLanguage(lng);
			for (const [id, def] of Object.entries(GAME_DATA.events)) {
				const texts = [def.title, def.text, ...(def.type === "dialog" ? (def.options ?? []).flatMap((o) => [o.label, o.result]) : [])];
				for (const text of texts) {
					for (const key of keyIdsIn(text ?? "")) expect(keyName(key), `${lng} > ${id} : {key:${key}}`).not.toBeNull();
				}
			}
		}
	});
});
