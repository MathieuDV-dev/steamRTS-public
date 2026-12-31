/*
 * SYSTÈME : EFFETS DES BÂTIMENTS — ce qu'un bâtiment APPORTE une fois construit.
 *
 * Un bâtiment (data/json/buildings.json) a une liste `effects`. Chaque effet a un `type` :
 *   storage   { amount: { "wood": 100, "*": 10 } }   capacité de stockage en plus ("*" = toutes les autres ressources)
 *   food      {}                                      comme une ferme : ajoute la nourriture de la carte (population max)
 *   recruit   { units: ["percebrume"] }               permet de recruter ces unités (systems/recruit.ts)
 *   modifier  { stat, op, value, units? }             modifie une statistique des unités (systems/stats.ts)
 *
 * Ajouter un bâtiment qui n'utilise que ces effets = UNE entrée dans buildings.json + son nombre d'emplacements dans town.json.
 * Ajouter un NOUVEAU type d'effet : l'ajouter à BuildingEffect (types.ts), puis le lire là où il compte
 * (ex. un système qui appelle effectsOfType(builtEffects(ctx), "montype")), et le décrire dans systems/effectText.ts.
 *
 * `producesFood: true` (ancienne écriture de la ferme) reste accepté : il vaut l'effet { type: "food" }.
 * `requires` : le bâtiment n'est pas proposé tant que la condition n'est pas remplie (pour l'instant : niveau du campement).
 */
import type { GameContext } from "../context";
import type { BuildingDef, BuildingEffect, Id, World } from "../types";
import { holds } from "./conditions";
import { t } from "../../i18n";

/** Les effets d'un bâtiment, ancienne écriture comprise. */
export const effectsOf = (def: BuildingDef | undefined): BuildingEffect[] =>
	!def ? [] : [...(def.producesFood ? [{ type: "food" as const }] : []), ...(def.effects ?? [])];

/** Les effets de tous les bâtiments construits sur cette carte (un bâtiment construit deux fois compte deux fois). */
export const builtEffects = (ctx: GameContext, w: World = ctx.world): BuildingEffect[] => w.buildings.flatMap((key) => effectsOf(ctx.data.buildings[key]));

/** Garde seulement les effets d'un type : effectsOfType(effects, "recruit"). */
export function effectsOfType<T extends BuildingEffect["type"]>(effects: BuildingEffect[], type: T): Extract<BuildingEffect, { type: T }>[] {
	return effects.filter((e): e is Extract<BuildingEffect, { type: T }> => e.type === type);
}

/**
 * Pourquoi ce bâtiment n'est pas encore accessible (null = il l'est). Ex. la trésorerie exige un campement de niveau 2 ;
 * le dispensaire exige un choix d'histoire (`requires.if`, même grammaire que les conditions des évènements : voir conditions.ts).
 */
export function requirementProblem(ctx: GameContext, key: Id, w: World = ctx.world): string | null {
	const def = ctx.data.buildings[key];
	const level = def?.requires?.townLevel;
	if (level !== undefined && w.townLevel < level) return t("construction:locked", { label: def.label, level });
	if (def?.requires?.if && !holds({ state: ctx.state, world: w }, def.requires.if)) return t("construction:lockedStory", { label: def.label });
	return null;
}
