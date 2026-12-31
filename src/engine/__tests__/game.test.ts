import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { Game } from "../game";
import { actionMenu, findByShortcut } from "../menus";
import { selectedUnit } from "../commands/orders";
import { buildProblem } from "../systems/construction";
import { toolProblem } from "../systems/tools";

const newGame = (store = new MemoryStore(), data = classicData()) => {
	const g = new Game(data, { rng: () => 0.5, store });
	g.answerPrompt(0); // écran de départ
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
/** Données où la base n'a ni objectif atteignable ni loups : pour tester la construction sans changer de scénario. */
const calmData = () => {
	const d = classicData();
	d.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
	d.scenarios.base.events = [];
	return d;
};
const rich = (g: Game) => {
	g.state.stock.gold = 1000;
	g.state.stock.wood = 1000;
};
const prompt = (g: Game) => g.getView().prompt;
const lastOption = (g: Game) => prompt(g)!.options.length - 1;
/** La ferme se construit sur le champ fertile (A3) : l'unité sélectionnée y va d'abord (2 pas, environ 4 s). */
const atField = (g: Game) => {
	g.goTo("champ");
	run(g, 4.4);
};

describe("sélection", () => {
	it("au début aucune unité n'est sélectionnée ; page suivante sélectionne la première", () => {
		const g = newGame();
		expect(g.getView().selected).toBeNull();
		g.select(1);
		expect(g.getView().selected?.name).toBe("Ouvrier 1");
		g.deselect();
		expect(g.getView().selected).toBeNull();
	});
});

describe("récolte avec allers-retours", () => {
	it("l'ouvrier va à la mine, revient déposer, et recommence", () => {
		const g = newGame();
		g.select(1);
		g.harvest("mine-or");
		// 2 s de marche + 10 s pour récolter 1 or (vitesse 1, capacité 1) + 2 s de retour = 14 s par or
		// (les ticks de 0,2 s arrondissent chaque étape : on garde une marge d'environ 1 s)
		run(g, 13);
		expect(g.state.stock.gold).toBe(0);
		run(g, 3);
		expect(g.state.stock.gold).toBe(1);
		run(g, 15);
		expect(g.state.stock.gold).toBe(2);
		expect(g.world.resources[0].amount).toBe(98);
	});

	it('"aller vers" envoie une unité vers un lieu', () => {
		const g = newGame();
		g.select(1);
		g.select(1); // Ouvrier 2
		g.goTo("bois");
		run(g, 2.2);
		expect(selectedUnit(g)!.cell).toEqual({ x: 3, y: 1 });
	});
});

describe("menu F2 : seulement les actions possibles", () => {
	it("l'ouvrier au campement peut construire, mais plus quand il est ailleurs", () => {
		const g = newGame();
		rich(g);
		g.select(1);
		const atTown = actionMenu(g);
		expect(findByShortcut(atTown, "c")).toBeDefined();
		expect(findByShortcut(atTown, "r")?.submenu).toBeDefined(); // pas sur une ressource : choisir où
		expect(findByShortcut(atTown, "s")).toBeUndefined(); // rien à arrêter
		g.goTo("mine-or");
		run(g, 2.2);
		const atMine = actionMenu(g);
		expect(findByShortcut(atMine, "c")).toBeDefined(); // Construire se choisit partout : le menu dit où l'on peut bâtir
		expect(findByShortcut(atMine, "r")?.run).toBeDefined(); // sur la mine : récolter ici
	});

	it("le fusillier (dernière unité) ne peut ni récolter ni construire ni s'équiper", () => {
		const g = newGame();
		g.select(-1); // dernière unité : le fusillier
		const m = actionMenu(g);
		expect(findByShortcut(m, "r")).toBeUndefined();
		expect(findByShortcut(m, "c")).toBeUndefined();
		expect(findByShortcut(m, "e")).toBeUndefined();
		expect(findByShortcut(m, "a")).toBeDefined();
	});

	it("sans unité sélectionnée le menu est vide et dit pourquoi", () => {
		const m = actionMenu(newGame());
		expect(m.items).toHaveLength(0);
		expect(m.text).toContain("Aucune unité sélectionnée");
	});
});

describe("construction", () => {
	it("exige d'être sur le campement, coûte des ressources et se rembourse si on arrête", () => {
		const g = newGame();
		g.select(1);
		g.state.stock.gold = 3;
		expect(buildProblem(g, selectedUnit(g)!, "ferme")).toContain("il manque"); // le coût est vérifié avant le trajet
		atField(g);
		expect(buildProblem(g, selectedUnit(g)!, "ferme")).toContain("il manque");
		rich(g);
		g.goTo("mine-or");
		expect(buildProblem(g, selectedUnit(g)!, "ferme")).toBeNull(); // plus besoin d'être sur place : l'ouvrier ira

		const h = newGame();
		rich(h);
		h.select(1);
		atField(h);
		h.build("ferme");
		expect(h.state.stock.gold).toBe(990);
		expect(selectedUnit(h)!.task?.type).toBe("build");
		h.stop();
		expect(h.state.stock.gold).toBe(1000); // remboursé
		expect(selectedUnit(h)!.task).toBeNull();
	});

	it("limite le nombre de bâtiments par type (3 fermes, 1 caserne) et compte les emplacements", () => {
		const g = newGame(new MemoryStore(), calmData());
		rich(g);
		g.select(1);
		for (let n = 1; n <= 3; n++) {
			atField(g);
			g.build("ferme");
			run(g, 5.2);
			expect(g.world.buildings.filter((b) => b === "ferme")).toHaveLength(n);
		}
		expect(buildProblem(g, selectedUnit(g)!, "ferme")).toMatch(/Plus d'emplacement.*3 sur 3/);
		g.goTo("campement");
		run(g, 4.4);
		g.build("caserne");
		run(g, 8.2);
		expect(buildProblem(g, selectedUnit(g)!, "caserne")).toMatch(/1 sur 1/);
	});

	it("une ferme augmente la population maximale selon la fertilité de la carte (pomme de terre)", () => {
		const g = newGame();
		rich(g);
		expect(g.getView().supplyText).toBe("Population : 4 sur 4 (pommes de terre).");
		g.select(1);
		atField(g);
		g.build("ferme");
		run(g, 5.2);
		expect(g.getView().supplyText).toBe("Population : 4 sur 5 (pommes de terre).");
	});

	it("un ouvrier qui construit ne peut pas être déplacé", () => {
		const g = newGame();
		rich(g);
		g.select(1);
		atField(g);
		g.build("ferme");
		g.goTo("mine-or");
		expect(selectedUnit(g)!.path).toHaveLength(0);
	});
});

describe("évènement des loups et jokers", () => {
	it("propose combattre, joker et fuir ; le joker est dépensé et évite l'attaque", () => {
		const g = newGame();
		g.state.jokers.viande = 1; // le test ne dépend pas du stock de départ (game.json)
		run(g, 30.2);
		expect(prompt(g)?.title).toBe("Attaque de loups !");
		const labels = prompt(g)!.options;
		expect(labels).toHaveLength(3);
		expect(labels[1]).toContain("Stock de viande");
		g.answerPrompt(1);
		expect(g.state.jokers.viande).toBe(0);
		expect(prompt(g)).toBeNull();
		expect(g.world.units).toHaveLength(4);
	});

	it("ne propose pas le joker quand il n'y en a plus", () => {
		const g = newGame();
		g.state.jokers.viande = 0;
		run(g, 30.2);
		expect(prompt(g)!.options).toHaveLength(2);
	});

	it("fuir fait perdre un ouvrier", () => {
		const g = newGame();
		run(g, 30.2);
		g.answerPrompt(lastOption(g));
		expect(g.world.units.filter((u) => u.kind === "ouvrier")).toHaveLength(1);
		expect(g.state.log.join(" ")).toContain("est perdu");
	});

	it("on peut combattre et gagner, sans perte", () => {
		const g = newGame();
		run(g, 30.2);
		g.answerPrompt(0);
		for (let i = 0; i < 40 && prompt(g) && prompt(g)!.title !== "Victoire !"; i++) g.answerPrompt(0);
		expect(prompt(g)?.title).toBe("Victoire !");
		g.answerPrompt(0);
		expect(prompt(g)).toBeNull();
		expect(g.world.units).toHaveLength(4);
	});
});

describe("scénarios et récompenses", () => {
	it("enchaîne base -> survie -> base, et la récompense du scénario donne un revenu", () => {
		const g = newGame();
		rich(g);
		g.select(1);
		atField(g);
		g.build("ferme");
		run(g, 5.2);
		expect(prompt(g)?.title).toBe("Objectif accompli !");
		g.answerPrompt(0);
		expect(g.getView().scenarioName).toBe("Scénario 1 : Survie");
		expect(g.world.units).toHaveLength(6);
		expect(g.getView().supplyText).toBe("Population : 6 sur 6 (foin).");

		run(g, 10.2);
		expect(prompt(g)?.title).toBe("Scénario terminé !");
		expect(prompt(g)?.text).toContain("Récompense : 10 or toutes les 60 secondes");
		g.answerPrompt(0);
		if (prompt(g)?.title.startsWith("Retour à")) g.answerPrompt(0); // nouvelle phase de la base
		expect(g.getView().scenarioName).toBe("La Base");
		expect(g.state.incomes).toHaveLength(1);

		// Le joker éloigne les loups (à 30 s de la base) ; puis le revenu tombe 1 fois par minute
		run(g, 26); // la base reprend son temps (5 s) : les loups arrivent à 30 s
		expect(prompt(g)?.title).toBe("Attaque de loups !");
		g.answerPrompt(1);
		const incomes: string[] = [];
		g.onEvent((e) => {
			if (e.type === "note" && e.cue === "income") incomes.push(e.text);
		});
		run(g, 60);
		expect(incomes).toHaveLength(1);
		expect(incomes[0]).toContain("Survie");
		expect(g.flows().some((f) => f.source.includes("Survie") && f.frequency === "toutes les 60 s")).toBe(true);
	});

	it("le tableau des flux montre les récoltes (entrant) et les constructions (sortant)", () => {
		const g = newGame();
		// de quoi construire, SANS dépasser la capacité du campement (100) : un stock plein refuse la récolte
		g.state.stock.gold = 50;
		g.state.stock.wood = 50;
		g.select(1);
		atField(g);
		g.build("ferme");
		g.select(1);
		g.harvest("mine-or");
		const rows = g.flows();
		expect(rows.find((r) => r.direction === "Sortant")?.source).toContain("Ferme");
		expect(rows.find((r) => r.direction === "Entrant")?.frequency).toContain("aller-retour");
	});
});

describe("sauvegardes", () => {
	it("autosave01, 02, 03 en boucle toutes les 2 minutes ; la 4e écrase la 1re", () => {
		const store = new MemoryStore();
		const g = newGame(store);
		g.state.jokers.viande = 0;
		const answers = () => {
			if (prompt(g)) g.answerPrompt(lastOption(g)); // fuir si les loups attaquent
		};
		const runAnswering = (s: number) => {
			for (let i = 0; i < Math.round(s / 0.2); i++) {
				g.tick(0.2);
				answers();
			}
		};
		runAnswering(121);
		expect(g.saves.list().map((m) => m.name)).toEqual(["autosave01"]);
		runAnswering(120);
		runAnswering(120);
		expect(
			g.saves
				.list()
				.map((m) => m.name)
				.sort(),
		).toEqual(["autosave01", "autosave02", "autosave03"]);
		expect(JSON.parse(store.get("steamrts:meta")!).nextAutosave).toBe(1);
		runAnswering(120); // la 4e
		expect(g.saves.list()).toHaveLength(3); // toujours 3 : la 1re a été écrasée
		expect(JSON.parse(store.get("steamrts:meta")!).nextAutosave).toBe(2);
	});

	it("sauvegarde manuelle nommée puis chargement : l'état est restauré", () => {
		const g = newGame();
		g.state.stock.gold = 42;
		g.select(1);
		g.saveAs("  Ma   partie ");
		expect(g.saves.list().map((m) => m.name)).toEqual(["Ma partie"]);
		g.state.stock.gold = 0;
		g.load("manual:ma partie");
		expect(g.state.stock.gold).toBe(42);
		expect(g.world.def.name).toBe("La Base"); // la définition du scénario est recollée
		expect(g.getView().selected?.name).toBe("Ouvrier 1");
	});

	it("refuse les noms réservés et demande confirmation avant d'écraser", () => {
		const g = newGame();
		g.saveAs("autosave09");
		expect(g.saves.list()).toHaveLength(0);
		g.saveAs("essai");
		g.saveAs("essai");
		expect(prompt(g)?.title).toBe("Écraser la sauvegarde ?");
		g.answerPrompt(1); // annuler
		expect(g.saves.list()).toHaveLength(1);
	});

	it("charge une sauvegarde après confirmation", () => {
		const g = newGame();
		g.state.stock.wood = 7;
		g.saveAs("bois");
		g.state.stock.wood = 0;
		g.confirmLoad("manual:bois");
		expect(prompt(g)?.title).toBe("Charger la sauvegarde ?");
		g.answerPrompt(0);
		expect(g.state.stock.wood).toBe(7);
	});
});

describe("outils et rythme de récolte", () => {
	const gold = (g: Game, seconds: number) => {
		if (!g.getView().selected) g.select(1); // sinon on garde l'ouvrier déjà sélectionné (et équipé)
		g.harvest("mine-or");
		run(g, seconds);
		return g.state.stock.gold;
	};

	it("sans outil : 1 or toutes les 10 s de récolte, capacité 1 (14 s avec les trajets)", () => {
		expect(gold(newGame(), 15.6)).toBe(1);
	});

	it("un sac (capacité x2) : l'ouvrier rapporte 2 or par voyage, en 2 x 10 s + trajets", () => {
		const g = newGame();
		g.state.stock.wood = 3;
		g.select(1);
		g.equip("sac");
		expect(g.state.stock.wood).toBe(0);
		expect(selectedUnit(g)!.tools).toEqual(["hache", "pioche", "sac"]);
		expect(g.getView().selected?.status).not.toContain("équipé"); // plus lu à la sélection : touche X
		g.harvest("mine-or");
		run(g, 23);
		expect(g.state.stock.gold).toBe(0);
		run(g, 2);
		expect(g.state.stock.gold).toBe(2); // 2 + 20 + 2 = 24 s
	});

	it("une pioche (vitesse x2) : 5 s par or au lieu de 10", () => {
		const g = newGame();
		g.state.stock.wood = 5;
		g.select(1);
		g.equip("pioche-acier");
		expect(gold(g, 10.6)).toBe(1); // 2 + 5 + 2 = 9 s (au lieu de 14)
	});

	it("sac + pioche : capacité 2 et vitesse 2 se cumulent", () => {
		const g = newGame();
		g.state.stock.wood = 8;
		g.select(1);
		g.equip("sac");
		g.equip("pioche-acier");
		expect(gold(g, 15.6)).toBe(2); // 2 + 2 x 5 + 2 = 14 s pour 2 or (sans outil : 28 s)
		const row = g.flows().find((f) => f.direction === "Entrant");
		expect(row?.quantity).toBe("+2 or");
	});

	it("un gisement peut avoir son propre rythme (gatherSeconds du scénario)", () => {
		const data = classicData();
		data.scenarios.base.resources[0].gatherSeconds = 4; // mine riche
		const g = newGame(new MemoryStore(), data);
		expect(gold(g, 8.4)).toBe(1); // 2 + 4 + 2
	});

	it("un outil ne se prend pas deux fois pour le même emplacement, ni loin du campement, ni sans ressources", () => {
		const g = newGame();
		g.select(1);
		const u = selectedUnit(g)!;
		expect(toolProblem(g, u, "sac")).toContain("il manque 3 bois");
		g.state.stock.wood = 20;
		g.equip("sac");
		expect(toolProblem(g, u, "sac")).toContain("a déjà : sac");
		g.goTo("mine-or");
		expect(toolProblem(g, u, "pioche-acier")).toContain("doit être sur la case du campement");
		expect(g.state.stock.wood).toBe(17); // seul le sac a été payé
	});

	it("le menu F2 ne propose « Améliorations » que si on peut en acheter une, et de n'importe où", () => {
		const g = newGame();
		g.select(1);
		expect(findByShortcut(actionMenu(g), "e")).toBeUndefined(); // pas de bois
		g.state.stock.wood = 5;
		const item = findByShortcut(actionMenu(g), "e");
		expect(item?.submenu?.().items).toHaveLength(4); // sac, hache en acier, pioche en acier, bottes
		g.goTo("mine-or");
		run(g, 2.2);
		expect(findByShortcut(actionMenu(g), "e")).toBeDefined(); // les améliorations s'achètent aussi loin du campement
	});
});
