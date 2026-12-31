/*
 * DESCRIPTIONS — toutes les phrases lues par NVDA sont fabriquées ici (texte pur, aucune logique de jeu).
 * Pour changer une formulation, c'est ce fichier (ou le texte du système concerné).
 * Une case INCONNUE ne révèle jamais son contenu (ressource, terrain, tuile) : voir systems/discovery.ts.
 */
import type { GameContext } from './context';
import { cellLabel, parseCell, sameCell } from './grid';
import { isDiscovered, unknownCount } from './systems/discovery';
import { describeObjective as objectiveText } from './systems/objectives';
import { storageCap } from './systems/storage';
import { slotLimit } from './systems/town';
import { tileTextsAt, tilesOf } from './tileData';
import { terrainAt, zonesOf } from './terrain';
import type { Cell, Cost, Unit } from './types';
import { joinList, t } from '../i18n';

/** "10 or, 5 bois" */
export function formatCost(ctx: GameContext, cost: Cost): string {
  return joinList(Object.entries(cost).map(([k, n]) => t('common:amountOf', { amount: n, label: ctx.data.resources[k].label })));
}

/** "Or 3, bois 2." */
export function describeStock(ctx: GameContext): string {
  const parts = Object.entries(ctx.data.resources).map(([k, r]) => {
    const max = storageCap(ctx, k);
    const amount = ctx.state.stock[k] ?? 0;
    return Number.isFinite(max) ? t('describe:stock.itemMax', { label: r.label, amount, max }) : t('describe:stock.item', { label: r.label, amount });
  });
  return t('describe:stock.line', { items: joinList(parts) });
}

/** "Jokers : 1 stock de viande, 1 cadeau diplomatique." */
export function describeJokers(ctx: GameContext): string {
  const list = Object.entries(ctx.state.jokers).filter(([, n]) => n > 0).map(([k, n]) => t('common:amountOfLower', { amount: n, label: ctx.data.jokers[k].label }));
  return list.length ? t('describe:jokers.list', { items: joinList(list) }) : t('describe:jokers.none');
}

/**
 * Description d'une case : campement et bâtiments, ressource, terrain, textes des tuiles, unités présentes.
 * Touche 5 : tout est lu. `withTiles` à false : sans les textes de tuile (déjà dits à l'arrivée).
 * Une case inconnue : « B6 : case inconnue », rien d'autre.
 */
export function describeCell(ctx: GameContext, cell: Cell, withUnits = true, withTiles = true): string {
  const w = ctx.world;
  if (!isDiscovered(w, cell)) return t('describe:cell.unknown', { cell: cellLabel(cell) });
  const parts: string[] = [];
  if (sameCell(cell, w.town)) {
    parts.push(t('describe:cell.town'));
    for (const key of new Set(w.buildings)) {
      const n = w.buildings.filter((b) => b === key).length;
      parts.push(t('describe:cell.building', { n, label: ctx.data.buildings[key].label, max: slotLimit(ctx, w, key) }));
    }
  }
  for (const r of w.resources) {
    if (sameCell(r.cell, cell)) parts.push(t('describe:cell.resource', { name: r.name, amount: r.amount, label: ctx.data.resources[r.kind].label }));
  }
  // Le terrain (rivière, champ fertile, forêt), sauf si une ressource de la case porte déjà son nom (ex. « forêt »).
  const terrain = terrainAt(w, cell)?.def.label.toLowerCase();
  if (terrain && !parts.some((p) => p.startsWith(terrain))) parts.push(terrain);
  if (withTiles) parts.push(...tileTextsAt(w, cell));
  if (withUnits) {
    const names = w.units.filter((u) => sameCell(u.cell, cell)).map((u) => u.name);
    if (names.length) parts.push(t('describe:cell.units', { names: joinList(names) }));
  }
  return t('describe:cell.line', { cell: cellLabel(cell), parts: parts.length ? joinList(parts) : t('describe:cell.empty') });
}

/** Ce que fait l'unité : "au repos", "récolte (bois)", "construit une ferme"… */
export function describeActivity(ctx: GameContext, u: Unit): string {
  const task = u.task;
  if (task?.type === 'harvest') {
    const r = ctx.world.resources.find((x) => x.id === task.resourceId);
    const name = r ? r.name : t('describe:activity.resourceFallback');
    if (task.phase === 'gathering') return t('describe:activity.gathering', { name });
    if (task.phase === 'toTown') return t('describe:activity.toTown');
    return t('describe:activity.toResource', { name });
  }
  if (task?.type === 'build' && task.phase === 'toSite') return t('buildMenu:activityWalking', { label: ctx.data.buildings[task.building].label });
  if (task?.type === 'build') return t('describe:activity.build', { label: ctx.data.buildings[task.building].label });
  if (task?.type === 'craft') return t(u.path.length ? 'craft:going' : 'craft:working', { label: ctx.data.buildings[task.building].label });
  return u.path.length ? t('describe:activity.moving', { cell: cellLabel(u.path[u.path.length - 1]) }) : t('describe:activity.idle');
}

export function describeUnit(ctx: GameContext, u: Unit): string {
  const parts = [t('describe:unit.at', { name: u.name, cell: cellLabel(u.cell) }), describeActivity(ctx, u)];
  if (u.carrying) parts.push(t('describe:unit.carrying', { amount: u.carrying.amount, label: ctx.data.resources[u.carrying.kind].label }));
  return joinList(parts);
}

export const describeObjective = (ctx: GameContext): string => objectiveText(ctx, ctx.world);

/** Lecture de la carte (touche L) : uniquement les cases intéressantes ET découvertes, puis le nombre de cases à découvrir. */
export function describeLook(ctx: GameContext): string {
  const w = ctx.world;
  const { width, height } = w.def;
  const keys = new Set<string>([`${w.town.x},${w.town.y}`]);
  const add = (c: Cell) => {
    if (isDiscovered(w, c)) keys.add(`${c.x},${c.y}`);
  };
  w.resources.forEach((r) => add(r.cell));
  w.units.forEach((u) => add(u.cell));
  tilesOf(w.def).filter((t) => t.text && t.describe !== false).forEach((t) => add(parseCell(t.cell)));
  zonesOf(w.def).forEach((z) => z.cells.forEach((c) => add(parseCell(c))));
  const cells = [...keys].map((k) => {
    const [x, y] = k.split(',').map(Number);
    return describeCell(ctx, { x, y });
  });
  const left = unknownCount(w);
  const rest = left > 0 ? ` ${t('describe:look.unknown', { count: left })}` : '';
  return `${t('describe:look.header', { width, height, lastColumn: cellLabel({ x: width - 1, y: 0 })[0] })} ${cells.join('. ')}.${rest}`;
}
