/*
 * COMBAT AU TOUR PAR TOUR — logique PURE (pas de DOM, pas de Game ; l'aléatoire est injecté).
 * C'est ce qui permet de la tester facilement. Le déroulé avec dialogues est dans systems/battle.ts.
 *
 * DEUX LIGNES par camp : la première ligne (contact) et l'arrière (distance).
 *   - un combattant "melee" (corps à corps) ne peut viser que la PREMIÈRE ligne adverse ;
 *     si elle est entièrement tombée, l'arrière devient atteignable ;
 *   - un combattant "ranged" (distance) ou "flying" (volant) peut viser N'IMPORTE quelle ligne.
 * Chaque camp a un nombre maximum de places par ligne (game.json > combat.rows). Les ennemis en trop
 * attendent en réserve et prennent la place des vaincus.
 * Les unités choisissent leur ligne dans units.json (combat.row) ; si elle est pleine elles prennent l'autre.
 *
 * Tour : chaque allié choisit Attaquer (puis une cible, ou Retour pour changer d’avis), Compétences (seulement s'il en a :
 * les héros), Défendre, ou Fuir (fin du combat) ; ensuite chaque ennemi actif attaque un allié au hasard parmi ceux qu'il
 * peut atteindre. Défendre divise les dégâts reçus (combat.defendFactor).
 *
 * COMPÉTENCES (data/json/skills.json) : un sous-menu. Chacune coûte de l'ENDURANCE (propre au héros, 100 de base, remise à fond à la
 * fin du combat car elle n'existe que pendant le combat). Effets : « damage » (une cible, une ligne entière à choisir, ou tous
 * les ennemis atteignables) et « restore » (Se reposer : rend une fraction de l'endurance). Nouveau type d'effet : un `case`
 * dans useSkill() et la validation dans data/heroData.ts.
 *
 * ÉQUIPEMENT : les dégâts d'un allié = dégâts de base + armes ; sa défense (armure, bouclier) retire des points
 * à chaque coup reçu (jamais moins de 1). Voir systems/inventory.ts.
 * HÉROS : points de vie et dégâts gagnent le bonus de leur niveau, et leurs dégâts le bonus « damage » de leur arbre.
 */
import { pronom } from "./gender";
import { hpOf } from "./systems/health";
import { heroModifiers } from "./systems/heroes/modifiers";
import { heroSkillIds } from "./systems/heroes/skills";
import { heroDef, levelBonus } from "./systems/heroes/state";
import { combatStats } from "./systems/inventory";
import { statOfData } from "./systems/stats";
import type { CombatDef, Gender, GameData, Id, SkillDef, Unit } from "./types";
import { joinList, t } from "../i18n";

export type Row = "front" | "back";
export type Reach = "melee" | "ranged" | "flying";

export interface Fighter {
	name: string;
	hp: number;
	maxHp: number;
	attack: number;
	/** Dégâts retirés à chaque coup reçu (armure, bouclier). 0 si absent. */
	defense?: number;
	defending: boolean;
	row: Row;
	reach: Reach;
	/** Son joué quand ce combattant attaque (fichier de public/sounds). */
	sound?: string;
	/** Genre de l'unité (accorde les phrases : il, elle, iel). Absent (ennemis) : masculin. */
	gender?: Gender;
	/** Id de l'unité de la carte (pour lui rendre ses points de vie et son expérience). Absent : ennemis. */
	unitId?: string;
	/** Héros : endurance actuelle et maximale. */
	stamina?: number;
	maxStamina?: number;
	/** Héros : compétences de combat (ids de skills.json), dans l'ordre du menu Compétences. */
	skills?: Id[];
}

export interface CombatState {
	turn: number;
	allies: Fighter[];
	foes: Fighter[];
	/** Index de l'allié dont c'est le tour. */
	actor: number;
	choosingTarget: boolean;
	/** Menu affiché : le menu du tour (défaut) ou le sous-menu Compétences. */
	menu?: "root" | "skills";
	/** Compétence en attente de sa cible (choosingTarget est alors vrai). */
	skill?: Id | null;
	/** Les compétences connues du combat (copie de skills.json). */
	skillDefs?: Record<Id, SkillDef>;
	/** Résultats des dernières actions (vidé à chaque dialogue ; battle.ts les fait lire par NVDA). */
	messages: string[];
	/** Journal complet du combat, du plus ancien au plus récent : touche J pendant le combat. */
	history: string[];
	/** Sons à jouer (vidés par battle.ts). */
	sounds: string[];
}

