import { describe, expect, it } from 'vitest';
import { classicData } from '../test/fixtures';
import { MemoryStore } from '../save/storage';
import { Game } from '../engine/game';
import type { GameView } from '../engine/types';
import { computeLoops } from './soundscape';

const newGame = () => {
  const data = classicData();
  const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
  g.answerPrompt(0);
  return g;
};

describe('paysage sonore', () => {
  it("l'ouvrier sélectionné qui marche fait jouer le son de marche, et seulement quand il marche", () => {
    const g = newGame();
    g.select(1);
    expect(computeLoops(g.getView(), true)).toEqual([]); // au repos : rien
    g.goTo('mine-or');
    const loops = computeLoops(g.getView(), true);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toMatchObject({ key: 'ouvrier-1', sound: g.data.units.ouvrier.sounds?.walk }); // le nom du fichier vient des données
    expect(g.getView().selected?.activity).toBe('walk');
    for (let i = 0; i < 12; i++) g.tick(0.2); // 2,4 s : il est arrivé à la mine
    expect(g.getView().selected?.activity).toBe('idle');
    expect(computeLoops(g.getView(), true)).toEqual([]); // il ne marche plus : le son s'arrête
  });

  it('rien ne joue si aucune unité n\'est sélectionnée, ni pendant une pause', () => {
    const g = newGame();
    g.select(1);
    g.goTo('mine-or');
    g.deselect();
    expect(computeLoops(g.getView(), true)).toEqual([]);
    g.select(1);
    g.togglePause();
    expect(computeLoops(g.getView(), true)).toEqual([]);
  });

  it('hearOnlySelected = false : on entend aussi les autres unités, plus faiblement', () => {
    const g = newGame();
    g.select(1); // Ouvrier 1 sélectionné
    g.goTo('mine-or');
    g.world.units[0].cell = { x: 0, y: 0 }; // on l'éloigne pour que le volume baisse avec la distance
    g.select(1); // Ouvrier 2 sélectionné
    g.goTo('bois');
    const all = computeLoops(g.getView(), false);
    expect(all.map((l) => l.key).sort()).toEqual(['ouvrier-1', 'ouvrier-2']);
    expect(all.find((l) => l.key === 'ouvrier-2')!.volume).toBe(1);
    expect(all.find((l) => l.key === 'ouvrier-1')!.volume).toBeLessThan(1);
    expect(computeLoops(g.getView(), true)).toHaveLength(1);
  });
});

/** Une vue minimale faite à la main : le paysage sonore ne lit que ces champs. */
const fakeView = (over: Partial<GameView>): GameView =>
  ({ frozen: false, width: 10, height: 10, town: { x: 0, y: 0 }, units: [], selected: null, listener: null, ambient: [], ...over }) as unknown as GameView;

describe('sons autour de l\'auditeur', () => {
  const river = { key: 'r1', sound: 'riviere', range: 4, cells: [{ x: 6, y: 5 }] };

  it("l'ambiance de la rivière est plus forte près d'elle, et placée du bon côté", () => {
    const near = computeLoops(fakeView({ listener: { x: 5, y: 5 }, ambient: [river] }), true, 4);
    const far = computeLoops(fakeView({ listener: { x: 2, y: 5 }, ambient: [river] }), true, 4);
    expect(near).toHaveLength(1);
    expect(near[0]).toMatchObject({ key: 'ambient:r1', sound: 'riviere', channel: 'ambience' });
    expect(near[0].pan).toBeGreaterThan(0); // la rivière est à droite
    expect(far[0].volume).toBeLessThan(near[0].volume);
    expect(computeLoops(fakeView({ listener: { x: 1, y: 5 }, ambient: [river] }), true, 4)).toEqual([]); // trop loin
    const west = computeLoops(fakeView({ listener: { x: 8, y: 5 }, ambient: [river] }), true, 4);
    expect(west[0].pan).toBeLessThan(0); // maintenant elle est à gauche
  });

  it("la case de la rivière la plus proche décide, et rien ne joue pendant une pause", () => {
    const wide = { ...river, cells: [{ x: 0, y: 0 }, { x: 5, y: 6 }] };
    const loops = computeLoops(fakeView({ listener: { x: 5, y: 5 }, ambient: [wide] }), true, 4);
    expect(loops[0].volume).toBeGreaterThan(0.7);
    expect(computeLoops(fakeView({ frozen: true, listener: { x: 5, y: 5 }, ambient: [wide] }), true, 4)).toEqual([]);
  });

  it("un ouvrier qui coupe du bois à côté s'entend à sa place, un autre plus loin moins fort", () => {
    const worker = (id: string, x: number, inSelection = false): GameView['units'][number] =>
      ({ id, cell: { x, y: 5 }, activity: 'gather', sounds: { gather: 'coupe_bois' }, selected: inSelection, inSelection }) as never;
    const view = fakeView({ listener: { x: 5, y: 5 }, units: [worker('a', 5, true), worker('b', 7), worker('c', 9)] });
    const loops = computeLoops(view, false, 4);
    expect(loops.map((l) => l.key)).toEqual(['a', 'b', 'c']);
    expect(loops[0].volume).toBe(1); // l'unité sélectionnée : plein volume
    expect(loops[1].volume).toBeLessThan(1);
    expect(loops[2].volume).toBeLessThan(loops[1].volume);
    expect(loops[1].pan).toBeGreaterThan(0); // à droite de l'auditeur
    expect(computeLoops(view, true, 4).map((l) => l.key)).toEqual(['a']); // hearOnlySelected : seulement la sélection
    expect(computeLoops(view, false, 3).map((l) => l.key)).toEqual(['a', 'b']); // « c » est hors de portée
  });
});
