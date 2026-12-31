/*
 * ÉTAT INITIAL — fabrique les mondes et la partie de départ à partir des données JSON.
 */
import { parseCell } from "./grid";
import { initialDiscovered, initialVeils, isDiscovered } from "./systems/discovery";
import { heroInit, unitName } from "./systems/heroes/state";
import { pickUnitGender } from "./gender";
import { startKit } from "./systems/inventory";
import { emptyStory } from "./systems/story";
import { terrainPlaces } from "./terrain";
import type { GameData, GameState, Place, ScenarioDef, Stock, Unit, World } from "./types";
import { t } from "../i18n";

/** Numéro de format des sauvegardes. À incrémenter si la forme de GameState change (voir save/serialize.ts). */
export const SAVE_VERSION = 5;

/**
 * Crée une carte à partir d'un scénario : unités sur le campement (avec leur équipement de départ), ressources à leurs cases,
 * cases connues au départ et vapeur des cases inconnues (voir systems/discovery.ts).
 */
export function createWorld(def: ScenarioDef, data: GameData, rng?: () => number): World {
	const town = parseCell(def.town);
	const units: Unit[] = [];
	for (const [kind, count] of Object.entries(def.units)) {
		for (let i = 1; i <= count; i++) {
			const gender = pickUnitGender(data, kind, rng);
			units.push({
				id: `${kind}-${i}`,
				kind,
				name: unitName(data, kind, i, gender),
				gender,
				cell: { ...town },
				path: [],
				stepLeft: 0,
				carrying: null,
				task: null,
				tools: startKit(data, kind),
				...heroInit(data, kind),
			});
		}
	}
	const discovered = initialDiscovered(def);
	return {
		id: def.id,
		def,
		time: 0,
		town,
		townLevel: 1,
		discovered,
		veils: initialVeils(def, discovered),
		resources: def.resources.map((r) => ({ id: r.id, name: r.name, kind: r.kind, cell: parseCell(r.cell), amount: r.amount })),
		units,
		buildings: [],
		stock: emptyStock(data),
		fired: [],
		objectiveDone: false,
		selected: null, // au début, aucune unité n'est sélectionnée
	};
}

/** Un stock à zéro pour chaque ressource. */
export const emptyStock = (data: GameData): Stock => Object.fromEntries(Object.keys(data.resources).map((k) => [k, 0]));

/**
 * Le stock est PROPRE À CHAQUE CARTE (world.stock). `state.stock` désigne celui de la carte en cours : c'est un alias
 * (non sauvegardé à part, les cartes le sont) qui suit `currentId`, donc tout le code qui lit `state.stock` reste valable.
 */
export function bindStock(state: Omit<GameState, "stock">): GameState {
	Object.defineProperty(state, "stock", {
		get(this: GameState): Stock {
			return this.worlds[this.currentId].stock;
		},
		set(this: GameState, value: Stock) {
			this.worlds[this.currentId].stock = value;
		},
		enumerable: false,
		configurable: true,
	});
	return state as GameState;
}

/** Nouvelle partie : stock et jokers de départ (game.json), première carte. */
export function createInitialState(data: GameData, rng?: () => number): GameState {
	const first = data.scenarios[data.game.startScenario];
	const world = createWorld(first, data, rng);
	world.stock = { ...world.stock, ...data.game.startStock }; // le stock de départ est celui de la première carte
	return bindStock({
		version: SAVE_VERSION,
		currentId: first.id,
		worlds: { [first.id]: world },
		jokers: { ...data.game.startJokers },
		incomes: [],
		log: [],
		playTime: 0,
		story: emptyStory(),
	});
}

/**
 * Lieux d'intérêt navigables (le "graphe") : le campement, chaque ressource, puis les terrains
 * qui sont des lieux (le champ fertile). L'ordre compte : les raccourcis chiffrés des menus le suivent.
 * Seuls les lieux sur des cases DÉCOUVERTES sont proposés.
 * Le nom « Campement » est dans src/locales/<langue>/places.json ; les autres viennent des données du scénario.
 */
export function listPlaces(w: World): Place[] {
	return [
		{ id: "campement", label: t("places:town"), cell: w.town },
		...w.resources.filter((r) => isDiscovered(w, r.cell)).map((r) => ({ id: r.id, label: r.name, cell: r.cell })),
		...terrainPlaces(w).filter((p) => isDiscovered(w, p.cell)),
	];
}