/** victory : les ennemis sont vaincus · defeat : déroute · fled : le joueur a choisi « Fuir ». Les blessures restent : systems/health.ts. */
export type CombatOutcome = "victory" | "defeat" | "fled";
export type Rng = () => number;
type Settings = GameData["game"]["combat"];

const ROWS: Row[] = ["front", "back"];
const rowLabel = (r: Row): string => (r === "front" ? t("combat:rowFront") : t("combat:rowBack"));

export const alive = (l: Fighter[]): Fighter[] => l.filter((f) => f.hp > 0);

/** Ennemis qui combattent (dans la limite des places de chaque ligne) ; les autres attendent en réserve. */
export function activeFoes(c: CombatState, s: Settings): Fighter[] {
	return ROWS.flatMap((row) =>
		alive(c.foes)
			.filter((f) => f.row === row)
			.slice(0, s.rows[row]),
	);
}

/** Cibles qu'un attaquant peut atteindre parmi `defenders` (vivants et actifs). */
export function targetsFor(attacker: Fighter, defenders: Fighter[]): Fighter[] {
	if (attacker.reach !== "melee") return defenders; // distance ou volant : partout
	const front = defenders.filter((d) => d.row === "front");
	return front.length ? front : defenders; // corps à corps : première ligne, sinon l'arrière
}

type FighterSource = { hp: number; attack: number; combat?: CombatDef; sounds?: { attack?: string } };

/** `stats` : dégâts et défense réels (avec l'équipement) ; sinon ceux des données. */
function fighterFrom(name: string, d: FighterSource, stats?: { attack: number; defense: number }): Omit<Fighter, "row"> & { pref: Row } {
	return {
		name,
		hp: d.hp,
		maxHp: d.hp,
		attack: stats?.attack ?? d.attack,
		defense: stats?.defense ?? 0,
		defending: false,
		reach: d.combat?.reach ?? "melee",
		pref: d.combat?.row ?? "front",
		sound: d.sounds?.attack,
	};
}

/** Un allié : une unité ordinaire, ou un héros (niveau, arbre de compétences, endurance, compétences de combat). */
function allyFrom(u: Unit, data: GameData, units: Unit[]) {
	const def = data.units[u.kind];
	const stats = combatStats(data, u);
	const hero = heroDef(data, u.kind);
	if (!hero) return { ...fighterFrom(u.name, def, stats), hp: hpOf(data, u), gender: u.gender, unitId: u.id };
	const bonus = levelBonus(data, u);
	const damageFactor = statOfData(data, u, "damage", 1, [], undefined, heroModifiers(data, units, u));
	const f = fighterFrom(u.name, { ...def, hp: def.hp + bonus.hp }, { attack: (stats.attack + bonus.attack) * damageFactor, defense: stats.defense });
	return { ...f, hp: hpOf(data, u), gender: u.gender, unitId: u.id, stamina: hero.stamina, maxStamina: hero.stamina, skills: heroSkillIds(data, u) };
}

export function createCombat(units: Unit[], data: GameData, enemyId: Id, count: number): CombatState {
	const s = data.game.combat;

	// Alliés : les plus costauds d'abord, chacun dans sa ligne préférée (ou l'autre si elle est pleine).
	const room = { ...s.rows };
	const allies: Fighter[] = [];
	for (const u of units.slice().sort((a, b) => data.units[b.kind].hp - data.units[a.kind].hp)) {
		const { pref, ...f } = allyFrom(u, data, units);
		const other: Row = pref === "front" ? "back" : "front";
		const row = room[pref] > 0 ? pref : room[other] > 0 ? other : null;
		if (!row) continue; // plus de place : cette unité ne combat pas
		room[row]--;
		allies.push({ ...f, row });
	}
	allies.sort((a, b) => ROWS.indexOf(a.row) - ROWS.indexOf(b.row)); // la première ligne joue en premier

	const e = data.enemies[enemyId] as (typeof data.enemies)[string] & { defense?: number };
	const foes: Fighter[] = Array.from({ length: count }, (_, i) => {
		const { pref, ...f } = fighterFrom(`${e.label} ${i + 1}`, e, { attack: e.attack, defense: e.defense ?? 0 });
		return { ...f, row: pref };
	});
	return {
		turn: 1,
		allies,
		foes,
		actor: 0,
		choosingTarget: false,
		menu: "root",
		skill: null,
		skillDefs: data.skills ?? {},
		messages: [t("combat:start")],
		history: [t("combat:start"), t("combat:turnLine", { n: 1 })],
		sounds: [],
	};
}

