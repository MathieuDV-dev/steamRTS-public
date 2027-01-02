/*
 * VALIDATION de orders.json (appelée par loader.ts) : la carte de la base, les modèles de commande, les quantités, les récompenses.
 * Les messages disent le fichier, la commande et le champ : « orders.json : "tribut".items[0] : ressource inconnue "diamant" ».
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { ORDERS_CFG } from "../engine/systems/ordersConfig";
import { PARTNERS } from "../engine/systems/trade";
import { hasText } from "../i18n";
import { checkCondition, checkReward, type RewardTables } from "./validateStory";

type Need = (ok: boolean, message: string) => void;
type Loose = Record<string, any>;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const known = (o: Loose, k: unknown): boolean => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);

export function checkOrders(scenarios: Loose, tables: RewardTables, need: Need): void {
	const c: Loose = ORDERS_CFG;
	need(known(scenarios, c.homeWorld), `orders.json : homeWorld "${c.homeWorld}" n'est pas un scénario`);
	checkCondition(c.active, "orders.json : active", need);
	need(isNum(c.crisis?.perDay) && c.crisis.perDay >= 0, "orders.json : crisis.perDay doit être un nombre >= 0");
	const curve: Loose[] = c.cadence?.curve ?? [];
	need(curve.length > 0, "orders.json : cadence.curve doit avoir au moins un palier");
	curve.forEach((r, i) => need(isNum(r.upTo) && Array.isArray(r.days) && r.days.length === 2 && r.days[0] > 0 && r.days[1] >= r.days[0], `orders.json : cadence.curve[${i}] doit être { upTo, days: [min, max] }`));
	need(isNum(c.cadence?.restDays) && isNum(c.cadence?.firstDays), "orders.json : cadence.restDays et cadence.firstDays doivent être des nombres");
	need(isNum(c.delay?.days) && isNum(c.delay?.crisis), "orders.json : delay.days et delay.crisis doivent être des nombres");
	for (const [id, o] of Object.entries<Loose>(c.orders)) {
		const at = `orders.json : "${id}"`;
		need(isNum(o.deadlineDays) && o.deadlineDays > 0, `${at}.deadlineDays doit être un nombre > 0`);
		need(known(PARTNERS, o.partner), `${at}.partner : partenaire inconnu "${o.partner}" (partners.json)`);
		need(Array.isArray(o.items) && o.items.length > 0, `${at}.items doit être une liste non vide`);
		(o.items ?? []).forEach((it: Loose, i: number) => {
			const w = `${at}.items[${i}]`;
			if (it.unit) need(known(tables.units, it.unit) && Number.isInteger(it.count ?? 1) && (it.count ?? 1) >= 1, `${w} : unité inconnue ou count invalide`);
			else {
				need(known(tables.resources, it.resource), `${w} : ressource inconnue "${it.resource}"`);
				need(isNum(it.amount) || isNum(it.share), `${w} : il faut amount (fixe) ou share (part du stockage max)`);
			}
		});
		if (o.if) checkCondition(o.if, `${at}.if`, need);
		for (const key of ["onTime", "failure"]) (o[key] ?? []).forEach((r: Loose, i: number) => checkReward(r, `${at}.${key}[${i}]`, tables, need));
		need(hasText(`orders:titles.${id}`), `${at} : titre manquant dans src/locales/fr/orders.json > titles > ${id}`);
	}
}
