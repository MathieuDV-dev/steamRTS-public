/*
 * SYSTÈME : DÉCOUVERTE — quelles cases d'une carte sont connues, et la vapeur qui cache les autres.
 *
 * Une carte peut être plus grande que ce que la joueuse connaît :
 *  - `world.discovered` : libellés des cases connues ("A1", "B1"…), SAUVEGARDÉ. Une case est connue si son libellé y est,
 *    sinon elle est inconnue : découvrir A6 sans B6 est donc naturel, c'est un simple ajout à la liste ;
 *  - `world.veils`      : pour chaque case inconnue, le type de vapeur qui la cache (data/json/veils.json), SAUVEGARDÉ aussi,
 *    pour pouvoir la dissiper en cours de partie (voir dissipate).
 * Le JSON d'un scénario ne donne que le POINT DE DÉPART (`discovered`, `veils`, `defaultVeil`) : initialDiscovered et
 * initialVeils le transforment en listes de cases au moment de créer la carte. Un scénario sans `discovered` est
 * entièrement connu (aucune vapeur).
 *
 * Quand une unité entre sur une case inconnue : voir exploration.ts (découverte et annonces).
 * Quand une unité veut entrer : pathProblem (vapeur épaisse = refusé, la case reste inconnue).
 *
 * Pour dissiper de la vapeur depuis un nouveau mécanisme (bâtiment, récompense, tuile…) : un appel à dissipate().
 */
import raw from "../../data/json/veils.json";
import { localizeVeils } from "../../data/localize";
import type { GameContext } from "../context";
import { buildPath, cellLabel, expandCells, inBounds, parseCell } from "../grid";
import { terrainAt } from "../terrain";
import { invalidateRoutes } from "./routeCache";
import { canCross } from "./stats";
import type { Cell, Id, ScenarioDef, Unit, World } from "../types";
import { andList, joinList, t } from "../../i18n";

export interface VeilDef {
	label: string;
	/** true : on peut entrer (la case se découvre) ; false : infranchissable, la case reste inconnue. */
	walkable: boolean;
	/** Mot dit dans « Attention, … au sud ». */
	announce: string;
	/** Phrase dite quand une unité essaie d'entrer sur une vapeur infranchissable. */
	blockedText?: string;
	/** Ce que devient la vapeur quand elle se dissipe (null / absent : elle disparaît). */
	dissipatesTo?: Id | null;
}

/** Les types de vapeur (les clés qui commencent par _ sont des commentaires). */
export const VEILS: Record<Id, VeilDef> = Object.fromEntries(
	Object.entries(raw)
		.filter(([key]) => !key.startsWith("_"))
		.map(([k, v]) => [k, { ...(v as object) }]),
) as unknown as Record<Id, VeilDef>;
localizeVeils(VEILS); // label, announce et blockedText : src/locales/<langue>/veils.json

/** Vapeur des cases inconnues quand le scénario n'en dit rien. */
export const DEFAULT_VEIL: Id = "vapeur-legere";

/* ---------- Création de la carte ---------- */

/** Tous les libellés de la carte, ligne par ligne. */
export function mapCells(def: Pick<ScenarioDef, "width" | "height">): string[] {
	const out: string[] = [];
	for (let y = 0; y < def.height; y++) for (let x = 0; x < def.width; x++) out.push(cellLabel({ x, y }));
	return out;
}

/** Cases connues au départ : `discovered` du scénario (absent = toute la carte) + le campement. */
export function initialDiscovered(def: ScenarioDef): string[] {
	const all = mapCells(def);
	const wanted = def.discovered ? new Set(expandCells(def.discovered)) : new Set(all);
	wanted.add(cellLabel(parseCell(def.town)));
	return all.filter((label) => wanted.has(label));
}

/** Vapeur de chaque case inconnue : celle de sa zone dans `veils`, sinon `defaultVeil`. */
export function initialVeils(def: ScenarioDef, discovered: string[]): Record<Id, Id> {
	const known = new Set(discovered);
	const zones = new Map<string, Id>();
	for (const z of def.veils ?? []) for (const c of expandCells(z.cells)) zones.set(c, z.kind);
	const veils: Record<Id, Id> = {};
	for (const label of mapCells(def)) if (!known.has(label)) veils[label] = zones.get(label) ?? def.defaultVeil ?? DEFAULT_VEIL;
	return veils;
}

/* ---------- Lecture ---------- */

export const isDiscovered = (w: World, cell: Cell): boolean => w.discovered.includes(cellLabel(cell));

/** La vapeur qui cache cette case (undefined : case connue, ou vapeur dissipée). */
export function veilOf(w: World, cell: Cell): VeilDef | undefined {
	const kind = w.veils[cellLabel(cell)];
	return kind ? VEILS[kind] : undefined;
}

/** Nombre de cases encore inconnues. */
export const unknownCount = (w: World): number => w.def.width * w.def.height - w.discovered.length;

/** Les 8 voisines, dans le sens des aiguilles d'une montre depuis le nord. */
const COMPASS: { dx: number; dy: number; name: string }[] = [
	{ dx: 0, dy: -1, name: "n" },
	{ dx: 1, dy: -1, name: "ne" },
	{ dx: 1, dy: 0, name: "e" },
	{ dx: 1, dy: 1, name: "se" },
	{ dx: 0, dy: 1, name: "s" },
	{ dx: -1, dy: 1, name: "sw" },
	{ dx: -1, dy: 0, name: "w" },
	{ dx: -1, dy: -1, name: "nw" },
];

