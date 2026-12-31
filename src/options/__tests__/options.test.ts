import { describe, expect, it } from "vitest";
import { MemoryStore } from "../../save/storage";
import { OPTIONS_KEY, OPTIONS_VERSION, OptionsStore, VOLUME_CHANNELS, VOLUME_GAINS, VOLUME_MAX, defaultOptions, loadOptions, sanitizeOptions, volumeGain } from "../options";

describe("options : valeurs par défaut et réparation", () => {
	it("sans rien d'écrit : langue non choisie, tous les volumes au niveau par défaut", () => {
		const o = loadOptions(new MemoryStore());
		expect(o).toEqual(defaultOptions());
		expect(o.language).toBeNull();
		for (const c of VOLUME_CHANNELS) expect(o.volumes[c.id]).toBe(c.default);
	});

	it("un contenu abîmé est réparé, jamais refusé : niveaux ramenés dans 0 à 5, canaux inconnus oubliés", () => {
		const fixed = sanitizeOptions({ language: 42, volumes: { movement: 99, work: -3, effects: 2.6, cues: "fort", inconnu: 1 } });
		expect(fixed).toEqual({ language: null, volumes: { movement: 5, work: 0, effects: 3, cues: 5, ambience: 5, music: 5 } });
		expect(sanitizeOptions(null)).toEqual(defaultOptions());
		expect(sanitizeOptions("texte")).toEqual(defaultOptions());
	});

	it("un fichier illisible rend les défauts", () => {
		const store = new MemoryStore();
		store.set(OPTIONS_KEY, "pas du json{");
		expect(loadOptions(store)).toEqual(defaultOptions());
	});

	it("les canaux ont des ids uniques", () => {
		const ids = VOLUME_CHANNELS.map((c) => c.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe("volumes : de 0 (désactivé) à 5", () => {
	it("le niveau 0 ne joue rien, le niveau 5 joue à fond, entre les deux le gain croît", () => {
		expect(VOLUME_GAINS).toHaveLength(VOLUME_MAX + 1);
		expect(volumeGain(0)).toBe(0);
		expect(volumeGain(VOLUME_MAX)).toBe(1);
		for (let level = 1; level <= VOLUME_MAX; level++) expect(volumeGain(level)).toBeGreaterThan(volumeGain(level - 1));
	});

	it("un niveau hors limites est ramené dans 0 à 5", () => {
		expect(volumeGain(9)).toBe(1);
		expect(volumeGain(-1)).toBe(0);
	});
});

describe("OptionsStore", () => {
	it("mémorise la langue et les volumes, et les retrouve au lancement suivant", () => {
		const store = new MemoryStore();
		const a = new OptionsStore(store);
		a.setVolume("movement", 2);
		a.setLanguage("en");
		const saved = JSON.parse(store.get(OPTIONS_KEY)!);
		expect(saved.version).toBe(OPTIONS_VERSION);
		const b = new OptionsStore(store);
		expect(b.volume("movement")).toBe(2);
		expect(b.get().language).toBe("en");
		expect(b.volume("work")).toBe(5); // ce qui n'a pas été touché reste au défaut
	});

	it("setVolume rend le niveau retenu, ramené dans 0 à 5 ; gain suit le niveau", () => {
		const o = new OptionsStore(new MemoryStore());
		expect(o.setVolume("music", 12)).toBe(5);
		expect(o.setVolume("music", 0)).toBe(0);
		expect(o.gain("music")).toBe(0);
		expect(o.setVolume("music", Number.NaN)).toBe(0); // une valeur absurde ne change rien
	});

	it("prévient les abonnés seulement quand quelque chose change, jusqu'au désabonnement", () => {
		const o = new OptionsStore(new MemoryStore());
		let calls = 0;
		const off = o.subscribe(() => calls++);
		o.setVolume("cues", 5); // déjà à 5
		expect(calls).toBe(0);
		o.setVolume("cues", 3);
		o.setLanguage("en");
		o.setLanguage("en");
		expect(calls).toBe(2);
		off();
		o.setVolume("cues", 1);
		expect(calls).toBe(2);
	});

	it("un stockage qui refuse l'écriture ne bloque pas : les options valent pour la session", () => {
		const store = new MemoryStore();
		store.set = () => {
			throw new Error("quota");
		};
		const o = new OptionsStore(store);
		expect(() => o.setVolume("movement", 1)).not.toThrow();
		expect(o.volume("movement")).toBe(1);
	});
});
