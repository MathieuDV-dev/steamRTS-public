/*
 * COMMANDES : ordres du joueur (sélectionner, déplacer, récolter, construire, arrêter).
 * Chaque fonction vérifie que l'ordre est possible, change l'état, puis dit ce qui s'est passé.
 */
import type { GameContext } from '../context';
import { describeUnit } from '../describe';
import { cellLabel, inBounds, numpadDelta, sameCell } from '../grid';
import { startBuild } from '../systems/construction';
import { isDiscovered } from '../systems/discovery';
import { startHarvest } from '../systems/harvest';
import { storageCap, storageRoom } from '../systems/storage';
import { followRoute } from '../systems/movement';
import { equipTool } from '../systems/tools';
import { planRoute, routeProblem, stepFn, travelSeconds } from '../systems/travel';
import { stopUnit } from '../systems/units';
import { listPlaces } from '../state';
import type { Id, Unit } from '../types';
import { t } from '../../i18n';

export const selectedUnit = (ctx: GameContext): Unit | undefined => {
  const w = ctx.world;
  return w.selected === null ? undefined : w.units[w.selected];
};

/** Un ouvrier qui construit est verrouillé : il faut l'arrêter (S) pour le déplacer. */
function lockedBuilder(ctx: GameContext, u: Unit): boolean {
  if (u.task?.type !== 'build') return false;
  ctx.fail(t('orders:lockedBuilder', { name: u.name }));
  return true;
}

/** Sélectionne l'unité suivante (1) ou précédente (-1). Joue le son "select" de l'unité s'il existe. */
export function select(ctx: GameContext, delta: 1 | -1): void {
  const w = ctx.world;
  if (w.units.length === 0) return ctx.fail(t('common:noUnits'));
  const n = w.units.length;
  w.selected = w.selected === null ? (delta === 1 ? 0 : n - 1) : (w.selected + delta + n) % n;
  const u = w.units[w.selected];
  ctx.say(describeUnit(ctx, u));
  const sound = ctx.data.units[u.kind].sounds?.select;
  if (sound) ctx.emit({ type: 'sample', name: sound, x: u.cell.x });
}

export function deselect(ctx: GameContext): void {
  if (ctx.world.selected === null) return ctx.fail(t('orders:deselect.none'));
  ctx.world.selected = null;
  ctx.say(t('orders:deselect.done'));
}

/** Déplace l'unité d'une case (flèches, ou touches 1-9 du pavé numérique pour les diagonales). */
export function moveDir(ctx: GameContext, n: number): void {
  const u = selectedUnit(ctx);
  if (!u) return ctx.fail(t('common:noUnitSelectedHint'));
  if (lockedBuilder(ctx, u)) return;
  if (u.path.length) return ctx.fail(t('orders:alreadyMoving', { name: u.name }));
  const d = numpadDelta(n);
  const target = { x: u.cell.x + d.x, y: u.cell.y + d.y };
  if (!inBounds(target, ctx.world.def.width, ctx.world.def.height)) return ctx.fail(t('common:mapEdge'));
  const plan = planRoute(ctx, u, target);
  if ('problem' in plan) return ctx.fail(plan.problem);
  // Une flèche = UN pas : si seul un détour existe (diagonale entre deux cases bloquées), on refuse.
  if (plan.path.length > 1) return ctx.fail(t('orders:diagonalBlocked', { cell: cellLabel(target) }));
  u.task = null;
  followRoute(u, plan.path, stepFn(ctx, u));
  // Prévenir AVANT de partir : la joueuse sait qu'elle s'aventure sur une case inconnue.
  ctx.say(t(isDiscovered(ctx.world, target) ? 'orders:move.start' : 'orders:move.startUnknown', { name: u.name, cell: cellLabel(target) }));
}

/** "Aller vers" un lieu d'intérêt (campement, mine, bois, champ fertile…). */
export function goTo(ctx: GameContext, placeId: Id): void {
  const u = selectedUnit(ctx);
  const place = listPlaces(ctx.world).find((p) => p.id === placeId);
  if (!u || !place) return;
  if (lockedBuilder(ctx, u)) return;
  if (sameCell(u.cell, place.cell) && !u.path.length) return ctx.fail(t('orders:alreadyThere', { name: u.name }));
  const plan = planRoute(ctx, u, place.cell);
  if ('problem' in plan) return ctx.fail(plan.problem);
  u.task = null;
  followRoute(u, plan.path, stepFn(ctx, u));
  const seconds = Math.round(travelSeconds(ctx, u, u.cell, place.cell));
  const crossing = plan.path.filter((c) => !isDiscovered(ctx.world, c)).length;
  const duration = t('common:seconds', { count: seconds });
  ctx.say(crossing > 0 ? t('orders:goTo.startUnknown', { name: u.name, place: place.label, duration, crossing: t('common:unknownCells', { count: crossing }) }) : t('orders:goTo.start', { name: u.name, place: place.label, duration }));
}

export function harvest(ctx: GameContext, resourceId: Id): void {
  const u = selectedUnit(ctx);
  const r = ctx.world.resources.find((x) => x.id === resourceId);
  if (!u || !r) return;
  if (lockedBuilder(ctx, u)) return;
  if (!ctx.data.units[u.kind].canHarvest) return ctx.fail(t('orders:harvest.cannot', { name: u.name }));
  if (r.amount <= 0) return ctx.fail(t('orders:harvest.depleted', { name: r.name }));
  if (!u.carrying && storageRoom(ctx, r.kind) <= 0) {
    const label = ctx.data.resources[r.kind].label;
    return ctx.fail(t('orders:harvest.full', { label, amount: ctx.state.stock[r.kind] ?? 0, max: storageCap(ctx, r.kind) }));
  }
  const blocked = routeProblem(ctx, u, r.cell);
  if (blocked) return ctx.fail(blocked);
  if (!startHarvest(ctx, u, r)) return; // aucun chemin : l’unité l’a dit
  ctx.say(t('orders:harvest.start', { name: u.name, resource: r.name }));
}

export function stop(ctx: GameContext): void {
  const u = selectedUnit(ctx);
  if (!u) return ctx.fail(t('common:noUnitSelected'));
  if (!u.task && !u.path.length) return ctx.fail(t('orders:stop.nothing', { name: u.name }));
  const building = u.task?.type === 'build';
  stopUnit(ctx, u);
  ctx.say(t(building ? 'orders:stop.build' : 'orders:stop.done', { name: u.name }));
}

export function build(ctx: GameContext, key: Id): void {
  const u = selectedUnit(ctx);
  if (!u) return ctx.fail(t('common:noUnitSelected'));
  startBuild(ctx, u, key);
}

/** Équipe l'unité sélectionnée d'un objet (sac, pioche en acier…). Elle doit être sur le campement ; l'objet se paie. */
export function equip(ctx: GameContext, toolId: Id): void {
  const u = selectedUnit(ctx);
  if (!u) return ctx.fail(t('common:noUnitSelected'));
  equipTool(ctx, u, toolId);
}
