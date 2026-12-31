/*
 * LANCEUR DU SIMULATEUR — ne sert que via `npm run sim` (tools/sim.mjs pose SIM_OUT et SIM_FILES). Sans cela, il est ignoré
 * par `npm test`.
 *
 * Pourquoi un fichier de test : les données du jeu se chargent avec import.meta.glob de Vite, que Node seul ne comprend pas ;
 * vitest, lui, tourne dans Vite. Le rapport est écrit dans un fichier que sim.mjs affiche ensuite.
 * Ce fichier est hors de src/ : tsc (npm run build) ne le vérifie pas, il utilise des API de Node.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../src/data";
import { stripComments } from "../src/data/heroData";
import { formatReport, weaponsTable } from "../src/sim/report";
import { runSpec, type SimSpec } from "../src/sim/spec";

const out = process.env.SIM_OUT ?? "";
const files = (process.env.SIM_FILES ?? "").split("|").filter(Boolean);

describe.skipIf(!out)("simulateur (npm run sim)", () => {
	it(
		"joue les fichiers demandés",
		() => {
			const parts: string[] = [];
			const errors: string[] = [];
			if (process.env.SIM_MODE === "armes") parts.push(weaponsTable(GAME_DATA));
			for (const file of files) {
				try {
					const spec = stripComments(JSON.parse(readFileSync(file, "utf8"))) as SimSpec;
					parts.push(formatReport(GAME_DATA, runSpec(GAME_DATA, { name: basename(file, ".json"), ...spec })));
				} catch (e) {
					const message = e instanceof Error ? e.message : String(e);
					errors.push(`${file} : ${message}`);
					parts.push(`ERREUR dans ${file}\n${message}`);
				}
			}
			writeFileSync(out, `${parts.join("\n\n")}\n`);
			expect(errors).toEqual([]);
		},
		30 * 60_000,
	);
});
