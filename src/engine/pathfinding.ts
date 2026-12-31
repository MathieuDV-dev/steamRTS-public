/*
 * PATHFINDING — le chemin le plus rapide d'une case à une autre, en contournant ce qui est infranchissable.
 *
 * Fonctions PURES : aucune connaissance du jeu (ni unités, ni rivières, ni vapeur). Le jeu leur donne des RÈGLES :
 *  - canEnter(case)  : cette case est-elle franchissable POUR CETTE UNITÉ ? (voir systems/passability.ts)
 *  - stepCost(case)  : durée relative du pas qui arrive sur cette case (1 = normal, 1,5 = forêt…)
 *
 * Les pas sont ceux de la grille du jeu : 8 directions, la diagonale coûte comme un pas droit (comme `distance`).
 * Une diagonale est refusée si les DEUX cases qu'elle frôle sont bloquées (on ne se faufile pas dans un mur en biais).
 *
 * findRoute = ce que le jeu appelle : il garde l'ancien trajet en ligne droite (diagonale puis ligne droite) quand il
 * est libre et aussi rapide que le meilleur, sinon il contourne. Le comportement ne change donc que là où il fallait.
 */
import { buildPath, inBounds, sameCell } from "./grid";
import type { Cell } from "./types";

export interface RouteRules {
	width: number;
	height: number;
	/** La case est-elle franchissable pour l'unité qui voyage ? */
	canEnter: (cell: Cell) => boolean;
	/** Durée relative du pas qui ARRIVE sur cette case (défaut : 1). */
	stepCost?: (cell: Cell) => number;
}

const EPSILON = 1e-9;
/** Ordre fixe : le résultat est le même à chaque partie. */
const DIRECTIONS: [number, number][] = [
	[0, -1],
	[1, 0],
	[0, 1],
	[-1, 0],
	[1, -1],
	[1, 1],
	[-1, 1],
	[-1, -1],
];

const costOf = (rules: RouteRules, cell: Cell): number => rules.stepCost?.(cell) ?? 1;

/** Peut-on faire ce pas de `a` vers sa voisine `b` ? */
export function canStep(a: Cell, b: Cell, rules: RouteRules): boolean {
	if (!inBounds(b, rules.width, rules.height) || !rules.canEnter(b)) return false;
	const diagonal = a.x !== b.x && a.y !== b.y;
	const squeezing = diagonal && !rules.canEnter({ x: b.x, y: a.y }) && !rules.canEnter({ x: a.x, y: b.y });
	return !squeezing;
}

/** Durée totale d'une route (null si un de ses pas est interdit). */
export function routeCost(from: Cell, route: Cell[], rules: RouteRules): number | null {
	let at = from;
	let total = 0;
	for (const next of route) {
		if (!canStep(at, next, rules)) return null;
		total += costOf(rules, next);
		at = next;
	}
	return total;
}

interface Node {
	cell: Cell;
	cost: number;
	steps: number;
	before: Node | null;
}

/** À coût égal (ou presque), le chemin qui a le moins de pas gagne. */
const better = (a: Node, b: Node): boolean => (Math.abs(a.cost - b.cost) > EPSILON ? a.cost < b.cost : a.steps < b.steps);

/** Remonte jusqu'au départ (la case de départ n'est pas incluse, comme buildPath). */
function unwind(last: Node): Cell[] {
	const path: Cell[] = [];
	for (let n: Node | null = last; n && n.before; n = n.before) path.push(n.cell);
	return path.reverse();
}

/**
 * Le chemin le plus rapide de `from` à `to` (Dijkstra), ou null s'il n'y en a aucun.
 * Les cartes sont petites (26 x 99 au plus) : une liste simple suffit, pas besoin d'un tas.
 */
export function findPath(from: Cell, to: Cell, rules: RouteRules): Cell[] | null {
	if (sameCell(from, to)) return [];
	if (!inBounds(to, rules.width, rules.height) || !rules.canEnter(to)) return null;

	const key = (c: Cell): number => c.y * rules.width + c.x;
	const start: Node = { cell: from, cost: 0, steps: 0, before: null };
	const seen = new Map<number, Node>([[key(from), start]]);
	const closed = new Set<number>();
	const open: Node[] = [start];

	while (open.length > 0) {
		let best = 0;
		for (let i = 1; i < open.length; i++) if (better(open[i], open[best])) best = i;
		const cur = open.splice(best, 1)[0];
		if (closed.has(key(cur.cell))) continue; // version dépassée d'une case déjà traitée
		closed.add(key(cur.cell));
		if (sameCell(cur.cell, to)) return unwind(cur);

		for (const [dx, dy] of DIRECTIONS) {
			const next = { x: cur.cell.x + dx, y: cur.cell.y + dy };
			if (!canStep(cur.cell, next, rules) || closed.has(key(next))) continue;
			const node: Node = { cell: next, cost: cur.cost + costOf(rules, next), steps: cur.steps + 1, before: cur };
			const old = seen.get(key(next));
			if (old && !better(node, old)) continue;
			seen.set(key(next), node);
			open.push(node);
		}
	}
	return null;
}

/** Le chemin que suit une unité : la ligne droite d'avant si elle est libre et aussi rapide, sinon le contournement. */
export function findRoute(from: Cell, to: Cell, rules: RouteRules): Cell[] | null {
	const best = findPath(from, to, rules);
	if (!best) return null;
	const line = buildPath(from, to);
	const lineCost = routeCost(from, line, rules);
	const bestCost = routeCost(from, best, rules) ?? Infinity;
	return lineCost !== null && lineCost <= bestCost + EPSILON ? line : best;
}
