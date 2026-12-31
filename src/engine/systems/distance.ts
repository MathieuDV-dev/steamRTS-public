/*
 * SYSTÈME : DISTANCES ET DURÉES DE TRAJET — l'UNIQUE endroit qui transforme une distance en temps.
 *
 * Une DISTANCE est un nombre de JOURNÉES de trajet (game.json > time.daysPerDistance, 1 par défaut). Avec 3 h de jeu par seconde
 * réelle (game.json > time.hoursPerSecond), 1 jour = 8 secondes : distance 2 = 16 s, distance 7 = 56 s (voir docs/PASSAGE DU TEMPS.md).
 *
 *   durée d'un aller = distance x jours par distance x 24 h ÷ heures par seconde ÷ vitesse ÷ facteur d'infrastructure
 *
 * Les fichiers de données ne donnent donc JAMAIS de « secondes par distance » : on y écrit seulement la distance (un lieu
 * d'expédition, un partenaire de commerce…), et c'est ce fichier qui calcule.
 *
 *   - la VITESSE vient des unités (statistique moveSpeed : bottes, monture, bâtiments…) : `groupSpeed` prend la plus lente ;
 *   - l'INFRASTRUCTURE (sentier, route, rail) passe par `infrastructureFactor` : 1 pour l'instant. C'est le seul endroit à
 *     compléter quand les routes et les rails existeront (seuls les trains iront sur les rails).
 */
import type { GameContext } from "../context";
import type { Unit } from "../types";
import { moveSpeed } from "./inventory";
import { statOf } from "./stats";
import { andList, t } from "../../i18n";

const HOURS_PER_DAY = 24;
const DEFAULT_TIME = { hoursPerSecond: 3, daysPerDistance: 1 };

/** Les réglages du temps (game.json > time), avec leurs valeurs par défaut. */
export const timeSettings = (ctx: GameContext): { hoursPerSecond: number; daysPerDistance: number } => ({ ...DEFAULT_TIME, ...ctx.data.game.time });

/** Secondes (de jeu) que dure UNE journée : 8 avec 3 h par seconde. */
export const secondsPerDay = (ctx: GameContext): number => HOURS_PER_DAY / timeSettings(ctx).hoursPerSecond;

/** Facteur de vitesse du lien parcouru (sentier = 1, route, rail…). Pour l'instant toujours 1 : à compléter avec les infrastructures. */
export function infrastructureFactor(_ctx: GameContext, _link?: string): number {
	return 1;
}

/** Vitesse de déplacement d'une unité (1 = à pied, sans équipement) : mêmes règles que travel.ts > stepFn. */
export const unitSpeed = (ctx: GameContext, u: Unit): number => statOf(ctx, u, "moveSpeed", moveSpeed(ctx.data, u));

/** Vitesse d'un groupe en marche : celle de la plus lente de ses unités (1 si la liste est vide). */
export const groupSpeed = (ctx: GameContext, units: Unit[]): number => (units.length ? Math.min(...units.map((u) => unitSpeed(ctx, u))) : 1);

/** Durée d'un ALLER, en secondes de jeu, à cette vitesse. */
export function tripSeconds(ctx: GameContext, distance: number, speed = 1, link?: string): number {
	const days = distance * timeSettings(ctx).daysPerDistance;
	return (days * secondsPerDay(ctx)) / (speed * infrastructureFactor(ctx, link));
}

/** Durée d'un ALLER-RETOUR. */
export const roundTripSeconds = (ctx: GameContext, distance: number, speed = 1, link?: string): number => 2 * tripSeconds(ctx, distance, speed, link);

/**
 * La durée dite à voix haute : le temps du jeu, puis le temps réel entre parenthèses.
 * « 2 jours (16 secondes) », « 1 jour et 6 heures (14 secondes) », « 9 heures (3 secondes) ».
 */
export function describeDuration(ctx: GameContext, seconds: number): string {
	const hours = Math.max(1, Math.round(seconds * timeSettings(ctx).hoursPerSecond));
	const days = Math.floor(hours / HOURS_PER_DAY);
	const rest = hours % HOURS_PER_DAY;
	const parts = [...(days > 0 ? [t("distance:days", { count: days })] : []), ...(rest > 0 ? [t("distance:hours", { count: rest })] : [])];
	return t("distance:duration", { game: andList(parts), seconds: t("common:seconds", { count: Math.max(1, Math.round(seconds)) }) });
}
