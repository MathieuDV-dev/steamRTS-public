/*
 * SYSTÈME : DÉPLACEMENT — comment une unité traverse la carte, case par case.
 * Une unité a un `path` (liste de cases). Chaque pas prend une durée : un nombre fixe de secondes,
 * ou une fonction de la case d'arrivée (terrain, bottes : voir systems/travel.ts > stepFn).
 *
 * Le CHOIX du chemin n'est pas ici : travel.ts > planRoute le calcule (il contourne les obstacles), puis
 * followRoute l'applique à l'unité.
 */
import { buildPath } from "../grid";
import type { Activity, Cell, Unit } from "../types";

/** Durée d'un pas : un nombre de secondes, ou une fonction de la case d'arrivée. */
export type StepTime = number | ((cell: Cell) => number);
const secondsFor = (step: StepTime, cell: Cell): number => (typeof step === "number" ? step : step(cell));

/**
 * Envoie l'unité suivre `route` (cases à parcourir, sans la case de départ). Si elle est déjà en mouvement,
 * elle termine d'abord son pas en cours, et `route` doit partir de ce pas (planRoute s'en occupe).
 * Retourne true si elle est (ou reste) en mouvement, false si elle est déjà arrivée.
 */
export function followRoute(u: Unit, route: Cell[], step: StepTime): boolean {
	const moving = u.path.length > 0;
	u.path = [...(moving ? [u.path[0]] : []), ...route];
	if (!moving && u.path.length > 0) u.stepLeft = secondsFor(step, u.path[0]);
	return u.path.length > 0;
}

/**
 * Ligne droite vers `target`, SANS contourner quoi que ce soit. Gardée pour les tests et les cas simples :
 * pour un vrai ordre, passer par travel.ts > planRoute puis followRoute.
 */
export function setPath(u: Unit, target: Cell, step: StepTime): boolean {
	const base = u.path.length > 0 ? u.path[0] : u.cell;
	return followRoute(u, buildPath(base, target), step);
}

/**
 * Fait avancer l'unité de `dt` secondes.
 *  'moving'  : elle est en chemin
 *  'arrived' : elle vient de finir son chemin
 *  'still'   : elle ne bouge pas
 */
export function advanceMovement(u: Unit, dt: number, step: StepTime): "moving" | "arrived" | "still" {
	if (u.path.length === 0) return "still";
	u.stepLeft -= dt;
	if (u.stepLeft > 0) return "moving";
	u.cell = u.path.shift()!;
	if (u.path.length > 0) {
		u.stepLeft = secondsFor(step, u.path[0]);
		return "moving";
	}
	return "arrived";
}

/** Activité courante, qui détermine le son joué (units.json > sounds). */
export function activityOf(u: Unit): Activity {
	if (u.path.length > 0) return "walk";
	if (u.task?.type === "harvest" && u.task.phase === "gathering") return "gather";
	if (u.task?.type === "build") return "build";
	return "idle";
}
