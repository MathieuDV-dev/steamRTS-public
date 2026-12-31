import { describe, expect, it } from "vitest";
import { GAME_DATA, rawData } from "../../data";
import { DataError, loadGameData } from "../../data/loader";
import { exportState, importState } from "../../save/serialize";
import { MemoryStore } from "../../save/storage";
import { classicData } from "../../test/fixtures";
import { Game } from "../game";
import { cellLabel, parseCell } from "../grid";
import { createWorld } from "../state";
import { unknownCount } from "../systems/discovery";
import { isWalkable, moveFactorAt, terrainAt, zonesOf } from "../terrain";
import { tilesOf } from "../tileData";
import type { GameData, PhaseDef } from "../types";

/**
 * Une base à deux phases. Phase 1 (le scénario) : avoir 5 or -> lance « survie » (10 s) -> retour à la base.
 * Phase 2 : avoir 50 or, des « bandits » 5 s après le retour, et une mine d'argent en plus.
 */
const setup = (phase2: Partial<PhaseDef> = {}, tweak: (d: GameData) => void = () => {}, withPhases = true) => {
	const d = classicData();
	Object.assign(d.scenarios.base, { objectives: [{ type: "stock", resource: "gold", amount: 5 }], events: [], next: "survie", returnTo: "base", baseSupply: 20 });
	d.scenarios.survie = { ...d.scenarios.base, id: "survie", name: "Survie", objectives: [{ type: "survive", duration: 10 }], events: [], rewards: [], next: null, returnTo: "base" };
	d.events["t-bandits"] = { type: "hint", text: "Bandits !" };
	d.phases = !withPhases ? {} : {
		base: {
			2: {
				objectives: [{ type: "stock", resource: "gold", amount: 50 }],
				events: [{ id: "bandits-2", event: "t-bandits", at: 5 }],
				rewards: [],
				next: "survie",
				addResources: [{ id: "mine-argent", name: "Mine d'argent", kind: "gold", cell: "A1", amount: 80 }],
				terrain: [],
				tiles: [],
				...phase2,
			},
		},
	};
	tweak(d); // les retouches d'un test, AVANT que la partie ne lise les données
	const g = new Game(d, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	return { g, d };
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const prompt = (g: Game) => g.getView().prompt;
const heard = (g: Game) => {
	const lines: string[] = [];
	g.onEvent((e) => {
		if (e.type === "speak") lines.push(e.text);
	});
	return lines;
};
/** Les objectifs de la base sont atteints : « Continuer » mène au scénario d'histoire. */
const finishBase = (g: Game) => {
	g.state.stock.gold = 5;
	run(g, 0.4);
	g.answerPrompt(0);
};
/** Le scénario d'histoire est tenu 10 s : « Continuer » ramène à la base, puis ferme le dialogue de la nouvelle phase (rendu, s'il y en a un). */
const finishStory = (g: Game) => {
	run(g, 10.4);
	g.answerPrompt(0);
	const popup = g.getView().prompt;
	if (popup?.title.startsWith("Retour à")) g.answerPrompt(0);
	return popup?.text;
};

describe("au retour d'un scénario d'histoire, la base passe à la phase suivante", () => {
	it("nouveaux objectifs, annoncés ; le monde (stock, unités) est gardé tel quel", () => {
		const { g } = setup();
		const said = heard(g);
		const units = g.world.units.length;
		finishBase(g);
		expect(g.state.currentId).toBe("survie");
		run(g, 10.4);
		g.answerPrompt(0); // « Scénario terminé » : « Continuer » ramène à la base

		const popup = g.getView().prompt; // le dialogue de la nouvelle phase
		expect(popup?.title).toContain("Retour à");
		expect(popup?.text).toContain("Phase 2.");
		expect(popup?.text).toContain("avoir 50 or en stock");
		g.answerPrompt(0);

		expect(g.state.currentId).toBe("base");
		expect(g.world.phase).toBe(2);
		expect(g.world.objectiveDone).toBe(false);
		expect(g.world.objectivesDone).toEqual([]);
		expect(g.world.units).toHaveLength(units);
		expect(g.world.stock.gold).toBe(5); // le stock de la base n'a pas bougé
		expect(g.getView().objective).toBe("Objectif : avoir 50 or en stock, 5 sur 50.");
	});

	it("la phase ajoute ses gisements à la carte", () => {
		const { g } = setup();
		finishBase(g);
		finishStory(g);
		expect(g.world.resources.some((r) => r.id === "mine-argent")).toBe(true);
		expect(g.world.def.resources.some((r) => r.id === "mine-argent")).toBe(true);
	});

	it("les évènements de la phase arrivent X secondes APRÈS le retour (la base était en pause pendant le scénario)", () => {
		const { g } = setup();
		const said = heard(g);
		finishBase(g);
		finishStory(g);
		run(g, 4.4);
		expect(said.filter((l) => l === "Bandits !")).toHaveLength(0);
		run(g, 1);
		expect(said.filter((l) => l === "Bandits !")).toHaveLength(1);
		run(g, 10);
		expect(said.filter((l) => l === "Bandits !")).toHaveLength(1); // une seule fois
	});

	it("un objectif « survive » de la phase compte depuis le début de la phase", () => {
		const { g } = setup({ objectives: [{ type: "survive", duration: 3 }] });
		finishBase(g);
		finishStory(g);
		run(g, 2.4);
		expect(prompt(g)).toBeNull();
		run(g, 1);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
	});

	it("sans fichier pour la phase suivante, la base reste comme elle est (pas d'erreur)", () => {
		const { g } = setup({}, () => {}, false);
		finishBase(g);
		finishStory(g);
		expect(g.state.currentId).toBe("base");
		expect(g.world.phase).toBeUndefined();
		expect(g.world.objectiveDone).toBe(true);
	});
});

describe("un scénario qui n'est pas celui de la phase ne la fait pas avancer", () => {
	it("une expédition de ressources, lancée autant de fois qu'on veut, laisse la base dans sa phase", () => {
		const { g, d } = setup({}, (data) => {
			data.scenarios.mine = { ...data.scenarios.base, id: "mine", name: "Mine", objectives: [{ type: "survive", duration: 5 }], events: [], rewards: [], next: null, returnTo: "base" };
		});
		for (let i = 0; i < 3; i++) {
			g.state.worlds.mine = createWorld(d.scenarios.mine, d);
			g.state.currentId = "mine";
			run(g, 5.4);
			g.answerPrompt(0);
			expect(g.state.currentId).toBe("base");
			expect(g.world.phase).toBeUndefined();
			expect(g.world.objectiveDone).toBe(false);
		}
	});

	it("advanceOn : une chaîne de scénarios ne fait avancer la phase qu'à son dernier", () => {
		const { g } = setup({}, (d) => {
			d.scenarios.base.advanceOn = "suite";
			d.scenarios.survie.next = "suite";
			d.scenarios.suite = { ...d.scenarios.survie, id: "suite", name: "Suite", next: null };
		});
		finishBase(g);
		run(g, 10.4);
		g.answerPrompt(0); // survie terminé : la suite commence
		expect(g.state.currentId).toBe("suite");
		expect(g.state.worlds.base.phase).toBeUndefined();
		finishStory(g);
		expect(g.state.currentId).toBe("base");
		expect(g.world.phase).toBe(2);
	});
});

describe("une phase peut agrandir la carte", () => {
	/** La phase 2 agrandit la carte de 2 colonnes et 1 ligne (vers l'est et le sud). `extra` complète son `map`. */
	const growing = (extra: (b: GameData["scenarios"][string]) => Partial<NonNullable<PhaseDef["map"]>> = () => ({})) =>
		setup({}, (d) => {
			const b = d.scenarios.base;
			d.phases!.base[2].map = { width: b.width + 2, height: b.height + 1, veils: [], reveal: [], ...extra(b) };
		});

	it("les nouvelles cases sont inconnues et sous la vapeur ; les anciennes ne changent pas ; la joueuse est prévenue", () => {
		const { g, d } = growing();
		const { width: w0, height: h0 } = d.scenarios.base;
		const known = [...g.world.discovered];
		const veils = { ...g.world.veils };
		const said = heard(g);
		finishBase(g);
		const popupText = finishStory(g);

		expect(g.world.def.width).toBe(w0 + 2);
		expect(g.world.def.height).toBe(h0 + 1);
		const corner = cellLabel({ x: w0 + 1, y: h0 }); // la nouvelle case la plus au sud-est
		expect(g.world.discovered).not.toContain(corner);
		expect(g.world.veils[corner]).toBeDefined();
		expect(g.world.discovered).toEqual(expect.arrayContaining(known));
		for (const [label, kind] of Object.entries(veils)) expect(g.world.veils[label]).toBe(kind);
		expect(unknownCount(g.world)).toBe((w0 + 2) * (h0 + 1) - known.length);
		expect(popupText).toContain("La carte s'agrandit");
	});

	it("`reveal` : des nouvelles cases sont connues d'emblée, sans vapeur", () => {
		const { g, d } = growing((b) => ({ reveal: [cellLabel({ x: b.width, y: 0 })] }));
		finishBase(g);
		finishStory(g);
		const revealed = cellLabel({ x: d.scenarios.base.width, y: 0 });
		expect(g.world.discovered).toContain(revealed);
		expect(g.world.veils[revealed]).toBeUndefined();
	});

	it("la taille et les gisements s'ACCUMULENT : une phase 3 sans `map` garde ce que la phase 2 a ajouté", () => {
		const { g, d } = setup({}, (data) => {
			const b = data.scenarios.base;
			data.phases!.base[2].map = { width: b.width + 2, height: b.height, veils: [], reveal: [] };
			data.phases!.base[3] = { objectives: [{ type: "stock", resource: "gold", amount: 500 }], events: [], rewards: [], next: "survie", addResources: [], terrain: [], tiles: [] };
		});
		finishBase(g);
		const back2 = finishStory(g); // phase 2
		g.state.stock.gold = 50;
		run(g, 0.4);
		g.answerPrompt(0); // objectifs de la phase 2 atteints : « survie » de nouveau
		const back3 = finishStory(g); // phase 3

		expect(g.world.phase).toBe(3);
		expect(g.world.def.width).toBe(d.scenarios.base.width + 2);
		expect(g.world.def.resources.some((r) => r.id === "mine-argent")).toBe(true);
		expect(g.world.def.objectives).toEqual(d.phases!.base[3].objectives);
		expect(back2).toContain("La carte s'agrandit");
		expect(back3).not.toContain("La carte s'agrandit");
	});

	it("la taille est retrouvée au chargement (elle n'est pas sauvegardée : elle vient de la phase)", () => {
		const { g, d } = growing();
		finishBase(g);
		finishStory(g);
		const back = importState(JSON.parse(JSON.stringify(exportState(g.state))), d);
		expect(back.worlds.base.def.width).toBe(d.scenarios.base.width + 2);
		expect(back.worlds.base.def.height).toBe(d.scenarios.base.height + 1);
		expect(back.worlds.base.discovered).toEqual(g.world.discovered);
	});
});

describe("une phase peut changer les terrains et les tuiles", () => {
	/** Passe en phase 2 en ayant retouché le fichier de la phase (`edit` reçoit les données et la phase). */
	const phase2 = (edit: (d: GameData, p: PhaseDef) => void) => {
		const { g, d } = setup({}, (data) => edit(data, data.phases!.base[2]));
		finishBase(g);
		finishStory(g);
		return { g, d };
	};
	/** Une case de la colonne juste après la carte actuelle (donc dans la partie ajoutée par la phase). */
	const newCell = (d: GameData, row = 0) => cellLabel({ x: d.scenarios.base.width, y: row });
	const grow = (d: GameData, p: PhaseDef) => (p.map = { width: d.scenarios.base.width + 2, height: d.scenarios.base.height, veils: [], reveal: [] });

	it("ajoute un terrain et une tuile, y compris dans les nouvelles cases ; ceux de la carte restent", () => {
		let before = 0;
		const { g, d } = phase2((data, p) => {
			grow(data, p);
			before = zonesOf(data.scenarios.base).length;
			p.terrain = [{ id: "marais", kind: "foret", cells: [newCell(data)] }];
			p.tiles = [{ id: "p2-ruines", cell: newCell(data, 1), text: "Des ruines.", unique: true }];
		});
		expect(zonesOf(g.world.def)).toHaveLength(before + 1);
		expect(terrainAt(g.world, parseCell(newCell(d)))?.zone.id).toBe("marais");
		expect(moveFactorAt(g.world, parseCell(newCell(d)))).toBe(1.5); // une forêt ralentit
		expect(tilesOf(g.world.def).some((t) => t.id === "p2-ruines")).toBe(true);
		expect(zonesOf(d.scenarios.base)).toHaveLength(before); // le scénario d'origine n'est pas touché

		const back = importState(JSON.parse(JSON.stringify(exportState(g.state))), d); // retrouvés au chargement
		expect(zonesOf(back.worlds.base.def).some((z) => z.id === "marais")).toBe(true);
		expect(tilesOf(back.worlds.base.def).some((t) => t.id === "p2-ruines")).toBe(true);
	});

	it("retirer la rivière ouvre le passage (un pont)", () => {
		let river: { id: string; cells: string[] } | undefined;
		const { g } = phase2((data, p) => {
			river = zonesOf(data.scenarios.base).find((z) => z.kind === "riviere");
			p.terrain = [{ id: river!.id, remove: true }];
		});
		expect(isWalkable(g.world, parseCell(river!.cells[0]))).toBe(true);
		expect(zonesOf(g.world.def).some((z) => z.id === river!.id)).toBe(false);
	});

	it("un terrain au même id est REMPLACÉ (même place dans la liste)", () => {
		let first = "";
		const { g, d } = phase2((data, p) => {
			first = zonesOf(data.scenarios.base)[0].id;
			p.terrain = [{ id: first, kind: "foret", cells: ["C1"] }];
		});
		const zones = zonesOf(g.world.def);
		expect(zones).toHaveLength(zonesOf(d.scenarios.base).length);
		expect(zones[0].id).toBe(first);
		expect(zones[0].kind).toBe("foret");
		expect(zones[0].cells).toEqual(["C1"]);
	});

	it("une tuile au même id est remplacée, `remove` en retire une", () => {
		let ids: string[] = [];
		const { g, d } = phase2((data, p) => {
			ids = tilesOf(data.scenarios.base).map((t) => t.id);
			p.tiles = [{ id: ids[0], cell: "B1", text: "Remplacée." }, { id: ids[1], remove: true }];
		});
		const tiles = tilesOf(g.world.def);
		expect(tiles).toHaveLength(ids.length - 1);
		expect(tiles.find((t) => t.id === ids[0])?.text).toBe("Remplacée.");
		expect(tiles.some((t) => t.id === ids[1])).toBe(false);
		expect(tilesOf(d.scenarios.base)).toHaveLength(ids.length);
	});

	it("tout est CUMULÉ : une phase 3 garde les terrains et les tuiles de la phase 2", () => {
		const { g, d } = setup({}, (data) => {
			const p2 = data.phases!.base[2];
			grow(data, p2);
			p2.terrain = [{ id: "marais", kind: "foret", cells: [newCell(data)] }];
			p2.tiles = [{ id: "p2-ruines", cell: newCell(data, 1), text: "Des ruines." }];
			data.phases!.base[3] = { objectives: [{ type: "stock", resource: "gold", amount: 500 }], events: [], rewards: [], next: "survie", addResources: [], terrain: [], tiles: [] };
		});
		finishBase(g);
		finishStory(g);
		g.state.stock.gold = 50;
		run(g, 0.4);
		g.answerPrompt(0);
		finishStory(g);
		expect(g.world.phase).toBe(3);
		expect(zonesOf(g.world.def).some((z) => z.id === "marais")).toBe(true);
		expect(tilesOf(g.world.def).some((t) => t.id === "p2-ruines")).toBe(true);
		expect(g.world.def.width).toBe(d.scenarios.base.width + 2);
	});

	it("une tuile ajoutée par la phase se déclenche (texte dit à l'arrivée)", () => {
		const said: string[] = [];
		const { g } = setup({}, (data) => {
			data.phases!.base[2].tiles = [{ id: "p2-bois", cell: "D2", text: "Un bois ajouté par la phase.", always: true }];
		});
		g.onEvent((e) => {
			if (e.type === "speak") said.push(e.text);
		});
		finishBase(g);
		finishStory(g);
		g.select(1);
		g.goTo("bois");
		run(g, 2.4);
		expect(said).toContain("Un bois ajouté par la phase.");
	});
});

describe("sauvegarde", () => {
	it("la phase est sauvegardée ; au chargement la base retrouve les objectifs de sa phase", () => {
		const { g, d } = setup();
		finishBase(g);
		finishStory(g);
		const saved = exportState(g.state);
		expect(saved.worlds.base).not.toHaveProperty("def");
		expect(saved.worlds.base.phase).toBe(2);

		const back = importState(JSON.parse(JSON.stringify(saved)), d);
		expect(back.worlds.base.def.objectives).toEqual(d.phases!.base[2].objectives);
		expect(back.worlds.base.def.events.map((e) => e.id)).toEqual(["bandits-2"]);
	});

	it("une sauvegarde sans phase (ancienne) reste en phase 1", () => {
		const { g, d } = setup();
		const back = importState(JSON.parse(JSON.stringify(exportState(g.state))), d);
		expect(back.worlds.base.phase).toBeUndefined();
		expect(back.worlds.base.def.objectives).toEqual(d.scenarios.base.objectives);
	});
});

describe("validation des fichiers de phase", () => {
	/** La taille réelle de la base, et le nom de la colonne n (0 = A) : les tests ne supposent pas une taille fixe. */
	const base = rawData.scenarios.base as { width?: number; height?: number; size?: number };
	const W = base.width ?? base.size!;
	const H = base.height ?? base.size!;
	const col = (n: number) => String.fromCharCode(65 + n);
	const GOOD = { objectives: [{ type: "stock", resource: "gold", amount: 50 }], next: "survie" };
	const load = (phases: unknown) => {
		const raw = structuredClone(rawData) as typeof rawData;
		raw.phases = phases as typeof raw.phases;
		return () => loadGameData(raw);
	};

	it("des phases correctes sont acceptées (le nom peut suivre le numéro)", () => {
		expect(load({ base: { "2": GOOD, "3-forge": { ...GOOD, events: [{ id: "p3-a", event: "attaque-loups", at: 20 }], victory: "any" } } })).not.toThrow();
	});

	it("les vraies données exposent `phases` (vide tant qu'aucun fichier n'existe)", () => {
		expect(GAME_DATA.phases).toBeDefined();
	});

	it("chaque erreur est signalée avec le fichier fautif", () => {
		expect(load({ nimporte: { "2": GOOD } })).toThrow(/le scénario "nimporte" n'existe pas/);
		expect(load({ base: { forge: GOOD } })).toThrow(/doit commencer par le numéro de la phase/);
		expect(load({ base: { "1": GOOD } })).toThrow(/la phase 1 est le scénario lui-même/);
		expect(load({ base: { "3": GOOD } })).toThrow(/sans trou/);
		expect(load({ base: { "2": { ...GOOD, objectif: [] } } })).toThrow(/champ inconnu "objectif"/);
		expect(load({ base: { "2": { next: "survie" } } })).toThrow(/au moins un objectif/);
		expect(load({ base: { "2": { objectives: GOOD.objectives } } })).toThrow(/next doit être/);
		expect(load({ base: { "2": { ...GOOD, next: "zzz" } } })).toThrow(/next doit être/);
		expect(load({ base: { "2": { ...GOOD, advanceOn: "zzz" } } })).toThrow(/advanceOn "zzz"/);
		expect(load({ base: { "2": { ...GOOD, events: [{ id: "a", event: "zzz", at: 1 }] } } })).toThrow(/évènement inconnu "zzz"/);
		expect(load({ base: { "2": { ...GOOD, rewards: [{ type: "zzz" }] } } })).toThrow(/type de récompense inconnu "zzz"/);
		expect(load({ base: { "2": { ...GOOD, addResources: [{ id: "m", kind: "zzz", cell: "A1", amount: 5 }] } } })).toThrow(/type de ressource inconnu "zzz"/);
		expect(load({ base: { "2": { ...GOOD, addResources: [{ id: "m", kind: "gold", cell: "Z99", amount: 5 }] } } })).toThrow(/n'est pas sur la carte/);
		expect(load({ base: { "2": { ...GOOD, addResources: [{ id: "mine-or", kind: "gold", cell: "A1", amount: 5 }] } } })).toThrow(DataError);
	});

	it("agrandir la carte : taille, vapeur et cases révélées sont vérifiées (la carte ne rétrécit jamais)", () => {
		const ok = (map: object, extra: object = {}) => load({ base: { "2": { ...GOOD, map, ...extra } } });
		expect(ok({ width: W + 3, height: H + 2, veils: [{ kind: "vapeur-epaisse", cells: [`${col(W + 1)}1:${col(W + 2)}${H + 2}`] }], reveal: [`${col(W)}1:${col(W)}3`] })).not.toThrow();
		expect(ok({ width: W - 1 })).toThrow(/la carte ne peut pas rétrécir/);
		expect(ok({ width: 30 })).toThrow(/map\.width doit être un entier de 1 à 26/);
		expect(ok({ taille: 5 })).toThrow(/map : champ inconnu "taille"/);
		expect(ok({ width: W + 1, veils: [{ kind: "zzz", cells: [`${col(W)}1`] }] })).toThrow(/vapeur inconnue "zzz"/);
		expect(ok({ width: W + 1, veils: [{ kind: "vapeur-epaisse", cells: [`${col(W + 3)}1`] }] })).toThrow(/map\.veils/);
		expect(ok({ width: W + 1, reveal: ["A99"] })).toThrow(/map\.reveal/);
		expect(load({ base: { "2": { ...GOOD, map: { width: W + 3 } }, "3": { ...GOOD, map: { width: W + 1 } } } })).toThrow(/la carte ne peut pas rétrécir/);
	});

	it("un gisement peut être dans les nouvelles cases, mais pas hors de la carte", () => {
		const node = { id: "m", kind: "gold", cell: `${col(W + 1)}1`, amount: 5 };
		expect(load({ base: { "2": { ...GOOD, map: { width: W + 3 }, addResources: [node] } } })).not.toThrow();
		expect(load({ base: { "2": { ...GOOD, addResources: [node] } } })).toThrow(/n'est pas sur la carte/);
	});

	it("terrains et tuiles d'une phase : types, cases, textes, évènements, ids", () => {
		const ok = (extra: object) => load({ base: { "2": { ...GOOD, ...extra } } });
		const baseTile = (rawData.scenarios.base as { tiles?: { id: string }[] }).tiles?.[0]?.id;
		expect(ok({ terrain: [{ id: "m", kind: "foret", cells: ["C1:C2"] }], tiles: [{ id: "t", cell: "C1", text: "Ici." }, { id: "e", cell: "B1", event: "attaque-loups", trigger: "pass", chance: 30, who: "fantassin" }] })).not.toThrow();
		expect(ok({ terrain: [{ id: "m", kind: "zzz", cells: [] }] })).toThrow(/type de terrain inconnu "zzz"/);
		expect(ok({ terrain: [{ id: "m", kind: "foret", cells: [`${col(W + 1)}1`] }] })).toThrow(/"cells" doit être/);
		expect(ok({ terrain: [{ id: "m", kind: "foret", cells: [], couleur: "bleu" }] })).toThrow(/champ inconnu "couleur"/);
		expect(ok({ terrain: [{ id: "m", kind: "foret", cells: [] }, { id: "m", kind: "foret", cells: [] }] })).toThrow(/id en double/);
		expect(ok({ terrain: [{ id: "inconnu", remove: true }] })).toThrow(/aucun élément de ce nom à retirer/);
		expect(ok({ terrain: "foret" })).toThrow(/terrain doit être une liste/);
		expect(ok({ tiles: [{ id: "t", cell: "C1" }] })).toThrow(/ni évènement ni texte/);
		expect(ok({ tiles: [{ id: "t", cell: "C1", event: "zzz" }] })).toThrow(/évènement inconnu "zzz"/);
		expect(ok({ tiles: [{ id: "t", cell: "C1", text: "x", trigger: "marche" }] })).toThrow(/trigger doit valoir/);
		expect(ok({ tiles: [{ id: "t", cell: "C1", text: "x", chance: 150 }] })).toThrow(/chance doit être un nombre de 0 à 100/);
		expect(ok({ tiles: [{ id: "t", cell: "C1", text: "x", who: "zzz" }] })).toThrow(/unité inconnue "zzz"/);
		expect(ok({ tiles: [{ id: "t", cell: `${col(W + 1)}1`, text: "x" }] })).toThrow(/n'est pas sur la carte/);
		expect(ok({ map: { width: W + 3 }, tiles: [{ id: "t", cell: `${col(W + 1)}1`, text: "x" }] })).not.toThrow(); // dans la partie ajoutée
		if (baseTile) {
			expect(ok({ tiles: [{ id: baseTile, remove: true }] })).not.toThrow();
			expect(ok({ tiles: [{ id: baseTile, cell: "C1", text: "Remplacée." }] })).not.toThrow();
			expect(load({ base: { "2": { ...GOOD, tiles: [{ id: baseTile, remove: true }] }, "3": { ...GOOD, tiles: [{ id: baseTile, remove: true }] } } })).toThrow(/aucun élément de ce nom à retirer/);
		}
	});

	it("un id d'évènement déjà pris (par la phase 1 ou une autre phase) est refusé : il serait déjà « déclenché »", () => {
		const first = (rawData.scenarios.base as { events: { id: string }[] }).events[0]?.id;
		if (first) expect(load({ base: { "2": { ...GOOD, events: [{ id: first, event: "attaque-loups", at: 5 }] } } })).toThrow(/cet id est déjà pris/);
		expect(
			load({
				base: {
					"2": { ...GOOD, events: [{ id: "x", event: "attaque-loups", at: 5 }] },
					"3": { ...GOOD, events: [{ id: "x", event: "attaque-loups", at: 5 }] },
				},
			}),
		).toThrow(/cet id est déjà pris/);
	});
});
