import { beforeEach, describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import type { GameContext } from "../context";
import { cellLabel, parseCell } from "../grid";
import { createWorld } from "../state";
import { dissipate } from "../systems/discovery";
import { invalidateRoutes, resetRouteCacheStats, routeCacheStats } from "../systems/routeCache";
import { routeCells } from "../systems/travel";

/** La base : vapeur épaisse en C6 et colonne F, le reste de la zone inconnue sous une vapeur légère. */
function setup() {
	const data = classicData();
	data.scenarios.base.units.percebrume = 1;
	const def = { ...data.scenarios.base, veils: [{ kind: "vapeur-epaisse", cells: ["F1:F8", "C6"] }] };
	const world = createWorld(def, data);
	const ctx = { data, world, state: { stock: {} }, emit: () => undefined, say: () => undefined, fail: () => undefined } as unknown as GameContext;
	const workers = world.units.filter((u) => u.kind === "ouvrier");
	const scout = world.units.find((u) => u.kind === "percebrume")!;
	return { ctx, world, workers, scout };
}
const labels = (route: ReturnType<typeof routeCells>) => route?.map(cellLabel) ?? [];

beforeEach(() => resetRouteCacheStats());

describe("cache des chemins", () => {
	it("deux ouvriers qui font le même trajet : un seul calcul", () => {
		const { ctx, workers } = setup();
		const a = routeCells(ctx, workers[0], parseCell("C3"), parseCell("B2"));
		const b = routeCells(ctx, workers[1], parseCell("C3"), parseCell("B2"));
		expect(b).toEqual(a);
		expect(routeCacheStats()).toEqual({ hits: 1, misses: 1 });
	});

	it("le chemin rendu est une copie : le modifier ne change pas le cache", () => {
		const { ctx, workers } = setup();
		const first = routeCells(ctx, workers[0], parseCell("C3"), parseCell("B2"))!;
		const expected = structuredClone(first);
		first[0].x = 99;
		first.pop();
		expect(routeCells(ctx, workers[0], parseCell("C3"), parseCell("B2"))).toEqual(expected);
	});

	it("un autre profil (le perce-brume traverse la vapeur épaisse) a ses propres chemins", () => {
		const { ctx, workers, scout } = setup();
		const worker = routeCells(ctx, workers[0], parseCell("C7"), parseCell("C3"));
		const flying = routeCells(ctx, scout, parseCell("C7"), parseCell("C3"));
		expect(labels(worker)).not.toContain("C6");
		expect(labels(flying)).toContain("C6");
		expect(routeCacheStats().misses).toBe(2);
	});

	it("dissiper de la vapeur vide le cache : le chemin direct redevient possible", () => {
		const { ctx, workers } = setup();
		const from = parseCell("C5");
		const to = parseCell("C7");
		expect(labels(routeCells(ctx, workers[0], from, to))).not.toContain("C6");
		dissipate(ctx, ["C6"]); // épaisse -> légère
		expect(labels(routeCells(ctx, workers[0], from, to))).toContain("C6");
	});

	it("une case découverte, un bâtiment construit ou invalidateRoutes vident le cache", () => {
		const { ctx, world, workers } = setup();
		const ask = () => routeCells(ctx, workers[0], parseCell("C3"), parseCell("B2"));
		ask();
		ask();
		expect(routeCacheStats()).toEqual({ hits: 1, misses: 1 });
		world.buildings.push("ferme"); // modification directe : rattrapée par la signature
		ask();
		expect(routeCacheStats().misses).toBe(2);
		invalidateRoutes(world);
		ask();
		expect(routeCacheStats().misses).toBe(3);
	});
});
