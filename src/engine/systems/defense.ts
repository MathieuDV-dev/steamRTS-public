/*
 * SYSTÈME : DÉFENSE — quel groupe se bat quand une attaque arrive ?
 *
 * Règles :
 *  - attaque liée à une CASE (tuile déclencheuse) : on choisit parmi les groupes qui sont sur cette case ;
 *  - attaque liée à la CARTE ENTIÈRE (évènement du scénario, ex. la base attaquée) : on choisit parmi tous les groupes de la carte ;
 *  - un seul groupe possible : il part au combat sans qu'on le demande ;
 *  - PAS de renfort : si le groupe est battu, la joueuse choisit d'envoyer un autre groupe (les ennemis gardent leurs points
 *    de vie) ou d'abandonner, et alors l'issue « defeat » est celle de l'évènement (ses conséquences sont dans events.json) ;
 *  - aucun groupe sur la carte : comme avant, toutes les unités de la carte se battent.
 *
 * D'où vient « la case » : une tuile qui déclenche un évènement la note ici (setEventOrigin) ; Game.tick l'oublie au tick
 * suivant (clearEventOrigin). Un évènement déclenché par le scénario n'en a pas : c'est la carte entière.
 */
import type { GameContext } from "../context";
import { cellLabel, sameCell } from "../grid";
import type { Cell, Group, Unit } from "../types";
import { groupCell, groupName, groupsOf, membersOf, normalizeGroups, unitCount } from "./groups";
import { t } from "../../i18n";

/** Ce que le combat reçoit : qui se bat, et les groupes qui restent disponibles si celui-ci est battu. */
export interface Defense {
	units: Unit[];
	group: Group | null;
	rest: Group[];
}

/* ---------- Origine de l'évènement ---------- */

const origins = new WeakMap<object, Cell | null>();
export const setEventOrigin = (ctx: GameContext, cell: Cell | null): void => void origins.set(ctx.state, cell ? { ...cell } : null);
export const clearEventOrigin = (ctx: { state: object }): void => void origins.delete(ctx.state);
export const eventOrigin = (ctx: GameContext): Cell | null => origins.get(ctx.state) ?? null;

/* ---------- Choix du groupe ---------- */

const defenseOf = (ctx: GameContext, g: Group, others: Group[]): Defense => ({
	units: membersOf(ctx.world, g),
	group: g,
	rest: others.filter((o) => o !== g),
});

/** « Les Ramoneurs, 4 unités, en B2 » */
function describeOption(ctx: GameContext, g: Group): string {
	const cell = groupCell(ctx.world, g);
	const vars = { group: groupName(g), units: unitCount(membersOf(ctx.world, g).length), cell: cell ? cellLabel(cell) : "" };
	return t(cell ? "defense:optionAt" : "defense:option", vars);
}

/** Les groupes qui peuvent défendre : ceux de la case d'origine s'il y en a, sinon tous ceux de la carte. */
export function candidates(ctx: GameContext, origin: Cell | null): Group[] {
	const all = groupsOf(ctx.world).filter((g) => membersOf(ctx.world, g).length > 0);
	const here = origin ? all.filter((g) => membersOf(ctx.world, g).some((m) => sameCell(m.cell, origin))) : [];
	return here.length > 0 ? here : all;
}

/** Détermine qui défend (en demandant à la joueuse s'il y a le choix), puis appelle `then`. */
export function chooseDefense(ctx: GameContext, origin: Cell | null, then: (d: Defense) => void): void {
	normalizeGroups(ctx.world, ctx.data);
	const list = candidates(ctx, origin);
	if (list.length === 0) return then({ units: ctx.world.units, group: null, rest: [] });
	if (list.length === 1) {
		ctx.say(t("defense:goes", { group: groupName(list[0]) }));
		return then(defenseOf(ctx, list[0], list));
	}
	ctx.ask({
		title: t("defense:whichTitle"),
		text: origin ? t("defense:whichAt", { cell: cellLabel(origin) }) : t("defense:whichMap"),
		options: list.map((g) => ({ label: describeOption(ctx, g), run: () => then(defenseOf(ctx, g, list)) })),
	});
}

/**
 * Le groupe est battu. S'il reste un autre groupe, la joueuse décide de l'envoyer (`resume`) ou d'abandonner (`giveUp`).
 * `extra` : une phrase en plus, par exemple combien d'ennemis tiennent encore.
 */
export function continueWith(ctx: GameContext, d: Defense, extra: string, resume: (next: Defense) => void, giveUp: () => void): void {
	const left = d.rest.filter((g) => membersOf(ctx.world, g).length > 0);
	if (left.length === 0) return giveUp();
	// « Vos unités SONT hors de combat » / « Les Ramoneurs EST hors de combat » : deux phrases, pas un sujet à injecter.
	const text = d.group ? t("defense:downGroup", { group: groupName(d.group), extra }) : t("defense:downUnits", { extra });
	ctx.ask({
		title: t("defense:downTitle"),
		text: text.replace(/\s+/g, " "),
		options: [
			...left.map((g) => ({ label: t("defense:send", { option: describeOption(ctx, g) }), run: () => resume(defenseOf(ctx, g, left)) })),
			{ label: t("defense:giveUp"), run: giveUp },
		],
	});
}
