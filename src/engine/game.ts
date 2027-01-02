/*
 * GAME — la FAÇADE du moteur. Volontairement mince : elle ne contient presque pas de règles de jeu.
 *
 *   Game  = possède l'état, fait avancer le temps (tick), diffuse les changements.
 *   systems/*   = les règles, un fichier par sujet (déplacement, récolte, construction, évènements…).
 *   commands/*  = les ordres du joueur (orders.ts) et les lectures (info.ts).
 *
 * Analogie Angular : Game ressemble à un service racine qui expose un Observable (`subscribe`/`getView`)
 * et délègue le travail à d'autres services. Le hook React `useGame` joue le rôle du pipe `async`.
 *
 * Où ajouter quoi ?
 *   - une nouvelle règle de jeu  -> un nouveau fichier dans engine/systems/, appelé depuis tick()
 *   - un nouvel ordre du joueur  -> commands/orders.ts + une méthode de délégation ci-dessous
 *   - du contenu (unité, scénario…) -> un fichier JSON dans src/data, sans toucher au code
 *   - une option du joueur (langue, volume…) -> options/options.ts ; `game.options` les lit et les mémorise
 */
import { updateExpeditions } from "./systems/expeditions";
import { updateOrders } from "./systems/orders";
import { updateTrade } from "./systems/trade";
import { clearEventOrigin } from "./systems/defense";
import * as groupOrders from "./commands/groupOrders";
import * as cursor from "./commands/cursor";
import * as info from "./commands/info";
import * as reading from "./commands/reading";
import * as orders from "./commands/orders";
import type { GameContext } from "./context";
import { describeObjective } from "./describe";
import { computeFlows, type FlowRow } from "./flows";
import { helpFor, type HelpDoc } from "./help";
import { createInitialState, listPlaces } from "./state";
import { checkEvents, dispatchSignal } from "./systems/events";
import { IMMEDIATE_SIGNALS, type LazyParams } from "./systems/signals";
import { updateIncomes } from "./systems/incomes";
import { Planner } from "./systems/planning";
import { recruitUnit, updateRecruits } from "./systems/recruit";
import { countSignal } from "./systems/objectives";
import { lineageOf } from "./systems/kinds";
import { checkObjective } from "./systems/scenario";
import { updateUnit } from "./systems/units";
import { buildView } from "./view";
import { LocalStorageStore, type KeyValueStore } from "../save/storage";
import { SaveManager, type SaveInfo } from "../save/SaveManager";
import { exportState, importState } from "../save/serialize";
import { OptionsStore } from "../options/options";
import type { GameData, GameEvent, GameState, GameView, Id, Prompt, World } from "./types";
import { getLanguage, languageName, setLanguage, t } from "../i18n";
import { relocalizeNames } from "./systems/localizeState";

export interface GameDeps {
	/** Aléatoire (fixé par les tests). */
	rng?: () => number;
	/** Support des sauvegardes et des options (MemoryStore dans les tests). */
	store?: KeyValueStore;
}

