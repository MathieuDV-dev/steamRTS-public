/*
 * TEXTE DES EFFETS — les phrases lues par NVDA pour dire ce qu'apporte un bâtiment (menu Construire, fin de construction).
 * Séparé de effects.ts pour éviter un import circulaire avec stats.ts.
 * La nourriture n'est pas décrite ici : elle a sa propre phrase (population maximale) dans construction.ts.
 */
import type { GameContext } from "../context";
import type { BuildingDef, BuildingEffect, Id } from "../types";
import { effectsOf } from "./effects";
import { describeModifier } from "./stats";
import { andList, joinList, lower, t } from "../../i18n";

/** "stockage +100 bois, +10 pour chacune des autres ressources" */
function describeStorage(ctx: GameContext, amount: Record<Id, number>): string {
	const label = (k: Id) => ctx.data.resources[k]?.label ?? k;
	const parts = Object.entries(amount)
		.filter(([k, n]) => k !== "*" && n > 0)
		.map(([k, n]) => t("effects:storageItem", { n, label: label(k) }));
	const except = Object.entries(amount)
		.filter(([k, n]) => k !== "*" && n === 0)
		.map(([k]) => label(k));
	const rest = amount["*"] ?? 0;
	if (rest > 0) {
		const vars = { n: rest, except: andList(except) };
		const others = parts.length > 0; // « les autres ressources » s'il y en a déjà de citées, sinon « chaque ressource »
		parts.push(t(others ? (except.length ? "effects:storageOthersExcept" : "effects:storageOthers") : except.length ? "effects:storageAllExcept" : "effects:storageAll", vars));
	}
	return t("effects:storage", { parts: joinList(parts) });
}

/** Le nom d'un type d'unité en minuscules, ou son identifiant s'il est inconnu. */
const unitName = (ctx: GameContext, k: Id): string => (ctx.data.units[k] ? lower(ctx.data.units[k].label) : k);

function describeEffect(ctx: GameContext, e: BuildingEffect): string | null {
	switch (e.type) {
		case "storage":
			return describeStorage(ctx, e.amount);
		case "recruit":
			if ((e.requires?.phase ?? 1) > (ctx.world.phase ?? 1)) return null;
			return t("effects:recruit", { units: joinList(e.units.map((k) => unitName(ctx, k))) });
		case "modifier": {
			const resources = e.resources ? joinList(e.resources.map((k) => ctx.data.resources[k]?.label ?? k)) : "";
			const units = e.units ? joinList(e.units.map((k) => unitName(ctx, k))) : "";
			const vars = { effect: describeModifier(e), resources, units };
			const text = t(e.resources ? (e.units ? "effects:modifierBoth" : "effects:modifierResources") : e.units ? "effects:modifierUnits" : "effects:modifier", vars);
			return e.scope && e.scope !== "region" ? t(`effects:scope.${e.scope}`, { text }) : text;
		}
		case "reopen":
			return t("effects:reopen", { amount: e.amount });
		case "expedition":
			return t("effects:expedition");
		case "craft": {
			const list = (c: Record<Id, number>) => joinList(Object.entries(c).map(([k, n]) => t("common:amountOf", { amount: n, label: ctx.data.resources[k]?.label ?? k })));
			return t("craft:effect", { input: list(e.input), output: list(e.output), slots: e.slots, duration: t("common:seconds", { count: e.seconds }) });
		}
		case "heal":
			return t(`effects:scope.${e.scope ?? "local"}`, { text: t("effects:heal", { amount: e.amount, every: t("common:seconds", { count: e.everySeconds }) }) });
		case "food":
			return null;
	}
}

/** "Stockage +100 bois. Permet de recruter : perce-brume." (vide si le bâtiment n'a rien à dire) */
export function describeEffects(ctx: GameContext, def: BuildingDef): string {
	const parts = effectsOf(def).flatMap((e) => describeEffect(ctx, e) ?? []);
	if (!parts.length) return "";
	return parts.map((p) => t("effects:sentence", { text: p })).join(" ");
}
