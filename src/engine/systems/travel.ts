/*
 * SYSTÈME : TEMPS DE TRAJET ET CHOIX DU CHEMIN
 * Durée d'un pas = game.json > moveSeconds
 *                  x facteur du terrain de la case d'arrivée (forêt plus lente…)
 *                  ÷ vitesse de déplacement de l'unité (bottes…).
 *
 * Le CHEMIN est le plus rapide qui évite ce que l'unité ne peut pas franchir (rivière, vapeur épaisse…) :
 * voir pathfinding.ts (l'algorithme) et passability.ts (qui peut passer où). planRoute est LA fonction à appeler
 * avant d'envoyer une unité quelque part : un ordre du joueur, un aller-retour de récolte, plus tard un convoi.
 * Les chemins calculés sont mis en cache (routeCache.ts), vidé à chaque découverte de case et à chaque construction.
 */
import type { GameContext } from "../context";
import { buildPath, cellLabel } from "../grid";
import { findRoute, type RouteRules } from "../pathfinding";
import { moveFactorAt } from "../terrain";
import type { Cell, Unit } from "../types";
import { isDiscovered } from "./discovery";
import { moveSpeed } from "./inventory";
import { applyTerrainPenalty, statOf } from "./stats";
import { blockReason, canEnter, revealHidden } from "./passability";
import { cachedRoute } from "./routeCache";
import { t } from "../../i18n";

/** Durée du pas qui ARRIVE sur `cell`, pour cette unité. À passer à followRoute / advanceMovement. */
export function stepFn(ctx: GameContext, u: Unit): (cell: Cell) => number {
	const base = ctx.data.game.moveSeconds / statOf(ctx, u, "moveSpeed", moveSpeed(ctx.data, u));
	const penalty = statOf(ctx, u, "terrainPenalty"); // 1 = la forêt ralentit, 0 = l'unité l'ignore
	return (cell) => base * applyTerrainPenalty(moveFactorAt(ctx.world, cell), penalty);
}

/** Les règles de la carte pour cette unité : où elle peut entrer, ce que coûte chaque pas. */
function routeRules(ctx: GameContext, u: Unit, penalty: number): RouteRules {
	const w = ctx.world;
	return {
		width: w.def.width,
		height: w.def.height,
		canEnter: (cell) => canEnter(ctx, u, cell),
		// Une case inconnue compte 1 : son vrai terrain n'est pas connu de la joueuse, il ne doit pas guider le chemin.
		stepCost: (cell) => (isDiscovered(w, cell) ? applyTerrainPenalty(moveFactorAt(w, cell), penalty) : 1),
	};
}

/**
 * Tout ce qui, POUR UNE UNITÉ, change le résultat du calcul de chemin : ce qu'elle franchit (canEnter) et la part de ralentissement
 * du terrain qu'elle subit (stepCost). Deux unités de même profil ont les mêmes chemins : elles partagent le cache.
 */
function routeProfile(ctx: GameContext, u: Unit, penalty: number): string {
	const crossing = [...(ctx.data.units[u.kind]?.canCross ?? [])].sort().join(",");
	return `${crossing}|${penalty}`;
}

/** Le chemin le plus rapide de `from` à `to` pour cette unité (null : aucun). Ne dit rien, ne découvre rien. Mis en cache. */
export function routeCells(ctx: GameContext, u: Unit, from: Cell, to: Cell): Cell[] | null {
	const penalty = statOf(ctx, u, "terrainPenalty"); // le perce-brume ignore la forêt : elle ne lui coûte pas plus cher
	return cachedRoute(ctx.world, routeProfile(ctx, u, penalty), from, to, () => findRoute(from, to, routeRules(ctx, u, penalty)));
}

/** Durée totale du trajet (à défaut de chemin : celle de la ligne droite, pour afficher quand même un ordre de grandeur). */
export function travelSeconds(ctx: GameContext, u: Unit, from: Cell, to: Cell): number {
	const step = stepFn(ctx, u);
	const route = routeCells(ctx, u, from, to) ?? buildPath(from, to);
	return route.reduce((sum, c) => sum + step(c), 0);
}

/** Secondes avant la fin du chemin en cours (0 si l'unité est immobile). */
export function pathSecondsLeft(ctx: GameContext, u: Unit): number {
	if (u.path.length === 0) return 0;
	const step = stepFn(ctx, u);
	return Math.max(u.stepLeft, 0) + u.path.slice(1).reduce((sum, c) => sum + step(c), 0);
}

/** Le résultat de planRoute : le chemin à suivre, ou la phrase qui explique pourquoi il n'y en a pas. */
export type RoutePlan = { path: Cell[] } | { problem: string };

/** « Aucun chemin ne mène à C7. Une vapeur épaisse bloque le passage. » (le premier obstacle de la ligne droite explique). */
function noRouteText(ctx: GameContext, u: Unit, from: Cell, to: Cell): string {
	const head = t("world:noRoute", { cell: cellLabel(to) });
	const why = buildPath(from, to)
		.map((c) => blockReason(ctx, u, c))
		.find((text) => text !== null);
	return why ? `${head} ${why}` : head;
}

/**
 * Prépare le trajet de l'unité vers `to` (depuis la fin de son pas en cours si elle marche).
 *  - la case visée est fermée pour elle : la phrase de l'obstacle (vapeur épaisse, rivière…) ;
 *  - aucun chemin : « Aucun chemin ne mène à… » ;
 *  - un terrain caché est sur la route : il se découvre, et la phrase le dit (voir passability.revealHidden).
 * Ne bouge pas l'unité : c'est followRoute (movement.ts) qui l'envoie.
 */
export function planRoute(ctx: GameContext, u: Unit, to: Cell): RoutePlan {
	const from = u.path.length ? u.path[0] : u.cell;
	const closed = blockReason(ctx, u, to);
	if (closed) return { problem: closed };
	const path = routeCells(ctx, u, from, to);
	if (!path) return { problem: noRouteText(ctx, u, from, to) };
	const hidden = revealHidden(ctx, u, path);
	return hidden ? { problem: hidden } : { path };
}

/** Pourquoi l'unité ne peut pas aller là (null = elle peut). Même règle que planRoute. */
export function routeProblem(ctx: GameContext, u: Unit, to: Cell): string | null {
	const plan = planRoute(ctx, u, to);
	return "problem" in plan ? plan.problem : null;
}
