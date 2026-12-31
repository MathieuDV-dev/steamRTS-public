import { describe, expect, it } from "vitest";
import { rawData, GAME_DATA } from "../../data";
import { DataError, loadGameData } from "../../data/loader";
import { i18n } from "../../i18n";

describe("données JSON", () => {
	it("les vraies données sont valides", () => {
		expect(Object.keys(GAME_DATA.scenarios).sort()).toEqual(["base", "carriere", "convoi", "rebouteux", "survie", "tuto-combat"]);
		expect(GAME_DATA.scenarios.base.id).toBe("base");
	});

	it("une faute de frappe est signalée avec le fichier et le champ", () => {
		const raw = structuredClone(rawData) as typeof rawData;
		(raw.scenarios.base as { units: object }).units = { ouvriers: 2 };
		(raw.scenarios.survie as { next: string }).next = "inconnu";
		expect(() => loadGameData(raw)).toThrow(DataError);
		expect(() => loadGameData(raw)).toThrow(/scenarios\/base\.json : unité inconnue "ouvriers"/);
		expect(() => loadGameData(raw)).toThrow(/scenarios\/survie\.json : next "inconnu" n'existe pas/);
	});

	it("ignore les clés qui commencent par _", () => {
		expect(GAME_DATA.game).not.toHaveProperty("_comment");
	});
});

describe("validation des nouvelles données", () => {
	it("signale un outil mal défini, une ligne de combat invalide et un taux de récolte absurde", () => {
		const raw = structuredClone(rawData) as typeof rawData;
		(raw.tools as Record<string, { slot?: string }>).sac.slot = undefined;
		(raw.tools as Record<string, { cost: object }>).pioche.cost = { diamant: 1 };
		(raw.units as Record<string, { combat: { row: string } }>).fusillier.combat.row = "milieu";
		(raw.resources.resources as Record<string, { gatherSeconds: number }>).gold.gatherSeconds = 0;
		expect(() => loadGameData(raw)).toThrow(/tools\.json : "sac"\.slot manquant/);
		expect(() => loadGameData(raw)).toThrow(/"pioche" coûte une ressource inconnue "diamant"/);
		expect(() => loadGameData(raw)).toThrow(/units\.json : "fusillier" : combat\.row doit être/);
		expect(() => loadGameData(raw)).toThrow(/resources\.json : "gold"\.gatherSeconds/);
	});

	it("les données réelles : le fusillier est à distance, les outils existent", () => {
		expect(GAME_DATA.units.fusillier.combat).toEqual({ row: "back", reach: "ranged" });
		expect(Object.keys(GAME_DATA.tools)).toEqual(expect.arrayContaining(["sac", "pioche", "hache", "epee", "fusil"]));
		expect(GAME_DATA.resources.gold.gatherSeconds).toBe(10);
	});
});

describe("validation de help.json", () => {
	it("signale une variable ou une condition inconnue, avec la liste de celles qui existent", () => {
		// Les textes de l'aide sont dans src/locales/fr/help.json : on y ajoute des lignes fautives, puis on remet les vrais textes.
		const saved = structuredClone(i18n.getResourceBundle("fr", "help"));
		const raw = structuredClone(rawData) as typeof rawData;
		let message = "";
		try {
			i18n.addResource("fr", "help", "unit.sections.0.lines.98", "Bonjour {prenom}");
			i18n.addResource("fr", "help", "unit.sections.0.lines.99", "x");
			(raw.help as unknown as { conditions: Record<string, string> }).conditions["unit.sections.0.lines.99"] = "idle+volant";
			i18n.addResource("fr", "help", "noSelection.sections.0.lines.99", "{unit}");
			try {
				loadGameData(raw);
			} catch (e) {
				message = (e as Error).message;
			}
		} finally {
			i18n.removeResourceBundle("fr", "help");
			i18n.addResourceBundle("fr", "help", saved);
		}
		expect(message).toMatch(/help\.json : unit > "Cette unité : \{unitLabel\}" > ligne utilise \{prenom\}, inconnu ici \(disponibles : \{unit\}/);
		expect(message).toMatch(/condition inconnue "volant" \(disponibles : building, harvesting/);
		expect(message).toMatch(/noSelection > "Situation" > ligne utilise \{unit\}, inconnu ici/);
	});
});
