/*
 * HÉROS : ARBRE DE COMPÉTENCES — lecture de l'arbre (data/json/heroes/<id>.json > hero.tree) et dépense des points.
 *
 * L'arbre est découpé en BRANCHES (Distance, Campement, Déplacement…), chaque branche en NŒUDS.
 * Un nœud a un nombre de niveaux (maxLevel), un coût en points par niveau (1 par défaut), des prérequis (`requires`)
 * et des effets. Le rang acquis est dans unit.hero.ranks[idDuNœud].
 * Les effets sont appliqués par modifiers.ts (statistiques) et skills.ts (compétences de combat débloquées).
 */
import type { GameContext } from "../../context";
import type { GameData, HeroDef, HeroState, Id, TreeNodeDef, Unit } from "../../types";
import { heroDef, heroStateOf } from "./state";
import { t } from "../../../i18n";

export interface TreeNode {
	id: Id;
	branch: Id;
	branchLabel: string;
	def: TreeNodeDef;
}

/** Tous les nœuds de l'arbre, branche par branche. */
export const treeNodes = (def: HeroDef): TreeNode[] =>
	Object.entries(def.tree).flatMap(([branch, b]) => Object.entries(b.nodes).map(([id, node]) => ({ id, branch, branchLabel: b.label, def: node })));

export const rankOf = (h: HeroState, id: Id): number => h.ranks[id] ?? 0;
export const nodeCost = (n: TreeNode): number => n.def.cost ?? 1;

/** Les nœuds appris (rang au moins 1), avec leur rang. */
export function learnedNodes(def: HeroDef, h: HeroState): { node: TreeNode; rank: number }[] {
	return treeNodes(def).flatMap((node) => {
		const rank = rankOf(h, node.id);
		return rank > 0 ? [{ node, rank }] : [];
	});
}

/** Pourquoi on ne peut pas dépenser un point ici (null : c'est possible). */
export function nodeProblem(data: GameData, u: Unit, id: Id): string | null {
	const def = heroDef(data, u.kind);
	const h = heroStateOf(data, u);
	const node = def && treeNodes(def).find((n) => n.id === id);
	if (!def || !h || !node) return t("tree:unknown");
	if (rankOf(h, id) >= node.def.maxLevel) return t("tree:maxed", { label: node.def.label });
	for (const req of node.def.requires ?? []) {
		if (rankOf(h, req.node) >= req.level) continue;
		const needed = treeNodes(def).find((n) => n.id === req.node);
		return t("tree:requires", { label: needed?.def.label ?? req.node, level: req.level });
	}
	if (h.points < nodeCost(node)) return t("tree:notEnough", { have: h.points, need: nodeCost(node) });
	return null;
}

/** Dépense les points d'un niveau du nœud. Dit le résultat. Retourne true si c'est fait. */
export function spendPoint(ctx: GameContext, u: Unit, id: Id): boolean {
	const problem = nodeProblem(ctx.data, u, id);
	if (problem) {
		ctx.fail(problem);
		return false;
	}
	const def = heroDef(ctx.data, u.kind)!;
	const h = heroStateOf(ctx.data, u)!;
	const node = treeNodes(def).find((n) => n.id === id)!;
	h.points -= nodeCost(node);
	h.ranks[id] = rankOf(h, id) + 1;
	const left = h.points === 0 ? t("tree:noneLeft") : t("tree:left", { count: h.points });
	ctx.say(t("tree:learns", { name: u.name, label: node.def.label, rank: h.ranks[id], max: node.def.maxLevel, left }));
	return true;
}