/** "Première ligne : A 40 points de vie. Arrière : B 25 points de vie." */
function describeSide(list: Fighter[]): string {
	return ROWS.flatMap((row) => {
		const f = list.filter((x) => x.row === row);
		return f.length ? [t("combat:sideRow", { row: rowLabel(row), list: joinList(f.map((x) => t("combat:sideFighter", { name: x.name, count: x.hp }))) })] : [];
	}).join(" "); // chaque ligne est une phrase entière (elle se termine par un point)
}

/** Situation complète, lue une fois par tour : « Alliés. Première ligne : Fantassin 1, 40 points de vie… Ennemis. … » */
export const combatStatus = (c: CombatState, s: Settings): string => {
	const active = activeFoes(c, s);
	const reserve = alive(c.foes).length - active.length;
	return t(reserve > 0 ? "combat:statusReserve" : "combat:status", { allies: describeSide(alive(c.allies)), foes: describeSide(active), n: reserve });
};

/** « Garreth, endurance 85 sur 100. » (null pour une unité sans endurance) */
export const staminaLine = (f: Fighter): string | null => (f.maxStamina ? t("combat:stamina", { name: f.name, have: f.stamina ?? 0, max: f.maxStamina }) : null);

/** Rappel de la portée de l'unité qui joue (« il », « elle » ou « iel » selon son genre). */
function reachHint(f: Fighter): string {
	const vars = { name: f.name, row: rowLabel(f.row), who: pronom(f.gender) };
	return t(f.reach === "melee" ? "combat:hintMelee" : f.reach === "ranged" ? "combat:hintRanged" : "combat:hintFlying", vars);
}

/* ---------- Menu du tour ---------- */

type RootChoice = "attack" | "skills" | "defend" | "flee";
const rootLabel = (k: RootChoice): string =>
	k === "attack" ? t("combat:rootAttack") : k === "skills" ? t("combat:rootSkills") : k === "defend" ? t("combat:rootDefend") : t("combat:rootFlee");
/** Les choix du menu du tour : « Compétences » n'apparaît que pour qui en a. */
const rootChoices = (f: Fighter): RootChoice[] => (f.skills?.length ? ["attack", "skills", "defend", "flee"] : ["attack", "defend", "flee"]);

const skillOf = (c: CombatState, id: Id): SkillDef | undefined => c.skillDefs?.[id];
const staminaCost = (sk: SkillDef): number => sk.cost?.stamina ?? 0;
const canPay = (f: Fighter, sk: SkillDef): boolean => (f.stamina ?? 0) >= staminaCost(sk);

/** « touche toute une ligne », « une cible », « tous les ennemis », « récupère 50 % de l'endurance ». */
function skillHint(sk: SkillDef): string {
	const e = sk.effect;
	if (e.type === "restore") return t("combat:hintRestore", { pct: Math.round(e.fraction * 100) });
	return e.target === "row" ? t("combat:hintRow") : e.target === "all" ? t("combat:hintAll") : t("combat:hintOne");
}

function skillOption(c: CombatState, f: Fighter, id: Id): string {
	const sk = skillOf(c, id);
	if (!sk) return id;
	return joinList([
		sk.label,
		...(staminaCost(sk) ? [t("combat:costStamina", { n: staminaCost(sk) })] : []),
		skillHint(sk),
		...(canPay(f, sk) ? [] : [t("combat:notEnough")]),
	]);
}

