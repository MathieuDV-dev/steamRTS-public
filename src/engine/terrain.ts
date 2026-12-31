/*
 * TERRAIN — ce qui est « posé » sur les cases d'une carte : rivière, champ fertile, forêt…
 *  - les TYPES de terrain (lettre, franchissable ?, vitesse, bâtiments autorisés) : src/data/json/terrains.json
 *  - les ZONES d'une carte (quelles cases) : src/data/json/scenarios/*.json > terrain
 * Fonctions pures, sans état. Pour un nouveau terrain : une entrée dans terrains.json, puis une zone dans un scénario.
 */
import raw from "../data/json/terrains.json";
import { localizeTerrains } from "../data/localize";
import { buildPath, cellLabel, expandCells, parseCell } from "./grid";
import type { AmbientView, Cell, Id, Place, ScenarioDef, World } from "./types";

export interface TerrainDef {
	label: string;
	letter: string;
	walkable: boolean;
	moveFactor: number;
	/** Apparaît dans « Aller vers ». */
	place?: boolean;
	/** Bâtiments qui se construisent SUR ce terrain. */
	buildable?: Id[];
	/** Phrase dite quand une unité ne peut pas passer. */
	blockedText?: string;
	/** Son d'ambiance en boucle (public/sounds/<nom>.ogg), entendu à proximité de ces cases (ex. rivière : "riviere"). */
	sound?: string;
	/** Distance en cases à laquelle on cesse de l'entendre (défaut : game.json > audio.hearRange). */
	soundRange?: number;
}

export interface TerrainZone {
	id: Id;
	kind: Id;
	name?: string;
	/** Cases, ex. ["A1", "A2"]. */
	cells: string[];
	/** Remplace le son d'ambiance du type de terrain pour cette zone (chaîne vide : aucun son). */
	sound?: string;
	soundRange?: number;
}

export interface TerrainView {
	cell: Cell;
	kind: Id;
	letter: string;
	label: string;
}

/** Les types de terrain (les clés qui commencent par _ sont des commentaires). */
export const TERRAINS: Record<Id, TerrainDef> = Object.fromEntries(
	Object.entries(raw)
		.filter(([key]) => !key.startsWith("_"))
		.map(([k, v]) => [k, { ...(v as object) }]),
) as unknown as Record<Id, TerrainDef>;
localizeTerrains(TERRAINS); // label et blockedText : src/locales/<langue>/terrains.json

/** Les zones de terrain d'un scénario (aucune si le scénario n'en déclare pas). */
const zoneCache = new WeakMap<ScenarioDef, TerrainZone[]>();
export const zonesOf = (def: ScenarioDef): TerrainZone[] => {
	let zones = zoneCache.get(def);
	if (!zones) {
		const raw = (def as ScenarioDef & { terrain?: TerrainZone[] }).terrain ?? [];
		zones = raw.map((z) => ({ ...z, cells: expandCells(z.cells) })); // ["E1:E3"] -> ["E1", "E2", "E3"]
		zoneCache.set(def, zones);
	}
	return zones;
};

/** Le terrain posé sur cette case, s'il y en a un. */
export function terrainAt(w: World, cell: Cell): { zone: TerrainZone; def: TerrainDef } | undefined {
	const label = cellLabel(cell);
	for (const zone of zonesOf(w.def)) {
		const def = TERRAINS[zone.kind];
		if (def && zone.cells.includes(label)) return { zone, def };
	}
	return undefined;
}

export const isWalkable = (w: World, cell: Cell): boolean => terrainAt(w, cell)?.def.walkable !== false;
export const moveFactorAt = (w: World, cell: Cell): number => terrainAt(w, cell)?.def.moveFactor ?? 1;

/** Première case infranchissable sur la route en ligne droite de `from` à `to` (undefined = route libre). */
export const blockedCell = (w: World, from: Cell, to: Cell): Cell | undefined => buildPath(from, to).find((c) => !isWalkable(w, c));

/** Types de terrain sur lesquels ce bâtiment se construit (liste vide = il se construit au campement). */
export const buildSites = (building: Id): Id[] =>
	Object.entries(TERRAINS)
		.filter(([, t]) => t.buildable?.includes(building))
		.map(([kind]) => kind);

/** Lieux d'« Aller vers » fournis par les terrains (ex. le champ fertile). */
export function terrainPlaces(w: World): Place[] {
	return zonesOf(w.def)
		.filter((z) => TERRAINS[z.kind]?.place && z.cells.length > 0)
		.map((z) => ({ id: z.id, label: z.name ?? TERRAINS[z.kind].label, cell: parseCell(z.cells[0]) }));
}

/** Une entrée par case de terrain, pour la carte visuelle. */
export function terrainViews(w: World): TerrainView[] {
	return zonesOf(w.def).flatMap((z) => {
		const def = TERRAINS[z.kind];
		return def ? z.cells.map((c) => ({ cell: parseCell(c), kind: z.kind, letter: def.letter, label: def.label })) : [];
	});
}

/** Les sons d'ambiance des zones de terrain (un par zone qui en a un). Le filtre des cases découvertes est fait par la vue. */
export function terrainAmbience(w: World, defaultRange: number): AmbientView[] {
	return zonesOf(w.def).flatMap((z) => {
		const def = TERRAINS[z.kind];
		const sound = z.sound ?? def?.sound;
		if (!sound || z.cells.length === 0) return [];
		return [{ key: z.id, sound, cells: z.cells.map(parseCell), range: z.soundRange ?? def?.soundRange ?? defaultRange }];
	});
}
