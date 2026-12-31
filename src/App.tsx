/*
 * APP — le seul composant qui "câble" tout : moteur <-> voix <-> sons <-> clavier <-> dialogues.
 * Aucune règle de jeu ici (elles sont dans engine/). Si vous cherchez où se passe quelque chose :
 *   - une règle de jeu            -> src/engine/systems/
 *   - un ordre du joueur          -> src/engine/commands/orders.ts
 *   - le contenu (unités, etc.)   -> src/data/json/
 *   - une touche                  -> src/input/useKeyboard.ts
 *   - un texte de l'écran         -> src/locales/<langue>/app.json (et panels.json, dialogs.json)
 */
import { isAdventureItem } from "./engine/expeditionMenu";
import { AdventureDialog } from "./ui/AdventureDialog";
import { useEffect, useState } from "react";
import { speak, speakOnce } from "./a11y/announcer";
import { installUnloadGuard } from "./save/unloadGuard";
import { AudioManager } from "./audio/AudioManager";
import { MusicPlayer } from "./audio/MusicPlayer";
import { computeLoops, panFor } from "./audio/soundscape";
import { GAME_DATA } from "./data";
import { samplesEnabled } from "./environment";
import { Game } from "./engine/game";
import type { FlowRow } from "./engine/flows";
import type { HelpDoc } from "./engine/help";
import { actionMenu, gameMenu, type Menu, type MenuItem } from "./engine/menus";
import { isPanelItem } from "./engine/optionsMenu";
import { useGame, useGameLoop } from "./hooks/useGame";
import { useT } from "./i18n/react";
import { installConsoleCheats } from "./input/consoleCheats";
import { useKeyboard } from "./input/useKeyboard";
import { Announcer } from "./ui/Announcer";
import { FlowsDialog, HelpDialog, JournalDialog, ListDialog, TextDialog } from "./ui/Dialogs";
import { Modal } from "./ui/Modal";
import { OptionsDialog } from "./ui/OptionsDialog";
import { MapView, RecentLog, StatusBar } from "./ui/Panels";

/** Ce qui est ouvert PAR-DESSUS le jeu (un seul à la fois). Le dialogue bloquant du moteur passe avant. */
type Overlay =
	| { kind: "menus"; stack: Menu[] }
	| { kind: "flows"; rows: FlowRow[] }
	| { kind: "journal" }
	| { kind: "help"; doc: HelpDoc }
	| { kind: "options"; back: Menu[] } /* le panneau des options ; `back` : les menus d'où l'on vient (Échap y revient) */
	| { kind: "adventure"; target: string; back: Menu[] }
	| { kind: "text"; spec: NonNullable<MenuItem["askText"]> };

