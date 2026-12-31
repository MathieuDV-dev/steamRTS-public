/*
 * RÈGLES DES OBJETS — qui peut avoir quoi, et ce qui ne se retire pas.
 *
 * Dans data/json/tools.json, deux champs décident :
 *   "units": ["percebrume"]  les types d'unités qui peuvent utiliser l'objet (absent : celles qui récoltent) ;
 *   "bound": true            l'objet est LIÉ à son type d'unité : on ne peut ni le retirer ni le donner à une autre unité
 *                            (la moto à vapeur du perce-brume).
 *
 * Il n'existe pas encore de commande pour retirer ou donner un objet. Le jour où elle existera, elle devra appeler
 * unequipProblem() / giveProblem() avant d'agir : la règle est déjà là, testée, et la monture est déjà protégée.
 */
import type { GameData, Id, Unit } from "../types";
import { t } from "../../i18n";

const phrase = (data: GameData, u: Unit, label: string): string => t("itemRules:bound", { label, unit: data.units[u.kind].label });

/** Pourquoi cet objet ne peut pas être retiré de l'unité (null = on peut). */
export function unequipProblem(data: GameData, u: Unit, itemId: Id): string | null {
	const tool = data.tools[itemId];
	return tool?.bound ? phrase(data, u, tool.label) : null;
}

/** Pourquoi cet objet ne peut pas passer de `from` à `to` (null = on peut). */
export function giveProblem(data: GameData, from: Unit, to: Unit, itemId: Id): string | null {
	const tool = data.tools[itemId];
	if (!tool) return null;
	const locked = unequipProblem(data, from, itemId);
	if (locked) return locked;
	if (tool.units && !tool.units.includes(to.kind)) return t("itemRules:notUsable", { label: tool.label, unit: data.units[to.kind].label });
	return null;
}
