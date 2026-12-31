/*
 * OPTIONS DU JOUEUR — la langue et les volumes. Ce ne sont PAS des données de partie : elles sont rangées à part des
 * sauvegardes (une seule clé, OPTIONS_KEY), valables pour toutes les parties, et on ne les perd pas en chargeant une partie.
 *
 *   Options          ce qui est mémorisé : { language, volumes }
 *   OptionsStore     lit et écrit les options dans un KeyValueStore (localStorage dans le jeu, MemoryStore dans les tests),
 *                    et prévient ceux qui s'abonnent (l'audio, plus tard) quand quelque chose change
 *   sanitizeOptions  répare un contenu abîmé ou ancien : on ne refuse jamais un fichier d'options, on retombe sur les défauts
 *
 * VOLUMES : un NIVEAU entier de 0 (désactivé) à VOLUME_MAX (5), par CANAL. Le niveau devient un gain (volumeGain) que l'audio
 * multiplie aux réglages de base de game.json > audio. Un canal à 0 ne joue rien du tout.
 *
 * Pour AJOUTER un canal de volume (ex. « combat ») : une ligne dans VOLUME_CHANNELS, son nom dans
 * src/locales/<langue>/options.json (channels > <id>), et l'audio qui joue ses sons le nomme (voir audio/).
 * Pour AJOUTER une autre sorte d'option (case à cocher, choix dans une liste) : un champ dans Options, sa valeur par défaut
 * dans defaultOptions, sa réparation dans sanitizeOptions, un setter dans OptionsStore, une entrée dans engine/optionsMenu.ts.
 */
import type { KeyValueStore } from "../save/storage";

/** Où les options sont écrites (une seule clé JSON). */
export const OPTIONS_KEY = "steamrts:options";
/** Numéro de format du fichier d'options (à incrémenter si sa forme change : voir loadOptions). */
export const OPTIONS_VERSION = 1;

/** Niveau maximal d'un volume ; 0 = désactivé. */
export const VOLUME_MAX = 5;
/** Gain de chaque niveau (0 à VOLUME_MAX) : croissant et plus fin dans les bas niveaux, l'oreille n'est pas linéaire. */
export const VOLUME_GAINS: readonly number[] = [0, 0.1, 0.25, 0.45, 0.7, 1];

/**
 * Les canaux de volume, dans l'ordre du menu Options. `default` : niveau au premier lancement.
 *   movement  les pas
 *   work      la récolte et la construction
 *   effects   les sons ponctuels : sélection d'une unité, cris d'attaque
 *   cues      les signaux sonores (bips : arrivée, dépôt, alerte…)
 *   ambience  l'environnement (rivières…) : sons de terrain en boucle, plus ou moins forts selon la distance
 *   music     la musique de fond (data/json/music.json)
 */
export const VOLUME_CHANNELS = [
	{ id: "movement", default: 5 },
	{ id: "work", default: 5 },
	{ id: "effects", default: 5 },
	{ id: "cues", default: 5 },
	{ id: "ambience", default: 5 },
	{ id: "music", default: 5 },
] as const;

export type VolumeChannel = (typeof VOLUME_CHANNELS)[number]["id"];
export type Volumes = Record<VolumeChannel, number>;

export interface Options {
	/** Langue choisie par la joueuse (« fr », « en »…). null : pas de choix, on suit le navigateur (voir i18n/startup.ts). */
	language: string | null;
	/** Niveau de chaque canal, de 0 à VOLUME_MAX. */
	volumes: Volumes;
}

export const defaultVolumes = (): Volumes => Object.fromEntries(VOLUME_CHANNELS.map((c) => [c.id, c.default])) as Volumes;
export const defaultOptions = (): Options => ({ language: null, volumes: defaultVolumes() });

/** Un niveau valide : entier entre 0 et VOLUME_MAX. Une valeur qui n'est pas un nombre rend `fallback`. */
export function clampVolume(level: unknown, fallback: number = VOLUME_MAX): number {
	if (typeof level !== "number" || !Number.isFinite(level)) return fallback;
	return Math.min(VOLUME_MAX, Math.max(0, Math.round(level)));
}

/** Le gain (0 à 1) d'un niveau. */
export const volumeGain = (level: number): number => VOLUME_GAINS[clampVolume(level)];

/** Répare un contenu lu (inconnu, abîmé, ancien) : champs manquants aux défauts, niveaux ramenés dans 0..VOLUME_MAX, canaux inconnus oubliés. */
export function sanitizeOptions(raw: unknown): Options {
	const source = (raw && typeof raw === "object" ? raw : {}) as { language?: unknown; volumes?: unknown };
	const given = (source.volumes && typeof source.volumes === "object" ? source.volumes : {}) as Record<string, unknown>;
	const volumes = Object.fromEntries(VOLUME_CHANNELS.map((c) => [c.id, clampVolume(given[c.id], c.default)])) as Volumes;
	return { language: typeof source.language === "string" && source.language !== "" ? source.language : null, volumes };
}

/** Lit les options (les défauts si rien n'est écrit, si le texte est illisible ou si le stockage est indisponible). */
export function loadOptions(store: KeyValueStore): Options {
	try {
		const text = store.get(OPTIONS_KEY);
		return sanitizeOptions(text ? JSON.parse(text) : null); // si la forme du fichier change un jour : convertir ici selon `version`
	} catch {
		return defaultOptions();
	}
}

/** Écrit les options. Retourne false si le stockage refuse (plein, interdit) : l'appelant garde ses valeurs en mémoire. */
export function saveOptions(store: KeyValueStore, options: Options): boolean {
	try {
		store.set(OPTIONS_KEY, JSON.stringify({ version: OPTIONS_VERSION, ...options }));
		return true;
	} catch {
		return false;
	}
}

type Listener = (options: Options) => void;

export class OptionsStore {
	private current: Options;
	private readonly listeners = new Set<Listener>();

	constructor(private readonly store: KeyValueStore) {
		this.current = loadOptions(store);
	}

	/** Les options en cours (ne pas modifier l'objet rendu : passer par les setters). */
	get(): Readonly<Options> {
		return this.current;
	}

	/** Niveau d'un canal, de 0 à VOLUME_MAX. */
	volume = (channel: VolumeChannel): number => this.current.volumes[channel];

	/** Gain d'un canal, de 0 (désactivé) à 1. */
	gain = (channel: VolumeChannel): number => volumeGain(this.current.volumes[channel]);

	/** Règle le niveau d'un canal (ramené dans 0..VOLUME_MAX). Retourne le niveau retenu. */
	setVolume(channel: VolumeChannel, level: number): number {
		const kept = clampVolume(level, this.current.volumes[channel]);
		if (kept !== this.current.volumes[channel]) this.commit({ ...this.current, volumes: { ...this.current.volumes, [channel]: kept } });
		return kept;
	}

	/** Mémorise la langue choisie (null : suivre le navigateur). */
	setLanguage(language: string | null): void {
		if (language !== this.current.language) this.commit({ ...this.current, language });
	}

	/** Appelle `fn` à chaque changement. Retourne la fonction qui désabonne. */
	subscribe(fn: Listener): () => void {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	}

	private commit(next: Options): void {
		this.current = next;
		saveOptions(this.store, next); // un stockage qui refuse ne bloque rien : les options valent pour cette session
		this.listeners.forEach((l) => l(next));
	}
}
