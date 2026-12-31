import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../data';
import { createInitialState } from '../engine/state';
import { exportState, importState, SaveError } from './serialize';

describe('migration des sauvegardes', () => {
  it('une sauvegarde v1 (sans outils) est convertie en v2', () => {
    const raw = exportState(createInitialState(GAME_DATA)) as unknown as { version: number; worlds: Record<string, { units: { tools?: string[] }[] }> };
    raw.version = 1;
    for (const w of Object.values(raw.worlds)) for (const u of w.units) delete u.tools;
    const state = importState(raw, GAME_DATA);
    expect(state.version).toBe(5);
    expect(state.worlds.base.units.every((u) => Array.isArray(u.tools) && u.tools.length > 0)).toBe(true); // équipement de départ ajouté à la conversion
  });

  it('une sauvegarde v3 (sans cases découvertes) reçoit la zone de départ du scénario et ses nouveaux gisements', () => {
    const raw = exportState(createInitialState(GAME_DATA)) as unknown as {
      version: number;
      worlds: Record<string, { discovered?: string[]; veils?: unknown; resources: { id: string }[] }>;
    };
    raw.version = 3;
    for (const w of Object.values(raw.worlds)) {
      delete w.discovered;
      delete w.veils;
      w.resources = w.resources.filter((r) => r.id !== 'mine-or-2'); // gisement ajouté depuis
    }
    const state = importState(raw, GAME_DATA);
    expect(state.version).toBe(5);
    expect(state.worlds.base.discovered).toHaveLength(25); // A1:E5
    expect(state.worlds.base.veils.F1).toBe('vapeur-epaisse');
    expect(state.worlds.base.veils.A6).toBe('vapeur-legere');
    expect(state.worlds.base.resources.some((r) => r.id === 'mine-or-2')).toBe(true);
  });

  it('refuse une version inconnue', () => {
    const raw = exportState(createInitialState(GAME_DATA)) as unknown as { version: number };
    raw.version = 99;
    expect(() => importState(raw, GAME_DATA)).toThrow(SaveError);
  });

  it('les outils équipés sont sauvegardés', () => {
    const state = createInitialState(GAME_DATA);
    state.worlds.base.units[0].tools.push('sac');
    const back = importState(JSON.parse(JSON.stringify(exportState(state))), GAME_DATA);
    expect(back.worlds.base.units[0].tools).toEqual(['hache', 'pioche', 'sac']);
  });

  it('les cases découvertes et la vapeur sont sauvegardées', () => {
    const state = createInitialState(GAME_DATA);
    state.worlds.base.discovered.push('C6');
    delete state.worlds.base.veils.C6;
    const back = importState(JSON.parse(JSON.stringify(exportState(state))), GAME_DATA);
    expect(back.worlds.base.discovered).toContain('C6');
    expect(back.worlds.base.veils.C6).toBeUndefined();
    expect(back.worlds.base.veils.B6).toBe('vapeur-legere');
  });
});
