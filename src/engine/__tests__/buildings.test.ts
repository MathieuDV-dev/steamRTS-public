import { describe, expect, it } from "vitest";
import { checkContent } from "../../data/checkContent";
import { GAME_DATA } from "../../data";
import { classicData } from "../../test/fixtures";
import { exportState, importState } from "../../save/serialize";
import { MemoryStore } from "../../save/storage";
import { createCheats } from "../cheats";
import { selectedUnit } from "../commands/orders";
import { Game } from "../game";
import { inventoryMenu } from "../inventoryMenu";
import { buildMenu, type Menu } from "../menus";
import { createInitialState, createWorld } from "../state";
import { buildProblem } from "../systems/construction";
import { depositIfAtTown } from "../systems/harvest";
import { giveProblem, unequipProblem } from "../systems/itemRules";
import { recruitProblem, recruitableKinds } from "../systems/recruit";
import { addStock, storageCap } from "../systems/storage";
import { explainStat } from "../systems/stats";
import { workStats } from "../systems/tools";
import { routeProblem, stepFn } from "../systems/travel";

/** Données sans évènement, sans objectif atteignable, avec de la population de reste, et une seule forêt en D2. */
const testData = () => {
	const d = classicData();
	const base = d.scenarios.base as typeof d.scenarios.base & { terrain?: unknown };
	base.objectives = [{ type: "survive", duration: 99999 }];
	base.events = [];
	base.baseSupply = 20;
	base.terrain = [{ id: "bois-test", kind: "foret", cells: ["D2"] }];
	return d;
};
const newGame = (data = testData()) => {
	const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0); // écran de départ
	return g;
};
const run = (g: Game, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2);
};
const D2 = { x: 3, y: 1 }; // forêt (testData)
const D3 = { x: 3, y: 2 }; // terrain libre, à côté du campement C3
/** Tous les libellés d'un menu et de ses sous-menus. */
const labelsOf = (m: Menu): string => [m.text ?? "", ...(m.tabs ?? []).flatMap((tab) => tab.items.map((i) => i.label)), ...m.items.flatMap((i) => [i.label, i.submenu ? labelsOf(i.submenu()) : ""])].join(" | ");

describe("stockage", () => {
	it("le campement stocke 100 or, 100 bois, 100 pierre, et 10 de chaque autre ressource", () => {
		const data = testData();
		data.resources.rouage = { label: "rouage", gatherSeconds: 5, value: 1 };
		const g = newGame(data);
		expect(storageCap(g, "gold")).toBe(100);
		expect(storageCap(g, "wood")).toBe(100);
		expect(storageCap(g, "stone")).toBe(100);
		expect(storageCap(g, "rouage")).toBe(10);
	});

	it("addStock s'arrête à la capacité et dit ce qui est perdu", () => {
		const g = newGame();
		g.state.stock.gold = 95;
		expect(addStock(g, "gold", 10)).toEqual({ added: 5, lost: 5 });
		expect(g.state.stock.gold).toBe(100);
	});

	it("l'entrepôt ajoute 100 de tout sauf l'or ; la trésorerie ajoute de l'or", () => {
		const g = newGame();
		g.world.buildings.push("entrepot");
		expect(storageCap(g, "wood")).toBe(200);
		expect(storageCap(g, "stone")).toBe(200);
		expect(storageCap(g, "gold")).toBe(100);
		g.world.buildings.push("tresorerie");
		expect(storageCap(g, "gold")).toBe(600);
	});

	it("un ouvrier dont le stock est plein garde sa charge et s'arrête, sans rien perdre", () => {
		const g = newGame();
		const u = g.world.units[0];
		u.carrying = { kind: "wood", amount: 10 };
		u.task = { type: "harvest", resourceId: "bois", phase: "toTown", timer: 0, duration: 0 };
		g.state.stock.wood = 95;
		depositIfAtTown(g, u);
		expect(g.state.stock.wood).toBe(100);
		expect(u.carrying).toEqual({ kind: "wood", amount: 5 });
		expect(u.task).toBeNull();
		g.world.buildings.push("entrepot"); // de la place : il peut déposer le reste
		depositIfAtTown(g, u);
		expect(g.state.stock.wood).toBe(105);
		expect(u.carrying).toBeNull();
	});

	it("construire un entrepôt avec un ouvrier augmente bien la capacité", () => {
		const g = newGame();
		g.state.stock.wood = 50;
		g.select(1);
		g.build("entrepot");
		run(g, 8.4);
		expect(g.world.buildings).toContain("entrepot");
		expect(storageCap(g, "wood")).toBe(200);
	});
});

