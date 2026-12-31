/*
 * MUSIQUE — lit des playlists en streaming (balise <audio>), à partir de liens https:// ou de fichiers de public/music.
 *
 * Pourquoi <audio> et pas Web Audio (AudioManager) : un lien vers un autre site se lit sans CORS avec <audio>, alors que
 * fetch() + decodeAudioData exigerait que le site autorise notre origine. Rien n'est embarqué dans l'app.
 *
 * Les données sont dans src/data/json/music.json (pistes + playlists). Le moteur dit QUELLE playlist jouer (évènement { type: "music" },
 * voir Game.music) ; ce fichier ne connaît aucune règle de jeu.
 *
 *  - set(id)        : change de playlist (null : silence). L'ancienne fond puis s'arrête. Revenir à une playlist reprend
 *                     sa liste là où elle s'était arrêtée (la piste suivante), pas depuis le début.
 *  - playlist en `shuffle` : ordre aléatoire, refait à chaque tour de liste. Une playlist d'une seule piste tourne en boucle.
 *  - une piste qui ne charge pas est signalée UNE fois (onWarn) puis sautée ; si toutes échouent, la playlist s'arrête.
 *  - autoplay : les navigateurs refusent de jouer avant un geste. Le refus est mémorisé, unlock() (premier appui de touche
 *    ou clic, voir App.tsx) relance.
 *  - volume = baseVolume (game.json > audio.musicVolume) x volume de la piste x gain du canal « music » (options du joueur).
 *    À 0 : rien ne joue, et remonter le volume (refreshGain) relance.
 *  - samples: false (environnement local, voir src/environment.ts) : rien ne joue, comme pour les sons de fichiers.
 */
import type { Id, MusicData, MusicTrackDef } from "../engine/types";

export interface MusicOptions {
	enabled: boolean;
	/** false : aucune musique (environnement « local »). */
	samples?: boolean;
	/** 0 à 1 : réglage de base (game.json > audio.musicVolume). */
	baseVolume: number;
	/** Gain du canal « music » (0 à 1), lu à chaque piste. */
	gain: () => number;
	/** Fabrique de l'élément audio (les tests en donnent un faux). */
	createAudio?: (url: string) => HTMLAudioElement;
	/** Durée du fondu de sortie, en ms (0 : coupe net). */
	fadeMs?: number;
	random?: () => number;
}

const isLink = (s: string): boolean => /^https?:\/\//i.test(s);

/** Un lien https:// tel quel ; sinon un nom de fichier de public/music. */
export const trackUrl = (def: MusicTrackDef): string => (isLink(def.url) ? def.url : `${import.meta.env.BASE_URL}music/${def.url}`);

export class MusicPlayer {
	private playlist: Id | null = null;
	private current: HTMLAudioElement | null = null;
	private currentTrack: MusicTrackDef | null = null;
	/** Prochaine piste de chaque playlist (l'index dans son ordre). */
	private readonly cursor = new Map<Id, number>();
	private readonly orders = new Map<Id, Id[]>();
	private failures = 0;
	private blocked = false;
	private readonly warned = new Set<string>();

	constructor(
		private readonly library: MusicData | undefined,
		private readonly options: MusicOptions,
		/** Appelé pour signaler un problème (piste illisible…) : App l'écrit dans le journal. */
		private readonly onWarn: (message: string) => void = () => undefined,
	) {}

	/** Change de playlist (null : silence). Sans effet si c'est déjà la bonne. */
	set(id: Id | null): void {
		if (id === this.playlist) return;
		this.playlist = id;
		this.failures = 0;
		this.release();
		this.playNext();
	}

	/** Arrête tout (démontage de l'écran). */
	stop(): void {
		this.playlist = null;
		this.release();
	}

	/** Premier geste de l'utilisateur : relance ce que le navigateur avait refusé de jouer. */
	unlock(): void {
		if (!this.blocked) return;
		this.blocked = false;
		if (this.current) this.start(this.current);
		else this.playNext();
	}