/** Le motif d'une erreur, lisible (le message d'une Error, sinon le texte de ce qui a été levé). */
const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export class Game implements GameContext {
	readonly data: GameData;
	/** Tout ce qui est sauvegardé. Remplacé en bloc lors d'un chargement. */
	state: GameState;
	private readonly store: KeyValueStore;
	readonly saves: SaveManager;
	/** Les options du joueur (langue, volumes) : mémorisées à part des sauvegardes, donc jamais touchées par un chargement. */
	readonly options: OptionsStore;
	/** Pause manuelle (Espace). */
	paused = false;
	/** Ordres donnés pendant la pause : notés, relisibles (P), annulables (Z). Jamais sauvegardé. */
	readonly planner = new Planner(this);

	private uiPaused = false; // un menu est ouvert
	private prompt: Prompt | null = null; // dialogue bloquant en cours (jamais sauvegardé)
	/** Dialogues en attente : un dialogue ouvert pendant qu'un autre l'est, ou réveillé pendant qu'un menu est ouvert. Jamais sauvegardé. */
	private queue: Prompt[] = [];
	/** Vrai pendant l'émission d'un signal reçu quand un menu de l'interface est ouvert : les dialogues qu'il réveille attendent la fermeture. */
	private deferring = false;
	private autosaveClock = 0;
	/** Musique d'un évènement (dialogue, indice) : remplace celle de la carte. Jamais sauvegardé. */
	private musicScene: Id | null = null;
	/** Musique d'un combat en cours : prioritaire sur tout. Jamais sauvegardé. */
	private musicBattle: Id | null = null;
	/** Dernière playlist annoncée à l'interface (pour n'émettre que les changements). */
	private musicNow: Id | null = null;
	/** La carte pour laquelle musicScene a été choisie : en changer remet la musique de la carte. */
	private musicWorldId: Id | null = null;
	/** Vrai si la partie a avancé (ou reçu un ordre) depuis la dernière sauvegarde : voir unsavedChanges. */
	private dirty = false;
	private view!: GameView;
	private readonly random: () => number;
	private readonly listeners = new Set<() => void>();
	private readonly eventListeners = new Set<(e: GameEvent) => void>();

	constructor(data: GameData, deps: GameDeps = {}) {
		this.data = data;
		this.random = deps.rng ?? Math.random;
		this.store = deps.store ?? new LocalStorageStore();
		this.saves = new SaveManager(this.store, data.game.autosave.slots);
		this.options = new OptionsStore(this.store);
		this.state = createInitialState(data, this.random);
		this.ask({
			title: "SteamRTS",
			text: data.help.intro, // modifiable dans src/data/json/help.json
			options: [{ label: t("game:start"), run: () => this.say(t("game:started", { name: this.world.def.name, objective: describeObjective(this) })) }],
		});
	}

	/* ---------- Abonnements (pour l'interface) ---------- */

	/** Appelle `fn` à chaque changement de vue (c'est ce que React écoute). */
	subscribe = (fn: () => void): (() => void) => {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	};
	getView = (): GameView => this.view;
	/** Reçoit les évènements voix / son. */
	onEvent = (fn: (e: GameEvent) => void): (() => void) => {
		this.eventListeners.add(fn);
		return () => {
			this.eventListeners.delete(fn);
		};
	};

	/* ---------- GameContext (ce que voient les systèmes) ---------- */

	get world(): World {
		return this.state.worlds[this.state.currentId];
	}
	rng(): number {
		return this.random();
	}
	emit(e: GameEvent): void {
		if (e.type === "speak" && e.log !== false) this.pushLog(e.text);
		if (e.type === "note" && !e.quiet) this.pushLog(e.text);
		this.eventListeners.forEach((l) => l(e));
	}
	say(text: string): void {
		this.emit({ type: "speak", text });
		this.refresh();
	}
	fail(text: string): void {
		this.emit({ type: "cue", cue: "error" });
		this.say(text);
	}
	ask(prompt: Prompt): void {
		if (this.prompt || this.deferring)
			this.queue.push(prompt); // un dialogue à la fois : les autres attendent leur tour
		else this.prompt = prompt;
		this.refresh();
	}

	/** Ouvre le prochain dialogue en attente, s'il n'y en a pas d'ouvert et qu'aucun menu de l'interface ne l'est. */
	private showNext(): void {
		if (this.prompt || this.uiPaused) return;
		this.prompt = this.queue.shift() ?? null;
	}

	/**
	 * Un fait de jeu vient d'avoir lieu : réveille les évènements qui l'attendent (systems/signals.ts).
	 * Pendant la pause, seuls les signaux de navigation passent (ce ne sont pas des ordres annulables avec Z).
	 * Quand un menu est ouvert (signaux de l'interface), un DIALOGUE réveillé attend la fermeture du menu ; un indice est dit tout de suite.
	 */
	signal(name: string, params: LazyParams = {}): void {
		if (this.paused && !IMMEDIATE_SIGNALS.has(name)) return;
		countSignal(this.world, name, params, (kind) => lineageOf(this.data, kind)); // les objectifs comptés (recruter, vaincre, atteindre…) avancent
		this.deferring = this.uiPaused;
		try {
			dispatchSignal(this, name, params);
		} finally {
			this.deferring = false;
		}
	}

	/** La playlist qui doit jouer maintenant : combat, sinon évènement, sinon carte, sinon celle par défaut (null : silence). */
	get music(): Id | null {
		const lib = this.data.music;
		const pick = (id: Id | null | undefined) => (id && lib?.playlists?.[id] ? id : null);
		return pick(this.musicBattle) ?? pick(this.musicScene) ?? pick(this.world.def.music) ?? pick(lib?.default) ?? null;
	}

	setMusic(layer: "scene" | "battle", playlist: Id | null): void {
		if (layer === "battle") this.musicBattle = playlist || null;
		else this.musicScene = playlist || null;
		this.syncMusic();
	}

	/** Prévient l'interface si la playlist à jouer a changé. */
	private syncMusic(): void {
		if (this.musicWorldId !== this.state.currentId) {
			this.musicWorldId = this.state.currentId; // une autre carte : la musique d'évènement de l'ancienne ne la suit pas
			this.musicScene = null;
		}
		const now = this.music;
		if (now === this.musicNow) return;
		this.musicNow = now;
		this.emit({ type: "music", playlist: now });
	}

	/** Ajoute une ligne au journal sans la faire lire (ex. diagnostic audio). */
	logOnly(text: string): void {
		this.pushLog(text);
		this.refresh();
	}

	private pushLog(text: string): void {
		this.state.log.push(text);
		const max = this.data.game.logMax;
		if (this.state.log.length > max) this.state.log.splice(0, this.state.log.length - max);
	}

	/* ---------- Temps ---------- */

	/** Un menu (UI) est ouvert : le temps s'arrête si game.json > pauseWhileMenuOpen. */
	setUiPaused(v: boolean): void {
		if (this.uiPaused === v) return;
		this.uiPaused = v;
		if (!v) this.showNext(); // le menu est fermé : un dialogue qui l'attendait s'ouvre
		this.refresh();
	}

	private isFrozen(): boolean {
		return this.paused || this.prompt !== null || (this.uiPaused && this.data.game.pauseWhileMenuOpen);
	}

	/** Fait avancer le jeu de `dt` secondes. Appelé ~5 fois par seconde par la boucle de l'interface. */
	tick(dt: number): void {
		if (this.isFrozen()) return;
		this.dirty = true; // le temps avance : il y a de la progression à perdre
		clearEventOrigin(this); // la case d'où venait le dernier évènement n'est plus d'actualité (systems/defense.ts)
		const w = this.world;
		w.time += dt;
		this.state.playTime += dt;
		for (const u of [...w.units]) updateUnit(this, u, dt); // 1. les unités
		updateRecruits(this, dt); //                               1b. le recrutement au campement (file d'attente)
		updateExpeditions(this, dt);
		updateOrders(this, dt); //                                 1d. les commandes de la métropole : chrono, délais, crise (systems/orders.ts)
		updateTrade(this, dt); //                                  1c. les convois de commerce (sur toutes les cartes, voir systems/trade.ts)
		updateIncomes(this, dt); //                                2. les revenus réguliers
		if (!checkEvents(this)) checkObjective(this); //           3. évènements, sinon objectif
		this.autosaveIfDue(dt); //                                 4. sauvegarde automatique
		this.refresh();
	}

	/** La partie a-t-elle des modifications non sauvegardées (temps écoulé, ordres) depuis la dernière sauvegarde ou le dernier chargement ? */
	get unsavedChanges(): boolean {
		return this.dirty;
	}

	/** Un dialogue bloquant du moteur est-il ouvert ? */
	get promptOpen(): boolean {
		return this.prompt !== null;
	}

	/** Contenu d'un panneau d'information du dialogue ouvert (journal du combat, liste des ennemis…). */
	promptInfo(key: string): { title: string; lines: string[] } | null {
		const info = this.prompt?.infos?.find((i) => i.key === key);
		return info ? { title: info.title, lines: info.lines() } : null;
	}

	/** Répond au dialogue ouvert (index de l'option choisie). */
	answerPrompt(index: number): void {
		const p = this.prompt;
		if (!p) return;
		this.prompt = null;
		this.emit({ type: "cue", cue: "ok" });
		p.options[index]?.run();
		this.showNext(); // le suivant, s'il y en a un et si la réponse n'en a pas ouvert un elle-même
		this.refresh();
	}

	/* ---------- Ordres du joueur (délégués à commands/) ---------- */

	select = (delta: 1 | -1) => (groupOrders.select(this, delta), this.refresh());
	deselect = () => (groupOrders.deselect(this), this.refresh());
	moveDir = (n: number) => (this.cursorActive ? this.cursorStep(n) : this.order(() => groupOrders.moveDir(this, n)));
	goTo = (placeId: Id) => this.order(() => groupOrders.goTo(this, placeId));
	harvest = (resourceId: Id) => this.order(() => orders.harvest(this, resourceId));
	stop = () => this.order(() => groupOrders.stop(this));
	build = (key: Id) => this.order(() => orders.build(this, key));
	equip = (toolId: Id) => this.order(() => orders.equip(this, toolId));
	/** Recrute une unité au campement. En pause : l'ordre est noté (P) et annulable (Z), comme les autres. */
	recruit = (kind: Id) => this.order(() => recruitUnit(this, kind));
	info = (kind: info.InfoKind) => (kind === "cell" && this.cursorActive ? (cursor.readCursor(this), this.refresh()) : info.info(this, kind));
	/** Le mode curseur est-il actif ? */
	get cursorActive(): boolean {
		return cursor.cursorCell(this) !== null;
	}
	/** Alt + P : active ou quitte le mode curseur sans modifier l'état de la partie. */
	toggleCursor = () => (cursor.toggleCursor(this), this.refresh());
	private cursorStep(n: number): void {
		cursor.moveCursor(this, n);
		this.refresh();
	}
	/** Alt + flèche bas (1) / haut (-1) : lit le lieu suivant / précédent (lecture seule). */
	browsePlaces = (delta: 1 | -1) => reading.browsePlaces(this, delta);
	/** X : lit en une phrase ce que porte l'unité sélectionnée et son équipement. */
	quickInventory = () => reading.quickInventory(this);
	/** Un ordre de groupe qui passe par le carnet de la pause (ex. rejoindre un groupe). */
	runOrder = (fn: () => void): void => this.order(fn);
	/** Un changement immédiat qui n'est pas un ordre (transfert d'unité, nom de groupe) : même en pause, sans carnet. */
	runInstant = (fn: () => void): void => {
		fn();
		this.dirty = true;
		this.refresh();
	};
	/** Un ordre du joueur : en pause, il est noté dans le carnet (annulable avec Z) ; sinon il s'exécute simplement. */
	private order(fn: () => void): void {
		this.planner.run(fn);
		this.dirty = true; // un ordre donné, même en pause
		this.refresh();
	}

	/** Espace : pause ou reprise. La pause est « active » : on peut y donner des ordres (voir systems/planning.ts). */
	togglePause(): void {
		this.paused = !this.paused;
		if (this.paused) {
			this.planner.begin();
			this.say(t("game:paused"));
		} else this.say(this.planner.end());
	}

	/** Z : annule le dernier ordre donné pendant la pause. */
	undoOrder(): void {
		this.planner.undo();
		this.refresh();
	}

	/**
	 * Échap > Options > Langue… : change la langue du jeu. Les textes se relisent tout seuls ; on refait les noms déjà écrits dans l'état
	 * (unités, gisements), la page change de langue (voix de NVDA), et le choix est mémorisé dans les options pour la prochaine fois
	 * (un stockage plein ou refusé ne l'empêche pas : la langue change quand même, sans être mémorisée).
	 */
	changeLanguage(lng: string): void {
		if (lng === getLanguage()) return this.say(t("game:languageSame", { language: languageName(lng) }));
		setLanguage(lng);
		this.options.setLanguage(lng);
		relocalizeNames(this.state, this.data);
		this.say(t("game:languageChanged", { language: languageName(lng) }));
	}

	/* ---------- Lectures pour l'interface ---------- */

	flows(): FlowRow[] {
		return computeFlows(this);
	}
	help(): HelpDoc {
		return helpFor(this);
	}
	places() {
		return listPlaces(this.world);
	}

	/* ---------- Sauvegardes ---------- */

	private saveInfo(): SaveInfo {
		return { scenarioName: this.world.def.name, playTime: this.state.playTime };
	}

	/** Sauvegarde manuelle nommée (demande confirmation avant d'écraser). */
	saveAs(name: string): void {
		const clean = SaveManager.cleanName(name);
		if (!clean) return this.fail(t("game:invalidName"));
		const write = () => {
			try {
				const meta = this.saves.saveManual(clean, exportState(this.state), this.saveInfo());
				this.dirty = false;
				this.emit({ type: "cue", cue: "save" });
				this.say(t("game:saved", { name: meta.name }));
			} catch (e) {
				this.fail(t("game:saveFailed", { reason: reasonOf(e) }));
			}
		};
		if (!this.saves.exists(clean)) return write();
		this.ask({
			title: t("game:overwriteTitle"),
			text: t("game:overwriteText", { name: clean }),
			options: [
				{ label: t("game:replace"), run: write },
				{ label: t("game:cancel"), run: () => undefined },
			],
		});
	}

	/** Demande confirmation puis charge. */
	confirmLoad(id: string): void {
		const meta = this.saves.list().find((m) => m.id === id);
		if (!meta) return this.fail(t("game:saveNotFound"));
		this.ask({
			title: t("game:loadTitle"),
			text: t("game:loadText", { name: meta.name, scenario: meta.scenarioName }),
			options: [
				{ label: t("game:load"), run: () => this.load(id) },
				{ label: t("game:cancel"), run: () => undefined },
			],
		});
	}

	load(id: string): void {
		try {
			const raw = this.saves.read(id);
			if (!raw) throw new Error(t("game:missingSave"));
			this.state = importState(raw, this.data);
			this.dirty = false;
			this.paused = false;
			this.queue = [];
			this.musicScene = null;
			this.musicBattle = null;
			this.autosaveClock = 0;
			this.emit({ type: "cue", cue: "ok" });
			this.say(t("game:loaded", { name: this.world.def.name, objective: describeObjective(this) }));
		} catch (e) {
			this.fail(t("game:loadFailed", { reason: reasonOf(e) }));
		}
	}

	/** Toutes les `autosave.everySeconds` secondes de jeu : autosave01 -> 02 -> 03 -> 01… (jamais pendant un dialogue). */
	private autosaveIfDue(dt: number): void {
		this.autosaveClock += dt;
		if (this.autosaveClock < this.data.game.autosave.everySeconds || this.prompt) return;
		this.autosaveClock = 0;
		try {
			const meta = this.saves.autosave(exportState(this.state), this.saveInfo());
			this.dirty = false;
			this.emit({ type: "note", text: t("game:autosaved", { name: meta.name }), cue: "save" });
		} catch (e) {
			this.emit({ type: "note", text: t("game:autosaveFailed", { reason: reasonOf(e) }), cue: "error" });
		}
	}

	/* ---------- Vue ---------- */

	/** Reconstruit la vue et prévient l'interface. */
	private refresh(): void {
		this.view = buildView(
			this,
			this.isFrozen(),
			this.prompt
				? {
						title: this.prompt.title,
						text: this.prompt.text,
						options: this.prompt.options.map((o) => o.label),
						infos: (this.prompt.infos ?? []).map((i) => ({ key: i.key, label: i.label })),
					}
				: null,
		);
		this.syncMusic();
		this.listeners.forEach((l) => l());
	}
}
