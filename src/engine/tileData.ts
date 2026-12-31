/*
 * TUILES DÉCLENCHEUSES — la DESCRIPTION des tuiles d’un scénario (data/json/scenarios/*.json > tiles). Données pures, sans logique :
 * ce qui se passe quand une unité arrive est dans systems/tiles.ts.
 *
 * Exemple :
 *   "tiles": [
 *     { "id": "mine", "cell": "B2", "text": "Mine d’or. Le filon brille, dans la roche." },
 *     { "id": "embuscade-1", "cell": "D4", "event": "attaque-loups", "trigger": "pass", "unique": true, "chance": 40 }
 *   ]
 */
import { cellLabel } from "./grid";
import type { Cell, Condition, Id, ScenarioDef, World } from "./types";

export interface TileTrigger {
	/** Identifiant, unique dans le scénario (sert à se souvenir de ce qui a été déclenché). */
	id: Id;
	/** Case, ex. "B2". */
	cell: string;
	/** Phrase dite quand la tuile se déclenche. Elle est aussi relue par la touche 5 (voir `describe`). */
	text?: string;
	/** Évènement de data/json/events.json à déclencher (ex. une embuscade). */
	event?: Id;
	/** "stop" (défaut) : seulement quand une unité S’ARRÊTE sur la case. "pass" : dès qu’elle entre sur la case, même en la traversant. */
	trigger?: "stop" | "pass";
	/**
	 * true  : UNE seule fois pour toute la partie (mémorisé dans la sauvegarde).
	 * false (défaut) : une fois par SESSION (non sauvegardé) : une unité qui repasse dix fois n’énerve personne, et le texte
	 *                  se relit si on recharge la partie une semaine plus tard.
	 */
	unique?: boolean;
	/** true : à CHAQUE passage, sans mémoire (ex. une zone dangereuse avec `chance`). */
	always?: boolean;
	/** Probabilité de déclenchement en %, de 0 à 100 (défaut 100). Un tirage raté n’est PAS mémorisé : on retente au prochain passage. */
	chance?: number;
	/** Types d’unités qui déclenchent la tuile (défaut : toutes). */
	who?: Id | Id[];
	/** false : le texte n’est pas relu par la touche 5 (utile pour un secret). Défaut : true. */
	describe?: boolean;
		/** Condition : la tuile ne se déclenche que si elle est vraie (voir systems/conditions.ts). */
		if?: Condition;
}

/** Les tuiles d’un scénario (aucune s’il n’en déclare pas). */
export const tilesOf = (def: ScenarioDef): TileTrigger[] => (def as ScenarioDef & { tiles?: TileTrigger[] }).tiles ?? [];

/** Les tuiles posées sur cette case. */
export const tilesAt = (w: World, cell: Cell): TileTrigger[] => {
	const label = cellLabel(cell);
	return tilesOf(w.def).filter((t) => t.cell.toUpperCase() === label);
};

/** Textes des tuiles de cette case que la touche 5 doit relire. */
export const tileTextsAt = (w: World, cell: Cell): string[] => tilesAt(w, cell).flatMap((t) => (t.text && t.describe !== false ? [t.text] : []));
