/*
 * VALIDATION de partners.json (appelée par loader.ts) : distances, prix, ressources connues, nom du partenaire dans les textes.
 * Les messages disent le fichier, le partenaire et le champ : « partners.json : "metropole".sells : ressource inconnue "diamant" ».
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { PARTNERS } from "../engine/systems/trade";
import { hasText } from "../i18n";

type Need = (ok: boolean, message: string) => void;
type Loose = Record<string, any>;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const known = (o: Loose, k: unknown): boolean => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);

export function checkPartners(resources: Loose, need: Need): void {
	for (const [id, p] of Object.entries<Loose>(PARTNERS)) {
		const at = `partners.json : "${id}"`;
		need(isNum(p.distance) && p.distance > 0, `${at}.distance doit être un nombre > 0 (des jours de trajet)`);
		need(isNum(p.convoySpeed) && p.convoySpeed > 0, `${at}.convoySpeed doit être un nombre > 0`);
		need(isNum(p.sellRate) && p.sellRate > 0, `${at}.sellRate doit être un nombre > 0`);
		need(isNum(p.buyRate) && p.buyRate > 0, `${at}.buyRate doit être un nombre > 0`);
		for (const k of p.sells ?? []) need(known(resources, k), `${at}.sells : ressource inconnue "${k}"`);
		need(Array.isArray(p.sells), `${at}.sells doit être une liste de ressources`);
		need(p.buys === "all" || Array.isArray(p.buys), `${at}.buys doit être "all" ou une liste de ressources`);
		if (Array.isArray(p.buys)) for (const k of p.buys) need(known(resources, k), `${at}.buys : ressource inconnue "${k}"`);
		const s = p.saturation ?? {};
		need(isNum(s.perUnit) && s.perUnit >= 0, `${at}.saturation.perUnit doit être un nombre >= 0`);
		need(isNum(s.min) && s.min > 0 && s.min <= 1, `${at}.saturation.min doit être un nombre entre 0 (exclu) et 1`);
		need(isNum(s.recoverPerDay) && s.recoverPerDay >= 0, `${at}.saturation.recoverPerDay doit être un nombre >= 0`);
		need(Array.isArray(p.lots) && p.lots.every((n: unknown) => Number.isInteger(n) && (n as number) > 0), `${at}.lots doit être une liste d'entiers > 0`);
		need(hasText(`trade:partners.${id}`), `${at} : nom manquant dans src/locales/fr/trade.json > partners > ${id}`);
	}
}
