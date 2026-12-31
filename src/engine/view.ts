/*
 * VUE — construit l'objet `GameView` que l'interface lit (jamais modifié par elle).
 * C'est la frontière entre le moteur et React : l'UI ne touche ni à GameState ni aux systèmes.
 * Ce qui est sur une case inconnue (ressource, terrain) n'est pas dans la vue : la carte visuelle ne le montre pas.
 */
import { describeJokers, describeObjective, describeStock, describeUnit } from './describe';
import type { Game } from './game';
import { isDiscovered, mapCells } from './systems/discovery';
import { activityOf } from './systems/movement';
import { describeSupply } from './systems/supply';
import { cursorCell } from './commands/cursor';
import { selectedGroup, membersOf } from './systems/groups';
import { terrainAmbience, terrainViews } from './terrain';
import type { TerrainView } from './terrain';
import type { GameView, Unit, UnitSounds, UnitView } from './types';

/** La vue du jeu + les cases de terrain (rivière, champ, forêt) pour la carte visuelle. */
export type GameViewWithTerrain = GameView & { terrain: TerrainView[] };

export function buildView(game: Game, frozen: boolean, prompt: GameView['prompt']): GameViewWithTerrain {
  const w = game.world;
  const known = new Set(w.discovered);
  const group = selectedGroup(w);
  const inGroup = new Set(group ? membersOf(w, group).map((u) => u.id) : []);
  const hearRange = game.data.game.audio.hearRange ?? 4;
  const sounds = (u: Unit): UnitSounds => {
    const base = game.data.units[u.kind].sounds ?? {};
    // Le son de la récolte dépend de la ressource (le bois : la hache), celui du chantier du bâtiment construit.
    if (u.task?.type === 'harvest' && u.task.phase === 'gathering') {
      const resourceId = u.task.resourceId;
      const node = w.resources.find((r) => r.id === resourceId);
      const own = node ? game.data.resources[node.kind]?.sounds?.gather : undefined;
      return own ? { ...base, gather: own } : base;
    }
    if (u.task?.type === 'build') {
      const own = game.data.buildings[u.task.building]?.sounds?.build;
      return own ? { ...base, build: own } : base;
    }
    return base;
  };
  const units: UnitView[] = w.units.map((u, i) => ({
    id: u.id,
    name: u.name,
    kind: u.kind,
    cell: { ...u.cell },
    moving: u.path.length > 0,
    activity: activityOf(u),
    status: describeUnit(game, u),
    selected: i === w.selected,
    inSelection: i === w.selected || inGroup.has(u.id),
    sounds: sounds(u),
  }));
  const lead = group ? membersOf(w, group)[0] : undefined;
  const listener = units.find((u) => u.selected)?.cell ?? (lead ? { ...lead.cell } : null);
  const cursor = cursorCell(game);
  return {
    scenarioName: w.def.name,
    width: w.def.width,
    height: w.def.height,
    unknownCells: mapCells(w.def).filter((label) => !known.has(label)),
    time: w.time,
    stock: { ...game.state.stock },
    stockText: `${describeStock(game)} ${describeJokers(game)}`,
    supplyText: describeSupply(game),
    paused: game.paused,
    frozen,
    objective: describeObjective(game),
    town: { ...w.town },
    buildings: [...w.buildings],
    resources: w.resources
      .filter((r) => isDiscovered(w, r.cell))
      .map((r) => ({ id: r.id, name: r.name, kind: r.kind, cell: { ...r.cell }, amount: r.amount })),
    units,
    selected: units.find((u) => u.selected) ?? null,
    listener,
    cursor: cursor ? { ...cursor } : null,
    // Un son d'ambiance ne trahit pas une case inconnue : seules les cases découvertes comptent
    ambient: terrainAmbience(w, hearRange)
      .map((a) => ({ ...a, cells: a.cells.filter((c) => isDiscovered(w, c)) }))
      .filter((a) => a.cells.length > 0),
    prompt,
    log: game.state.log.slice(-200),
    terrain: terrainViews(w).filter((t) => isDiscovered(w, t.cell)),
  };
}
