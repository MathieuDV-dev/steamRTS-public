/*
 * SYSTÈME : RENFORTS — des unités qui ARRIVENT au campement sans être recrutées (la métropole renvoie deux ouvriers,
 * un évènement amène des réfugiés). C'est la récompense { "type": "units", "kind": "ouvrier", "count": 2 }.
 *
 * Elles n'ont aucun prix et n'attendent pas la file de recrutement. La population maximale (systems/supply.ts) ne les refuse pas :
 * on ne refuse pas un cadeau ; si elle est dépassée, les recrutements suivants attendent simplement qu'il y ait de la place.
 * Un soldat rejoint un groupe comme à un recrutement ordinaire. Le signal « recruit » n'est PAS émis : ce n'est pas un recrutement
 * (les objectifs « recruter » ne comptent pas les cadeaux).
 */
import { autoAssign, groupName } from "./groups";
import type { GameContext } from "../context";
import type { Id } from "../types";
import { newUnit } from "./recruit";
import { t } from "../../i18n";

/** Fait arriver `count` unités de ce type sur le campement de la carte en cours. */
export function grantUnits(ctx: GameContext, kind: Id, count: number): void {
	const def = ctx.data.units[kind];
	const names: string[] = [];
	for (let i = 0; i < count; i++) {
		const unit = newUnit(ctx, kind);
		ctx.world.units.push(unit);
		const joined = autoAssign(ctx.world, ctx.data, unit);
		names.push(joined ? t("grant:joinedGroup", { name: unit.name, group: groupName(joined) }) : unit.name);
	}
	ctx.emit({ type: "cue", cue: "built" });
	const label = count > 1 ? (def.labelPlural ?? def.label) : def.label;
	ctx.say(t("grant:arrived", { count, label, names: names.join(t("common:listSeparator")) }));
}