export default function App() {
	const t = useT(); // les textes de l'écran suivent la langue en cours
	// useState(() => ...) : créé une seule fois (équivalent d'un service singleton)
	const [game] = useState(() => new Game(GAME_DATA));
	const [audio] = useState(
		() =>
			new AudioManager(GAME_DATA.game.audio, (msg) => game.logOnly(msg), {
				samples: samplesEnabled(GAME_DATA.game.audio.sampleEnvironments),
				gain: (channel) => game.options.gain(channel), // le volume de chaque canal vient des options du joueur
			}),
	);
	const [music] = useState(
		() =>
			new MusicPlayer(
				GAME_DATA.music,
				{
					enabled: GAME_DATA.game.audio.enabled,
					samples: samplesEnabled(GAME_DATA.game.audio.sampleEnvironments),
					baseVolume: GAME_DATA.game.audio.musicVolume ?? 0.4,
					gain: () => game.options.gain("music"), // le volume de la musique vient des options du joueur
				},
				(msg) => game.logOnly(msg),
			),
	);
	const view = useGame(game);
	const [overlay, setOverlay] = useState<Overlay | null>(null);
	/** Panneau d'information ouvert par-dessus un dialogue du moteur (journal du combat, ennemis, troupes). */
	const [promptInfo, setPromptInfo] = useState<{ title: string; lines: string[] } | null>(null);

	useGameLoop(game);

	/* ---- Évènements du moteur -> voix (NVDA) et sons ---- */
	useEffect(
		() =>
			game.onEvent((e) => {
				if (e.type === "speak") speak(e.text);
				else if (e.type === "note") {
					if (!e.quiet && GAME_DATA.game.speak[e.cue]) speak(e.text);
					audio.cue(e.cue);
				} else if (e.type === "cue") audio.cue(e.cue);
				else if (e.type === "music") music.set(e.playlist);
				else void audio.play(e.name, e.x === undefined ? 0 : panFor(e.x, game.getView().width));
			}),
		[game, audio, music],
	);

	/* ---- Musique de fond : le moteur dit quelle playlist (Game.music) ; la première est choisie avant que l'on écoute ses évènements ---- */
	useEffect(() => {
		music.set(game.music);
		return () => music.stop();
	}, [game, music]);

	/* ---- Les navigateurs exigent un geste de l'utilisateur avant de jouer du son ---- */
	useEffect(() => {
		const unlock = () => {
			audio.unlock();
			music.unlock();
		};
		window.addEventListener("keydown", unlock);
		window.addEventListener("pointerdown", unlock);
		return () => {
			window.removeEventListener("keydown", unlock);
			window.removeEventListener("pointerdown", unlock);
		};
	}, [audio, music]);

	/* ---- Un volume change dans les options : les boucles et la musique en cours le suivent tout de suite ---- */
	useEffect(
		() =>
			game.options.subscribe(() => {
				audio.refreshGains();
				music.refreshGain();
			}),
		[game, audio, music],
	);

	useEffect(() => document.getElementById("game")?.focus(), []);

	/* ---- Le navigateur demande confirmation avant de quitter une partie non sauvegardée ---- */
	useEffect(() => installUnloadGuard(() => game.unsavedChanges), [game]);

	/* ---- Codes de triche dans la console du navigateur (game.json > cheats) ---- */
	useEffect(() => (GAME_DATA.game.cheats ? installConsoleCheats(game) : undefined), [game]);

	/* ---- Le temps s'arrête tant qu'un menu / dialogue de l'interface est ouvert ---- */
	useEffect(() => game.setUiPaused(overlay !== null), [game, overlay]);

	/* ---- Sons en boucle (pas, récolte, construction, ambiance du terrain) : voir audio/soundscape.ts ---- */
	const loops = computeLoops(view, GAME_DATA.game.audio.hearOnlySelected, GAME_DATA.game.audio.hearRange);
	const loopsKey = JSON.stringify(loops);
	useEffect(() => audio.syncLoops(loops), [audio, loopsKey]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => () => audio.stopAll(), [audio]);

	/* ---- Ouverture / fermeture des dialogues ---- */
	const close = () => setOverlay(null);
	const openMenu = (m: Menu) => {
		// Un menu vide ne s'ouvre pas : on dit pourquoi (ex. "Aucune unité sélectionnée")
		if (m.items.length === 0 && !m.tabs?.length && !m.information?.length) game.say(m.text ?? t("app:noOptions"));
		else setOverlay({ kind: "menus", stack: [m] });
	};
	const onF2 = () => (overlay ? overlay.kind === "menus" && close() : openMenu(actionMenu(game)));
	const onF1 = () => (overlay ? overlay.kind === "help" && close() : setOverlay({ kind: "help", doc: game.help() }));

	/* ---- Panneaux d'information d'un dialogue du moteur (J, E, A pendant un combat) ---- */
	const openPromptInfo = (key: string) => setPromptInfo(game.promptInfo(key));
	useEffect(() => {
		if (!view.prompt) setPromptInfo(null); // le dialogue s'est fermé : son panneau aussi
	}, [view.prompt]);

	/* Un dialogue du moteur (évènement, écran de départ…) est lu UNE fois par la région vocale, jamais par NVDA lui-même
     (pas de titre de page, pas de « dialogue »). Le combat (panneaux J, E, A) s'annonce lui-même : voir engine/systems/battle.ts. */
	// Titre + texte (« Scénario terminé ! … »), sauf pour l'écran de départ dont le titre est le nom du jeu.
	const promptSpeech =
		view.prompt && view.prompt.infos.length === 0 ? (view.prompt.title === "SteamRTS" ? view.prompt.text : `${view.prompt.title}. ${view.prompt.text}`) : null;
	useEffect(() => {
		if (promptSpeech) speakOnce(promptSpeech, 15000);
	}, [promptSpeech]);

	/**
	 * Échap : ferme ce qui est fermable ; n'ouvre le menu du jeu que s'il n'y a RIEN de fermable.
	 *   1. un panneau d'information (journal du combat…)  -> on revient au dialogue
	 *   2. un dialogue du moteur (évènement, combat…)      -> rien : il faut répondre
	 *   3. un menu / l'aide / le journal / le tableau…     -> on le ferme (un menu revient d'un niveau)
	 *   4. mode curseur                                     -> on le quitte
	 *   5. sinon                                            -> menu du jeu
	 */
	const onEscape = () => {
		if (promptInfo) return setPromptInfo(null);
		if (view.prompt) return;
		if (overlay) return overlay.kind === "menus" ? backInMenu() : overlay.kind === "options" || overlay.kind === "adventure" ? leaveOptions(overlay.back) : close();
		if (game.cursorActive) return game.toggleCursor();
		openMenu(gameMenu(game));
	};

	useKeyboard({
		game,
		promptOpen: view.prompt !== null,
		overlayOpen: overlay !== null,
		promptKeys: view.prompt?.infos.map((i) => i.key) ?? [],
		onPromptKey: openPromptInfo,
		onEscape,
		onF1,
		onF2,
		openMenu,
		showFlows: () => setOverlay({ kind: "flows", rows: game.flows() }),
		showJournal: () => setOverlay({ kind: "journal" }),
	});

	/* ---- Choix dans un menu ---- */
	const menuStack = overlay?.kind === "menus" ? overlay.stack : [];
	const menu = menuStack[menuStack.length - 1];
	const selectInMenu = (i: number) => {
		const item = menu.items[i];
		if (!item || item.disabled?.()) return;
		audio.cue("ok");
		if (isPanelItem(item)) return setOverlay({ kind: "options", back: menuStack }); // un panneau de l'interface, pas un sous-menu
		if (isAdventureItem(item)) return setOverlay({ kind: "adventure", target: item.adventure, back: menuStack });
		if (item.askText) return setOverlay({ kind: "text", spec: item.askText });
		if (item.submenu) {
			const sub = item.submenu();
			if (sub.items.length === 0 && !sub.tabs?.length && !sub.information?.length) {
				close();
				return game.say(sub.text ?? t("app:noOptions"));
			}
			return setOverlay({ kind: "menus", stack: [...menuStack, sub] });
		}
		close();
		item.run?.();
	};
	/** Quitter le panneau des options : retour aux menus d'où l'on vient, ou au jeu s'il n'y en a pas. */
	const leaveOptions = (back: Menu[]) => (back.length ? setOverlay({ kind: "menus", stack: back }) : close());
	const backInMenu = () => (menuStack.length > 1 ? setOverlay({ kind: "menus", stack: menuStack.slice(0, -1) }) : close());

	return (
		<>
			<Announcer />
			<div id="game" tabIndex={0} role="application">
				<div aria-hidden="true">
					<h1>SteamRTS</h1>
					<StatusBar view={view} />
					<MapView view={view} />
					<RecentLog log={view.log} />
					<p className="help">{t("app:helpLine")}</p>
				</div>
			</div>

			{view.prompt && promptInfo ? (
				<ListDialog title={promptInfo.title} text={t("app:backToDialog")} lines={promptInfo.lines} onClose={() => setPromptInfo(null)} />
			) : view.prompt ? (
				<Modal
					key={view.prompt.infos.length ? "combat" : view.prompt.title + view.prompt.text}
					quiet
					focusKey={view.prompt.title + view.prompt.text}
					title={view.prompt.title}
					text={view.prompt.text}
					// Les réponses d'abord, puis les panneaux d'information (journal du combat (J), ennemis (E), troupes (A))
					items={[...view.prompt.options.map((label) => ({ label })), ...view.prompt.infos.map((i) => ({ label: i.label, shortcut: i.key }))]}
					onSelect={(i) => {
						const n = view.prompt!.options.length;
						if (i < n) game.answerPrompt(i);
						else openPromptInfo(view.prompt!.infos[i - n].key);
					}}
				/>
			) : overlay?.kind === "flows" ? (
				<FlowsDialog rows={overlay.rows} onClose={close} />
			) : overlay?.kind === "journal" ? (
				<JournalDialog log={view.log} onClose={close} />
			) : overlay?.kind === "help" ? (
				<HelpDialog doc={overlay.doc} onClose={close} />
			) : overlay?.kind === "options" ? (
				<OptionsDialog game={game} onClose={() => leaveOptions(overlay.back)} />
			) : overlay?.kind === "adventure" ? (
				<AdventureDialog game={game} target={overlay.target} onClose={() => leaveOptions(overlay.back)} onSent={close} />
			) : overlay?.kind === "text" ? (
				<TextDialog
					spec={overlay.spec}
					onCancel={close}
					onSubmit={(text) => {
						close();
						overlay.spec.onSubmit(text);
					}}
				/>
			) : menu ? (
				<Modal
					menu
					key={menuStack.length + menu.title}
					title={menu.title}
					text={menu.text}
					items={menu.items.map((it) => ({
						label: it.label,
						description: it.description?.(),
						disabled: it.disabled?.(),
						shortcut: it.shortcut,
						opens: !!it.submenu,
					}))}
					onSelect={(i) => selectInMenu(i)}
					onBack={menuStack.length > 1 ? backInMenu : undefined}
				>
					{menu.information?.length ? (
						<ul className="menu-list">
							{menu.information.map((line, i) => (
								<li key={i} data-nav data-info-item tabIndex={0}>
									{line}
								</li>
							))}
						</ul>
					) : null}
				</Modal>
			) : null}
		</>
	);
}
