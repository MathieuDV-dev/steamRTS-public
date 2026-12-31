import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { createWorld, listPlaces } from "../state";
import { tilesOf } from "../tileData";
import { zonesOf } from "../terrain";

/*
 * Les ids des fichiers JSON (ressources, terrains, tuiles, lieux) sont des clés du MOTEUR : ils ne deviennent jamais des
 * `id` HTML (le seul id HTML du jeu est « game »). Ils doivent juste être uniques DANS un scénario ; deux scénarios
 * peuvent réutiliser les mêmes (les sauvegardes et les mémoires de tuiles sont propres à chaque carte).
 */
const dupes = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);

describe("ids des scénarios", () => {
	for (const s of Object.values(GAME_DATA.scenarios)) {
		it(`${s.id} : ressources, terrains et tuiles ont des ids uniques`, () => {
			expect(dupes(s.resources.map((r) => r.id)), "ressources").toEqual([]);
			expect(dupes(zonesOf(s).map((z) => z.id)), "terrains").toEqual([]);
			expect(dupes(tilesOf(s).map((t) => t.id)), "tuiles").toEqual([]);
		});

		it(`${s.id} : les lieux d’« Aller vers » ont des ids uniques (« campement » est réservé)`, () => {
			const ids = listPlaces(createWorld(s, GAME_DATA)).map((p) => p.id);
			expect(dupes(ids)).toEqual([]);
			expect(ids.filter((id) => id === "campement")).toHaveLength(1);
		});
	}
});
