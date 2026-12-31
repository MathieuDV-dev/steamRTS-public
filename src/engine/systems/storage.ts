/*
 * SYSTÈME : STOCKAGE — combien de chaque ressource on peut garder.
 *
 * Capacité d'une ressource = ce que stocke le campement (data/json/town.json > levels[].storage)
 *                          + ce qu'ajoutent les bâtiments construits (buildings.json > effects, type "storage").
 * Un tableau de capacités : { "gold": 100, "wood": 100, "*": 10 }.
 *   - une ressource précise (gold) l'emporte sur "*" ;
 *   - "*" = toutes les autres ressources ; à 0 (ex. l'entrepôt : { "*": 100, "gold": 0 }) il exclut une ressource ;
 *   - une ressource absente et sans "*" : capacité 0.
 * Si le niveau de campement n'a PAS de `storage`, il n'y a aucune limite (la fonctionnalité est facultative).
 *
 * LE PLAFOND NE LIMITE QUE CE QUE LES RÉCOLTEURS DÉPOSENT. Tout ce qui est DONNÉ peut le dépasser : récompenses,
 * revenus, cheats, et plus tard le retour d'une expédition (on ne perd jamais ce qu'on rapporte).
 * Pour donner : addStock(ctx, kind, amount, true). Pour ce qu'un récolteur dépose : addStock(ctx, kind, amount).
 *
 * Quand le plafond est atteint, les récolteurs s'arrêtent SUR LE CAMPEMENT (ils ne font plus d'allers-retours qui
 * videraient le gisement pour rien) : voir depositCarried, et orders.harvest qui refuse de commencer.
 *
 * La capacité et le stock sont ceux de la CARTE EN COURS (world.stock, voir state.ts).
 */
import type { GameContext } from "../context";
import type { Id, Unit, World } from "../types";
import { builtEffects } from "./effects";
import { t } from "../../i18n";

const share = (table: Record<Id, number> | undefined, kind: Id): number => (table ? (table[kind] ?? table["*"] ?? 0) : 0);

/** Capacité de stockage de cette ressource (Infinity = pas de limite). */
export function storageCap(ctx: GameContext, kind: Id, w: World = ctx.world): number {
	const level = ctx.data.town.find((l) => l.level === w.townLevel) ?? ctx.data.town[0];
	if (!level.storage) return Infinity;
	const built = builtEffects(ctx, w).reduce((n, e) => (e.type === "storage" ? n + share(e.amount, kind) : n), 0);
	return share(level.storage, kind) + built;
}

/** Place restante pour cette ressource (0 si plein ou au-dessus du plafond ; Infinity sans limite). */
export const storageRoom = (ctx: GameContext, kind: Id): number => Math.max(0, storageCap(ctx, kind) - (ctx.state.stock[kind] ?? 0));

/**
 * Ajoute au stock. Par défaut dans la limite de la capacité (ce que déposent les récolteurs) ; avec `overflow`
 * (récompenses, revenus, retour d'expédition), tout entre, même au-dessus du plafond.
 * Retourne ce qui est entré et ce qui n'a pas pu entrer.
 */
export function addStock(ctx: GameContext, kind: Id, amount: number, overflow = false): { added: number; lost: number } {
	const have = ctx.state.stock[kind] ?? 0;
	const added = overflow ? amount : Math.min(amount, storageRoom(ctx, kind));
	ctx.state.stock[kind] = have + added;
	return { added, lost: amount - added };
}

/**
 * L'unité dépose ce qu'elle porte (elle est sur le campement). Si le stock est plein :
 *  - elle dépose ce qui rentre, garde le reste, et s'ARRÊTE sur le campement (rien n'est perdu) ;
 *  - si ce dépôt remplit juste le stock, elle s'arrête aussi (pas de voyage inutile).
 * La joueuse est prévenue avec ce qu'il faut faire : un entrepôt, ou dépenser.
 */
export function depositCarried(ctx: GameContext, u: Unit): void {
	const c = u.carrying;
	if (!c) return;
	const label = ctx.data.resources[c.kind].label;
	const { added } = addStock(ctx, c.kind, c.amount);
	const total = ctx.state.stock[c.kind] ?? 0;
	const max = storageCap(ctx, c.kind);
	const finite = Number.isFinite(max);
	const left = c.amount - added;
	const full = storageRoom(ctx, c.kind) <= 0;

	if (left <= 0) u.carrying = null;
	else u.carrying = { kind: c.kind, amount: left };

	if (!full) {
		ctx.emit({ type: "note", text: t(finite ? "storage:depositMax" : "storage:deposit", { name: u.name, amount: added, label, total, max }), cue: "deposit" });
		return;
	}
	u.task = null; // stock plein : il reste sur le campement
	const sentences = [
		...(added > 0 ? [t("storage:dropped", { name: u.name, amount: added, label })] : []),
		t(finite ? "storage:fullMax" : "storage:full", { label, total, max }),
		...(left > 0 ? [t("storage:kept", { name: u.name, amount: left, label })] : []),
		t("storage:stops", { name: u.name }),
	];
	ctx.say(sentences.join(" "));
	ctx.emit({ type: "cue", cue: "alert" });
}
