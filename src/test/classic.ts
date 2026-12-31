/*
 * LE DÉPART DE TEST, à partir de données données (voir fixtures.ts pour l'usage normal).
 * Ce fichier n'importe PAS les données du jeu : un `vi.mock("../data", …)` peut l'appeler sans créer de cercle.
 */
import type { GameData } from "../engine/types";

/**
 * Une COPIE de `base` avec le départ de test : 2 ouvriers, 1 fantassin, 1 fusillier, stock à 0, groupes de 4, loups à 30 s.
 * `groups: false` : les soldats restent des unités seules (comme avant les groupes) : Alt + flèche les choisit un par un.
 */
export function classicOf(base: GameData, options: { groups?: boolean } = {}): GameData {
	const d = structuredClone(base);
	d.game.startStock = {};
	d.game.combat.rows = { front: 3, back: 1 };
	const scenario = d.scenarios.base as GameData["scenarios"][string] & {
		terrain?: { id: string; kind: string; cells: string[] }[];
		tiles?: { id: string; cell: string; text?: string }[];
	};
	const gold = scenario.resources.find((r) => r.kind === "gold")!;
	const wood = scenario.resources.find((r) => r.kind === "wood")!;
	scenario.width = 6;
	scenario.height = 8;
	scenario.town = "C3";
	scenario.discovered = ["A1:E5"];
	scenario.defaultVeil = "vapeur-legere";
	scenario.veils = [{ kind: "vapeur-epaisse", cells: ["F4:F6"] }];
	scenario.exploration = { radius: 0 };
	scenario.resources = [
		{ ...gold, id: "mine-or", cell: "B2" },
		{ ...wood, id: "bois", cell: "D2" },
		{ ...gold, id: "mine-or-2", cell: "C7" },
		...["E1", "E2", "E3"].map((cell, i) => ({ ...wood, id: `foret-${i + 1}`, cell })),
	];
	scenario.terrain = [
		{ id: "riviere", kind: "riviere", cells: ["A1", "A2"] },
		{ id: "champ", kind: "champ", cells: ["A3"] },
		{ id: "foret", kind: "foret", cells: ["E1:E3"] },
		{ id: "riviere-sud", kind: "riviere", cells: ["E7"] },
	];
	scenario.tiles = [{ id: "fixture-tile", cell: "A1", text: "Tuile de test." }];
	scenario.units = { ouvrier: 2, fantassin: 1, fusillier: 1 };
	scenario.objectives = [{ type: "build", building: "ferme" }];
	scenario.events = [{ id: "loups-1", event: "attaque-loups", at: 30 }];
	scenario.next = "survie";
	scenario.rewards = [];
	for (const kind of ["ouvrier", "fantassin", "fusillier"]) d.units[kind].food = 1;
	if (options.groups === false) for (const kind of ["fantassin", "fusillier"]) d.units[kind].groupable = false;
	delete scenario.nextBy;
	d.town[0].storage = { gold: 100, wood: 100, stone: 100, "*": 10 };
	const treasury = d.buildings.tresorerie;
	for (const effect of treasury.effects ?? []) if (effect.type === "storage") effect.amount.gold = 100;
	for (const b of Object.values(d.buildings)) for (const e of b.effects ?? []) if (e.type === "recruit") delete e.requires;
	return d;
}
