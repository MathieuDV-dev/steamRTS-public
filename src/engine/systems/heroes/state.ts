/*
 * HÉROS : ÉTAT — ce qui fait qu'une unité est un héros, et son état de progression.
 *
 * Un héros est une unité comme les autres (type dans data/json/heroes/<id>.json, qui est fusionné avec units.json au démarrage),
 * avec en plus `unit.hero` : niveau, expérience, points de compétence, rangs de l'arbre, activité supervisée.
 * Les vieilles sauvegardes n'ont pas ce champ : heroStateOf() le crée au besoin.
 */
import { sameCell } from "../../grid";
import { labelFor } from "../../gender";
import type { Gender, GameData, HeroDef, HeroState, Id, Unit } from "../../types";
import { t } from "../../../i18n";

export const heroDef = (data: GameData, kind: Id): HeroDef | undefined => data.units[kind]?.hero;
export const isHero = (data: GameData, u: Unit): boolean => heroDef(data, u.kind) !== undefined;
export const newHeroState = (): HeroState => ({ level: 1, xp: 0, points: 0, ranks: {}, assignment: null });

/** À répandre dans la création d'une unité : `{ hero }` pour un héros, rien pour les autres. */
export const heroInit = (data: GameData, kind: Id): { hero?: HeroState } => (heroDef(data, kind) ? { hero: newHeroState() } : {});

/** L'état du héros (créé s'il manque), ou null si l'unité n'est pas un héros. */
export function heroStateOf(data: GameData, u: Unit): HeroState | null {
	if (!isHero(data, u)) return null;
	u.hero ??= newHeroState();
	return u.hero;
}

/** Un héros est unique : « Garreth ». Un type d'unité ordinaire est numéroté, au féminin si besoin : « Ouvrière 2 ». */
export function unitName(data: GameData, kind: Id, n: number, gender: Gender = "male"): string {
	const def = data.units[kind];
	return heroDef(data, kind) && n === 1 ? def.label : t("gender:unitName", { label: labelFor(def, gender), n });
}

/** Points de vie et dégâts gagnés avec les niveaux (le niveau 1 n'en donne pas). */
export function levelBonus(data: GameData, u: Unit): { hp: number; attack: number } {
	const def = heroDef(data, u.kind);
	const levels = Math.max(0, (u.hero?.level ?? 1) - 1);
	return { hp: levels * (def?.levelUp.hp ?? 0), attack: levels * (def?.levelUp.attack ?? 0) };
}

/** La supervision agit-elle en ce moment ? Il faut une affectation, être sur sa case et à l'arrêt (voir supervise.ts). */
export const isSupervising = (hero: Unit): boolean => {
	const a = hero.hero?.assignment;
	return !!a && sameCell(hero.cell, a.cell) && hero.path.length === 0;
};
