/*
 * HÉROS : MODIFICATEURS — ce que les compétences d'un héros changent aux statistiques des unités.
 *
 * Appelé par systems/stats.ts (statOf), comme source de modificateurs au même titre que les objets et les bâtiments.
 * Chaque effet d'un nœud de l'arbre dit QUI il touche (`target`) :
 *   self       : le héros lui-même
 *   group      : toutes les unités de son groupe militaire, lui compris (voir group.ts)
 *   supervised : les ouvriers qui récoltent l'activité que le héros supervise (voir supervise.ts)
 * Le bonus grandit avec le rang du nœud : « add » = valeur x rang, « mul » = valeur ^ rang (1,1 par niveau : 1,1 puis 1,21…).
 * Ce fichier n'importe stats.ts qu'en TYPE : stats.ts l'importe, il ne faut pas de cycle à l'exécution.
 */
import type { GameData, HeroModifierEffect, Modifier, Unit } from "../../types";
import type { SourcedModifier } from "../stats";
import { groupMates } from "./group";
import { isSupervising } from "./state";
import { learnedNodes } from "./tree";

/** L'effet d'un nœud, mis à l'échelle de son rang. */
export const scaleEffect = (e: HeroModifierEffect, rank: number): Modifier => ({
	stat: e.stat,
	op: e.op,
	value: e.op === "add" ? e.value * rank : e.value ** rank,
	resources: e.resources,
});

function appliesTo(units: Unit[], hero: Unit, target: HeroModifierEffect["target"], who: Unit): boolean {
	if (target === "self") return hero === who;
	if (target === "group") return groupMates(units, hero).includes(who);
	return isSupervising(hero) && who.task?.type === "harvest" && who.task.resourceId === hero.hero?.assignment?.resourceId;
}

/** Les modificateurs que les héros de `units` donnent à `who`. */
export function heroModifiers(data: GameData, units: Unit[], who: Unit): SourcedModifier[] {
	const out: SourcedModifier[] = [];
	for (const hero of units ?? []) {
		const def = data.units[hero.kind]?.hero;
		if (!def || !hero.hero) continue;
		for (const { node, rank } of learnedNodes(def, hero.hero)) {
			for (const e of node.def.effects) {
				if ("stat" in e && appliesTo(units, hero, e.target, who)) out.push({ source: `${hero.name}, ${node.def.label}`, mod: scaleEffect(e, rank) });
			}
		}
	}
	return out;
}
