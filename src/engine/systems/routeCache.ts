/*
 * SYSTÈME : CACHE DES CHEMINS — évite de relancer le pathfinding pour un trajet déjà calculé.
 *
 * Clé : profil de l'unité (ce qu'elle franchit et sa pénalité de terrain, voir travel.ts > routeProfile) + case de départ + case d'arrivée.
 * Toutes les unités de même profil partagent donc les mêmes entrées (20 ouvriers : un seul calcul par trajet).
 *
 * Le cache est propre à chaque monde (WeakMap) : charger une partie ou changer de carte repart de zéro tout seul.
 * Il est vidé par invalidateRoutes(w), à appeler chaque fois qu'un changement peut modifier un chemin :
 *   - une case découverte, de la vapeur dissipée (systems/discovery.ts) ;
 *   - un bâtiment construit (systems/construction.ts) ;
 *   - plus tard : un pont posé, un terrain qui change.
 * Filet de sécurité : si le nombre de cases découvertes ou de bâtiments a changé sans appel à invalidateRoutes (modification directe,
 * tests), le cache est aussi vidé.
 *
 * Les chemins sont toujours rendus en COPIE : une unité garde les cases de son chemin (u.cell = u.path.shift()) et ne doit jamais
 * partager d'objet avec le cache.
 */
import type { Cell, World } from "../types";

/** Nombre maximal de trajets gardés par monde ; au-delà, les plus anciens sont oubliés. */
const MAX_ENTRIES = 4000;

interface Entry {
	stamp: string;
	routes: Map<string, Cell[] | null>;
}

const caches = new WeakMap<World, Entry>();
const stats = { hits: 0, misses: 0 };

const stampOf = (w: World): string => `${w.discovered.length}:${w.buildings.length}`;
const copy = (route: Cell[] | null): Cell[] | null => (route ? route.map((c) => ({ ...c })) : null);

/** Oublie tous les chemins de ce monde. */
export function invalidateRoutes(w: World): void {
	caches.delete(w);
}

/** Le chemin du cache, ou `compute()` (puis mémorisé). `null` (aucun chemin) est mémorisé aussi. */
export function cachedRoute(w: World, profile: string, from: Cell, to: Cell, compute: () => Cell[] | null): Cell[] | null {
	const stamp = stampOf(w);
	let cache = caches.get(w);
	if (!cache || cache.stamp !== stamp) {
		cache = { stamp, routes: new Map() };
		caches.set(w, cache);
	}
	const key = `${profile}|${from.x},${from.y}>${to.x},${to.y}`;
	if (cache.routes.has(key)) {
		stats.hits++;
		return copy(cache.routes.get(key) ?? null);
	}
	stats.misses++;
	const route = copy(compute());
	if (cache.routes.size >= MAX_ENTRIES) cache.routes.delete(cache.routes.keys().next().value as string);
	cache.routes.set(key, route);
	return copy(route);
}

/** Compteurs pour les tests et le débogage. */
export const routeCacheStats = (): { hits: number; misses: number } => ({ ...stats });
export const resetRouteCacheStats = (): void => {
	stats.hits = 0;
	stats.misses = 0;
};
