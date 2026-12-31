/*
 * POINT D'ENTRÉE DES DONNÉES
 *
 * Importe les .json et les passe au validateur. Les scénarios sont découverts automatiquement :
 * ajouter un fichier src/data/json/scenarios/foret.json suffit à créer le scénario "foret".
 */
import buildings from "./json/buildings.json";
import enemies from "./json/enemies.json";
import events from "./json/events.json";
import game from "./json/game.json";
import help from "./json/help.json";
import jokers from "./json/jokers.json";
import music from "./json/music.json";
import resources from "./json/resources.json";
import tools from "./json/tools.json";
import town from "./json/town.json";
import units from "./json/units.json";
import progression from "./json/progression.json";
import skills from "./json/skills.json";
import { mergeHeroes, withHeroData } from "./heroData";
import { loadGameData, type RawData } from "./loader";

const files = import.meta.glob("./json/scenarios/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const scenarios = Object.fromEntries(Object.entries(files).map(([path, json]) => [path.replace(/^.*\/(.+)\.json$/, "$1"), json]));

// Les phases des cartes : src/data/json/phases/<scénario>/<numéro>[-nom].json (voir docs/PHASES.md). La phase 1 est le scénario lui-même.
const phaseFiles = import.meta.glob("./json/phases/*/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const phases: Record<string, Record<string, unknown>> = {};
for (const [path, json] of Object.entries(phaseFiles)) {
	const m = /\/phases\/([^/]+)\/([^/]+)\.json$/.exec(path);
	if (m) (phases[m[1]] ??= {})[m[2]] = json;
}

const heroFiles = import.meta.glob("./json/heroes/*.json", { eager: true, import: "default" }) as Record<string, unknown>;
const heroes = Object.fromEntries(Object.entries(heroFiles).map(([path, json]) => [path.replace(/^.*\/(.+)\.json$/, "$1"), json]));
const merged = mergeHeroes(units, tools, heroes); // un fichier src/data/json/heroes/<id>.json = un héros (voir docs/HEROS.md)

export const rawData: RawData = { game, help, resources, units: merged.units, enemies, buildings, tools: merged.tools, town, jokers, events, scenarios, phases, music };

/** Ce que loader.ts ne connaît pas : compétences de combat et barèmes de progression des héros. */
export const rawHeroData = { skills, progression };

/** Contenu du jeu, validé : une erreur dans un .json lève ici, avec la liste des problèmes. */
export const GAME_DATA = withHeroData(loadGameData(rawData), rawHeroData);
