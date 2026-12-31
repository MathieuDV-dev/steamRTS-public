import { describe, expect, it } from "vitest";
import { GAME_DATA, rawData, rawHeroData } from "../../data";
import { mergeHeroes, withHeroData } from "../../data/heroData";
import { DataError, loadGameData } from "../../data/loader";
import { answerCombat, combatPrompt, createCombat, listFighters } from "../combat";
import type { GameContext } from "../context";
import { Game } from "../game";
import { heroEntries, heroMenu } from "../heroMenu";
import { MemoryStore } from "../../save/storage";
import { createWorld } from "../state";
import { heroModifiers } from "../systems/heroes/modifiers";
import { applyReward } from "../systems/rewards";
import { isHero, levelBonus } from "../systems/heroes/state";
import { groupOf, membersOf, normalizeGroups } from "../systems/groups";
import { superviseOrder } from "../systems/heroes/supervise";
import { nodeProblem, spendPoint } from "../systems/heroes/tree";
import { addXp, discoveryXp, xpNeeded } from "../systems/heroes/xp";
import { statOfData } from "../systems/stats";
import type { GameData, Unit } from "../types";

const data: GameData = GAME_DATA;
const s = data.game.combat;

/** La base du jeu : 2 ouvriers, 2 fantassins, Garreth et un perce-brume. */
const worldWithGarreth = () => createWorld(data.scenarios.base, data);
const garrethOf = (units: Unit[]) => units.find((u) => u.kind === "garreth")!;

/** Un contexte minimal : de quoi dépenser des points et lire ce que le jeu dit. */
function context(world = worldWithGarreth()) {
	const said: string[] = [];
	const ctx = { data, world, state: { stock: {} }, emit: () => undefined, say: (t: string) => void said.push(t), fail: (t: string) => void said.push(t), rng: () => 0.5 } as unknown as GameContext;
	return { ctx, said, world };
}

/** Une vraie partie (la base : 2 ouvriers, 2 fantassins, Garreth, un perce-brume), prête à jouer. */
const newGame = () => {
	const g = new Game(structuredClone(GAME_DATA), { rng: () => 0.5, store: new MemoryStore() });
	g.answerPrompt(0);
	normalizeGroups(g.world, g.data);
	return g;
};

