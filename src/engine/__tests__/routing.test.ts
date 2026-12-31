import { describe, expect, it } from 'vitest';
import { classicData } from '../../test/fixtures';
import type { GameContext } from '../context';
import { cellLabel, parseCell } from '../grid';
import { createWorld } from '../state';
import { advanceMovement } from '../systems/movement';
import { isDiscovered } from '../systems/discovery';
import { startHarvest } from '../systems/harvest';
import { planRoute } from '../systems/travel';
import type { GameData, Unit } from '../types';

const at = parseCell;

/** La base avec la vapeur épaisse de test en C6 (en plus de la colonne F). */
function setup(data: GameData = classicData()) {
  const base = { ...data.scenarios.base, veils: [{ kind: 'vapeur-epaisse', cells: ['F1:F8'] }, { kind: 'vapeur-epaisse', cells: ['C6'] }] };
  const world = createWorld(base, data);
  const spoken: string[] = [];
  const ctx = {
    data, world, state: { stock: {} },
    emit: () => undefined, say: () => undefined, fail: (t: string) => void spoken.push(t),
  } as unknown as GameContext;
  const worker = world.units.find((u) => u.kind === 'ouvrier')!;
  return { ctx, world, worker, spoken };
}

/** Un jeu de données avec une unité volante fictive (copie de l'ouvrier qui franchit les rivières : units.json > canCross). */
function dataWithFlyer(): GameData {
  const data = classicData();
  const ouvrier = data.units.ouvrier;
  return { ...data, units: { ...data.units, volant: { ...ouvrier, label: 'Volant', canCross: ['riviere'] } } };
}
const as = (u: Unit, kind: string, cell: string): Unit => Object.assign(u, { kind, cell: at(cell) });

describe('chemin qui évite ce que l’unité ne peut pas franchir', () => {
  it('l’ouvrier en C7 rentre au campement sans passer par la vapeur épaisse de C6', () => {
    const { ctx, world, worker } = setup();
    as(worker, 'ouvrier', 'C7');
    const plan = planRoute(ctx, worker, world.town);
    if (!('path' in plan)) throw new Error(plan.problem);
    expect(plan.path.map(cellLabel)).not.toContain('C6');
    expect(cellLabel(plan.path.at(-1)!)).toBe('C3');
    expect(plan.path.length).toBeGreaterThan(4); // le détour contourne la vapeur
  });

  it('le cycle de récolte ne traverse jamais C6, à l’aller comme au retour', () => {
    const { ctx, world, worker } = setup();
    const mine = world.resources.find((r) => cellLabel(r.cell) === 'C7')!;
    as(worker, 'ouvrier', 'C7');
    worker.carrying = { kind: mine.kind, amount: 1 }; // il rapporte d'abord ce qu'il porte
    expect(startHarvest(ctx, worker, mine)).toBe(true);
    const visited: string[] = [];
    for (let guard = 0; worker.path.length > 0 && guard < 200; guard++) {
      advanceMovement(worker, 10, 1);
      visited.push(cellLabel(worker.cell));
    }
    expect(visited).not.toContain('C6');
    expect(visited.at(-1)).toBe('C3');
  });

  it('une vapeur épaisse reste infranchissable pour l’ouvrier : la case visée est refusée avec sa phrase', () => {
    const { ctx, worker } = setup();
    as(worker, 'ouvrier', 'C5');
    const plan = planRoute(ctx, worker, at('C6'));
    expect(plan).toEqual({ problem: 'Une vapeur épaisse bloque le passage.' });
  });

  it('le perce-brume traverse la vapeur épaisse, en ligne droite (units.json > canCross)', () => {
    const { ctx, world, worker } = setup();
    as(worker, 'percebrume', 'C7');
    const plan = planRoute(ctx, worker, world.town);
    if (!('path' in plan)) throw new Error(plan.problem);
    expect(plan.path.map(cellLabel)).toEqual(['C6', 'C5', 'C4', 'C3']);
  });

  it('le perce-brume peut viser une case cachée par la vapeur épaisse (la colonne F)', () => {
    const { ctx, worker } = setup();
    as(worker, 'percebrume', 'E4');
    expect('path' in planRoute(ctx, worker, at('F4'))).toBe(true);
    as(worker, 'ouvrier', 'E4');
    expect(planRoute(ctx, worker, at('F4'))).toEqual({ problem: 'Une vapeur épaisse bloque le passage.' });
  });

  it('le perce-brume ne traverse pas les rivières', () => {
    const { ctx, worker } = setup();
    as(worker, 'percebrume', 'B3');
    expect(planRoute(ctx, worker, at('A2'))).toEqual({ problem: expect.stringContaining('La rivière est infranchissable') });
  });

  it('un obstacle franchissable par id : une unité qui liste « riviere » passe la rivière, pas l’ouvrier', () => {
    const data = dataWithFlyer();
    const { ctx, worker } = setup(data);
    as(worker, 'ouvrier', 'B3');
    expect(planRoute(ctx, worker, at('A2'))).toEqual({ problem: expect.stringContaining('La rivière est infranchissable') });
    as(worker, 'volant', 'B3');
    expect('path' in planRoute(ctx, worker, at('A2'))).toBe(true);
    // …mais la vapeur épaisse l'arrête : seul l'id listé compte.
    as(worker, 'volant', 'C5');
    expect(planRoute(ctx, worker, at('C6'))).toEqual({ problem: 'Une vapeur épaisse bloque le passage.' });
  });

  it('une rivière cachée sous la vapeur légère se découvre en butant dessus, puis le chemin la contourne', () => {
    const { ctx, worker } = setup();
    as(worker, 'ouvrier', 'E6');
    expect(isDiscovered(ctx.world, at('E7'))).toBe(false);
    const first = planRoute(ctx, worker, at('E7'));
    expect(first).toEqual({ problem: expect.stringContaining('Case E7 découverte') });
    expect(isDiscovered(ctx.world, at('E7'))).toBe(true);
    // Maintenant la rivière est connue : viser une case derrière elle passe à côté.
    const around = planRoute(ctx, worker, at('E8'));
    if (!('path' in around)) throw new Error(around.problem);
    expect(around.path.map(cellLabel)).not.toContain('E7');
  });
});
