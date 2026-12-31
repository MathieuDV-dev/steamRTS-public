/*
 * UNE PARTIE EN LANGUE DE TEST, PUIS EN ANGLAIS.
 *  - Langue de test : chaque texte lu ou affiché doit être entre ⟦ ⟧ (voir i18n/index.ts > PSEUDO). Un texte SANS ces crochets est
 *    un texte oublié dans le code : écrit en dur au lieu de passer par t().
 *  - Anglais : aucun texte ne doit rester en français (lettres accentuées, mots français courants). Une phrase repérée ici est soit
 *    écrite en dur dans le code, soit une clé oubliée dans src/locales/en (le français sert alors de secours).
 *
 * On joue un parcours : écran de départ, lectures (I O L E T), sélection de chaque unité et groupe avec tous ses menus,
 * déplacement, pause, aide, flux, sauvegarde et chargement, puis un combat jusqu'au bout. Pour parcourir un autre coin du
 * jeu, ajouter des appels dans partie() : le reste (la vérification) ne change pas.
 *
 * Ce qui n'est pas du texte lu n'est pas vérifié : chiffres, cases « B3 », lettres seules, noms de triches (réservés au développeur).
 */
import { describe, it } from "vitest";
import { GAME_DATA } from "../../data";
import { createCheats } from "../../engine/cheats";
import { Game } from "../../engine/game";
import { unitsMenu } from "../../engine/groupMenus";
import { inventoryMenu } from "../../engine/inventoryMenu";
import { buildingsMenu, selectedSheetMenu } from "../../engine/kindSheets";
import { actionMenu, buildMenu, equipMenu, gameMenu, goToMenu, loadMenu, recruitMenu, type Menu } from "../../engine/menus";
import { planMenu } from "../../engine/planMenu";
import { keysMenu } from "../../input/keymap";
import { MemoryStore } from "../../save/storage";
import { LANGUAGES, PSEUDO, languageName, setLanguage } from "../index";

/**
 * Un texte lu qui n'a pas été traduit : une fois retirés TOUS les morceaux ⟦ ⟧ (un t() entoure son résultat, noms compris), il reste un mot.
 * Une phrase écrite en dur qui contient un nom d'unité (déjà entouré de ⟦ ⟧) est donc repérée aussi : « ⟦Garreth⟧ gagne 10 d'expérience ».
 */
const stripWrapped = (s: string): string => {
	let prev: string;
	do {
		prev = s;
		s = s.replace(/⟦[^⟦⟧]*⟧/g, "");
	} while (s !== prev);
	return s;
};
const ALLOWED = new Set(["SteamRTS"]); // le nom du jeu
const isForgotten = (s: string): boolean => !ALLOWED.has(s.trim()) && !s.startsWith("Triche") && /[A-Za-zÀ-ÿ]{3}/.test(stripWrapped(s));

/** Du français dans un texte qui devrait être anglais : une lettre accentuée, ou un mot français courant (ni « plus », ni « pour » : ils existent en anglais). */
const FRENCH_LETTERS = /[àâçéèêëîïôûùüÿœ]/i;
const FRENCH_WORDS = /\b(le|la|les|des|du|est|sont|dans|avec|sur|vous|votre|vos|aux|pas|une|qui|nous|mais|déjà|aucun|aucune)\b/i;
/** Le nom d'une langue s'écrit dans SA langue (« Français » dans le menu de langue, même en anglais) : ce n'est pas un oubli. */
const isLanguageName = (s: string): boolean => LANGUAGES.some((l) => languageName(l) === s.trim());
const looksFrench = (s: string): boolean => !ALLOWED.has(s.trim()) && !isLanguageName(s) && !s.startsWith("Triche") && (FRENCH_LETTERS.test(s) || FRENCH_WORDS.test(s));

interface Mode {
	lang: string;
	name: string;
	bad: (s: string) => boolean;
	message: string;
}
const MODES: Mode[] = [
	{ lang: PSEUDO, name: "langue de test", bad: isForgotten, message: "textes sans ⟦ ⟧ : chacun est à passer par t()" },
	{ lang: "en", name: "anglais", bad: looksFrench, message: "textes restés en français : écrits en dur dans le code, ou clé oubliée dans src/locales/en" },
];

