/*
 * PAYSAGE SONORE — décide QUELLES boucles doivent jouer à partir de la vue du jeu (fonction PURE, testable).
 *
 * Règle : une unité dont l'activité a un son (units.json > sounds.walk / gather / build) fait jouer ce son
 * en boucle tant que l'activité dure. Par défaut seule l'unité SÉLECTIONNÉE s'entend
 * (game.json > audio.hearOnlySelected) ; sinon les autres s'entendent plus faiblement avec la distance.
 * Pendant les pauses, menus et dialogues, rien ne joue.
 *
 * CANAL DE VOLUME de chaque boucle (options du joueur, voir options/options.ts) : la marche est sur « movement » (les pas),
 * la récolte et la construction sur « work ». C'est l'AudioManager qui applique le gain du canal (0 : la boucle ne joue pas).
 *
 * AUTOUR DE L'AUDITEUR (l'unité sélectionnée, ou le premier membre du groupe sélectionné ; à défaut le campement) :
 *   - l'unité sélectionnée (et les membres du groupe sélectionné) s'entendent en plein volume ;
 *   - les AUTRES unités (hearOnlySelected = false) et les sons d'AMBIANCE du terrain (la rivière : terrains.json > sound) s'entendent
 *     plus ou moins fort selon la distance (rien au-delà de `hearRange` cases) et sont placés à gauche / à droite selon
 *     qu'ils sont à gauche / à droite de l'auditeur.
 * Les sons d'ambiance ne viennent que de cases DÉCOUVERTES (la vue les filtre) : une case inconnue ne trahit rien.
 *
 * Le panoramique d'une unité de la sélection suit la colonne de la case : A à gauche, dernière colonne à droite.
 */
import type { Activity, Cell, GameView } from '../engine/types';
import type { VolumeChannel } from '../options/options';
import type { LoopSpec } from './AudioManager';

/** Colonne de la carte -> panoramique (-1 gauche, +1 droite). */
export const panFor = (x: number, size: number): number => (size > 1 ? (x / (size - 1)) * 2 - 1 : 0);

/** Le canal de volume de chaque activité qui fait du bruit. */
export const CHANNEL_OF_ACTIVITY: Record<Exclude<Activity, 'idle'>, VolumeChannel> = {
  walk: 'movement',
  gather: 'work',
  build: 'work',
};

/** Volume selon la distance (en cases) : 1 sur place, de moins en moins fort, 0 au-delà de `range`. */
export const falloff = (distance: number, range: number): number => (distance > range ? 0 : Math.max(0, 1 - distance / (range + 1)));

/** Panoramique selon l'écart de colonnes avec l'auditeur : une source à plus de range/2 colonnes est tout à gauche / droite. */
export const panRelative = (dx: number, range: number): number => Math.max(-1, Math.min(1, dx / Math.max(1, range / 2)));

const distance = (a: Cell, b: Cell): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const round2 = (n: number): number => Math.round(n * 100) / 100;

export function computeLoops(view: GameView, hearOnlySelected: boolean, hearRange = 4): LoopSpec[] {
  if (view.frozen) return [];
  const listener = view.listener ?? view.town;
  const specs: LoopSpec[] = [];
  const seen = new Set<string>(); // deux ouvriers au même endroit qui font la même chose : un seul son
  for (const u of view.units) {
    // L'activité "walk" joue sounds.walk, "gather" joue sounds.gather, etc. ("idle" ne joue rien)
    if (u.activity === 'idle') continue;
    const sound = u.sounds[u.activity];
    if (!sound) continue;
    const channel = CHANNEL_OF_ACTIVITY[u.activity];
    let volume = 1;
    let pan = panFor(u.cell.x, view.width);
    if (!u.inSelection) {
      if (hearOnlySelected) continue;
      volume = falloff(distance(u.cell, listener), hearRange);
      if (volume <= 0) continue;
      pan = panRelative(u.cell.x - listener.x, hearRange);
      const same = `${channel}|${sound}|${u.cell.x},${u.cell.y}`;
      if (seen.has(same)) continue;
      seen.add(same);
    }
    specs.push({ key: u.id, sound, pan: round2(pan), volume: round2(volume), channel });
  }
  // Ambiance du terrain : la case la plus proche de l'auditeur décide du volume et du côté.
  for (const a of view.ambient) {
    let best: Cell | null = null;
    for (const c of a.cells) {
      if (!best || distance(c, listener) < distance(best, listener) || (distance(c, listener) === distance(best, listener) && Math.abs(c.x - listener.x) < Math.abs(best.x - listener.x))) best = c;
    }
    if (!best) continue;
    const volume = falloff(distance(best, listener), a.range);
    if (volume <= 0) continue;
    specs.push({ key: `ambient:${a.key}`, sound: a.sound, pan: round2(panRelative(best.x - listener.x, a.range)), volume: round2(volume), channel: 'ambience' });
  }
  return specs;
}
