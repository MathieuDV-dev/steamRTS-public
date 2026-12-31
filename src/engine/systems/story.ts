/*
 * SYSTÈME : HISTOIRE — la mémoire des CHOIX et des JAUGES, et ce qu'ils changent.
 *
 * Deux primitives, déclarées dans data/json/story.json (le chargeur refuse une faute de frappe) :
 *   - un CHOIX : une valeur parmi une liste d'options. « garreth » : « daemon » ou « robot ». Une LOI est un choix comme les autres
 *     (« heures-sup » : « non » ou « oui »), avec une option par défaut (`default`) ;
 *   - une JAUGE : un nombre qui dérive (« demon », « tech »), avec un minimum et un maximum facultatifs.
 *
 * Une option de choix peut porter des MODIFICATEURS ({ stat, op, value, units? }, les mêmes que ceux d'un objet ou d'un bâtiment) :
 * tant qu'elle est retenue, ils s'ajoutent aux statistiques (policyModifiers, branchée dans systems/stats.ts). Rien n'est stocké
 * déjà modifié : changer de loi change tout de suite les valeurs, sans rien « défaire ».
 *
 * La mémoire est dans `GameState.story` (pas dans un monde : les cartes d'expédition sont supprimées au retour, un choix doit
 * survivre). Elle est SAUVEGARDÉE, et ne contient que des identifiants (jamais de texte traduit). Facultative : une ancienne
 * sauvegarde n'en a pas, les lectures retombent sur les valeurs par défaut.
 *
 * Ce fichier ne dépend que des types et des signaux : on peut le tester sans lancer le jeu.
 */
import raw from "../../data/json/story.json";
import type { GameContext } from "../context";
import { debugLog } from "../debug";
import type { Id, Modifier, StoryState } from "../types";
import { signal } from "./signals";
import type { SourcedModifier } from "./stats";
import { getLanguage, hasText, t } from "../../i18n";

export interface ChoiceOptionCfg {
	/** Modificateurs actifs tant que cette option est retenue. */
	modifiers?: Modifier[];
}
export interface ChoiceCfg {
	/** Option retenue tant qu'aucun choix n'a été fait (une loi « non » au départ). Absent : rien n'est choisi. */
	default?: Id;
	/** true : une fois fait, le choix ne se réécrit plus (un fork d'histoire). Les cheats passent outre. */
	locked?: boolean;
	options: Record<Id, ChoiceOptionCfg>;
}
export interface ScoreCfg {
	start?: number;
	min?: number;
	max?: number;
}
interface StoryRegistry {
	choices: Record<Id, ChoiceCfg>;
	scores: Record<Id, ScoreCfg>;
}

/** Retire récursivement les clés qui commencent par "_" (nos « commentaires » JSON). */
function strip<T>(value: T): T {
	if (Array.isArray(value)) return value.map(strip) as unknown as T;
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([k]) => !k.startsWith("_"))
				.map(([k, v]) => [k, strip(v)]),
		) as T;
	}
	return value;
}

/** Le registre de story.json. Validé par data/validateStory.ts > checkStory (appelé par le chargeur). */
export const STORY: StoryRegistry = (() => {
	const s = strip(raw) as unknown as Partial<StoryRegistry>;
	return { choices: s.choices ?? {}, scores: s.scores ?? {} };
})();

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/* ---------- Lecture ---------- */

export const emptyStory = (): StoryState => ({ choices: {}, scores: {} });
const NONE: StoryState = emptyStory();
type HasStory = { story?: StoryState };
const readable = (s: HasStory): StoryState => s.story ?? NONE;
const writable = (s: HasStory): StoryState => (s.story ??= emptyStory());

/** L'option retenue pour ce choix : celle qui a été faite, sinon celle par défaut, sinon undefined (rien de choisi). */
export const choiceOf = (s: HasStory, choice: Id): Id | undefined => readable(s).choices[choice] ?? STORY.choices[choice]?.default;

/** La valeur d'une jauge : celle de la partie, sinon sa valeur de départ (0 par défaut). */
export const scoreOf = (s: HasStory, score: Id): number => readable(s).scores[score] ?? STORY.scores[score]?.start ?? 0;

/* ---------- Écriture ---------- */

/**
 * Retient une option. Retourne false si c'est refusé : choix ou option inconnus, ou choix verrouillé déjà fait.
 * `force` (cheats) passe outre le verrou. Émet le signal « choice.set » (des évènements peuvent y réagir).
 */
export function setChoice(ctx: GameContext, choice: Id, option: Id, force = false): boolean {
	const cfg = has(STORY.choices, choice) ? STORY.choices[choice] : undefined;
	if (!cfg || !has(cfg.options, option)) {
		console.warn(`[SteamRTS] story : choix inconnu « ${choice} » / « ${option} » (voir story.json).`);
		return false;
	}
	const story = writable(ctx.state);
	const current = story.choices[choice];
	if (current === option) return true;
	if (cfg.locked && current !== undefined && !force) {
		debugLog(`choix « ${choice} » : verrouillé sur « ${current} », « ${option} » refusé.`);
		return false;
	}
	story.choices[choice] = option;
	signal(ctx, "choice.set", { choice, option });
	return true;
}

/** Ajoute (ou retire, si négatif) à une jauge, dans ses bornes. Retourne la nouvelle valeur. */
export function addScore(ctx: GameContext, score: Id, amount: number): number {
	const cfg = has(STORY.scores, score) ? STORY.scores[score] : undefined;
	if (!cfg) {
		console.warn(`[SteamRTS] story : jauge inconnue « ${score} » (voir story.json).`);
		return 0;
	}
	const next = Math.min(cfg.max ?? Infinity, Math.max(cfg.min ?? -Infinity, scoreOf(ctx.state, score) + amount));
	writable(ctx.state).scores[score] = next;
	return next;
}

/* ---------- Les choix comme source de modificateurs ---------- */

/** Les choix dont au moins une option porte des modificateurs (calculé une fois : statOf est appelée à chaque pas). */
const WITH_MODIFIERS = Object.entries(STORY.choices).filter(([, c]) => Object.values(c.options).some((o) => o.modifiers?.length));

const labels = new Map<string, string>();
/** Le nom lu d'une option (story.json de la langue : choices.<choix>.options.<option>.label), sinon « choix : option ». Mis en cache par langue. */
export function optionLabel(choice: Id, option: Id): string {
	const key = `${getLanguage()}|${choice}|${option}`;
	let label = labels.get(key);
	if (label === undefined) {
		const k = `story:choices.${choice}.options.${option}.label`;
		label = hasText(k) ? t(k) : `${choice} : ${option}`;
		labels.set(key, label);
	}
	return label;
}

/** Les modificateurs des options actuellement retenues (lois, choix d'histoire). À ajouter aux autres sources dans statOf. */
export function policyModifiers(ctx: { state: HasStory }): SourcedModifier[] {
	const out: SourcedModifier[] = [];
	for (const [id, cfg] of WITH_MODIFIERS) {
		const picked = choiceOf(ctx.state, id);
		const mods = picked ? cfg.options[picked]?.modifiers : undefined;
		if (mods?.length) for (const mod of mods) out.push({ source: optionLabel(id, picked!), mod });
	}
	return out;
}
