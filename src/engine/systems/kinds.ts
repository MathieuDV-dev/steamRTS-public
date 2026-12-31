/*
 * TYPES D'UNITÉ ET VARIANTES — un héros peut hériter d'un autre ("extends", voir data/heroMerge.ts) : « Garreth robotisé » est
 * une variante de Garreth. Tout ce que les données disent de « garreth » (signaux, objectifs, tuiles, modificateurs…) vaut aussi
 * pour ses variantes. L'inverse est faux : ce qui vise la variante ne vise pas le Garreth d'origine.
 */
import type { GameData, Id } from "../types";

/** Le type lui-même, puis ses parents, du plus proche au plus lointain. */
export function lineageOf(data: GameData, kind: Id): Id[] {
	const out: Id[] = [kind];
	for (let next = data.units[kind]?.extends; next && !out.includes(next); next = data.units[next]?.extends) out.push(next);
	return out;
}

/** `kind` est-il `wanted`, ou une variante de `wanted` ? */
export const isKind = (data: GameData, kind: Id, wanted: Id | Id[]): boolean =>
	lineageOf(data, kind).some((k) => (Array.isArray(wanted) ? wanted.includes(k) : wanted === k));