describe("bâtiments accessibles", () => {
	it("la trésorerie n'est ni proposée ni lue au niveau 1, puis devient possible au niveau 2", () => {
		const g = newGame();
		g.state.stock.gold = 100;
		g.state.stock.stone = 50;
		g.select(1);
		const u = selectedUnit(g)!;
		expect(buildProblem(g, u, "tresorerie")).toContain("niveau 2");
		expect(labelsOf(buildMenu(g))).not.toContain("Trésorerie");
		g.world.townLevel = 2;
		expect(buildProblem(g, u, "tresorerie")).toBeNull();
		expect(labelsOf(buildMenu(g))).toContain("Trésorerie");
	});
});

describe("guilde des explorateurs et perce-brume", () => {
	it("sans guilde on ne recrute pas de perce-brume ; avec elle, on en recrute un qui se paie", () => {
		const g = newGame();
		g.state.stock.gold = 50;
		g.state.stock.wood = 10;
		expect(recruitableKinds(g)).not.toContain("percebrume"); // les ouvriers, eux, se recrutent au campement
		expect(recruitProblem(g, "percebrume")).toContain("Aucun bâtiment");
		g.world.buildings.push("guilde-explorateurs");
		expect(recruitableKinds(g)).toContain("percebrume");
		const before = g.world.units.length;
		g.recruit("percebrume");
		expect(g.world.units).toHaveLength(before + 1);
		expect(g.world.units.at(-1)!.name).toBe("Perce-brume 1");
		expect(g.state.stock.gold).toBe(30);
		expect(g.state.stock.wood).toBe(5);
		g.recruit("percebrume");
		expect(g.world.units.at(-1)!.name).toBe("Perce-brume 2");
	});

	it("refuse sans ressources", () => {
		const g = newGame();
		g.world.buildings.push("guilde-explorateurs");
		expect(recruitProblem(g, "percebrume")).toContain("il manque");
		const before = g.world.units.length;
		g.recruit("percebrume");
		expect(g.world.units).toHaveLength(before);
	});

	it("il démarre sur sa moto à vapeur : 1,5 (unité) x 1,5 (moto) = 2,25 fois plus vite, et la forêt ne le ralentit pas", () => {
		const g = newGame();
		g.world.buildings.push("guilde-explorateurs");
		g.state.stock.gold = 50;
		g.state.stock.wood = 50;
		g.recruit("percebrume");
		const worker = g.world.units[0];
		const scout = g.world.units.at(-1)!;
		expect(scout.tools).toContain("moto-vapeur");
		expect(stepFn(g, worker)(D3) / stepFn(g, scout)(D3)).toBeCloseTo(2.25);
		expect(stepFn(g, worker)(D2) / stepFn(g, scout)(D2)).toBeCloseTo(3.375); // 1,5 (forêt) x 2,25
	});

	it("il est fragile : 1 point de vie, 1 de dégâts", () => {
		expect(GAME_DATA.units.percebrume.hp).toBe(1);
		expect(GAME_DATA.units.percebrume.attack).toBe(1);
	});

	it("recruter en pause est un ordre noté : Z rend les ressources et retire la recrue", () => {
		const g = newGame();
		g.world.buildings.push("guilde-explorateurs");
		g.state.stock.gold = 50;
		g.state.stock.wood = 50;
		g.select(1); // un ouvrier, sur le campement
		g.togglePause();
		const before = g.world.units.length;
		g.recruit("percebrume");
		expect(g.world.units).toHaveLength(before + 1);
		expect(g.state.stock.gold).toBe(30);
		expect(g.planner.labels()).toHaveLength(1);
		g.undoOrder();
		expect(g.world.units).toHaveLength(before);
		expect(g.state.stock.gold).toBe(50);
		expect(g.state.stock.wood).toBe(50);
		expect(g.planner.labels()).toHaveLength(0);
	});

	it("il traverse la vapeur épaisse, pas les autres", () => {
		const g = newGame();
		g.world.buildings.push("guilde-explorateurs");
		g.state.stock.gold = 50;
		g.state.stock.wood = 50;
		g.recruit("percebrume");
		g.world.discovered = g.world.discovered.filter((c) => c !== "D3");
		g.world.veils.D3 = "vapeur-epaisse";
		expect(routeProblem(g, g.world.units[0], D3)).toContain("vapeur");
		expect(routeProblem(g, g.world.units.at(-1)!, D3)).toBeNull();
	});
});

