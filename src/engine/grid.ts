/* GRILLE : fonctions pures sur les cases (aucun état). Colonne = lettre (A..), ligne = chiffre (1..). */
import type { Cell } from './types';

/** "C3" -> {x:2, y:2} */
export const parseCell = (s: string): Cell => ({ x: s.charCodeAt(0) - 65, y: parseInt(s.slice(1), 10) - 1 });
/** {x:2, y:2} -> "C3" */
export const cellLabel = (c: Cell): string => String.fromCharCode(65 + c.x) + (c.y + 1);
export const sameCell = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;
/** Nombre de pas entre deux cases (les diagonales comptent pour 1). */
export const distance = (a: Cell, b: Cell): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
/** La case est-elle dans la carte ? `height` vaut `width` pour une carte carrée. */
export const inBounds = (c: Cell, width: number, height: number = width): boolean => c.x >= 0 && c.y >= 0 && c.x < width && c.y < height;

/**
 * Développe une liste de cases et de zones en libellés de cases, sans doublon.
 *   "F3"    -> une case
 *   "A1:E5" -> le rectangle de A1 à E5 (ligne par ligne)
 */
export function expandCells(specs: string[]): string[] {
  const out = new Set<string>();
  for (const spec of specs) {
    const [a, b = a] = spec.split(':').map((s) => s.trim().toUpperCase());
    const from = parseCell(a);
    const to = parseCell(b);
    for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
      for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) out.add(cellLabel({ x, y }));
    }
  }
  return [...out];
}

/** Chemin en ligne droite vers `to` (diagonale puis ligne droite). Ne contient pas la case de départ. */
export function buildPath(from: Cell, to: Cell): Cell[] {
  const path: Cell[] = [];
  let { x, y } = from;
  while (x !== to.x || y !== to.y) {
    x += Math.sign(to.x - x);
    y += Math.sign(to.y - y);
    path.push({ x, y });
  }
  return path;
}

/** Touche du pavé numérique (1-9) -> déplacement. Disposition : 7 8 9 / 4 5 6 / 1 2 3. */
export const numpadDelta = (n: number): Cell => ({ x: ((n - 1) % 3) - 1, y: 1 - Math.floor((n - 1) / 3) });
