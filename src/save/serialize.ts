/*
 * SÉRIALISATION — transforme l'état de la partie en données JSON, et inversement.
 *
 * Le `GameState` ne contient que des données simples, SAUF `world.def` (le JSON du scénario, qui appartient
 * aux données du jeu et non à la partie). On le retire à l'écriture et on le recolle au chargement depuis
 * les données actuelles : ainsi corriger un scénario (.json) s'applique aussi aux anciennes sauvegardes.
 *
 * Compatibilité : si la forme de GameState change, incrémenter SAVE_VERSION (state.ts) et convertir les
 * anciennes sauvegardes dans `migrate()`.
 */
import { parseCell } from '../engine/grid';
import { SAVE_VERSION, bindStock, emptyStock } from '../engine/state';
import { initialDiscovered, initialVeils } from '../engine/systems/discovery';
import { giveStartKit } from '../engine/systems/inventory';
import { resolveDef } from '../engine/systems/phases';
import type { GameData, GameState, Id, World } from '../engine/types';
import { t } from '../i18n';

export type SaveData = Omit<GameState, 'worlds'> & { worlds: Record<Id, Omit<World, 'def'>> };

export class SaveError extends Error {}

/** Copie profonde de l'état, sans les `def` : prête à être écrite en JSON. */
export function exportState(state: GameState): SaveData {
  const worlds = Object.fromEntries(
    Object.entries(state.worlds).map(([id, w]) => {
      const { def: _def, ...rest } = w; // eslint-disable-line @typescript-eslint/no-unused-vars
      return [id, rest];
    }),
  );
  return JSON.parse(JSON.stringify({ ...state, worlds })) as SaveData;
}

/**
 * Ancien format -> format courant. À chaque changement de la forme de GameState : incrémenter SAVE_VERSION
 * (state.ts) et ajouter ici l'étape de conversion de la version précédente.
 */
function migrate(raw: SaveData): SaveData {
  let save = raw;
  if (save.version === 1) {
    // v1 -> v2 : les unités ont maintenant une liste d'outils (vide).
    for (const w of Object.values(save.worlds ?? {})) for (const u of w.units) u.tools ??= [];
    save = { ...save, version: 2 };
  }
  if (save.version === 2) {
    // v2 -> v3 : équipement de départ et nouvelles ressources de carte (forêt) : complétés dans importState (il faut les données).
    save = { ...save, version: 3 };
  }
  if (save.version === 3) {
    // v3 -> v4 : cases découvertes et vapeur de chaque carte : complétées dans importState (il faut les scénarios).
    save = { ...save, version: 4 };
  }
  if (save.version === 4) {
    // v4 -> v5 : le stock est propre à chaque carte. L'ancien stock commun va à la carte en cours.
    const { stock: old, ...rest } = save as SaveData & { stock?: Record<Id, number> };
    if (old) {
      for (const [id, w] of Object.entries(rest.worlds ?? {})) (w as { stock?: Record<Id, number> }).stock = id === rest.currentId ? { ...old } : {};
    }
    save = { ...rest, version: 5 } as SaveData;
  }
  return save;
}

/** Reconstruit un GameState depuis des données lues ; lève SaveError si elles sont inutilisables. */
export function importState(raw: unknown, data: GameData): GameState {
  if (!raw || typeof raw !== 'object') throw new SaveError(t('saveErrors:unreadable'));
  const oldVersion = (raw as SaveData).version;
  const save = migrate(raw as SaveData);
  if (save.version !== SAVE_VERSION) throw new SaveError(t('saveErrors:version', { found: save.version, expected: SAVE_VERSION }));
  const worlds: Record<Id, World> = {};
  for (const [id, w] of Object.entries(save.worlds ?? {})) {
    const def = data.scenarios[id];
    if (!def) throw new SaveError(t('saveErrors:missingScenario', { id }));
    worlds[id] = { ...w, def: resolveDef(data, id, w.phase ?? 1) };
    if (oldVersion < 3) upgradeToV3(worlds[id], data);
    if (oldVersion < 4 || !worlds[id].discovered || !worlds[id].veils) upgradeToV4(worlds[id]);
  }
  if (!worlds[save.currentId]) throw new SaveError(t('saveErrors:noCurrentMap'));
  for (const w of Object.values(worlds)) w.stock = { ...emptyStock(data), ...w.stock }; // une nouvelle ressource démarre à 0
  return bindStock({ ...save, worlds });
}

/** Ancienne sauvegarde : les unités reçoivent leur équipement de départ, la carte ses nouveaux gisements. */
function upgradeToV3(w: World, data: GameData): void {
  giveStartKit(data, w.units);
  for (const r of w.def.resources) {
    if (!w.resources.some((x) => x.id === r.id)) {
      w.resources.push({ id: r.id, name: r.name, kind: r.kind, cell: parseCell(r.cell), amount: r.amount });
    }
  }
}

/**
 * Ancienne sauvegarde : la carte reçoit les cases connues au départ du scénario (et la vapeur du reste),
 * ainsi que les gisements ajoutés au scénario depuis (ils sont cachés tant que leur case est inconnue).
 */
function upgradeToV4(w: World): void {
  w.discovered = initialDiscovered(w.def);
  w.veils = initialVeils(w.def, w.discovered);
  for (const r of w.def.resources) {
    if (!w.resources.some((x) => x.id === r.id)) {
      w.resources.push({ id: r.id, name: r.name, kind: r.kind, cell: parseCell(r.cell), amount: r.amount });
    }
  }
}
