/*
 * HÉROS : SUPERVISION — un héros affecté à une activité (couper le bois, miner…) l'améliore selon ses compétences.
 *
 * `hero.assignment` retient la ressource supervisée ET sa case. La supervision n'agit que si le héros est SUR PLACE et à
 * l'arrêt ; les ouvriers qui récoltent cette ressource profitent alors des effets « supervised » de son arbre (voir
 * modifiers.ts). S'il s'éloigne, l'affectation reste mais n'agit plus : il suffit de le renvoyer sur place.
 * Un héros qui est dans un groupe y va AVEC son groupe (un groupe avance d'un bloc, voir commands/groupOrders.ts).
 */
import * as groupOrders from "../../commands/groupOrders";
import type { GameContext } from "../../context";
import type { Game } from "../../game";
import { pronom } from "../../gender";
import { sameCell } from "../../grid";
import type { GameData, Unit } from "../../types";
import { groupOf, selectedGroup } from "../groups";
import { heroDef, heroStateOf, isSupervising } from "./state";
import { learnedNodes } from "./tree";
import { t } from "../../../i18n";

/** Le héros a-t-il appris au moins une compétence de supervision ? */
export function canSupervise(data: GameData, u: Unit): boolean {
	const def = heroDef(data, u.kind);
	if (!def || !u.hero) return false;
	return learnedNodes(def, u.hero).some(({ node }) => node.def.effects.some((e) => "target" in e && e.target === "supervised"));
}

/** Le héros (ou son groupe) est-il la sélection en cours ? Sinon on le sélectionne, pour que « Aller vers » s'adresse à lui. */
function ensureSelected(game: Game, hero: Unit): void {
	const w = game.world;
	const g = groupOf(w, hero);
	const already = g ? selectedGroup(w)?.id === g.id : w.units[w.selected ?? -1] === hero;
	if (!already) groupOrders.pick(game, g ? { type: "group", group: g } : { type: "unit", unit: hero });
}

/** Affecte le héros à une ressource : lui (et son groupe) y va, et supervise dès l'arrivée. Passe par le carnet de la pause. */
export function superviseOrder(game: Game, hero: Unit, resourceId: string): void {
	const r = game.world.resources.find((x) => x.id === resourceId);
	const h = heroStateOf(game.data, hero);
	if (!r || !h) return;
	if (!canSupervise(game.data, hero)) return game.fail(t("supervise:cannot", { name: hero.name }));
	const here = sameCell(hero.cell, r.cell) && hero.path.length === 0;
	if (!here) {
		ensureSelected(game, hero);
		game.runOrder(() => groupOrders.goTo(game, resourceId)); // dit « part vers… » ou la raison du refus
		if (hero.path.length === 0) return;
	}
	h.assignment = { resourceId, cell: { ...r.cell } };
	game.runInstant(() => game.say(t(here ? "supervise:now" : "supervise:later", { name: hero.name, resource: r.name })));
}

/** Met fin à la supervision du héros. */
export function stopSupervising(game: Game, hero: Unit): void {
	const h = heroStateOf(game.data, hero);
	if (!h?.assignment) return game.fail(t("supervise:noneActive"));
	h.assignment = null;
	game.runInstant(() => game.say(t("supervise:stopped", { name: hero.name })));
}

/** Phrase d'état : « Garreth supervise Bois » / « …n'est pas sur place : la supervision est inactive » / « ne supervise rien ». */
export function describeSupervision(ctx: GameContext, u: Unit): string {
	const a = u.hero?.assignment;
	if (!a) return t("supervise:nothing", { name: u.name });
	const resource = ctx.world.resources.find((r) => r.id === a.resourceId)?.name ?? a.resourceId;
	if (isSupervising(u)) return t("supervise:state", { name: u.name, resource });
	return t(u.groupId ? "supervise:inactiveGroup" : "supervise:inactiveSelf", { name: u.name, resource, who: pronom(u.gender) });
}