describe("données des héros", () => {
	it("Garreth est un héros valide, avec son fusil lié et la compétence tromblon", () => {
		expect(data.units.garreth.hero?.stamina).toBe(100);
		expect(data.tools["fusil-long-canon"].bound).toBe(true);
		expect(data.skills.tromblon.cost?.stamina).toBe(15);
		expect(data.progression.heroSkills).toContain("se-reposer");
	});

	it("une faute dans l'arbre est signalée avec le fichier et le champ", () => {
		const bad = structuredClone(GAME_DATA);
		bad.units.garreth.hero!.tree.distance.nodes["lunette-precision"].effects = [{ target: "self", stat: "dégâts", op: "add", value: 0.03 }];
		bad.units.garreth.hero!.tree.deplacement.nodes["pied-sur"].requires = [{ node: "inconnu", level: 1 }];
		expect(() => withHeroData(bad, rawHeroData)).toThrow(DataError);
		expect(() => withHeroData(bad, rawHeroData)).toThrow(/heroes\/garreth\.json > hero > lunette-precision : statistique inconnue « dégâts »/);
		expect(() => withHeroData(bad, rawHeroData)).toThrow(/pied-sur : requires « inconnu » n'existe pas/);
	});

	it("un héros qui reprend l'id d'une unité existante est refusé", () => {
		expect(() => mergeHeroes({ garreth: {} }, {}, { garreth: {} })).toThrow(/existe déjà/);
		expect(() => loadGameData(structuredClone(rawData))).not.toThrow();
	});
});

describe("héros sur la carte", () => {
	it("Garreth s'appelle Garreth (pas « Garreth 1 »), débute niveau 1 avec son fusil ; les autres restent numérotés", () => {
		const w = worldWithGarreth();
		const g = garrethOf(w.units);
		expect(g.name).toBe("Garreth");
		expect(g.hero).toMatchObject({ level: 1, xp: 0, points: 0, ranks: {} });
		expect(g.tools).toContain("fusil-long-canon");
		expect(isHero(data, g)).toBe(true);
		expect(w.units.filter((u) => u.kind !== "garreth").every((u) => u.hero === undefined && / \d+$/.test(u.name))).toBe(true);
		expect(g.gender).toBe("neutral");
	});
});

describe("expérience et niveaux", () => {
	it("le barème grandit, puis s'arrête au niveau maximum", () => {
		expect([1, 2, 3].map((l) => xpNeeded(data, l))).toEqual([100, 150, 225]);
		expect(xpNeeded(data, data.progression.maxLevel)).toBeNull();
	});

	it("passer un niveau donne +1 pv, +1 dégât et un point de compétence, et le dit", () => {
		const g = garrethOf(worldWithGarreth().units);
		expect(addXp(data, g, 40)).toBe("Garreth gagne 40 d'expérience, 40 sur 100.");
		const text = addXp(data, g, 70); // 110 : un niveau, 10 d'expérience en plus
		expect(text).toContain("Garreth passe au niveau 2 ! +1 point de vie, +1 dégât.");
		expect(text).toContain("1 point de compétence à dépenser");
		expect(g.hero).toMatchObject({ level: 2, xp: 10, points: 1 });
		expect(levelBonus(data, g)).toEqual({ hp: 1, attack: 1 });
	});

	it("plusieurs niveaux d'un coup, et pas d'expérience pour une unité qui n'est pas un héros", () => {
		const w = worldWithGarreth();
		const g = garrethOf(w.units);
		addXp(data, g, 100 + 150 + 5);
		expect(g.hero).toMatchObject({ level: 3, xp: 5, points: 2 });
		expect(addXp(data, w.units.find((u) => u.kind !== "garreth")!, 50)).toBe("");
	});
});

describe("arbre de compétences", () => {
	it("sans point, rien ne s'apprend ; avec des points, la lunette monte à 3 niveaux puis s'arrête", () => {
		const { ctx, world } = context();
		const g = garrethOf(world.units);
		expect(nodeProblem(data, g, "lunette-precision")).toContain("Pas assez de points");
		g.hero!.points = 5;
		for (let i = 0; i < 3; i++) expect(spendPoint(ctx, g, "lunette-precision")).toBe(true);
		expect(g.hero!.ranks["lunette-precision"]).toBe(3);
		expect(g.hero!.points).toBe(2);
		expect(nodeProblem(data, g, "lunette-precision")).toContain("déjà au maximum");
	});

	it("Pied sûr demande Allure soutenue au niveau 3", () => {
		const { ctx, world } = context();
		const g = garrethOf(world.units);
		g.hero!.points = 10;
		expect(nodeProblem(data, g, "pied-sur")).toContain("Il faut d'abord Allure soutenue, niveau 3");
		for (let i = 0; i < 3; i++) spendPoint(ctx, g, "allure-soutenue");
		expect(nodeProblem(data, g, "pied-sur")).toBeNull();
	});
});

describe("effets de l'arbre sur les statistiques", () => {
	it("la lunette ajoute 3 % de dégâts par niveau (9 % au niveau 3)", () => {
		const { world } = context();
		const g = garrethOf(world.units);
		g.hero!.ranks["lunette-precision"] = 3;
		expect(statOfData(data, g, "damage", 1, [], undefined, heroModifiers(data, world.units, g))).toBeCloseTo(1.09);
	});

	it("l'allure soutenue multiplie la vitesse par 1,1 par niveau, et Pied sûr annule la pénalité de terrain", () => {
		const { world } = context();
		const g = garrethOf(world.units);
		g.hero!.ranks["allure-soutenue"] = 2;
		g.hero!.ranks["pied-sur"] = 1;
		const mods = heroModifiers(data, world.units, g);
		expect(statOfData(data, g, "moveSpeed", 1, [], undefined, mods)).toBeCloseTo(1.21);
		expect(statOfData(data, g, "terrainPenalty", 1, [], undefined, mods)).toBe(0);
		// hors du groupe, personne d'autre n'en profite ; dans le groupe, tout le monde (la vitesse x1,21, pas de pénalité de terrain)
		const soldier = world.units.find((u) => u.kind === "fantassin")!;
		const speed = () => statOfData(data, soldier, "moveSpeed", 1, [], undefined, heroModifiers(data, world.units, soldier));
		g.groupId = "groupe-1";
		expect(speed()).toBe(1);
		soldier.groupId = "groupe-1";
		expect(speed()).toBeCloseTo(1.21);
		expect(statOfData(data, soldier, "terrainPenalty", 1, [], undefined, heroModifiers(data, world.units, soldier))).toBe(0);
	});

	it("la supervision accélère x1,2 les ouvriers de la ressource supervisée, seulement quand le héros est sur place", () => {
		const game = newGame();
		const g = garrethOf(game.world.units);
		const wood = game.world.resources.find((r) => r.kind === "wood")!;
		const worker = game.world.units.find((u) => u.kind === "ouvrier")!;
		worker.task = { type: "harvest", resourceId: wood.id, phase: "gathering", timer: 0, duration: 5 };

		superviseOrder(game, g, wood.id); // pas encore appris
		expect(g.hero!.assignment).toBeNull();
		g.hero!.ranks["supervision-travaux"] = 1;
		superviseOrder(game, g, wood.id); // le groupe de Garreth y va, et Garreth supervisera à l'arrivée
		expect(g.hero!.assignment?.resourceId).toBe(wood.id);
		const speed = () => statOfData(game.data, worker, "workSpeed", 1, [], wood.kind, heroModifiers(game.data, game.world.units, worker));
		expect(speed()).toBe(1); // en route : pas encore sur place
		g.path = [];
		g.cell = { ...wood.cell };
		expect(speed()).toBeCloseTo(1.2);
		worker.task = { ...worker.task, resourceId: "autre" };
		expect(speed()).toBe(1); // un ouvrier qui travaille ailleurs n'en profite pas
	});
});

describe("combat d'un héros", () => {
	const solo = () => createCombat([garrethOf(worldWithGarreth().units)], data, "loup", 3);

	it("le menu du tour des unités ordinaires ne change pas ; celui du héros ajoute Compétences", () => {
		const ordinary = createWorld(data.scenarios.base, data).units;
		expect(combatPrompt(createCombat(ordinary, data, "loup", 2), s).options).toEqual(["Attaquer", "Défendre", "Fuir"]);
		expect(combatPrompt(solo(), s).options).toEqual(["Attaquer", "Compétences", "Défendre", "Fuir"]);
	});

	it("les bonus de groupe comptent aussi au combat : le fantassin du groupe de Garreth ne change pas de dégâts (bonus de vitesse seulement)", () => {
		const w = worldWithGarreth();
		const g = garrethOf(w.units);
		g.hero!.ranks["lunette-precision"] = 3;
		const soldier = w.units.find((u) => u.kind === "fantassin")!;
		const alone = createCombat([soldier], data, "loup", 1).allies[0].attack;
		g.groupId = soldier.groupId = "groupe-1";
		expect(createCombat([soldier, g], data, "loup", 1).allies.find((f) => f.name === soldier.name)!.attack).toBe(alone);
	});

	it("Garreth combat à l'arrière, à distance, avec 100 d'endurance et son bonus de niveau", () => {
		const g = garrethOf(worldWithGarreth().units);
		g.hero!.level = 3;
		const c = createCombat([g], data, "loup", 1);
		expect(c.allies[0]).toMatchObject({ name: "Garreth", row: "back", reach: "ranged", stamina: 100, maxStamina: 100, maxHp: data.units.garreth.hp + 2 });
		expect(listFighters(c, "allies", s)[0]).toContain("endurance 100 sur 100");
	});

	it("le sous-menu liste Tromblon (15 d'endurance) et Se reposer, puis Retour", () => {
		const c = solo();
		answerCombat(c, 1, s, () => 0.5); // Compétences
		const p = combatPrompt(c, s);
		expect(p.title).toBe("Compétences de Garreth");
		expect(p.options).toEqual(["Tromblon, 15 d'endurance, touche toute une ligne", "Se reposer, récupère 50 % de l'endurance", "Retour"]);
		expect(answerCombat(c, 2, s, () => 0.5)).toBeNull(); // Retour
		expect(combatPrompt(c, s).options).toHaveLength(4);
	});

	it("le tromblon touche toutes les unités de la ligne choisie, coûte 15 d'endurance, et laisse l'autre ligne intacte", () => {
		const c = solo();
		answerCombat(c, 1, s, () => 0.5);
		answerCombat(c, 0, s, () => 0.5); // Tromblon : une seule ligne ennemie (3 loups devant) => lancé tout de suite
		expect(c.foes.every((f) => f.hp < f.maxHp)).toBe(true);
		expect(c.allies[0].stamina).toBe(85);
		expect(c.history.join(" ")).toContain("Garreth utilise Tromblon, 3 cibles.");
		expect(c.history.join(" ")).toContain("Garreth, endurance 85 sur 100.");
	});

	it("avec deux lignes ennemies, le tromblon demande laquelle viser, et Retour annule", () => {
		const c = solo();
		c.foes[2].row = "back";
		answerCombat(c, 1, s, () => 0.5);
		answerCombat(c, 0, s, () => 0.5);
		expect(c.choosingTarget).toBe(true);
		const p = combatPrompt(c, s);
		expect(p.title).toBe("Choisir la ligne");
		expect(p.options).toEqual(["Première ligne, 2 ennemis : Loup 1, Loup 2", "Arrière, 1 ennemi : Loup 3", "Retour"]);
		expect(answerCombat(c, 2, s, () => 0.5)).toBeNull(); // Retour : retour au sous-menu Compétences
		expect(combatPrompt(c, s).title).toBe("Compétences de Garreth");
		expect(c.allies[0].stamina).toBe(100);
		answerCombat(c, 0, s, () => 0.5);
		answerCombat(c, 1, s, () => 0.5); // la ligne arrière : un seul loup touché
		expect(c.foes[2].hp).toBeLessThan(c.foes[2].maxHp);
		expect(c.foes[0].hp).toBe(c.foes[0].maxHp);
	});

	it("sans assez d'endurance, le tromblon est refusé sans perdre le tour ; se reposer rend 50 % (sans dépasser 100)", () => {
		const c = solo();
		c.allies[0].stamina = 10;
		answerCombat(c, 1, s, () => 0.5);
		expect(combatPrompt(c, s).options[0]).toContain("endurance insuffisante");
		expect(answerCombat(c, 0, s, () => 0.5)).toBeNull();
		expect(c.history.at(-1)).toContain("pas assez d'endurance");
		expect(c.foes.every((f) => f.hp === f.maxHp)).toBe(true);
		answerCombat(c, 1, s, () => 0.5); // Se reposer
		expect(c.allies[0].stamina).toBe(60);
		expect(c.history.join(" ")).toContain("Garreth se repose.");
		c.allies[0].stamina = 80;
		c.menu = "skills";
		answerCombat(c, 1, s, () => 0.5);
		expect(c.allies[0].stamina).toBe(100);
	});

	it("la lunette de précision augmente ses dégâts de combat", () => {
		const g = garrethOf(worldWithGarreth().units);
		const base = createCombat([g], data, "loup", 1).allies[0].attack;
		g.hero!.ranks["lunette-precision"] = 3;
		expect(createCombat([g], data, "loup", 1).allies[0].attack).toBeCloseTo(base * 1.09);
	});
});

describe("menu de la fiche du héros", () => {
	it("lit le résumé, puis l'arbre : Entrée dépense un point dans la compétence choisie", () => {
		const game = newGame();
		const g = garrethOf(game.world.units);
		const said: string[] = [];
		game.onEvent((e) => void (e.type === "speak" && said.push(String(e.text))));
		const menu = heroMenu(game, g);
		expect(menu.title).toBe("Fiche de Garreth");
		expect(menu.text).toContain("Garreth, niveau 1, expérience 0 sur 100, aucun point de compétence.");
		expect(menu.text).toContain("Garreth ne supervise rien.");
		expect(menu.items.map((i) => i.label)).toEqual(["Compétences de combat…", "Arbre de compétences…"]); // pas de supervision apprise

		const branches = menu.items[1].submenu!();
		expect(branches.items.map((i) => i.label)).toEqual(["Distance, 1 compétence", "Campement, 1 compétence", "Déplacement, 2 compétences"]);
		const distance = branches.items[0].submenu!();
		expect(distance.items[0].label).toBe("Perfectionnement de la lunette de précision, niveau 0 sur 3. +3 % de dégâts, par niveau. Coût : 1 point.");
		distance.items[0].run!(); // aucun point : refusé
		expect(said.at(-1)).toContain("Pas assez de points");
		g.hero!.points = 1;
		distance.items[0].run!();
		expect(said.at(-1)).toContain("Garreth apprend Perfectionnement de la lunette de précision, niveau 1 sur 3. Plus aucun point de compétence.");
	});

	it("on y arrive depuis un héros seul, un groupe qui en compte un, ou la fiche d'une unité ; une unité ordinaire n'a pas de fiche", () => {
		const game = newGame();
		const g = garrethOf(game.world.units);
		const soldier = game.world.units.find((u) => u.kind === "fantassin")!;
		expect(heroEntries(game, [soldier, g, soldier]).map((i) => [i.label, i.shortcut])).toEqual([["Fiche de Garreth…", "h"]]);
		expect(heroEntries(game, [soldier])).toEqual([]);
		expect(heroMenu(game, soldier).items).toHaveLength(0);
	});
});

describe("héros et groupes", () => {
	it("au départ, Garreth rejoint le groupe des deux fantassins", () => {
		const game = newGame();
		const group = groupOf(game.world, garrethOf(game.world.units))!;
		expect(membersOf(game.world, group).map((u) => u.name)).toEqual(["Fantassin 1", "Fantassin 2", "Garreth"]);
	});

	it("le groupe entier combat, héros compris : Garreth à l'arrière, les fantassins devant", () => {
		const game = newGame();
		const group = groupOf(game.world, garrethOf(game.world.units))!;
		const c = createCombat(membersOf(game.world, group), game.data, "loup", 2);
		expect(c.allies.map((f) => [f.name, f.row])).toEqual([["Fantassin 1", "front"], ["Fantassin 2", "front"], ["Garreth", "back"]]);
	});
});

describe("sources d'expérience", () => {
	it("une case découverte rapporte de l'expérience au héros, et une récompense d'évènement à tous les héros de la carte", () => {
		const { ctx, world, said } = context();
		const g = garrethOf(world.units);
		expect(discoveryXp(ctx, g)).toEqual(["Garreth gagne 5 d'expérience, 5 sur 100."]);
		expect(discoveryXp(ctx, world.units.find((u) => u.kind === "ouvrier")!)).toEqual([]);
		applyReward(ctx, { type: "xp", amount: 95 }, world.def);
		expect(said.at(-1)).toContain("Garreth passe au niveau 2 !");
	});
});
