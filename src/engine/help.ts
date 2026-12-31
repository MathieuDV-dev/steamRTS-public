/*
 * AIDE CONTEXTUELLE (touche F1)
 *
 * >>> POUR CHANGER LE TEXTE DE L'AIDE : modifiez src/locales/<langue>/help.json <<<
 * (la structure et les conditions sont dans src/data/json/help.json ; la phrase propre à chaque type d'unité dans
 * src/locales/<langue>/units.json, champ « help »).
 *
 * Ce fichier ne contient AUCUN texte long : il choisit les bonnes sections selon la situation (aucune unité sélectionnée,
 * un ouvrier au campement, un fantassin, une unité qui construit…), puis remplace les {variables} et ne garde que
 * les lignes dont la condition `when` est vraie. Le vocabulaire disponible est dans engine/helpSchema.ts.
 * Les petits morceaux injectés dans les {variables} (« , sur le campement ») sont dans src/locales/<langue>/helpUnit.json.
 */
import { selectedUnit } from "./commands/orders";
import { formatCost } from "./describe";
import type { Game } from "./game";
import { genderOf, labelFor, Pronom, pronom } from "./gender";
import { cellLabel, sameCell } from "./grid";
import { canUseTool, toolEffectText, workStats } from "./systems/tools";
import type { HelpSectionDef, Unit } from "./types";
import { joinList, lower, num, t } from "../i18n";

export interface HelpSection {
	heading: string;
	lines: string[];
}
export interface HelpDoc {
	title: string;
	sections: HelpSection[];
}

type Flags = Record<string, boolean>;
type Vars = Record<string, string>;

/** "idle+canBuild+!atTown" : toutes les conditions doivent être vraies ("!" = contraire). */
const holds = (when: string, flags: Flags): boolean =>
	when
		.split("+")
		.filter(Boolean)
		.every((tok) => (tok.startsWith("!") ? !flags[tok.slice(1)] : !!flags[tok]));

/** Remplace {variable} ; une variable inconnue ou vide donne du vide. */
const fill = (text: string, vars: Vars): string => text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");

/** Section -> lignes affichées (null si elle n'a plus aucune ligne). */
function render(def: HelpSectionDef, flags: Flags, vars: Vars): HelpSection | null {
	const lines = def.lines.flatMap((l) => {
		const { when, text } = typeof l === "string" ? { when: "", text: l } : l;
		if (when && !holds(when, flags)) return [];
		const out = fill(text, vars).trim();
		return out ? [out] : [];
	});
	return lines.length ? { heading: fill(def.heading, vars).trim(), lines } : null;
}

/** Les conditions et variables décrivant la situation d'une unité (voir helpSchema.ts). */
function unitContext(game: Game, u: Unit): { flags: Flags; vars: Vars } {
	const w = game.world;
	const def = game.data.units[u.kind];
	const words = game.data.help.words;
	const here = w.resources.find((r) => sameCell(r.cell, u.cell) && r.amount > 0);
	const atTown = sameCell(u.cell, w.town);
	const stats = workStats(game, u);
	// Attention : pas de variable locale nommée `t` ici, elle masquerait la fonction de traduction.
	const toBuy = Object.entries(game.data.tools)
		.filter(([id, tool]) => canUseTool(game, u, id) && !u.tools.some((x) => game.data.tools[x].slot === tool.slot))
		.map(([, tool]) => t("helpUnit:toBuyItem", { label: tool.label, cost: formatCost(game, tool.cost), effects: toolEffectText(tool) }));
	return {
		flags: {
			building: u.task?.type === "build",
			harvesting: u.task?.type === "harvest",
			moving: !u.task && u.path.length > 0,
			idle: !u.task && u.path.length === 0,
			canHarvest: def.canHarvest,
			canBuild: def.canBuild,
			onResource: !!here,
			atTown,
			hasTools: u.tools.length > 0,
			toolsToBuy: toBuy.length > 0,
		},
		vars: {
			unit: u.name,
			unitLabel: labelFor(def, genderOf(u)),
			unitHelp: def.help ?? "",
			cell: cellLabel(u.cell),
			where: atTown ? t("helpUnit:atTown") : here ? t("helpUnit:onResource", { resource: here.name }) : "",
			capacity: num(stats.capacity),
			speed: num(stats.speed),
			tools: joinList(u.tools.map((x) => lower(game.data.tools[x].label))),
			toolsToBuy: joinList(toBuy),
			row: words[def.combat?.row ?? "front"],
			reach: words[def.combat?.reach ?? "melee"],
			il: pronom(genderOf(u)),
			Il: Pronom(genderOf(u)),
		},
	};
}

export function helpFor(game: Game): HelpDoc {
	const h = game.data.help;
	const u = selectedUnit(game);
	const clean = (list: (HelpSection | null)[]) => list.filter((s): s is HelpSection => s !== null);
	const general = clean(h.general.map((s) => render(s, {}, {})));

	if (!u) {
		return { title: h.noSelection.title, sections: [...clean(h.noSelection.sections.map((s) => render(s, {}, {}))), ...general] };
	}
	const { flags, vars } = unitContext(game, u);
	return { title: fill(h.unit.title, vars), sections: [...clean(h.unit.sections.map((s) => render(s, flags, vars))), ...general] };
}
