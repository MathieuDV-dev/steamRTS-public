import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import type { GameContext } from "../context";
import { createInitialState } from "../state";
import { supplyOf } from "../systems/supply";
import { queuedFood, recruitUnit, updateRecruits } from "../systems/recruit";

/** Un contexte minimal : les systèmes n'ont besoin que des données, de l'état et de quoi parler. */
function makeCtx() {
	const data = classicData();
	data.scenarios.base.baseSupply = 99; // pas de limite de population, sauf dans le test qui la règle lui-même
	data.units.ouvrier.seconds = 10;
	const state = createInitialState(data);
	const said: string[] = [];
	const ctx = {
		data,
		state,
		get world() {
			return state.worlds[state.currentId];
		},
		say: (text: string) => said.push(text),
		fail: (text: string) => said.push(text),
		emit: () => undefined,
		rng: () => 0.5,
	} as unknown as GameContext;
	state.stock.gold = 50;
	state.stock.wood = 50;
	return { ctx, said };
}

describe("recrutement avec une durée", () => {
	it("le prix est payé tout de suite, l'unité arrive après sa durée", () => {
		const { ctx } = makeCtx();
		const before = ctx.world.units.length;
		const gold = ctx.state.stock.gold;
		recruitUnit(ctx, "ouvrier");
		expect(ctx.world.units).toHaveLength(before);
		expect(ctx.state.stock.gold).toBe(gold - (ctx.data.units.ouvrier.cost?.gold ?? 0));
		updateRecruits(ctx, 9.8);
		expect(ctx.world.units).toHaveLength(before);
		updateRecruits(ctx, 0.4);
		expect(ctx.world.units).toHaveLength(before + 1);
		expect(ctx.world.recruits).toEqual([]);
		expect(ctx.state.stock.gold).toBe(gold - (ctx.data.units.ouvrier.cost?.gold ?? 0)); // pas payé deux fois
	});

	it("un seul recrutement avance à la fois, dans l'ordre", () => {
		const { ctx, said } = makeCtx();
		const before = ctx.world.units.length;
		recruitUnit(ctx, "ouvrier");
		recruitUnit(ctx, "ouvrier");
		expect(said.at(-1)).toContain("2 recrutements en cours");
		updateRecruits(ctx, 10);
		expect(ctx.world.units).toHaveLength(before + 1);
		expect(ctx.world.recruits).toHaveLength(1);
		updateRecruits(ctx, 10);
		expect(ctx.world.units).toHaveLength(before + 2);
	});

	it("les unités en cours de recrutement comptent dans la population", () => {
		const { ctx, said } = makeCtx();
		ctx.world.def.baseSupply = supplyOf(ctx).used + 1; // une seule place
		recruitUnit(ctx, "ouvrier");
		expect(queuedFood(ctx)).toBe(1);
		recruitUnit(ctx, "ouvrier");
		expect(said.at(-1)).toContain("Population pleine");
		expect(ctx.world.recruits).toHaveLength(1);
	});

	it("sans durée, l'unité arrive tout de suite (la caserne recrute des fantassins)", () => {
		const { ctx } = makeCtx();
		ctx.data.units.fantassin.seconds = 0;
		ctx.world.buildings.push("caserne");
		const before = ctx.world.units.length;
		recruitUnit(ctx, "fantassin");
		expect(ctx.world.units).toHaveLength(before + 1);
		expect(ctx.world.units.at(-1)!.kind).toBe("fantassin");
	});
});
