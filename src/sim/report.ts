/*
 * RAPPORT — met les résultats d'une simulation en tableaux de texte (outil de développeur : en français, hors traduction).
 */
import type { GameData } from "../engine/types";
import { AIS } from "./simulate";
import type { SpecResult } from "./spec";

const f1 = (x: number): string => x.toFixed(1).replace(".", ",");
const pct = (x: number): string => `${Math.round(x * 100)} %`;

function table(headers: string[], rows: string[][]): string {
	const w = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
	const line = (cells: string[]) => cells.map((c, i) => (i === 0 ? c.padEnd(w[i]) : c.padStart(w[i]))).join(" | ");
	return [line(headers), w.map((n) => "-".repeat(n)).join("-+-"), ...rows.map(line)].join("\n");
}

export function formatReport(data: GameData, r: SpecResult): string {
	const out: string[] = [`=== ${r.name} ===`, `IA : ${r.ai} (${AIS[r.ai]?.describe ?? ""}) · ${r.runs} combats par série · graine ${r.seed}`, ""];

	const anyTimeout = r.results.some((x) => x.outcomes.timeout > 0);
	const headers = ["série", "victoire", "défaite", "fuite", ...(anyTimeout ? ["sans fin"] : []), "tours", "PV restants", "survivants", "ennemis tombés"];
	const rows = r.results.map((x) => {
		const p = x.outcomes.victory / x.runs;
		const margin = 1.96 * Math.sqrt((p * (1 - p)) / x.runs); // marge d'erreur à 95 % : en dessous de 1000 combats, ne pas sur-interpréter
		return [
			x.label,
			`${pct(p)} ±${Math.round(margin * 100)}`,
			pct(x.outcomes.defeat / x.runs),
			pct(x.outcomes.fled / x.runs),
			...(anyTimeout ? [pct(x.outcomes.timeout / x.runs)] : []),
			f1(x.turnsSum / x.runs),
			pct(x.hpSum / x.runs),
			f1(x.standingSum / x.runs),
			pct(x.killedSum / x.runs),
		];
	});
	out.push(table(headers, rows));

	const notes = r.results.flatMap((x) => x.notes.map((n) => (r.results.length > 1 ? `${x.label} : ${n}` : n)));
	if (notes.length) out.push("", ...notes.map((n) => `• ${n}`));

	// Actions et dégâts, toutes séries confondues (moyenne par combat).
	const total = r.results.reduce((n, x) => n + x.runs, 0);
	const usage: Record<string, { uses: number; damage: number }> = {};
	const dealt: Record<string, number> = {};
	const available = new Set<string>();
	for (const x of r.results) {
		x.available.forEach((id) => available.add(id));
		for (const [k, v] of Object.entries(x.usage)) {
			const e = (usage[k] ??= { uses: 0, damage: 0 });
			e.uses += v.uses;
			e.damage += v.damage;
		}
		for (const [k, v] of Object.entries(x.dealt)) dealt[k] = (dealt[k] ?? 0) + v;
	}
	const actionLabel = (k: string): string => (k === "attack" ? "Attaquer" : k === "defend" ? "Défendre" : k === "flee" ? "Fuir" : (data.skills[k]?.label ?? k));
	const keys = [...new Set([...Object.keys(usage), ...available])].sort((a, b) => (usage[b]?.uses ?? 0) - (usage[a]?.uses ?? 0));
	out.push(
		"",
		"Actions (moyenne par combat, toutes séries)",
		table(
			["action", "fois", "dégâts par usage"],
			keys.map((k) => {
				const u = usage[k];
				if (!u) return [actionLabel(k), "0", "jamais utilisée"];
				return [actionLabel(k), f1(u.uses / total), u.damage > 0 ? f1(u.damage / u.uses) : "—"];
			}),
		),
		"",
		"Dégâts infligés par allié (moyenne par combat, toutes séries)",
		table(
			["allié", "dégâts"],
			Object.entries(dealt)
				.sort((a, b) => b[1] - a[1])
				.map(([name, v]) => [name, f1(v / total)]),
		),
	);
	return out.join("\n");
}

/** Les armes et armures de tools.json, une ligne par objet (touche : `npm run sim -- --armes`). */
export function weaponsTable(data: GameData): string {
	const rows = Object.entries(data.tools)
		.map(([id, tool]) => ({ id, tool, x: tool as unknown as Record<string, unknown> }))
		.filter(({ x }) => x.attack || x.defense || x.damageType)
		.map(({ id, tool, x }) => [
			id,
			String(tool.label ?? ""),
			String(tool.slot),
			String(x.level ?? 1),
			String(x.attack ?? "—"),
			String(x.defense ?? "—"),
			String(x.damageType ?? "—"),
			tool.units?.join(", ") ?? "récolteurs",
			x.buyable === false ? "départ" : joinCost(tool.cost),
		]);
	return ["=== Armes et armures (tools.json) ===", table(["id", "nom", "emplacement", "niveau", "dégâts", "défense", "type", "unités", "prix"], rows)].join("\n");
}

const joinCost = (cost: Record<string, number>): string =>
	Object.entries(cost)
		.map(([k, n]) => `${n} ${k}`)
		.join(", ") || "gratuit";