export interface UnknownNeighbour {
	cell: Cell;
	direction: string;
	announce: string;
}

/** Les voisines inconnues de cette case (dans la carte), avec leur direction et le mot qui les annonce. */
export function unknownAround(w: World, cell: Cell): UnknownNeighbour[] {
	const out: UnknownNeighbour[] = [];
	for (const { dx, dy, name } of COMPASS) {
		const c = { x: cell.x + dx, y: cell.y + dy };
		if (!inBounds(c, w.def.width, w.def.height) || isDiscovered(w, c)) continue;
		out.push({ cell: c, direction: t(`world:direction.${name}`), announce: veilOf(w, c)?.announce ?? t("world:unknownCell") });
	}
	return out;
}

/**
 * « Attention, case inconnue au sud et à l'ouest, vapeur épaisse à l'est. » (vide s'il n'y a aucune voisine inconnue).
 * Les directions qui ont le même mot sont regroupées.
 */
export function describeUnknownAround(w: World, cell: Cell): string {
	const groups = new Map<string, string[]>();
	for (const n of unknownAround(w, cell)) groups.set(n.announce, [...(groups.get(n.announce) ?? []), n.direction]);
	if (groups.size === 0) return "";
	return t("world:attention", { groups: joinList([...groups].map(([what, dirs]) => t("world:unknownWhere", { what, directions: andList(dirs) }))) });
}

/* ---------- Modification ---------- */

/** Marque la case comme connue et lève sa vapeur. Retourne false si elle l'était déjà. Ne dit rien (voir exploration.ts). */
export function markDiscovered(w: World, cell: Cell): boolean {
	const label = cellLabel(cell);
	if (w.discovered.includes(label)) return false;
	w.discovered.push(label);
	delete w.veils[label];
	invalidateRoutes(w); // une case découverte change les chemins possibles (systems/routeCache.ts)
	return true;
}

/** Toute la carte devient connue (code de triche creveal). */
export function discoverAll(w: World): void {
	w.discovered = mapCells(w.def);
	w.veils = {};
	invalidateRoutes(w);
}

/**
 * Dissipe la vapeur de ces cases ("F1:F8", "F3"…) : chaque vapeur devient son `dissipatesTo` (veils.json), ou disparaît.
 * Les cases RESTENT inconnues tant qu'aucune unité n'y est entrée. Retourne le nombre de cases modifiées.
 */
export function dissipate(ctx: GameContext, specs: string[]): number {
	const w = ctx.world;
	const byKind = new Map<Id, string[]>();
	for (const label of expandCells(specs)) {
		const kind = w.veils[label];
		if (!kind) continue;
		const next = VEILS[kind]?.dissipatesTo ?? null;
		if (next) w.veils[label] = next;
		else delete w.veils[label];
		byKind.set(kind, [...(byKind.get(kind) ?? []), label]);
	}
	const count = [...byKind.values()].reduce((n, labels) => n + labels.length, 0);
	if (count === 0) return 0;
	invalidateRoutes(w); // la vapeur dissipée peut ouvrir un passage
	ctx.emit({ type: "cue", cue: "dissipate" });
	ctx.say(
		[...byKind]
			.map(([kind, labels]) => {
				const list = labels.length > 4 ? t("world:dissipate.more", { list: joinList(labels.slice(0, 4)), count: labels.length - 4 }) : joinList(labels);
				const where = labels.length > 1 ? t("world:dissipate.many", { n: labels.length, list }) : t("world:dissipate.one", { list });
				return t("world:dissipate.line", { what: t("world:dissipate.what", { label: VEILS[kind]?.label ?? t("world:dissipate.fallbackLabel") }), where });
			})
			.join(" "),
	);
	return count;
}

/* ---------- Passage ---------- */

/**
 * Pourquoi une unité ne peut pas aller de `from` à `to` en ligne droite (null = la route est libre).
 *  - vapeur infranchissable sur une case inconnue : refusé, la case reste inconnue (on ne sait pas ce qu'elle cache) ;
 *  - terrain infranchissable (rivière) : refusé, avec le texte du terrain ;
 *  - si ce terrain était sur une case inconnue sous une vapeur qui laisse passer, on le « voit » en butant dessus :
 *    la case se découvre (effet de bord voulu).
 */
export function pathProblem(ctx: GameContext, from: Cell, to: Cell, u?: Unit): string | null {
	const w = ctx.world;
	for (const c of buildPath(from, to)) {
		const known = isDiscovered(w, c);
		const veil = known ? undefined : veilOf(w, c);
		if (veil && !veil.walkable && !canCross(ctx.data, u, w.veils[cellLabel(c)]))
			return veil.blockedText ?? t("world:veilBlocked", { cell: cellLabel(c), label: veil.label });
		const ground = terrainAt(w, c);
		if (ground && !ground.def.walkable && !canCross(ctx.data, u, ground.zone.kind)) {
			const text = ground.def.blockedText ?? t("world:blocked", { cell: cellLabel(c) });
			if (known) return text;
			markDiscovered(w, c);
			ctx.emit({ type: "cue", cue: "discover" });
			return t("world:hiddenFound", { cell: cellLabel(c), terrain: ground.def.label, text });
		}
	}
	return null;
}