describe("modificateurs : un bâtiment ajouté par les données seules", () => {
	it("une forge fictive accélère les ouvriers (mul) et augmente leur portage (add), pas les autres", () => {
		const data = testData();
		data.buildings.forge = {
			label: "Forge",
			cost: {},
			seconds: 1,
			effects: [
				{ type: "modifier", stat: "moveSpeed", op: "mul", value: 2, units: ["ouvrier"] },
				{ type: "modifier", stat: "capacity", op: "add", value: 1, units: ["ouvrier"] },
			],
		};
		const g = newGame(data);
		const worker = g.world.units.find((u) => u.kind === "ouvrier")!;
		const soldier = g.world.units.find((u) => u.kind === "fantassin")!;
		const slow = stepFn(g, worker)(D3);
		const soldierBefore = stepFn(g, soldier)(D3);
		expect(workStats(g, worker).capacity).toBe(1);
		g.world.buildings.push("forge");
		expect(stepFn(g, worker)(D3)).toBeCloseTo(slow / 2);
		expect(workStats(g, worker).capacity).toBe(2);
		expect(stepFn(g, soldier)(D3)).toBeCloseTo(soldierBefore);
	});
});

describe("plafond : ce que déposent les récolteurs est limité, ce qu'on reçoit ne l'est pas", () => {
	it("un revenu régulier dépasse le plafond : rien n'est perdu", () => {
		const g = newGame();
		g.state.stock.gold = 150; // déjà au-dessus du plafond (100)
		g.state.incomes.push({ id: "rev", source: "Survie", resource: "gold", amount: 10, everySeconds: 60, timer: 0 });
		run(g, 61);
		expect(g.state.stock.gold).toBe(160);
	});

	it("les cheats dépassent aussi le plafond", () => {
		const g = newGame();
		const before = g.state.stock.gold;
		createCheats(g).addgold(500);
		expect(g.state.stock.gold).toBe(before + 500);
	});

	it("récolter est refusé quand le stock est plein", () => {
		const g = newGame();
		g.state.stock.wood = 100;
		g.select(1);
		g.harvest("bois");
		expect(g.world.units[0].task).toBeNull();
		expect(g.state.log.join(" ")).toContain("Stock plein");
	});

	it("le récolteur qui remplit le stock s'arrête sur le campement et ne vide plus le gisement", () => {
		const g = newGame();
		g.state.stock.wood = 99;
		g.select(1);
		const node = g.world.resources.find((r) => r.id === "bois")!;
		const start = node.amount;
		g.harvest("bois");
		run(g, 30);
		expect(g.state.stock.wood).toBe(100);
		expect(node.amount).toBe(start - 1); // un seul voyage : pas d'allers-retours inutiles
		expect(g.world.units[0].task).toBeNull();
		expect(g.world.units[0].cell).toEqual(g.world.town);
	});
});

describe("stock propre à chaque carte", () => {
	it("chaque carte a son stock, et state.stock désigne celui de la carte en cours", () => {
		const g = newGame();
		g.state.stock.gold = 50;
		const other = Object.values(g.data.scenarios).find((s) => s.id !== "base")!;
		g.state.worlds[other.id] = createWorld(other, g.data);
		g.state.currentId = other.id;
		expect(g.state.stock.gold).toBe(0); // une nouvelle carte démarre à vide
		g.state.stock.gold = 7;
		g.state.currentId = "base";
		expect(g.state.stock.gold).toBe(50);
		const back = importState(JSON.parse(JSON.stringify(exportState(g.state))), g.data);
		expect(back.worlds[other.id].stock.gold).toBe(7);
		expect(back.stock.gold).toBe(50);
	});

	it("une ancienne sauvegarde (stock commun) donne son stock à la carte en cours", () => {
		const raw = exportState(createInitialState(GAME_DATA)) as unknown as {
			version: number;
			stock?: Record<string, number>;
			worlds: Record<string, { stock?: unknown }>;
		};
		raw.version = 4;
		raw.stock = { gold: 33 };
		delete raw.worlds.base.stock;
		const state = importState(raw, GAME_DATA);
		expect(state.version).toBe(5);
		expect(state.stock.gold).toBe(33);
	});
});

describe("objets liés à un type d'unité", () => {
	it("la moto à vapeur ne se retire pas, ne se donne pas, et n'est utilisable que par un perce-brume", () => {
		const g = newGame();
		g.world.buildings.push("guilde-explorateurs");
		g.state.stock.gold = 50;
		g.state.stock.wood = 50;
		g.recruit("percebrume");
		const scout = g.world.units.at(-1)!;
		const worker = g.world.units[0];
		expect(GAME_DATA.tools["moto-vapeur"].bound).toBe(true);
		expect(unequipProblem(g.data, scout, "moto-vapeur")).toContain("lié");
		expect(giveProblem(g.data, scout, worker, "moto-vapeur")).toContain("ne se donne pas");
		expect(unequipProblem(g.data, worker, "hache")).toBeNull(); // un objet ordinaire se retire
	});
});

