import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import type { GameContext } from "../context";
import { createInitialState } from "../state";
import { recruitNow, recruitableKinds } from "../systems/recruit";
import { buyUpgrade, kitWithUpgrades, ownedUpgrades } from "../systems/upgrades";
import { startKit } from "../systems/inventory";

/** Un contexte minimal : les systèmes n'ont besoin que des données, de l'état et de quoi parler. */
function makeCtx() {
	const data = structuredClone(GAME_DATA);
	for (const level of data.town) level.baseSupply = 99; // pas de limite de population dans ces tests
	data.scenarios.base.baseSupply = 99;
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
	return { ctx, said };
}

describe("améliorations : un achat pour tous les ouvriers", () => {
	it("équipe toutes les unités du type tout de suite, et ne paie qu'une fois", () => {
		const { ctx } = makeCtx();
		ctx.state.stock.wood = 20;
		const workers = ctx.world.units.filter((u) => u.kind === "ouvrier");
		const fighters = ctx.world.units.filter((u) => u.kind === "fantassin");
		expect(workers.length).toBeGreaterThan(0);
		expect(buyUpgrade(ctx, "hache-acier")).toBe(true);
		for (const w of workers) {
			expect(w.tools).toContain("hache-acier");
			expect(w.tools).not.toContain("hache"); // elle remplace la hache de niveau 1
		}
		for (const f of fighters) expect(f.tools).not.toContain("hache-acier");
		expect(ctx.state.stock.wood).toBe(15); // 5 bois, une seule fois
		expect(ownedUpgrades(ctx)).toEqual(["hache-acier"]);
	});

	it("refuse un deuxième achat et un achat sans les ressources", () => {
		const { ctx, said } = makeCtx();
		ctx.state.stock.wood = 5;
		expect(buyUpgrade(ctx, "hache-acier")).toBe(true);
		expect(buyUpgrade(ctx, "hache-acier")).toBe(false);
		expect(said.at(-1)).toContain("Déjà acquis");
		ctx.state.stock.wood = 0;
		expect(buyUpgrade(ctx, "sac")).toBe(false);
		expect(said.at(-1)).toContain("il manque");
		expect(ownedUpgrades(ctx)).toEqual(["hache-acier"]);
	});

	it("un type d'unité sans amélioration garde son kit de départ", () => {
		const { ctx } = makeCtx();
		ctx.state.stock.wood = 20;
		buyUpgrade(ctx, "hache-acier");
		expect(kitWithUpgrades(ctx, "fantassin", startKit(ctx.data, "fantassin"))).toEqual(startKit(ctx.data, "fantassin"));
	});
});

describe("recrutement au campement", () => {
	it("le campement recrute des ouvriers sans bâtiment, déjà équipés des améliorations", () => {
		const { ctx } = makeCtx();
		expect(recruitableKinds(ctx)).toContain("ouvrier");
		ctx.state.stock.wood = 10;
		ctx.state.stock.gold = 20;
		buyUpgrade(ctx, "sac");
		const before = ctx.world.units.length;
		recruitNow(ctx, "ouvrier"); // instantané : la file d'attente est testée dans recrutement.test.ts
		expect(ctx.world.units).toHaveLength(before + 1);
		expect(ctx.world.units.at(-1)!.tools).toContain("sac");
		expect(ctx.state.stock.gold).toBe(20 - (ctx.data.units.ouvrier.cost?.gold ?? 0));
	});
});
