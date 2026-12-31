/*
 * HÉROS : EXPÉRIENCE ET NIVEAUX — gagner de l'expérience (combat, découverte, évènement), monter de niveau.
 *
 * Les barèmes sont dans data/json/progression.json. Chaque niveau donne les gains du héros (hero.levelUp : +1 pv, +1 dégât…)
 * et des points de compétence à dépenser dans l'arbre (voir tree.ts, menu F2 > Fiche du héros).
 * addXp() ne dit rien : il RENVOIE la phrase, c'est l'appelant qui décide de la lire (combat : dans l'ordre du journal ;
 * découverte : dans la même phrase que « Nouvelle case découverte »).
 * Les TEXTES lus sont dans src/locales/<langue>/heroXp.json.
 */
import type { GameContext } from "../../context";
import type { EnemyDef, GameData, Unit } from "../../types";
import { groupMates } from "./group";
import { heroDef, heroStateOf, isHero } from "./state";
import { joinList, t } from "../../../i18n";

/** Expérience qu'il faut pour passer du niveau `level` au suivant (null : niveau maximum atteint). */
export function xpNeeded(data: GameData, level: number): number | null {
	const p = data.progression;
	if (level >= p.maxLevel) return null;
	return Math.max(1, Math.round(p.xpFirstLevel * p.xpGrowth ** (level - 1)));
}

/** Donne de l'expérience au héros et renvoie la phrase à dire (vide s'il n'y a rien à dire). */
export function addXp(data: GameData, u: Unit, amount: number): string {
	const h = heroStateOf(data, u);
	const def = heroDef(data, u.kind);
	if (!h || !def || amount <= 0 || xpNeeded(data, h.level) === null) return "";
	h.xp += amount;
	const ups: string[] = [];
	for (let need = xpNeeded(data, h.level); need !== null && h.xp >= need; need = xpNeeded(data, h.level)) {
		h.xp -= need;
		h.level++;
		h.points += data.progression.pointsPerLevel;
		const gains = [
			def.levelUp.hp ? t("heroXp:gainHp", { count: def.levelUp.hp }) : "",
			def.levelUp.attack ? t("heroXp:gainAttack", { count: def.levelUp.attack }) : "",
		].filter(Boolean);
		ups.push(
			gains.length ? t("heroXp:levelUp", { name: u.name, level: h.level, gains: joinList(gains) }) : t("heroXp:levelUpBare", { name: u.name, level: h.level }),
		);
	}
	const next = xpNeeded(data, h.level);
	if (next === null) h.xp = 0;
	const head = ups.length || next === null ? t("heroXp:gained", { name: u.name, amount }) : t("heroXp:gainedProgress", { name: u.name, amount, xp: h.xp, next });
	if (!ups.length) return head;
	const points = h.points > 0 ? t("heroXp:toSpend", { count: h.points }) : "";
	return [head, ...ups, points].filter(Boolean).join(" "); // des phrases entières, mises bout à bout
}

/** Les héros du groupe de `u` (lui compris s'il en est un). */
export const groupHeroes = (ctx: GameContext, u: Unit): Unit[] => groupMates(ctx.world.units, u).filter((x) => isHero(ctx.data, x));

/** Expérience de découverte : à appeler quand `u` entre sur une case inconnue. Renvoie les phrases à ajouter. */
export function discoveryXp(ctx: GameContext, u: Unit): string[] {
	const amount = ctx.data.progression?.xp.discovery ?? 0;
	return groupHeroes(ctx, u)
		.map((h) => addXp(ctx.data, h, amount))
		.filter(Boolean);
}

/** Expérience d'un combat gagné : tous les héros qui ont combattu. Renvoie les phrases à lire. */
export function combatXpLines(ctx: GameContext, unitIds: string[], enemyId: string, count: number): string[] {
	const per = (ctx.data.enemies[enemyId] as EnemyDef & { xp?: number }).xp ?? ctx.data.progression.xp.combatPerFoe;
	return ctx.world.units
		.filter((u) => unitIds.includes(u.id) && isHero(ctx.data, u))
		.map((h) => addXp(ctx.data, h, per * count))
		.filter(Boolean);
}

/** Récompense d'évènement { type: "xp" } : de l'expérience à tous les héros de la carte. */
export function giveXpToHeroes(ctx: GameContext, amount: number): void {
	for (const h of ctx.world.units.filter((u) => isHero(ctx.data, u))) {
		const text = addXp(ctx.data, h, amount);
		if (text) ctx.say(text);
	}
}
