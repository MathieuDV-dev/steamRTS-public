/*
 * LECTURES RAPIDES — liées à l'unité sélectionnée et aux lieux d'intérêt. Lecture seule : rien ne change dans l'état.
 *
 *  - quickInventory (touche X) : ce que porte l'unité et ce dont elle est équipée, en UNE phrase.
 *    Le détail (statistiques, un objet par ligne) est dans le menu de la touche V : engine/inventoryMenu.ts.
 *  - browsePlaces (Alt + flèche haut / bas) : lit le lieu précédent / suivant de la carte
 *    (campement, ressources, champ fertile…, dans l'ordre de listPlaces). Pour y ENVOYER l'unité : touche G.
 */
import type { GameContext } from '../context';
import { cellLabel, sameCell } from '../grid';
import { listPlaces } from '../state';
import { equippedItems } from '../systems/inventory';
import { travelSeconds } from '../systems/travel';
import type { Id, World } from '../types';
import { selectedUnit } from './orders';
import { joinList, t } from '../../i18n';

/** Inventaire rapide : "Ouvrier 1, ne porte rien, équipé : hache, pioche." */
export function quickInventory(ctx: GameContext): void {
  const u = selectedUnit(ctx);
  if (!u) return ctx.fail(t('common:noUnitSelectedHint'));
  const carrying = u.carrying ? t('describe:unit.carrying', { amount: u.carrying.amount, label: ctx.data.resources[u.carrying.kind].label }) : t('describe:reading.nothing');
  const items = equippedItems(ctx.data, u).map((i) => i.def.label.toLowerCase());
  const equipment = items.length ? t('describe:reading.equipped', { items: joinList(items) }) : t('describe:reading.noEquipment');
  ctx.say(t('describe:reading.line', { name: u.name, carrying, equipment }));
}

/** Dernier lieu lu, par carte. Pas sauvegardé ; l'entrée disparaît avec la carte (WeakMap). */
const lastPlace = new WeakMap<World, Id>();

/** Lit le lieu suivant (1) ou précédent (-1) : "Mine d'or, en B2, à environ 4 secondes de Ouvrier 1. 2 sur 5." */
export function browsePlaces(ctx: GameContext, delta: 1 | -1): void {
  const w = ctx.world;
  const all = listPlaces(w);
  const at = all.findIndex((p) => p.id === lastPlace.get(w));
  // Premier appui : suivant = le premier lieu (le campement), précédent = le dernier.
  const i = at < 0 ? (delta === 1 ? 0 : all.length - 1) : (at + delta + all.length) % all.length;
  const place = all[i];
  lastPlace.set(w, place.id);
  const u = selectedUnit(ctx);
  const common = { label: place.label, cell: cellLabel(place.cell), index: i + 1, total: all.length };
  if (!u) ctx.say(t('describe:reading.place', common));
  else if (sameCell(u.cell, place.cell)) ctx.say(t('describe:reading.placeHere', { ...common, name: u.name }));
  else ctx.say(t('describe:reading.placeAway', { ...common, name: u.name, duration: t('common:seconds', { count: Math.round(travelSeconds(ctx, u, u.cell, place.cell)) }) }));
}
