/*
 * VALIDATION des objectifs d'un scénario (.json/scenarios/*.json > objectives, victory), appelée par data/loader.ts.
 * Les types et leurs champs : voir ObjectiveDef (engine/types.ts) et docs/OBJECTIFS.md.
 */
import { SIGNALS } from "../engine/systems/signals";

type Need = (ok: boolean, message: string) => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- on valide à la main : le contenu est inconnu ici
type Loose = Record<string, any>;
interface Tables {
	buildings: Loose;
	resources: Loose;
	units: Loose;
	enemies: Loose;
}

const CELL = /^[A-Z][0-9]+$/;
const isScalar = (x: unknown): boolean => typeof x === "string" || typeof x === "number";
const isCount = (x: unknown): boolean => Number.isInteger(x) && (x as number) >= 1;

export function checkObjectives(s: Loose, at: string, tables: Tables, need: Need): void {
	const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
	const list: Loose[] = Array.isArray(s.objectives) ? s.objectives : [];
	need(list.length > 0, `${at} : "objectives" doit être une liste d'au moins un objectif (ou l'ancien "objective")`);
	need(s.victory === undefined || s.victory === "all" || s.victory === "any", `${at} : victory doit valoir "all" (tous les objectifs) ou "any" (un seul suffit)`);

	const ids = list.map((o, i) => (o && o.id !== undefined ? String(o.id) : String(i + 1)));
	list.forEach((o, i) => {
		const who = `${at} : objectif "${ids[i]}"`;
		need(ids.indexOf(ids[i]) === i, `${who} : id en double`);
		need(o.id === undefined || (typeof o.id === "string" && /^[\w-]+$/.test(o.id)), `${who} : id doit être un mot (lettres, chiffres, - et _)`);
		need(o.count === undefined || isCount(o.count), `${who} : count doit être un entier >= 1`);
		switch (o.type) {
			case "build":
				need(has(tables.buildings, o.building), `${who} : build, bâtiment inconnu "${o.building}"`);
				break;
			case "survive":
				need(typeof o.duration === "number" && o.duration > 0, `${who} : survive, duration doit être un nombre de secondes > 0`);
				break;
			case "stock":
				need(has(tables.resources, o.resource), `${who} : stock, ressource inconnue "${o.resource}"`);
				need(typeof o.amount === "number" && o.amount > 0, `${who} : stock, amount doit être un nombre > 0`);
				break;
			case "recruit":
				need(has(tables.units, o.unit), `${who} : recruit, unité inconnue "${o.unit}"`);
				break;
			case "defeat":
				need(o.enemy === undefined || has(tables.enemies, o.enemy), `${who} : defeat, ennemi inconnu "${o.enemy}"`);
				break;
			case "reach": {
				need(typeof o.cell === "string" && CELL.test(o.cell), `${who} : reach, "${o.cell}" n'est pas une case (ex. B2)`);
				if (typeof o.cell === "string" && CELL.test(o.cell)) {
					const x = o.cell.charCodeAt(0) - 65;
					const y = parseInt(o.cell.slice(1), 10) - 1;
					need(x < s.width && y < s.height, `${who} : reach, la case ${o.cell} est hors de la carte (carte ${s.width} sur ${s.height})`);
				}
				need(o.unit === undefined || has(tables.units, o.unit), `${who} : reach, unité inconnue "${o.unit}"`);
				break;
			}
			case "signal": {
				need(typeof o.on === "string" && (SIGNALS as readonly string[]).includes(o.on), `${who} : signal inconnu « ${o.on} » (disponibles : ${SIGNALS.join(", ")})`);
				const m = o.match;
				const ok = m === undefined || (m && typeof m === "object" && !Array.isArray(m) && Object.values(m).every((v) => isScalar(v) || (Array.isArray(v) && v.length > 0 && v.every(isScalar))));
				need(!!ok, `${who} : "match" doit être { paramètre: valeur ou liste de valeurs }`);
				break;
			}
			default:
				need(false, `${who} : type d'objectif inconnu "${o.type}"`);
		}
	});
}
