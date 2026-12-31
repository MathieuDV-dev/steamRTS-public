/*
 * npm run sim [fichiers.json…] [--armes]
 *   sans fichier : tous ceux de simulations/
 *   --armes      : affiche d'abord le tableau des armes et armures de tools.json
 * Lance le simulateur dans vitest (qui comprend les imports de Vite) et affiche le rapport.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const armes = args.includes("--armes");
const given = args.filter((a) => !a.startsWith("--"));
const dir = "simulations";
let files = given;
if (!files.length && !armes && existsSync(dir)) {
	files = readdirSync(dir)
		.filter((f) => f.endsWith(".json"))
		.map((f) => join(dir, f));
}
if (!files.length && !armes) {
	console.error("Aucun fichier de simulation. Usage : npm run sim simulations/loups.json  (ou : npm run sim -- --armes)");
	process.exit(1);
}

const report = join(mkdtempSync(join(tmpdir(), "sim-")), "rapport.txt");
const windows = process.platform === "win32";
const run = spawnSync(windows ? "npx.cmd" : "npx", ["vitest", "run", "tools/sim-runner.test.ts"], {
	env: { ...process.env, SIM_OUT: report, SIM_FILES: files.map((f) => resolve(f)).join("|"), SIM_MODE: armes ? "armes" : "" },
	encoding: "utf8",
	shell: windows, // Node refuse de lancer un .cmd sans shell sous Windows
});

if (existsSync(report)) console.log(readFileSync(report, "utf8"));
else console.error(`${run.stdout ?? ""}${run.stderr ?? ""}`);
process.exit(run.status ?? 1);