/** Les lignes ennemies qu'une compétence « row » peut viser, avec leurs ennemis. */
function rowChoices(c: CombatState, actor: Fighter, s: Settings): { row: Row; foes: Fighter[] }[] {
	const reachable = targetsFor(actor, activeFoes(c, s));
	return ROWS.map((row) => ({ row, foes: reachable.filter((f) => f.row === row) })).filter((r) => r.foes.length > 0);
}

/**
 * Dialogue à afficher. Vide la liste des messages : ils ne sont PAS repris dans le texte du dialogue,
 * car battle.ts les fait lire directement par NVDA (région vocale) au moment où ils sont écrits.
 */
export function combatPrompt(c: CombatState, s: Settings): { title: string; text: string; options: string[] } {
	const actor = c.allies[c.actor];
	if (c.choosingTarget) {
		const sk = c.skill ? skillOf(c, c.skill) : undefined;
		if (sk?.effect.type === "damage" && sk.effect.target === "row") {
			const rows = rowChoices(c, actor, s).map((r) =>
				t("combat:rowChoice", { row: rowLabel(r.row), count: r.foes.length, names: joinList(r.foes.map((f) => f.name)) }),
			);
			return { title: t("combat:chooseRow"), text: combatStatus(c, s), options: [...rows, t("combat:back")] };
		}
		const targets = targetsFor(actor, activeFoes(c, s));
		const options = [...targets.map((f) => t("combat:targetOption", { name: f.name, row: rowLabel(f.row), count: f.hp })), t("combat:back")];
		return { title: t("combat:chooseTarget"), text: combatStatus(c, s), options };
	}
	if (c.menu === "skills") {
		c.messages = [];
		const options = [...(actor.skills ?? []).map((id) => skillOption(c, actor, id)), t("combat:back")];
		return { title: t("combat:skillsTitle", { name: actor.name }), text: `${staminaLine(actor) ?? ""} ${combatStatus(c, s)}`.trim(), options };
	}
	const text = `${combatStatus(c, s)} ${reachHint(actor)}${staminaLine(actor) ? ` ${staminaLine(actor)}` : ""}`.trim();
	c.messages = [];
	return { title: t("combat:turnTitle", { n: c.turn, name: actor.name }), text, options: rootChoices(actor).map(rootLabel) };
}

/** Une attaque de 0 fait 0 dégât (un ennemi inoffensif, comme l'ours malade du tuto) ; sinon au moins 1. */
const damage = (base: number, s: Settings, rng: Rng): number => (base <= 0 ? 0 : Math.max(1, Math.round(base * (1 + (rng() * 2 - 1) * s.variance))));

/** Retire la défense de la cible (armure, bouclier) : jamais moins de 1 dégât. */
const afterDefense = (raw: number, target: Fighter): number => (raw <= 0 ? 0 : Math.max(1, raw - (target.defense ?? 0)));

/** Applique le choix du joueur. Retourne l'issue du combat, ou null s'il continue. */
export function answerCombat(c: CombatState, index: number, s: Settings, rng: Rng): CombatOutcome | null {
	const actor = c.allies[c.actor];
	if (c.choosingTarget) return answerTarget(c, actor, index, s, rng);
	if (c.menu === "skills") return answerSkill(c, actor, index, s, rng);

	const choice = rootChoices(actor)[index] ?? "attack";
	if (choice === "flee") {
		say(c, t("combat:flee"));
		return "fled";
	}
	if (choice === "defend") {
		actor.defending = true;
		say(c, t("combat:guard", { name: actor.name }));
		return advance(c, s, rng);
	}
	if (choice === "skills") {
		c.menu = "skills";
		return null;
	}
	const reachable = targetsFor(actor, activeFoes(c, s));
	if (reachable.length > 1) {
		c.choosingTarget = true; // plusieurs cibles possibles : on redemande laquelle
		return null;
	}
	return attack(c, actor, reachable[0], s, rng);
}

/** Le choix d'une cible (ou d'une ligne, ou « Retour »). */
function answerTarget(c: CombatState, actor: Fighter, index: number, s: Settings, rng: Rng): CombatOutcome | null {
	const id = c.skill ?? null;
	const sk = id ? skillOf(c, id) : undefined;
	c.choosingTarget = false;
	if (sk?.effect.type === "damage" && sk.effect.target === "row") {
		const rows = rowChoices(c, actor, s);
		if (index >= rows.length) return cancelTarget(c); // « Retour »
		return useSkill(c, actor, sk, rows[index].foes, s, rng);
	}
	const list = targetsFor(actor, activeFoes(c, s));
	if (index >= list.length) return cancelTarget(c); // « Retour » : on revient au menu précédent, sans rien faire
	return sk ? useSkill(c, actor, sk, [list[index]], s, rng) : attack(c, actor, list[index], s, rng);
}

