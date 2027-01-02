/*
 * SYSTÈME : CRISE — la jauge unique de la métropole (story.json > scores > crise, 0 à 100) et le rythme des commandes.
 *
 *   - elle MONTE avec le temps de la base tant que la guerre est là (orders.json > active, crisis.perDay) ;
 *   - elle BAISSE quand on livre à temps, après un raid, avec un joker… (récompenses { type: addScore, score: crise, amount: -8 }) ;
 *   - plus elle est haute, plus les commandes se rapprochent (orders.json > cadence.curve). Jauge basse : rares, jamais aucune.
 */
import type { GameContext } from "../context";
import { holds } from "./conditions";
import { secondsPerDay } from "./distance";
import { ORDERS_CFG } from "./ordersConfig";
import { addScore, scoreOf } from "./story";
import { t } from "../../i18n";

const score = (): string => ORDERS_CFG.crisis.score;

/** La guerre est-elle là (le chrono tourne, la crise monte) ? */
export const warOn = (ctx: GameContext): boolean => holds(ctx, ORDERS_CFG.active);

/** La valeur de la jauge, 0 à 100. */
export const crisisLevel = (ctx: GameContext): number => scoreOf(ctx.state, score());

/** La jauge monte un peu, proportionnellement au temps qui passe. */
export function driftCrisis(ctx: GameContext, dt: number): void {
	addScore(ctx, score(), (ORDERS_CFG.crisis.perDay * dt) / secondsPerDay(ctx));
}

/** Secondes avant la commande suivante : tirage au hasard dans l'intervalle du palier de jauge. */
export function nextDelaySeconds(ctx: GameContext): number {
	const level = crisisLevel(ctx);
	const curve = ORDERS_CFG.cadence.curve;
	const row = curve.find((r) => level <= r.upTo) ?? curve[curve.length - 1];
	const [min, max] = row.days;
	return (min + ctx.rng() * (max - min)) * secondsPerDay(ctx);
}

/** L'état de la métropole en mots (jamais le chiffre : il n'est pas à lire). */
export function describeCrisis(ctx: GameContext): string {
	const level = crisisLevel(ctx);
	const key = level < 25 ? "calm" : level < 60 ? "tense" : level < 85 ? "critical" : "breaking";
	return t(`orders:crisis.${key}`);
}
