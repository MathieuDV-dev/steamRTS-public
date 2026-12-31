/*
 * SYSTÈME : GISEMENTS QUI CHANGENT D'ÉTAT — épuisé, puis rouvert par un bâtiment (effet « reopen », voir buildings.json).
 *
 * Un gisement épuisé n'est jamais retiré de la carte : il reste avec amount = 0 (et son id). Ce fichier :
 *  - choisit son NOM selon son état (syncNodeName) : texte « depletedName » quand il est épuisé, « reopenedName » une fois rouvert,
 *    écrits dans src/locales/<langue>/scenarios.json > <scénario>.resources.<id> ; sans ces textes, le nom d'origine est gardé ;
 *  - le ROUVRE (reopenAt) : l'ouvrier vient de finir un bâtiment « reopen » sur la case d'un gisement épuisé.
 * Un gisement ne se rouvre qu'UNE fois (reopened est mémorisé, et sauvegardé avec le gisement).
 */
import { sameCell } from "../grid";
import type { Cell, ResourceNode, World } from "../types";
import { hasText, t } from "../../i18n";

/** Y a-t-il sur cette case un gisement épuisé, pas encore rouvert ? */
export const canReopen = (w: World, cell: Cell): boolean => w.resources.some((r) => sameCell(r.cell, cell) && r.amount <= 0 && !r.reopened);

/** Refait le nom du gisement selon son état (aussi appelée au changement de langue : voir localizeState.ts). */
export function syncNodeName(w: World, r: ResourceNode): void {
	const base = "scenarios:" + w.id + ".resources." + r.id;
	const key = r.reopened ? base + ".reopenedName" : r.amount <= 0 ? base + ".depletedName" : null;
	const def = w.def.resources.find((x) => x.id === r.id);
	r.name = key && hasText(key) ? t(key) : (def?.name ?? r.name);
}

/** Rouvre le gisement épuisé de cette case. Retourne le gisement, ou undefined s'il n'y en avait pas. */
export function reopenAt(w: World, cell: Cell, e: { amount: number; gatherSeconds?: number }): ResourceNode | undefined {
	const r = w.resources.find((x) => sameCell(x.cell, cell) && x.amount <= 0 && !x.reopened);
	if (!r) return undefined;
	r.amount = e.amount;
	r.reopened = true;
	if (e.gatherSeconds) r.gatherSeconds = e.gatherSeconds;
	syncNodeName(w, r);
	return r;
}
