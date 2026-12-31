/*
 * HÉROS : PHRASES LUES — tout ce que les menus du héros disent, en phrases courtes pour NVDA.
 * Aucune règle ici : on lit l'état et les données.
 */
import { hpOf } from "../health";
import type { GameContext } from "../../context";
import type { GameData, HeroEffect, Unit } from "../../types";
import { combatStats } from "../inventory";
import { describeModifier } from "../stats";
import { heroDef, heroStateOf, levelBonus } from "./state";
import { nodeCost, rankOf, type TreeNode } from "./tree";
import { xpNeeded } from "./xp";
import { joinList, t } from "../../../i18n";

/** « +3 % de dégâts », « vitesse de travail x1,2, pour l'activité supervisée », « ignore les pénalités de terrain, pour tout le groupe ». */
export function describeHeroEffect(data: GameData, e: HeroEffect): string {
	if ("unlockSkill" in e) return t("heroDescribe:unlock", { skill: data.skills[e.unlockSkill]?.label ?? e.unlockSkill });
	let what: string;
	if (e.stat === "damage" && e.op === "add") what = t(e.value >= 0 ? "heroDescribe:damagePlus" : "heroDescribe:damageMinus", { pct: Math.round(e.value * 1000) / 10 });
	else if (e.stat === "damage") what = t("heroDescribe:damageMul", { value: e.value });
	else what = describeModifier(e); // « vitesse de travail x1,2 », « ignore les pénalités de terrain »…
	return e.target === "group" ? t("heroDescribe:forGroup", { what }) : e.target === "supervised" ? t("heroDescribe:forSupervised", { what }) : what;
}

/** « Allure soutenue, niveau 1 sur 3, vitesse de déplacement x1,1, pour tout le groupe, par niveau. Coût : 1 point. » */
export function describeNode(data: GameData, u: Unit, node: TreeNode): string {
	const rank = u.hero ? rankOf(u.hero, node.id) : 0;
	const effects = joinList(node.def.effects.map((e) => describeHeroEffect(data, e)));
	return [
		t("heroDescribe:nodeLevel", { label: node.def.label, rank, max: node.def.maxLevel }),
		t(node.def.maxLevel > 1 ? "heroDescribe:nodeEffectsPerLevel" : "heroDescribe:nodeEffects", { effects }),
		...(node.def.description ? [node.def.description] : []),
		t("heroDescribe:cost", { count: nodeCost(node) }),
	].join(" "); // quatre phrases entières, mises bout à bout
}

/** Une ligne par compétence de combat, pour le menu de la fiche. */
export function describeSkill(data: GameData, id: string): string {
	const s = data.skills[id];
	if (!s) return id;
	const cost = s.cost?.stamina ? t("combat:costStamina", { n: s.cost.stamina }) : t("heroDescribe:free");
	const head = t("heroDescribe:skillLine", { label: s.label, cost });
	return s.description ? `${head} ${s.description}` : head;
}

/** Lu à l'ouverture de la fiche : niveau, expérience, points, puis points de vie, dégâts, endurance. */
export function heroSummary(ctx: GameContext, u: Unit): string {
	const data = ctx.data;
	const h = heroStateOf(data, u);
	const def = heroDef(data, u.kind);
	if (!h || !def) return t("heroDescribe:notHero", { name: u.name });
	const need = xpNeeded(data, h.level);
	const xp = need === null ? t("heroDescribe:maxLevel") : t("heroDescribe:xp", { have: h.xp, need });
	const bonus = levelBonus(data, u);
	const stats = combatStats(data, u);
	const points = h.points === 0 ? t("heroDescribe:noPoints") : t("heroDescribe:points", { count: h.points });
	return t("heroDescribe:summary", { name: u.name, level: h.level, xp, points, hp: hpOf(data, u), attack: stats.attack + bonus.attack, stamina: def.stamina });
}
