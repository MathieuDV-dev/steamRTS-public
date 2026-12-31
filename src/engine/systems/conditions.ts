/*
 * SYSTÈME : CONDITIONS — une seule grammaire pour dire « seulement si… » dans les données.
 *
 *   { "choice": "garreth" }                          ce choix a été fait (ou a une option par défaut)
 *   { "choice": "garreth", "is": "robot" }           … et c'est cette option (ou une de la liste : "is": ["daemon", "robot"])
 *   { "score": "demon", "gte": 3 }                   jauge >= 3 ("lte" : <=). On peut mettre les deux.
 *   { "phase": 2 }                                   la carte en cours est au moins à la phase 2
 *   { "not": C }  { "all": [C, C] }  { "any": [C, C] }
 *
 * Où elle est lue : champ `if` d'une option de dialogue (events.json), d'un évènement de scénario ou de phase, d'une tuile.
 * Elle est évaluée AU MOMENT où elle compte (jamais figée au chargement), donc un choix fait en cours de partie la change aussitôt.
 * Fonction pure : testable avec un faux contexte { state: { story }, world: { phase } }.
 */
import type { GameContext } from "../context";
import type { Condition } from "../types";
import { choiceOf, scoreOf } from "./story";

type Env = Pick<GameContext, "state" | "world">;

/** La condition est-elle vraie ? Pas de condition : vrai. */
export function holds(ctx: Env, c: Condition | undefined): boolean {
	if (!c) return true;
	if ("not" in c) return !holds(ctx, c.not);
	if ("all" in c) return c.all.every((x) => holds(ctx, x));
	if ("any" in c) return c.any.some((x) => holds(ctx, x));
	if ("choice" in c) {
		const got = choiceOf(ctx.state, c.choice);
		if (got === undefined) return false;
		return c.is === undefined || (Array.isArray(c.is) ? c.is : [c.is]).includes(got);
	}
	if ("score" in c) {
		const v = scoreOf(ctx.state, c.score);
		return (c.gte === undefined || v >= c.gte) && (c.lte === undefined || v <= c.lte);
	}
	return (ctx.world.phase ?? 1) >= c.phase;
}