function partie(mode: Mode): string[] {
	const problems = new Set<string>();
	const check = (where: string, text: unknown): void => {
		if (typeof text === "string" && mode.bad(text)) problems.add(`${where} : ${text.slice(0, 140)}`);
	};
	const walk = (where: string, menu: Menu, depth = 0): void => {
		check(`${where} (titre)`, menu.title);
		check(`${where} (texte)`, menu.text);
		for (const item of menu.items) {
			check(`${where} > entrée`, item.label);
			if (item.askText) [item.askText.title, item.askText.label, item.askText.initial].forEach((s) => check(`${where} > saisie`, s));
			if (item.submenu && depth < 3) walk(`${where} > ${item.label.slice(0, 30)}`, item.submenu(), depth + 1);
		}
	};

	setLanguage(mode.lang); // AVANT de créer la partie : les noms écrits dans l'état naissent dans cette langue
	const g = new Game(GAME_DATA, { rng: () => 0.5, store: new MemoryStore() });
	const cheats = createCheats(g);
	g.onEvent((e) => {
		if (e.type === "speak" || e.type === "note") check("voix", e.text);
	});
	const seePrompt = (where: string): void => {
		const p = g.getView().prompt;
		if (!p) return;
		check(`${where} (titre)`, p.title);
		check(`${where} (texte)`, p.text);
		p.options.forEach((o) => check(`${where} > réponse`, o));
		p.infos.forEach((i) => check(`${where} > panneau`, i.label));
	};
	const seeView = (where: string): void => {
		const v = g.getView();
		[v.scenarioName, v.stockText, v.supplyText, v.objective, v.selected?.status, ...v.log].forEach((s) => check(`vue ${where}`, s));
	};
	/** Répond aux dialogues ouverts (en lisant chacun), jusqu'à ce qu'il n'y en ait plus. `pick` choisit la réponse (0 par défaut ; -1 = la dernière). */
	const playPrompts = (where: string, pick = 0, max = 80): void => {
		for (let i = 0; i < max && g.getView().prompt; i++) {
			seePrompt(`${where} ${i}`);
			const n = g.getView().prompt!.options.length;
			g.answerPrompt(pick < 0 ? n + pick : Math.min(pick, n - 1));
		}
	};
	const run = (seconds: number): void => {
		for (let i = 0; i < seconds / 0.2; i++) g.tick(0.2);
	};
	/** Chaque sélection (unités puis groupes), avec toutes ses lectures et tous ses menus. */
	const visitSelections = (when: string): void => {
		for (let i = 0; i < g.world.units.length + 3; i++) {
			g.select(1);
			seeView(`${when}, sélection ${i}`);
			g.quickInventory();
			g.info("cell");
			const menus: [string, Menu][] = [
				["F2", actionMenu(g)],
				["fiche (C)", selectedSheetMenu(g)],
				["inventaire (V)", inventoryMenu(g)],
				["Aller vers (G)", goToMenu(g)],
				["Construire (B)", buildMenu(g)],
				["Équiper (U)", equipMenu(g)],
				["Recruter (N)", recruitMenu(g)],
			];
			for (const [name, menu] of menus) walk(`${when} : ${name}`, menu);
		}
	};
	const walkGlobalMenus = (when: string): void => {
		walk(`${when} : unités (E)`, unitsMenu(g));
		walk(`${when} : bâtiments (M)`, buildingsMenu(g));
		walk(`${when} : ordres en attente (P)`, planMenu(g));
		walk(`${when} : touches (H)`, keysMenu());
		walk(`${when} : menu du jeu (Échap)`, gameMenu(g));
	};

	// 1. L'écran de départ, les lectures, chaque sélection et tous les menus.
	seePrompt("écran de départ");
	g.answerPrompt(0);
	for (const kind of ["inventory", "objective", "look", "units", "time", "cell"] as const) g.info(kind);
	g.quickInventory();
	g.browsePlaces(1);
	g.browsePlaces(-1);
	visitSelections("départ");
	walkGlobalMenus("départ");

	// 2. L'économie : achats, recrutements (la file d'attente), construction, récolte et dépôt, tableau des flux.
	cheats.addgold(500);
	cheats.addwood(500);
	g.select(1);
	g.equip("sac");
	g.equip("sac"); // refusé : déjà acquis
	g.equip("bottes");
	g.recruit("ouvrier");
	g.recruit("ouvrier"); // la file d'attente
	g.build("caserne");
	run(12);
	g.select(1);
	g.harvest("mine-or");
	run(30);
	seeView("après l'économie");
	for (const row of g.flows()) Object.values(row).forEach((s) => check("flux", s));
	visitSelections("après les achats");
	walkGlobalMenus("après les achats");

	// 3. Pause et ordres notés : le carnet d'ordres, l'annulation, puis la reprise.
	g.togglePause();
	g.select(1);
	g.harvest("bois");
	g.moveDir(4);
	walk("ordres en attente (P)", planMenu(g));
	g.undoOrder();
	g.undoOrder();
	g.undoOrder(); // plus rien à annuler
	g.togglePause();
	g.moveDir(6);
	seeView("après les ordres");

	// 4. Le héros prend des niveaux : points à dépenser, arbre, fiche.
	for (let i = 0; i < 14 && g.world.selectedGroup === null && !g.world.units[g.world.selected ?? -1]?.hero; i++) g.select(1);
	cheats.xp(3);
	visitSelections("héros niveau 4");

	// 5. Aide (F1) et flux (F).
	const help = g.help();
	check("aide (titre)", help.title);
	for (const s of help.sections) {
		check("aide (section)", s.heading);
		s.lines.forEach((l) => check("aide (ligne)", l));
	}

	// 6. Sauvegarde, nom refusé, écrasement, chargement et chargement impossible.
	g.saveAs("essai");
	g.saveAs("autosave"); // nom réservé : refusé
	g.saveAs("essai"); // existe déjà : demande confirmation
	seePrompt("écraser la sauvegarde");
	g.answerPrompt(1); // Annuler
	walk("charger", loadMenu(g));
	const saved = g.saves.list()[0];
	if (saved) {
		g.confirmLoad(saved.id);
		seePrompt("confirmer le chargement");
		g.answerPrompt(1); // Annuler
	}
	g.confirmLoad("n'existe-pas");

	// 7. Les évènements : un combat gagné, un joker, une fuite, puis les évènements sans combat.
	cheats.event("attaque-loups");
	g.answerPrompt(0); // Combattre
	playPrompts("combat", 0);
	cheats.event("attaque-loups");
	playPrompts("loups, joker", 1, 1); // la deuxième réponse : le joker
	playPrompts("loups, joker (suite)", 0);
	cheats.event("attaque-loups");
	playPrompts("loups, fuite", -1, 1); // la dernière réponse : fuir
	playPrompts("loups, fuite (suite)", 0);
	for (const id of ["first-vapeur-epaisse", "monstres-au-loin", "combat-monstres", "butin-monstres"]) {
		cheats.event(id);
		playPrompts(`évènement ${id}`, 0);
	}
	seeView("après les évènements");

	// 8. Les scénarios : objectif accompli (récompense), la carte suivante, puis le retour.
	cheats.win();
	seePrompt("objectif accompli");
	playPrompts("fin de scénario", 0, 3);
	g.info("objective");
	g.info("look");
	seeView("scénario 2");
	walkGlobalMenus("scénario 2");
	cheats.win();
	playPrompts("fin de scénario 2", 0, 3);
	seeView("retour à la base");
	return [...problems].sort();
}

describe.each(MODES)("une partie en $name", (mode) => {
	it.skipIf(mode.lang !== PSEUDO && !LANGUAGES.includes(mode.lang))("aucun texte oublié", () => {
		const problems = partie(mode);
		// La liste COMPLÈTE dans le message : le diff de Vitest coupe les longues listes.
		if (problems.length) throw new Error(`${problems.length} ${mode.message} :\n  ${problems.join("\n  ")}`);
	});
});
