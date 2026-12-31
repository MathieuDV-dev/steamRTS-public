/*
 * TABLEAU DES FLUX DE RESSOURCES (touche F)
 * Ce qui arrive (récoltes en cours, revenus de scénarios) et ce qui part (constructions payées),
 * avec le temps avant la prochaine arrivée. Les durées tiennent compte des outils, du terrain et de la vitesse de chaque ouvrier.
 */
import type { GameContext } from "./context";
import { formatCost } from "./describe";
import { t } from "../i18n";
import { gatherPlan } from "./systems/harvest";
import { incomeSourceName } from "./systems/incomes";
import { pathSecondsLeft, travelSeconds } from "./systems/travel";
import type { ResourceNode, Unit, World } from "./types";

export interface FlowRow {
	/** Le mot lu et affiché (« Entrant » / « Sortant »), déjà traduit. */
	direction: string;
	source: string;
	quantity: string;
	frequency: string;
	next: string;
}

const secs = (s: number): string => t("flows:secs", { n: Math.max(0, Math.ceil(s)) });

/** Durée d'un aller-retour complet (marche aller-retour + récolte). */
function cycleSeconds(ctx: GameContext, u: Unit, r: ResourceNode, w: World): number {
	return travelSeconds(ctx, u, w.town, r.cell) + travelSeconds(ctx, u, r.cell, w.town) + gatherPlan(ctx, u, r).seconds;
}

/** Secondes avant que cet ouvrier dépose sa prochaine récolte au campement. */
function secondsToDelivery(ctx: GameContext, u: Unit, w: World): number | null {
	const task = u.task;
	if (task?.type !== "harvest") return null;
	const r = w.resources.find((x) => x.id === task.resourceId);
	if (!r) return null;
	const pathTime = pathSecondsLeft(ctx, u);
	const back = travelSeconds(ctx, u, r.cell, w.town);
	if (task.phase === "toTown") return pathTime;
	if (task.phase === "gathering") return Math.max(task.duration - task.timer, 0) + back;
	return pathTime + gatherPlan(ctx, u, r).seconds + back;
}

export function computeFlows(ctx: GameContext): FlowRow[] {
	const w = ctx.world;
	const rows: FlowRow[] = [];
	for (const u of w.units) {
		const eta = secondsToDelivery(ctx, u, w);
		const task = u.task;
		const r = task?.type === "harvest" ? w.resources.find((x) => x.id === task.resourceId) : undefined;
		if (eta === null || !r) continue;
		const amount = u.carrying?.amount ?? gatherPlan(ctx, u, r).amount;
		rows.push({
			direction: t("flows:incoming"),
			source: t("flows:harvestSource", { name: u.name, resource: r.name }),
			quantity: t("flows:plus", { amount, label: ctx.data.resources[r.kind].label }),
			frequency: t("flows:roundTrip", { n: Math.ceil(cycleSeconds(ctx, u, r, w)) }),
			next: secs(eta),
		});
	}
	for (const inc of ctx.state.incomes) {
		rows.push({
			direction: t("flows:incoming"),
			source: incomeSourceName(ctx, inc.source), // le nom du scénario dans la langue en cours (la source sauvegardée est son id)
			quantity: t("flows:plus", { amount: inc.amount, label: ctx.data.resources[inc.resource].label }),
			frequency: t("flows:every", { n: inc.everySeconds }),
			next: secs(inc.everySeconds - inc.timer),
		});
	}
	for (const u of w.units) {
		if (u.task?.type !== "build") continue;
		const b = ctx.data.buildings[u.task.building];
		rows.push({
			direction: t("flows:outgoing"),
			source: t("flows:buildSource", { name: u.name, label: b.label }),
			quantity: t("flows:minus", { cost: formatCost(ctx, b.cost) }),
			frequency: t("flows:once"),
			next: secs(u.task.duration - u.task.timer),
		});
	}
	return rows;
}
