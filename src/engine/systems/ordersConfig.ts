/*
 * COMMANDES — la configuration (data/json/orders.json) et ses types. Aucune règle ici : voir orders.ts, orderItems.ts et crisis.ts.
 */
import raw from "../../data/json/orders.json";
import type { Condition, Id, RewardDef } from "../types";

/** Un élément demandé : des ressources (part du stockage max, ou quantité fixe) ou des soldats. */
export interface ItemSpec {
	resource?: Id;
	share?: number;
	amount?: number;
	min?: number;
	max?: number;
	step?: number;
	unit?: Id;
	count?: number;
}

export interface OrderTemplate {
	auto?: boolean;
	weight?: number;
	if?: Condition;
	deadlineDays: number;
	partner: Id;
	items: ItemSpec[];
	onTime?: RewardDef[];
	failure?: RewardDef[];
}

export interface OrdersConfig {
	homeWorld: Id;
	active: Condition;
	crisis: { score: Id; perDay: number };
	cadence: { curve: { upTo: number; days: [number, number] }[]; restDays: number; firstDays: number };
	delay: { days: number; crisis: number };
	orders: Record<Id, OrderTemplate>;
}

export const ORDERS_CFG = raw as unknown as OrdersConfig;
export const ORDERS = ORDERS_CFG.orders;