	/** Une option de volume a changé : la piste en cours suit (pause à 0, reprise au-dessus). */
	refreshGain(): void {
		const audio = this.current;
		if (!audio) {
			if (this.playlist) this.playNext(); // le volume était à 0 : rien n'avait démarré
			return;
		}
		if (this.options.gain() <= 0) {
			audio.pause();
			return;
		}
		audio.volume = this.volumeFor(this.currentTrack);
		if (audio.paused && !this.blocked) this.start(audio);
	}

	/* ---------- interne ---------- */

	private allowed(): boolean {
		return this.options.enabled && this.options.samples !== false && this.options.gain() > 0;
	}

	private volumeFor(def: MusicTrackDef | null): number {
		return Math.min(1, Math.max(0, this.options.baseVolume * (def?.volume ?? 1) * this.options.gain()));
	}

	private warn(message: string): void {
		if (this.warned.has(message)) return;
		this.warned.add(message);
		this.onWarn(message);
	}

	/** L'ordre de lecture : celui du fichier, ou mélangé (refait à chaque tour). */
	private orderOf(id: Id, tracks: Id[], shuffle: boolean, fresh: boolean): Id[] {
		let order = this.orders.get(id);
		if (!order || fresh) {
			order = [...tracks];
			if (shuffle) {
				const random = this.options.random ?? Math.random;
				for (let i = order.length - 1; i > 0; i--) {
					const j = Math.floor(random() * (i + 1));
					[order[i], order[j]] = [order[j], order[i]];
				}
			}
			this.orders.set(id, order);
		}
		return order;
	}

	/** Fond puis coupe la piste en cours. Ses évènements ne comptent plus (current ne la désigne plus). */
	private release(): void {
		const old = this.current;
		this.current = null;
		this.currentTrack = null;
		if (!old) return;
		const ms = this.options.fadeMs ?? 600;
		if (ms <= 0 || old.paused) {
			old.pause();
			return;
		}
		const steps = 12;
		const from = old.volume;
		let n = 0;
		const timer = setInterval(() => {
			n++;
			old.volume = Math.max(0, from * (1 - n / steps));
			if (n >= steps) {
				clearInterval(timer);
				old.pause();
			}
		}, ms / steps);
	}

	private playNext(): void {
		const id = this.playlist;
		const list = id ? this.library?.playlists?.[id] : undefined;
		if (!id || !list || list.tracks.length === 0 || !this.allowed()) return;

		const at = this.cursor.get(id) ?? 0;
		const order = this.orderOf(id, list.tracks, list.shuffle === true, at === 0);
		const trackId = order[at % order.length];
		this.cursor.set(id, (at + 1) % order.length);

		const def = this.library?.tracks?.[trackId];
		if (!def) {
			this.failures++;
			if (this.failures < order.length) this.playNext();
			return;
		}
		const url = trackUrl(def);
		const audio = (this.options.createAudio ?? ((u: string) => new Audio(u)))(url);
		audio.loop = order.length === 1; // une seule piste : en boucle
		audio.volume = this.volumeFor(def);
		audio.addEventListener("ended", () => {
			if (this.current !== audio) return;
			this.failures = 0;
			this.playNext();
		});
		audio.addEventListener("error", () => {
			if (this.current !== audio) return;
			this.warn(`Musique indisponible : ${url}`);
			this.failures++;
			this.release();
			if (this.failures < order.length) this.playNext();
		});
		this.current = audio;
		this.currentTrack = def;
		this.start(audio);
	}

	private start(audio: HTMLAudioElement): void {
		try {
			const result = audio.play();
			if (result && typeof result.catch === "function") {
				result.catch((e: unknown) => {
					// Le navigateur attend un geste de l'utilisateur : unlock() relancera. Les autres refus passent par l'évènement « error ».
					if (this.current === audio && (e as { name?: string } | null)?.name === "NotAllowedError") this.blocked = true;
				});
			}
		} catch {
			/* lecture impossible : ignorée */
		}
	}
}