/** « Retour » pendant le choix de la cible : on revient au menu d'où l'on vient (Compétences, ou le menu du tour). */
function cancelTarget(c: CombatState): null {
	c.skill = null;
	return null;
}

/** Le choix d'une compétence dans le sous-menu (ou « Retour » au menu du tour). */
function answerSkill(c: CombatState, actor: Fighter, index: number, s: Settings, rng: Rng): CombatOutcome | null {
	const ids = actor.skills ?? [];
	const sk = index < ids.length ? skillOf(c, ids[index]) : undefined;
	if (!sk) {
		c.menu = "root"; // « Retour »
		return null;
	}
	if (!canPay(actor, sk)) {
		say(c, t("combat:notEnoughFor", { name: actor.name, skill: sk.label, have: actor.stamina ?? 0, need: staminaCost(sk) }));
		return null;
	}
	const e = sk.effect;
	if (e.type === "restore") return useSkill(c, actor, sk, [], s, rng);
	const reachable = targetsFor(actor, activeFoes(c, s));
	if (e.target === "all") return useSkill(c, actor, sk, reachable, s, rng);
	const choices = e.target === "row" ? rowChoices(c, actor, s) : reachable;
	if (choices.length > 1) {
		c.skill = ids[index];
		c.choosingTarget = true; // plusieurs cibles (ou plusieurs lignes) possibles : on redemande
		return null;
	}
	const only = e.target === "row" ? (choices as { foes: Fighter[] }[])[0].foes : [reachable[0]];
	return useSkill(c, actor, sk, only, s, rng);
}

/** Exécute la compétence : paie l'endurance, applique l'effet, écrit le journal, puis passe la main. */
function useSkill(c: CombatState, actor: Fighter, sk: SkillDef, targets: Fighter[], s: Settings, rng: Rng): CombatOutcome | null {
	const e = sk.effect;
	actor.stamina = (actor.stamina ?? 0) - staminaCost(sk);
	c.menu = "root";
	c.skill = null;
	c.choosingTarget = false;
	if (e.type === "restore") {
		const max = actor.maxStamina ?? 0;
		actor.stamina = Math.min(max, (actor.stamina ?? 0) + Math.round(max * e.fraction));
		say(c, t("combat:rest", { name: actor.name, stamina: staminaLine(actor) ?? "" }).trim());
		return advance(c, s, rng);
	}
	if (actor.sound) c.sounds.push(actor.sound);
	say(c, t(targets.length > 1 ? "combat:useSkillMany" : "combat:useSkill", { name: actor.name, skill: sk.label, n: targets.length }));
	for (const target of targets) {
		const d = afterDefense(damage(actor.attack * (e.power ?? 1), s, rng), target);
		target.hp = Math.max(0, target.hp - d);
		say(
			c,
			target.hp > 0
				? t("combat:skillHit", { name: target.name, damage: d, count: target.hp, max: target.maxHp })
				: t("combat:skillKill", { name: target.name, damage: d }),
		);
	}
	if (staminaCost(sk)) say(c, staminaLine(actor) ?? "");
	if (alive(c.foes).length === 0) {
		say(c, t("combat:foesBeaten"));
		return "victory";
	}
	return advance(c, s, rng);
}

/** Ajoute une ligne au prochain dialogue ET au journal du combat. */
const say = (c: CombatState, text: string) => {
	c.messages.push(text);
	c.history.push(text);
};

/**
 * Écrit le résultat d'un coup dans le journal, en phrases COURTES séparées par des points et des virgules :
 * NVDA marque ainsi lui-même de petites pauses (pas de pause artificielle : elle dépendrait de la vitesse de lecture,
 * et gênerait les plages braille).
 *  - la cible tient : « Fantassin 1 attaque Loup 1. 9 dégâts. Loup 1, 9 points de vie sur 18. »
 *  - la cible tombe  : « Fantassin 1 attaque Loup 1. 9 dégâts. Loup 1 est mort. » (un allié : « est à terre. »)
 */
