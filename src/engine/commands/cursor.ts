/*
 * MODE CURSEUR (Alt + P) — parcourir la carte case par case sans donner d'ordres.
 */
import type { GameContext } from "../context";
import { describeCell } from "../describe";
import { genderOf, labelFor } from "../gender";
import { cellLabel, inBounds, numpadDelta, sameCell } from "../grid";
import { fillKeys } from "../keyText";
import { describeUnknownAround, isDiscovered, veilOf } from "../systems/discovery";
import { findGroup, groupName, normalizeGroups, unitCount } from "../systems/groups";
import { isHero } from "../systems/heroes/state";
import { slotLimit } from "../systems/town";
import { terrainAt } from "../terrain";
import type { Cell, Id, Unit } from "../types";
import { andList, joinList, lower, t } from "../../i18n";

interface Cursor {
  worldId: Id;
  cell: Cell;
}

const cursors = new WeakMap<object, Cursor>();
const START: Cell = { x: 0, y: 0 };

/** La case du curseur, ou null hors du mode. */
export function cursorCell(ctx: GameContext): Cell | null {
  const c = cursors.get(ctx.state);
  if (!c) return null;
  if (c.worldId !== ctx.world.id) {
    c.worldId = ctx.world.id;
    c.cell = { ...START };
  }
  return c.cell;
}

const speak = (ctx: GameContext, text: string): void => ctx.emit({ type: "speak", text, log: false });

/** Les éléments présents sur la case : campement, bâtiments, ressources et terrain. */
function features(ctx: GameContext, cell: Cell): string[] {
  const w = ctx.world;
  const parts: string[] = [];
  if (sameCell(cell, w.town)) {
    parts.push(t("describe:cell.town"));
    for (const key of new Set(w.buildings)) {
      const n = w.buildings.filter((building) => building === key).length;
      parts.push(t("describe:cell.building", { n, label: ctx.data.buildings[key].label, max: slotLimit(ctx, w, key) }));
    }
  }
  for (const resource of w.resources) if (sameCell(resource.cell, cell)) parts.push(lower(resource.name));
  const terrain = terrainAt(w, cell)?.def.label;
  if (terrain && !parts.some((part) => part.startsWith(lower(terrain)))) parts.push(lower(terrain));
  return parts;
}

/** Les groupes comptés une fois, les héros nommés, puis les autres unités comptées par type. */
function unitParts(ctx: GameContext, cell: Cell): string[] {
  const w = ctx.world;
  normalizeGroups(w, ctx.data);
  const groups = new Map<Id, { name: string; count: number }>();
  const heroes: string[] = [];
  const kinds = new Map<Id, Unit[]>();
  for (const unit of w.units) {
    if (!sameCell(unit.cell, cell)) continue;
    const group = unit.groupId ? findGroup(w, unit.groupId) : undefined;
    if (group) {
      const current = groups.get(group.id);
      groups.set(group.id, { name: groupName(group), count: (current?.count ?? 0) + 1 });
    } else if (isHero(ctx.data, unit)) heroes.push(unit.name);
    else kinds.set(unit.kind, [...(kinds.get(unit.kind) ?? []), unit]);
  }
  const parts = [...groups.values()].map(({ name, count }) => t("cursor:group", { name, units: unitCount(count) }));
  parts.push(...heroes);
  for (const [kind, units] of kinds) {
    const def = ctx.data.units[kind];
    const label = units.length === 1 ? labelFor(def, genderOf(units[0])) : (def.labelPlural ?? def.label);
    parts.push(t("cursor:unitCount", { n: units.length, label }));
  }
  return parts;
}

/** Décrit brièvement la case, sans révéler le contenu des cases inconnues. */
export function describeCursorCell(ctx: GameContext, cell: Cell): string {
  const w = ctx.world;
  const label = cellLabel(cell);
  if (!isDiscovered(w, cell)) return t("cursor:line", { cell: label, what: veilOf(w, cell)?.announce ?? t("world:unknownCell") });
  const what = features(ctx, cell);
  const units = unitParts(ctx, cell);
  if (units.length === 0) return t("cursor:line", { cell: label, what: what.length ? joinList(what) : t("cursor:empty") });
  if (what.length === 0) return t("cursor:unitsOnly", { cell: label, units: andList(units) });
  return t("cursor:lineUnits", { cell: label, what: joinList(what), units: andList(units) });
}

/** Alt + P : active le mode en A1 ou le quitte. */
export function toggleCursor(ctx: GameContext): void {
  if (cursorCell(ctx)) {
    cursors.delete(ctx.state);
    return speak(ctx, t("cursor:off"));
  }
  cursors.set(ctx.state, { worldId: ctx.world.id, cell: { ...START } });
  speak(ctx, fillKeys(t("cursor:on", { line: describeCursorCell(ctx, START) })));
}

/** Déplace le curseur avec une direction du pavé numérique. */
export function moveCursor(ctx: GameContext, n: number): void {
  const from = cursorCell(ctx);
  if (!from) return;
  const delta = numpadDelta(n);
  const to = { x: from.x + delta.x, y: from.y + delta.y };
  if (!inBounds(to, ctx.world.def.width, ctx.world.def.height)) {
    ctx.emit({ type: "cue", cue: "error" });
    return speak(ctx, t("common:mapEdge"));
  }
  const cursor = cursors.get(ctx.state);
  if (!cursor) return;
  cursor.cell = to;
  speak(ctx, describeCursorCell(ctx, to));
}

/** Touche 5 dans le mode : lit le détail de la case et les cases inconnues alentour. */
export function readCursor(ctx: GameContext): void {
  const cell = cursorCell(ctx);
  if (!cell) return;
  if (!isDiscovered(ctx.world, cell)) return speak(ctx, describeCursorCell(ctx, cell));
  const around = describeUnknownAround(ctx.world, cell);
  speak(ctx, `${describeCell(ctx, cell)}${around ? `. ${around}` : ""}`);
}
