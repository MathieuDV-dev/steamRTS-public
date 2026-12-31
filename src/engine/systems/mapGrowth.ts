/*
 * SYSTÈME : AGRANDISSEMENT DE LA CARTE
 *
 * La carte ne grandit que vers l'EST (colonnes en plus) et le SUD (lignes en plus) : les cases existantes gardent leur nom
 * (C3 reste C3), seules des cases se rajoutent après la dernière colonne et la dernière ligne.
 *
 * Qui décide de la taille : `world.def.width` et `height`. Cette définition n'est pas sauvegardée : elle est recalculée au
 * chargement à partir de la phase (systems/phases.ts, resolveDef). Une taille qui vient d'une phase est donc retrouvée toute seule ;
 * un agrandissement décidé AILLEURS (un évènement, par exemple) devrait être mémorisé dans le monde pour survivre à une sauvegarde.
 *
 * Ce fichier ne change pas la taille : il met à jour l'ÉTAT du monde une fois la définition changée.
 */
import { expandCells, parseCell } from "../grid";
import type { World } from "../types";
import { initialVeils, mapCells, markDiscovered } from "./discovery";
import { invalidateRoutes } from "./routeCache";

export interface MapSize {
	width: number;
	height: number;
}

/**
 * La définition de `w` vient de recevoir une carte plus grande que `before`. Les nouvelles cases sont INCONNUES et reçoivent leur
 * vapeur (celle de leur zone dans `veils`, sinon `defaultVeil`) ; les anciennes ne changent pas (leur vapeur dissipée le reste).
 * `reveal` : des cases (« D1:D5 ») révélées d'emblée. Retourne le nombre de nouvelles cases (0 : la carte n'a pas grandi).
 */
export function growMap(w: World, before: MapSize, reveal: string[] = []): number {
	const isNew = (label: string): boolean => {
		const c = parseCell(label);
		return c.x >= before.width || c.y >= before.height;
	};
	const fresh = mapCells(w.def).filter(isNew);
	if (fresh.length === 0) return 0;
	const veils = initialVeils(w.def, w.discovered);
	for (const label of fresh) if (veils[label] && !(label in w.veils)) w.veils[label] = veils[label];
	for (const label of expandCells(reveal)) markDiscovered(w, parseCell(label));
	invalidateRoutes(w); // de nouvelles cases changent les chemins possibles (systems/routeCache.ts)
	return fresh.length;
}