function reportHit(c: CombatState, actor: Fighter, target: Fighter, d: number, guarded: boolean, fallen: string): void {
	const vars = { actor: actor.name, target: target.name, damage: d };
	const ranged = actor.reach === "ranged";
	const head = t(ranged ? (guarded ? "combat:hitRangedGuard" : "combat:hitRanged") : guarded ? "combat:hitMeleeGuard" : "combat:hitMelee", vars);
	say(c, target.hp > 0 ? `${head} ${t("combat:hp", { name: target.name, count: target.hp, max: target.maxHp })}` : `${head} ${fallen}`);
}

function attack(c: CombatState, actor: Fighter, target: Fighter, s: Settings, rng: Rng): CombatOutcome | null {
	const d = afterDefense(damage(actor.attack, s, rng), target);
	target.hp = Math.max(0, target.hp - d);
	if (actor.sound) c.sounds.push(actor.sound);
	reportHit(c, actor, target, d, false, t("combat:dead", { name: target.name }));
	if (alive(c.foes).length === 0) {
		say(c, t("combat:foesBeaten"));
		return "victory";
	}
	return advance(c, s, rng);
}

/** Passe à l'allié suivant ; s'il n'y en a plus, les ennemis jouent puis un nouveau tour commence. */
function advance(c: CombatState, s: Settings, rng: Rng): CombatOutcome | null {
	const next = c.allies.findIndex((f, i) => i > c.actor && f.hp > 0);
	if (next >= 0) {
		c.actor = next;
		c.allies[next].defending = false;
		return null;
	}
	for (const foe of activeFoes(c, s)) {
		const reachable = targetsFor(foe, alive(c.allies));
		if (!reachable.length) break;
		const victim = reachable[Math.floor(rng() * reachable.length)];
		let d = damage(foe.attack, s, rng);
		if (victim.defending && d > 0) d = Math.max(1, Math.round(d * s.defendFactor));
		d = afterDefense(d, victim);
		victim.hp = Math.max(0, victim.hp - d);
		if (foe.sound) c.sounds.push(foe.sound);
		reportHit(c, foe, victim, d, victim.defending, t("combat:down", { name: victim.name }));
	}
	if (alive(c.allies).length === 0) {
		say(c, t("combat:rout"));
		return "defeat";
	}
	c.turn++;
	c.history.push(t("combat:turnLine", { n: c.turn }));
	c.actor = c.allies.findIndex((f) => f.hp > 0);
	c.allies[c.actor].defending = false;
	return null;
}

const reachLabel = (r: Reach): string => (r === "melee" ? t("combat:reachMelee") : r === "ranged" ? t("combat:reachRanged") : t("combat:reachFlying"));

/**
 * Une ligne par combattant, pour une liste parcourable avec NVDA (touches E et A pendant le combat) :
 * "Fantassin 1, 14 points de vie sur 40, première ligne, corps à corps". Les vaincus sont listés à la fin.
 * Les héros ajoutent leur endurance : "Garreth, 30 points de vie sur 30, endurance 85 sur 100, arrière, à distance".
 */
export function listFighters(c: CombatState, side: "allies" | "foes", s: Settings): string[] {
	const list = side === "allies" ? c.allies : c.foes;
	const active = side === "allies" ? alive(c.allies) : activeFoes(c, s);
	const byRow = (a: Fighter, b: Fighter) => ROWS.indexOf(a.row) - ROWS.indexOf(b.row);
	const living = alive(list)
		.sort(byRow)
		.map((f) =>
			joinList([
				t("combat:fighterHp", { name: f.name, count: f.hp, max: f.maxHp }),
				...(f.maxStamina ? [t("combat:fighterStamina", { have: f.stamina ?? 0, max: f.maxStamina })] : []),
				rowLabel(f.row),
				reachLabel(f.reach),
				...(active.includes(f) ? [] : [t("combat:inReserve")]),
			]),
		);
	const down = list.filter((f) => f.hp === 0).map((f) => t("combat:fighterDown", { name: f.name }));
	return [...living, ...down];
}
