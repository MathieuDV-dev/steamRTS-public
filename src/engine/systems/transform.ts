/*
 * TRANSFORMATION D'UNE UNITÉ — « Garreth » devient « Garreth robotisé » (récompense { type: "transformUnit", from, to }).
 * L'unité reste la même : id, case, groupe, niveau, expérience, blessures. Le type cible doit exister (un fichier de héros avec
 * "extends", voir docs/HEROS.md). Toutes les cartes sont concernées.
 */
import type { GameContext } from "../context";
import type { GameData, Id, Unit } from "../types";
import { maxHpOf } from "./health";
import { startKit } from "./inventory";
import { isKind } from "./kinds";
import { newHeroState, unitName } from "./heroes/state";
import { treeNodes } from "./heroes/tree";

function change(data: GameData, u: Unit, to: Id): void {
	const def = data.units[to];
	const oldDef = data.units[u.kind];
	const oldKit = startKit(data, u.kind);
	const renamed = u.name !== unitName(data, u.kind, 1, u.gender); // un nom qui n'est pas celui du type est gardé
	u.kind = to;
	if (typeof def.gender === "string" && def.gender !== "random") u.gender = def.gender;
	if (!renamed) u.name = unitName(data, to, 1, u.gender);

	// Équipement : on retire ce que le nouveau type ne peut pas porter et ses anciens objets de départ, puis on donne les nouveaux.
	const kit = startKit(data, to);
	const dropped = oldKit.filter((id) => !kit.includes(id));
	u.tools = u.tools.filter((id) => !dropped.includes(id) && (!data.tools[id]?.units || data.tools[id].units!.includes(to)));
	for (const id of kit) if (!u.tools.includes(id)) u.tools.push(id);

	// Arbre : les points dépensés dans des nœuds disparus (ou au-delà du nouveau maximum) sont rendus.
	if (!def.hero) delete u.hero;
	else {
		const h = (u.hero ??= newHeroState());
		const nodes = new Map(treeNodes(def.hero).map((n) => [n.id, n]));
		const oldNodes = new Map((oldDef.hero ? treeNodes(oldDef.hero) : []).map((n) => [n.id, n]));
		for (const [id, rank] of Object.entries(h.ranks)) {
			const keep = Math.min(rank, nodes.get(id)?.def.maxLevel ?? 0);
			h.points += (rank - keep) * (oldNodes.get(id)?.def.cost ?? 1);
			if (keep > 0) h.ranks[id] = keep;
			else delete h.ranks[id];
		}
	}
	if (!def.groupable) u.groupId = null;
	if (u.wounds) u.wounds = Math.min(u.wounds, maxHpOf(data, u) - 1);
}

/** Transforme toutes les unités de type `from` (ou une de ses variantes). Retourne leur nombre. */
export function transformUnit(ctx: GameContext, from: Id, to: Id): number {
	if (!ctx.data.units[to]) return 0;
	let n = 0;
	for (const w of Object.values(ctx.state.worlds)) {
		const units = [...w.units, ...(w.deposits ?? []).flatMap((d) => d.workers)];
		for (const u of units) {
			if (u.kind === to || !isKind(ctx.data, u.kind, from)) continue;
			change(ctx.data, u, to);
			n++;
		}
	}
	return n;
}
