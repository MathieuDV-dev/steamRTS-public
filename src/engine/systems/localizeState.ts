/*
 * NOMS ÉCRITS DANS L'ÉTAT — quand la langue change en cours de partie.
 *
 * Presque tout texte du jeu est relu à chaque fois (t(), accesseurs des données) et suit donc la langue tout seul.
 * Restent les noms fabriqués UNE fois, à la création, et gardés dans l'état : « Ouvrier 1 » (unité) et le nom d'un gisement.
 * relocalizeNames() les refait dans la langue en cours. Le numéro d'une unité est dans son identifiant (« ouvrier-3 »).
 */
import type { GameData, GameState } from "../types";
import { unitName } from "./heroes/state";
import { syncNodeName } from "./nodes";

export function relocalizeNames(state: GameState, data: GameData): void {
	for (const w of Object.values(state.worlds)) {
		for (const u of w.units) {
			const n = Number(u.id.slice(u.kind.length + 1)) || 1;
			u.name = unitName(data, u.kind, n, u.gender);
		}
		for (const r of w.resources) syncNodeName(w, r);
	}
}