describe("modificateurs ciblés et détail", () => {
	it("un campement de bûcheron fictif accélère le bois x1,5 pour les ouvriers, pas l'or", () => {
		const data = testData();
		data.buildings.bucheron = {
			label: "Campement de bûcheron",
			cost: {},
			seconds: 1,
			effects: [{ type: "modifier", stat: "workSpeed", op: "mul", value: 1.5, units: ["ouvrier"], resources: ["wood"] }],
		};
		const g = newGame(data);
		const worker = g.world.units[0];
		const wood = workStats(g, worker, "wood").speed;
		const gold = workStats(g, worker, "gold").speed;
		g.world.buildings.push("bucheron");
		expect(workStats(g, worker, "wood").speed).toBeCloseTo(wood * 1.5);
		expect(workStats(g, worker, "gold").speed).toBeCloseTo(gold);
	});

	it("un objet peut ajouter (add) ou multiplier (mul) : (base + add) x mul", () => {
		const data = testData();
		(data.tools as Record<string, unknown>).turbo = {
			label: "Turbo",
			kind: "monture",
			level: 1,
			slot: "turbo",
			cost: {},
			buyable: false,
			modifiers: [
				{ stat: "moveSpeed", op: "add", value: 1 },
				{ stat: "moveSpeed", op: "mul", value: 2 },
			],
		};
		const g = newGame(data);
		const worker = g.world.units[0];
		const slow = stepFn(g, worker)(D3);
		worker.tools.push("turbo");
		expect(stepFn(g, worker)(D3)).toBeCloseTo(slow / 4); // (1 + 1) x 2
	});

	it("explainStat dit d'où vient chaque bonus (source : effet)", () => {
		const g = newGame();
		g.world.buildings.push("guilde-explorateurs");
		g.state.stock.gold = 50;
		g.state.stock.wood = 50;
		g.recruit("percebrume");
		const scout = g.world.units.at(-1)!;
		expect(explainStat(g.data, scout, "moveSpeed", g.world.buildings)).toEqual(["Moto à vapeur : x1,5", "Perce-brume : x1,5"]);
		expect(explainStat(g.data, scout, "terrainPenalty")).toEqual(["Perce-brume : ignore les pénalités de terrain"]);
	});

	it("le menu V propose le détail à la demande, sans le lire tout seul", () => {
		const g = newGame();
		g.world.buildings.push("guilde-explorateurs");
		g.state.stock.gold = 50;
		g.state.stock.wood = 50;
		g.recruit("percebrume");
		g.world.selected = g.world.units.length - 1;
		const menu = inventoryMenu(g);
		expect(menu.text).toContain("Détail des bonus en fin de liste");
		expect(menu.text).not.toContain("Moto à vapeur : x");
		const detail = menu.items.find((i) => i.label.startsWith("Détail de la vitesse"));
		expect(detail?.submenu?.().items.map((i) => i.label)).toContain("Moto à vapeur : x1,5");
	});
});

describe("validation des données", () => {
	const check = (patch: (d: ReturnType<typeof testData>) => void) => {
		const d = testData();
		patch(d);
		return checkContent({ resources: d.resources, units: d.units, buildings: d.buildings, tools: d.tools, levels: d.town });
	};
	it("les vraies données sont valides", () => {
		expect(check(() => undefined)).toEqual([]);
	});
	it("signale une ressource, une statistique, une unité ou un type d’effet inconnus", () => {
		const errors = check((d) => {
			d.buildings.x = {
				label: "X",
				cost: {},
				seconds: 1,
				effects: [
					{ type: "storage", amount: { diamant: 5 } },
					{ type: "modifier", stat: "vol", op: "mul", value: 2 },
					{ type: "modifier", stat: "workSpeed", op: "mul", value: 2, resources: ["mithril"] },
					{ type: "recruit", units: ["dragon"] },
					{ type: "magie" } as never,
				],
			};
		}).join("\n");
		expect(errors).toContain('ressource inconnue "diamant"');
		expect(errors).toContain('statistique inconnue "vol"');
		expect(errors).toContain('ressource inconnue "mithril"');
		expect(errors).toContain('unité inconnue "dragon"');
		expect(errors).toContain('type d\'effet inconnu "magie"');
	});
});
