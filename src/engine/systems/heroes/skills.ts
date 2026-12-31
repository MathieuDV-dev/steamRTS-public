/*
 * HÉROS : COMPÉTENCES DE COMBAT d'un héros — celles de son fichier, celles de TOUS les héros (progression.json > heroSkills)
 * et celles que l'arbre débloque (un effet { "unlockSkill": "id" } sur un nœud appris). Sans doublon, dans cet ordre.
 */
import type { GameData, Id, Unit } from "../../types";
import { heroDef } from "./state";
import { learnedNodes } from "./tree";

export function heroSkillIds(data: GameData, u: Unit): Id[] {
	const def = heroDef(data, u.kind);
	if (!def) return [];
	const unlocked = u.hero
		? learnedNodes(def, u.hero).flatMap(({ node }) => node.def.effects.flatMap((e) => ("unlockSkill" in e ? [e.unlockSkill] : [])))
		: [];
	return [...new Set([...(def.skills ?? []), ...(data.progression?.heroSkills ?? []), ...unlocked])];
}
