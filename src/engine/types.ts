/*
 * TYPES DU JEU — un seul fichier qui décrit toutes les formes de données.
 *
 * Lecture conseillée pour un dev Angular : c'est l'équivalent de vos `interfaces/` de modèles.
 * Trois familles :
 *   1. DONNÉES  (ce qui vient des .json de src/data : unités, scénarios, évènements…)
 *   2. ÉTAT     (ce qui change pendant la partie ET qui est écrit dans les sauvegardes)
 *   3. VUE      (ce que l'interface React lit ; jamais modifié par elle)
 */

/** Identifiant d'une donnée du jeu : "ouvrier", "gold", "ferme", "viande"… (clé dans les JSON). */
export type Id = string;

export interface StoryState {
	choices: Record<Id, Id>;
	scores: Record<Id, number>;
}

export type Condition =
	| { choice: Id; is?: Id | Id[] }
	| { score: Id; gte?: number; lte?: number }
	| { phase: number }
	| { not: Condition }
	| { all: Condition[] }
	| { any: Condition[] };

export interface Cell {
	x: number;
	y: number;
}

/** Quantités par ressource : { gold: 10, wood: 5 }. */
export type Stock = Record<Id, number>;
export type Cost = Record<Id, number>;

/** Sons de fond synthétisés (bips). Chacun peut aussi être lu à voix haute via game.json > speak. */
export type SoundCue =
	| "arrive"
	| "gathered"
	| "deposit"
	| "depleted"
	| "built"
	| "income"
	| "alert"
	| "ok"
	| "error"
	| "win"
	| "lose"
	| "hit"
	| "save"
	| "discover"
	| "dissipate";

/** Ce que fait une unité en ce moment : sert à choisir le son (units.json > sounds). */
export type Activity = "idle" | "walk" | "gather" | "build";

/* ============================================================
 * 1. DONNÉES (formes des fichiers JSON de src/data)
 * ============================================================ */

export interface ResourceDef {
	label: string;
	/** Secondes qu'un ouvrier de vitesse de travail 1 met pour récolter UNE unité (ex. or : 10). */
	gatherSeconds: number;
	/** Valeur de la ressource (ex. or : 1). */
	value: number;
	/** Son de récolte propre à cette ressource (ex. bois : "coupe_bois") : remplace units.json > sounds.gather pendant la récolte. */
	sounds?: { gather?: string };
}
export interface FoodDef {
	label: string;
	plural: string;
}

export interface UnitSounds {
	select?: string; // jouée une fois quand on sélectionne l'unité
	walk?: string; // boucle pendant qu'elle marche
	gather?: string; // boucle pendant qu'elle récolte
	build?: string; // boucle pendant qu'elle construit
	attack?: string; // jouée à chaque attaque en combat
}

/** Place et portée d'un combattant (unités et ennemis). Par défaut : première ligne, corps à corps. */
export interface CombatDef {
	/** Ligne où il se place : "front" (contact) ou "back" (arrière). */
	row?: "front" | "back";
	/**
	 * melee : n'attaque que la première ligne adverse (tant qu'elle existe) ;
	 * ranged (distance) et flying (volant) : attaquent n'importe quelle ligne.
	 */
	reach?: "melee" | "ranged" | "flying";
}

export interface UnitDef {
	/** Héritage : l'id du type dont celui-ci est une variante (voir data/heroMerge.ts et engine/systems/kinds.ts). */
	extends?: Id;
	/** Durée du recrutement, en secondes (absent ou 0 : l'unité arrive tout de suite). Voir systems/recruit.ts. */
	seconds?: number;
	/** Texte d'ambiance (roleplay), lu avec H dans la fiche de l'unité. Les paragraphes sont séparés par un retour à la ligne. */
	lore?: string;
	label: string;
	hp: number;
	attack: number;
	/** Nourriture consommée (limite de population). */
	food: number;
	canHarvest: boolean;
	canBuild: boolean;
	/** true : cette unité va dans un groupe militaire (fantassin, fusillier…). Voir systems/groups.ts. */
	groupable?: boolean;
	/** Vitesse de travail de base (1 = temps normal ; 2 = deux fois plus vite). Multipliée par les outils. */
	workSpeed: number;
	/** Capacité de portage de base (nombre d'unités de ressource par voyage). Multipliée par les outils. */
	capacity: number;
	/** Prix de recrutement (pour les unités qu'un bâtiment permet de recruter). */
	cost?: Cost;
	/** Modificateurs propres au type d'unité (ex. perce-brume : vitesse x1,5). */
	modifiers?: Modifier[];
	/** Obstacles franchis malgré tout : ids de terrains (data/json/terrains.json) ou de vapeurs (data/json/veils.json). */
	canCross?: Id[];
	combat?: CombatDef;
	/** Phrase d'aide affichée par F1 quand cette unité est sélectionnée. */
	help?: string;
	sounds?: UnitSounds;
	/** Héros : endurance, compétences, arbre (voir data/json/heroes/). Absent pour une unité ordinaire. */
	hero?: HeroDef;
	/** Genre à la création : "random" (défaut : masculin ou féminin), "male", "female", "neutral" ou une liste (voir engine/gender.ts). */
	gender?: GenderSpec;
	/** Féminin et neutre du nom, si la règle du français ne convient pas (voir engine/gender.ts). */
	labelFemale?: string;
	labelNeutral?: string;
	/** Pluriel du nom, si différent du nom de base. */
	labelPlural?: string;
}

/* ============================================================
 * HÉROS — data/json/heroes/*.json, data/json/skills.json, data/json/progression.json ; code dans engine/systems/heroes/
 * ============================================================ */

/** Compétence de COMBAT (data/json/skills.json) : une action du sous-menu « Compétences » d'un combat. */
export interface SkillDef {
	label: string;
	description?: string;
	/** Ce qu'elle coûte. Absent ou vide : gratuite. */
	cost?: { stamina?: number };
	effect: SkillEffect;
}

/**
 * Ce que fait une compétence de combat. Nouveau type : l'ajouter ici, dans data/heroData.ts (validation) puis dans combat.ts (useSkill).
 *  - damage  : dégâts (puissance x dégâts du lanceur) sur une cible, une ligne entière à choisir, ou tous les ennemis atteignables
 *  - restore : rend une fraction de l'endurance maximale
 */
export type SkillEffect = { type: "damage"; target: "single" | "row" | "all"; power?: number } | { type: "restore"; stat: "stamina"; fraction: number };

/** Qui profite d'un effet de l'arbre : le héros, son groupe, ou les ouvriers de l'activité qu'il supervise. */
export type HeroTarget = "self" | "group" | "supervised";

/** Un effet de nœud qui modifie une statistique (voir systems/stats.ts et systems/heroes/modifiers.ts). */
export interface HeroModifierEffect {
	target: HeroTarget;
	stat: Id;
	op: "add" | "mul";
	value: number;
	resources?: Id[];
}

/** Effet d'un nœud : une statistique modifiée, ou une compétence de combat débloquée. */
export type HeroEffect = HeroModifierEffect | { unlockSkill: Id };

export interface TreeNodeDef {
	label: string;
	description?: string;
	maxLevel: number;
	/** Points de compétence par niveau (1 par défaut). */
	cost?: number;
	/** Nœuds à avoir appris avant (au rang demandé). */
	requires?: { node: Id; level: number }[];
	effects: HeroEffect[];
}

export interface TreeBranchDef {
	label: string;
	nodes: Record<Id, TreeNodeDef>;
}

/** Le bloc « hero » d'un fichier data/json/heroes/<id>.json. */
export interface HeroDef {
	/** Endurance maximale en combat (100 de base). */
	stamina: number;
	/** Compétences de combat propres à ce héros (celles de tous les héros sont dans .json/progression.json). */
	skills?: Id[];
	/** Gain à chaque niveau. */
	levelUp: { hp: number; attack: number };
	/** L'arbre de compétences : des branches, chacune avec ses nœuds. */
	tree: Record<Id, TreeBranchDef>;
}

/** data/json/progression.json */
export interface ProgressionDef {
	maxLevel: number;
	xpFirstLevel: number;
	xpGrowth: number;
	pointsPerLevel: number;
	heroSkills: Id[];
	xp: { combatPerFoe: number; discovery: number };
}

/** État SAUVEGARDÉ d'un héros (unit.hero). */
export interface HeroState {
	level: number;
	xp: number;
	/** Points de compétence à dépenser. */
	points: number;
	/** Rang acquis dans chaque nœud de l'arbre (id du nœud -> niveau). */
	ranks: Record<Id, number>;
	/** Activité supervisée : la ressource et sa case. */
	assignment: { resourceId: Id; cell: Cell } | null;
}

/** Genre d'une unité (voir engine/gender.ts). */
export type Gender = "male" | "female" | "neutral";
/** Comment le genre est choisi à la création : fixé, tiré au sort (« random » : masculin ou féminin), ou tiré dans une liste. */
export type GenderSpec = "random" | Gender | Gender[];

export interface EnemyDef {
	label: string;
	hp: number;
	attack: number;
	combat?: CombatDef;
	sounds?: { attack?: string };
}

/** Outil : équipement d'un ouvrier, acheté au campement. Les multiplicateurs s'appliquent à ses statistiques de travail. */
export interface ToolDef {
	label: string;
	cost: Cost;
	/** Un seul outil par emplacement et par unité (ex. "sac", "outil"). */
	slot: string;
	capacityMultiplier?: number;
	workSpeedMultiplier?: number;
	/** Types d'unités autorisés (par défaut : celles qui récoltent). */
	units?: Id[];
	/** Modificateurs de l'objet (voir systems/stats.ts), en plus des anciens champs (capacityMultiplier…). */
	modifiers?: Modifier[];
	/** Objet lié à son type d'unité (la monture) : il ne se retire pas et ne se donne pas. Voir systems/itemRules.ts. */
	bound?: boolean;
	/** Effets d'équipement historiques encore utilisés (dégâts, défense, déplacement et récolte). */
	attack?: number;
	defense?: number;
	moveSpeedMultiplier?: number;
	harvest?: Record<Id, number>;
}

/**
 * Un modificateur change une statistique : valeur = (base + somme des "add") x produit des "mul" (voir systems/stats.ts).
 * `units` : types d'unités concernés (absent = toutes).
 */
export interface Modifier {
	stat: Id;
	op: "add" | "mul";
	value: number;
	units?: Id[];
	/** Statistiques de travail : ressources visées (absent = toutes), ex. ["wood"]. */
	resources?: Id[];
}

/**
 * Ce qu'un bâtiment apporte une fois construit (voir systems/effects.ts). Nouveau type d'effet : l'ajouter ici,
 * dans data/checkContent.ts, systems/effectText.ts, puis là où il compte.
 *  - storage : capacité en plus, par ressource ("*" = toutes les autres)
 *  - food    : comme une ferme (population maximale)
 *  - recruit : unités qu'on peut recruter
 *  - modifier: modifie une statistique des unités
 *  - technology: débloque un bâtiment / unité / amélioration.
 *  - enable : permet une action (ex : les expéditions)
 */
/** Artisanat : `slots` postes par bâtiment construit ; une fournée dure `seconds` à vitesse de travail 1. `units` absent : celles qui récoltent. */
export interface CraftRecipe {
	slots: number;
	input: Cost;
	output: Cost;
	seconds: number;
	units?: Id[];
}

export type BuildingEffect =
	| { type: "storage"; amount: Record<Id, number> }
	| { type: "food" }
	| { type: "recruit"; units: Id[]; requires?: { phase?: number } }
	| { type: "expedition" }
	/** Permet le commerce avec ces partenaires (data/json/partners.json) : voir systems/trade.ts. */
	| { type: "trade"; partners: Id[] }
	| ({ type: "craft" } & CraftRecipe)
	| { type: "reopen"; amount: number; gatherSeconds?: number }
	/** Soigne `amount` PV toutes les `everySeconds` secondes les unités qui sont sur le campement. Le système qui le lit n'existe pas encore (les PV ne durent pas hors combat). */
	| { type: "heal"; amount: number; everySeconds: number }
	| ({ type: "modifier" } & Modifier);

export interface BuildingDef {
	/** Son de construction propre à ce bâtiment : remplace units.json > sounds.build pendant le chantier. */
	sounds?: { build?: string };
	/** Texte d'ambiance (roleplay), lu avec H dans la fiche du bâtiment (touche M). Les paragraphes sont séparés par un retour à la ligne. */
	lore?: string;
	label: string;
	cost: Cost;
	seconds: number;
	/** Ancienne écriture de l'effet { type: "food" } (la ferme). */
	producesFood?: boolean;
	/** Ce que le bâtiment apporte une fois construit. */
	effects?: BuildingEffect[];
	/** Condition pour que le bâtiment soit proposé : niveau du campement ({ townLevel: 2 }) et/ou condition d'histoire ({ if: { choice: "dispensaire" } }). */
	requires?: { townLevel?: number; if?: Condition };
}

export interface TownLevelDef {
	level: number;
	baseSupply: number;
	/** Nombre maximum de bâtiments par type à ce niveau de campement. */
	slots: Record<Id, number>;
	/** Capacité de stockage du campement par ressource ("*" = toutes les autres). Absent : aucune limite. */
	storage?: Record<Id, number>;
	/** Unités recrutables au campement dès ce niveau, sans bâtiment (ex. ["ouvrier"]). Leur prix : units.json > cost. */
	recruit?: Id[];
}

export interface JokerDef {
	label: string;
	description: string;
}

export interface ChoiceOptionDef {
	label: string;
	/** Identifiant transmis avec le signal event.done. */
	id?: Id;
	/** Option affichée uniquement si cette condition est vraie. */
	if?: Condition;
	effects?: RewardDef[];
	result?: string;
	/** Id d'un évènement (events.json) déclenché juste après ce choix. */
	next?: Id;
}

/** Évènement d'attaque. Pour ajouter un autre type d'évènement : l'ajouter à ce `union` puis à systems/events.ts. */
export interface AttackEventDef {
	type: "attack";
	title: string;
	text: string;
	enemy: Id;
	count: number;
	joker?: Id;
	flee?: { loseUnit?: Id };
	/** true : le combat commence tout de suite, sans le menu Combattre / Joker / Fuir. */
	direct?: boolean;
	/** Évènement déclenché selon l'issue du combat (après le bouton « Continuer » de fin de combat). */
	then?: { victory?: Id; defeat?: Id; fled?: Id; joker?: Id };
	/**
	 * Playlist (music.json) jouée pendant le combat. Absent : la playlist `combat` de music.json. `null` : la musique ne change pas.
	 * À la fin du combat, la musique « normale » reprend.
	 */
	music?: Id | null;
}

/** Évènement d'information : un texte, un bouton, aucune conséquence. */
export interface DialogEventDef {
	type: "dialog";
	title: string;
	text: string;
	/** Absent : un seul bouton « Continuer ». */
	options?: ChoiceOptionDef[];
	/** true : titre et texte sont aussi écrits dans le journal (touche J) : utile pour un tutoriel. */
	log?: boolean;
	/** Playlist (music.json) qui remplace la musique de la carte à l'ouverture. `null` ou "" : retour à la musique de la carte. */
	music?: Id | null;
}
/** Indice : une phrase dite et écrite dans le journal, sans dialogue (le temps ne s'arrête pas). `title` facultatif. */
export interface HintEventDef {
	type: "hint";
	title?: string;
	text: string;
	/** Comme pour un dialogue : change la musique de la carte. */
	music?: Id | null;
}
export type EventDef = AttackEventDef | DialogEventDef | HintEventDef;

/** Filtre sur les paramètres d'un signal : { paramètre: valeur, ou liste de valeurs acceptées }. */
export type SignalMatch = Record<string, string | number | (string | number)[]>;

/**
 * Objectifs possibles (un scénario en a une liste : `objectives`). Nouveau type : l'ajouter ici, puis dans systems/objectives.ts
 * (isMet, counting, describeItem). `id` : nom de l'objectif (défaut : son numéro dans la liste, « 1 », « 2 »…) ; il sert de mémoire
 * à la sauvegarde et de clé au texte de l'objectif dans src/locales/<langue>/scenarios.json (`objectives.<id>.text`).
 *
 * Objectifs d'ÉTAT (vérifiés à chaque tick) : build, survive, stock.
 * Objectifs COMPTÉS (un signal du jeu, voir systems/signals.ts) : recruit, defeat, reach, et `signal` (n'importe quel signal :
 * le futur lancement ou l'arrivée d'une expédition s'écrira ainsi, sans code, dès que le jeu émettra ces signaux).
 */
export type ObjectiveDef = { id?: Id; text?: string } & (
	| { type: "build"; building: Id; count?: number }
	| { type: "survive"; duration: number }
	| { type: "stock"; resource: Id; amount: number }
	| { type: "recruit"; unit: Id; count?: number }
	| { type: "defeat"; enemy?: Id; count?: number }
	| { type: "reach"; cell: string; unit?: Id }
	| { type: "signal"; on: string; match?: SignalMatch; count?: number }
);

/** Récompenses de fin de scénario. Nouveau type : l'ajouter ici puis dans systems/rewards.ts. */
export type RewardDef =
	| { type: "income"; resource: Id; amount: number; everySeconds: number }
	| { type: "joker"; joker: Id; count: number }
	| { type: "xp"; amount: number }
	| { type: "skipEvents"; prefix: string }
	| { type: "setChoice"; choice: Id; option: Id }
	| { type: "addScore"; score: Id; amount: number }
	/** Transforme une unité en une autre, en gardant sa progression (voir systems/transform.ts). */
	| { type: "transformUnit"; from: Id; to: Id }
	/** Des renforts arrivent au campement de la carte en cours (la métropole renvoie des ouvriers…) : voir systems/grant.ts. */
	| { type: "units"; kind: Id; count: number }
	/** Une commande de la métropole arrive tout de suite, même si une autre est déjà ouverte (data/json/orders.json) : voir systems/orders.ts. */
	| { type: "order"; order: Id }
	/** Change la musique de la carte (playlist de music.json ; null : retour à la musique habituelle). Rien à annoncer. */
	| { type: "music"; playlist: Id | null };

export interface ResourceNodeDef {
	id: Id;
	name: string;
	kind: Id;
	/** Case, ex. "B2" (lettre = colonne, chiffre = ligne). */
	cell: string;
	amount: number;
	/** Remplace data/json/resources.json > gatherSeconds pour ce gisement (ex. une mine riche : 5). */
	gatherSeconds?: number;
}

/**
 * Agrandissement de la carte par une phase : vers l'EST et le SUD seulement (les cases existantes gardent leur nom).
 * Voir engine/systems/mapGrowth.ts.
 */
export interface PhaseMapDef {
	/** Taille de la carte pendant cette phase (absolue, jamais plus petite que celle d'avant). */
	width: number;
	height: number;
	/** Vapeur des nouvelles cases inconnues, par zones (comme `veils` d'un scénario) ; sinon `defaultVeil` du scénario. */
	veils: { kind: Id; cells: string[] }[];
	/** Cases révélées d'emblée ("D1:D5"). */
	reveal: string[];
}

/** Une entrée de `terrain` ou de `tiles` d'une phase : comme dans un scénario. Un id déjà présent est REMPLACÉ ; `remove: true` le retire. */
export type PhaseEntry<T extends { id: Id }> = (T & { remove?: false }) | { id: Id; remove: true };

/**
 * Une phase d'une carte (src/data/phases/<scénario>/<n>[-nom].json) : ce qui change par-dessus scenarios/<scénario>.json.
 * Voir src/data/PHASES.md et engine/systems/phases.ts. `name` et `intro` (facultatifs) viennent de src/locales/<langue>/scenarios.json.
 */
export interface PhaseDef {
	/** Expéditions : `reset` remet les chances à 100 % ; `distance` change les fourchettes par type (sinon inchangées). */
	expeditions?: { reset?: boolean; distance?: Record<Id, [number, number]> };
	objectives: ObjectiveDef[];
	victory?: "all" | "any";
	events: ScenarioDef["events"];
	rewards: RewardDef[];
	/** Le scénario d'histoire que la phase lance quand ses objectifs sont atteints. */
	next: Id;
	/** Le scénario dont la fin fait passer à la phase suivante (défaut : `next`). */
	advanceOn?: Id;
	/** Gisements qui apparaissent sur la carte au début de la phase. */
	addResources: ResourceNodeDef[];
	/** La carte s'agrandit au début de cette phase. Absent : même taille. */
	map?: PhaseMapDef;
	/** Terrains ajoutés, remplacés (même id) ou retirés (remove) : voir terrain.ts. */
	terrain: PhaseEntry<import("./terrain").TerrainZone>[];
	/** Tuiles déclencheuses ajoutées, remplacées (même id) ou retirées (remove) : voir tileData.ts. */
	tiles: PhaseEntry<import("./tileData").TileTrigger>[];
	name?: string;
	intro?: string;
}

export interface ScenarioDef {
	/** Expédition : secondes avant l'échec (tout le monde rentre). */
	timeLimit?: number;
	/** Expédition gagnée : butin ajouté au stock de la base. */
	loot?: Cost;
	/** Le scénario dont la fin fait passer la carte à la phase suivante (défaut : `next`). Voir systems/phases.ts. */
	advanceOn?: Id;
	nextBy?: "expedition";
	/** Déduit du nom du fichier (.json/scenarios/base.json -> "base"). */
	id: Id;
	name: string;
	/** Colonnes (A..) et lignes (1..) de la carte. `size: 5` dans le JSON = carré 5 x 5 (converti par data/loader.ts). */
	width: number;
	height: number;
	/** Cases CONNUES au départ ("A1:E5", "F3"…). Absent : toute la carte est connue. Voir systems/discovery.ts. */
	discovered?: string[];
	/** Vapeur des cases inconnues, par zones (types dans data/json/veils.json). */
	veils?: { kind: Id; cells: string[] }[];
	/** Vapeur des cases inconnues qui ne sont dans aucune zone de `veils` (défaut : vapeur-legere). */
	defaultVeil?: Id;
	/** radius : nombre de cases autour de l'unité qui se découvrent aussi quand elle entre sur une case inconnue (0 = seulement la sienne). */
	exploration?: { radius?: number };
	town: string;
	/** Playlist (data/json/music.json) jouée sur cette carte. Absent : la playlist `default` de music.json. */
	music?: Id;
	/** Si présent, remplace la population de base du niveau de campement. */
	baseSupply?: number;
	/** Ce que donne chaque ferme sur cette carte. */
	fertility: { food: Id; perFarm: number };
	resources: ResourceNodeDef[];
	units: Record<Id, number>;
	/** Les objectifs du scénario (au moins un). Voir ObjectiveDef et systems/objectives.ts. */
	objectives: ObjectiveDef[];
	/** « all » (défaut) : il faut les accomplir TOUS ; « any » : un seul suffit. */
	victory?: "all" | "any";
	/**
	 * Évènements du scénario : à l'heure (`at`) OU sur un signal (`on`, `match`, `after`) : voir engine/systems/signals.ts.
	 * `after` : id(s) d'évènements qui doivent s'être déjà déclenchés. Un évènement ne se déclenche qu'une fois.
	 */
	events: {
		id: string;
		event: Id;
		at?: number;
		on?: string;
		match?: Record<string, string | number | (string | number)[]>;
		after?: Id | Id[];
		if?: Condition;
	}[];
	rewards: RewardDef[];
	next: Id | null;
	returnTo: Id;
}

/* ---------- Documentation (touche F1) : data/json/help.json ---------- */

/** Une ligne d'aide : un texte, ou un texte affiché seulement quand la condition `when` est vraie ("idle+canBuild+!atTown"). */
export type HelpLine = string | { when: string; text: string };
export interface HelpSectionDef {
	heading: string;
	lines: HelpLine[];
}
export interface HelpData {
	/** Texte de l'écran de départ. */
	intro: string;
	/** Mots réutilisés dans les phrases : {row} et {reach}. */
	words: Record<string, string>;
	noSelection: { title: string; sections: HelpSectionDef[] };
	unit: { title: string; sections: HelpSectionDef[] };
	/** Sections ajoutées à la fin de toute aide. */
	general: HelpSectionDef[];
}

export interface GameSettings {
	/** Active les codes de triche de la console du navigateur (addgold, addwood, event, win). */
	cheats: boolean;
	startScenario: Id;
	startStock: Stock;
	startJokers: Record<Id, number>;
	tickMs: number;
	timeScale: number;
	/** Échelle de temps du jeu et durée d'une distance (voir systems/distance.ts). Absent : 3 h par seconde, 1 jour par distance. */
	time?: { hoursPerSecond: number; daysPerDistance: number };
	pauseWhileMenuOpen: boolean;
	moveSeconds: number;
	/** rows : nombre maximum de combattants par ligne et par camp (le reste des ennemis attend en réserve). */
	combat: { variance: number; defendFactor: number; rows: { front: number; back: number }; permadeath?: boolean };
	autosave: { everySeconds: number; slots: number };
	logMax: number;
	audio: { enabled: boolean; volume: number; sampleVolume: number; hearOnlySelected: boolean; sampleEnvironments?: string[]; hearRange?: number; musicVolume?: number };
	speak: Partial<Record<SoundCue, boolean>>;
}

/** Une piste : un lien https:// (libre de droits, rien n'est embarqué) ou un nom de fichier de public/music. */
export interface MusicTrackDef {
	url: string;
	/** 0 à 1, multiplie le volume de la musique (équilibrer une piste trop forte). */
	volume?: number;
}
export interface MusicPlaylistDef {
	tracks: Id[];
	/** true : ordre aléatoire, refait à chaque tour de la liste. */
	shuffle?: boolean;
}
/** data/json/music.json */
export interface MusicData {
	tracks: Record<Id, MusicTrackDef>;
	playlists: Record<Id, MusicPlaylistDef>;
	/** Playlist jouée par défaut (quand rien d'autre ne le demande). */
	default?: Id;
	/** Playlist jouée pendant un combat (sauf si l'évènement en choisit une autre). */
	combat?: Id;
}

/** Tout le contenu du jeu, validé au démarrage par data/loader.ts. */
export interface GameData {
	/** Les phases des cartes : { scénario: { numéro: phase } } (src/data/phases, voir data/loadPhases.ts). */
	phases?: Record<Id, Record<number, PhaseDef>>;
	game: GameSettings;
	resources: Record<Id, ResourceDef>;
	foods: Record<Id, FoodDef>;
	units: Record<Id, UnitDef>;
	enemies: Record<Id, EnemyDef>;
	buildings: Record<Id, BuildingDef>;
	tools: Record<Id, ToolDef>;
	help: HelpData;
	town: TownLevelDef[];
	jokers: Record<Id, JokerDef>;
	events: Record<Id, EventDef>;
	scenarios: Record<Id, ScenarioDef>;
	/** Compétences de combat (data/json/skills.json). */
	skills: Record<Id, SkillDef>;
	/** Barèmes de progression des héros (data/json/progression.json). */
	progression: ProgressionDef;
	/** Musique en streaming (data/json/music.json). */
	music: MusicData;
}

/* ============================================================
 * 2. ÉTAT (modifié pendant la partie, écrit dans les sauvegardes)
 *    RÈGLE : uniquement des données simples (pas de fonctions, pas de classes) -> JSON.
 * ============================================================ */

export type HarvestPhase = "toResource" | "gathering" | "toTown";

/** Cycle de récolte : aller à la ressource -> récolter -> rapporter au campement -> recommencer. */
export interface HarvestTask {
	type: "harvest";
	resourceId: Id;
	phase: HarvestPhase;
	timer: number;
	duration: number;
}

/** Construction : l'unité reste sur la case du campement jusqu'à la fin. */
export interface BuildTask {
	/** "toSite" : en route vers le lieu de construction (coût déjà payé) ; "working" ou absent : au travail. */
	phase?: "toSite" | "working";
	type: "build";
	building: Id;
	timer: number;
	duration: number;
}

/** Nouveau type de tâche : l'ajouter ici puis dans systems/units.ts. */
/** Au poste dans un bâtiment d'artisanat (voir systems/craft.ts). `waiting` : la raison de l'attente a déjà été dite. */
export interface CraftTask {
	type: "craft";
	building: Id;
	timer: number;
	duration: number;
	waiting?: boolean;
}

export type Task = HarvestTask | BuildTask | CraftTask;

/** Un lieu découvert par une exploration (systems/expeditions.ts). */
export interface ExpeditionSite {
	id: Id;
	search: Id;
	kind: Id;
	distance: number;
	scenario?: Id;
	resource?: Id;
	amount?: number;
}
export interface Exploration {
	search: Id;
	timer: number;
	duration: number;
	unit: Unit;
}
/** Un petit gisement exploité à distance : des ouvriers livrent, sans changer de carte. */
export interface Deposit {
	id: Id;
	kind: Id;
	resource: Id;
	left: number;
	distance: number;
	timer: number;
	workers: Unit[];
}

export interface Carrying {
	kind: Id;
	amount: number;
}

export interface Unit {
	id: string;
	kind: Id;
	name: string;
	cell: Cell;
	/** Cases restantes ; la première est le pas en cours. */
	path: Cell[];
	/** Secondes restantes pour finir le pas en cours. */
	stepLeft: number;
	carrying: Carrying | null;
	task: Task | null;
	/** Outils équipés (ids de tools.json), un par emplacement. */
	tools: Id[];
	/** Groupe militaire de l'unité (voir systems/groups.ts) ; absent ou null = unité seule. */
	groupId?: Id | null;
	/** Héros : niveau, expérience, rangs de l'arbre (voir systems/heroes/state.ts). */
	hero?: HeroState;
	/** Genre de l'unité, tiré à sa création (voir engine/gender.ts). Absent (vieilles sauvegardes) : masculin. */
	gender?: Gender;
	/** Points de vie perdus au combat (voir systems/health.ts). Absent : indemne. */
	wounds?: number;
}

export interface ResourceNode {
	id: Id;
	name: string;
	kind: Id;
	cell: Cell;
	amount: number;
	/** Gisement rouvert par un bâtiment « reopen » (voir systems/nodes.ts). */
	reopened?: boolean;
	/** Remplace le temps de récolte de la ressource et du scénario (ex. un puits plus rapide). */
	gatherSeconds?: number;
}

/** Un groupe militaire : 1 à 4 unités qui se déplacent et combattent ensemble (voir systems/groups.ts). Ses membres sont les unités dont `groupId` vaut son id. */
export interface Group {
	id: Id;
	/** Numéro stable : sert à l'id et au nom par défaut « Groupe 3 ». */
	number: number;
	/** Nom donné par la joueuse ; null = nom par défaut. */
	name: string | null;
}

/** Une carte (un scénario en cours ou terminé). */
export interface WorldState {
	expedition?: Id; // type d'expédition qui a créé cette carte
	garrison?: boolean; // carte conquise, gardée par ses troupes
	found?: ExpeditionSite[];
	explorations?: Exploration[];
	deposits?: Deposit[];
	odds?: Record<Id, number>; // chance de réussite par type d'expédition (absent : valeur de départ)
	ranges?: Record<Id, [number, number]>; // distances fixées par les phases
	siteSeq?: number;
	id: Id;
	time: number;
	town: Cell;
	townLevel: number;
	/** Libellés des cases connues ("A1", "B1"…). Les autres sont inconnues. */
	discovered: string[];
	/** Case inconnue -> type de vapeur qui la cache (data/json/veils.json). Une case sans entrée n'a pas de vapeur. */
	veils: Record<Id, Id>;
	resources: ResourceNode[];
	units: Unit[];
	/** Un id par bâtiment construit ("ferme", "ferme", "caserne"…). */
	buildings: Id[];
	/** Le stock de CETTE carte : chaque carte a le sien (une expédition part avec ce qu'on lui donne). */
	stock: Stock;
	/** Évènements déjà déclenchés. */
	fired: string[];
	/** Numéro de la phase en cours (voir systems/phases.ts). Facultatif : absent = phase 1. */
	phase?: number;
	/** Valeur de `time` au début de la phase en cours : `at` et `survive` des phases comptent depuis là (engine/phaseTime.ts). */
	phaseStart?: number;
	/** Le scénario est terminé (objectifs accomplis selon `victory`). */
	objectiveDone: boolean;
	/** Ids des objectifs déjà accomplis : un objectif accompli le reste (le stock peut baisser ensuite). Facultatif : absent dans les anciennes sauvegardes. */
	objectivesDone?: string[];
	/** Compteurs des objectifs comptés (recruit, defeat, reach, signal) : id de l'objectif -> nombre de fois. Facultatif comme ci-dessus. */
	objectiveProgress?: Record<string, number>;
	/** Index de l'unité sélectionnée dans `units`, ou null si aucune. */
	selected: number | null;
	/** Id du groupe sélectionné (`selected` est alors null), ou null. Voir systems/groups.ts. */
	selectedGroup?: Id | null;
	/** Les groupes militaires de la carte. */
	groups?: Group[];
	/** Améliorations achetées sur cette carte (ids de tools.json) : voir systems/upgrades.ts. */
	upgrades?: Id[];
	/** File de recrutement du campement (un par un, dans l'ordre) : voir systems/recruit.ts. */
	recruits?: { kind: Id; timer: number; duration: number }[];
}

/**
 * Un monde en mémoire = son état + sa définition (le JSON du scénario).
 * `def` n'est PAS sauvegardé : au chargement on le recolle depuis les données (save/serialize.ts).
 */
export interface World extends WorldState {
	def: ScenarioDef;
}

export interface Place {
	id: string;
	label: string;
	cell: Cell;
}

/** Revenu régulier (ex. les 10 or/minute d'un scénario terminé). */
export interface Income {
	id: string;
	source: string;
	resource: Id;
	amount: number;
	everySeconds: number;
	timer: number;
}

export interface GameState {
	version: number;
	currentId: Id;
	worlds: Record<Id, World>;
	/** Alias du stock de la carte en cours (world.stock) : posé par bindStock() dans state.ts, jamais sauvegardé à part. */
	stock: Stock;
	/** Jokers restants : { viande: 1, cadeau: 1 }. */
	jokers: Record<Id, number>;
	incomes: Income[];
	/** Historique (le plus ancien d'abord). */
	log: string[];
	/** Secondes de jeu écoulées (hors pauses). */
	playTime: number;
	/** Choix et jauges de l'histoire ; absent dans les anciennes sauvegardes. */
	story?: StoryState;
	/** Convois de commerce en route (systems/trade.ts). Ils avancent quelle que soit la carte en cours. */
	convoys?: Convoy[];
	convoySeq?: number;
	/** Commandes de la métropole : chrono caché et commandes ouvertes (systems/orders.ts). */
	orders?: OrdersState;
	/** Prix des partenaires : { partenaire: { ressource: 1 = normal } } ; plus bas quand on a trop vendu. */
	market?: Record<Id, Record<Id, number>>;
}

/** Un convoi de commerce : il part avec `give`, arrive chez le partenaire, et revient avec `take` pour la carte `home`. */
export interface Convoy {
	id: Id;
	partner: Id;
	home: Id;
	give: Record<Id, number>;
	take: Record<Id, number>;
	phase: "out" | "back";
	timer: number;
	outSeconds: number;
	backSeconds: number;
	/** Convoi d'une COMMANDE (aller simple, rien ne revient) : le numéro de la commande. */
	orderSeq?: number;
}

/** Une commande ouverte : ce qui est demandé et le temps qui reste (en secondes de jeu, compté sur la base). */
export interface OpenOrder {
	seq: number;
	id: Id;
	items: Record<Id, number>;
	units: Record<Id, number>;
	left: number;
	sent?: boolean;
	delayed?: boolean;
}

export interface OrdersState {
	/** Secondes avant la prochaine commande automatique ; null = pas encore tiré. */
	next: number | null;
	seq: number;
	open: OpenOrder[];
}

/* ============================================================
 * Dialogues, évènements et vue
 * ============================================================ */

export interface PromptOption {
	label: string;
	run: () => void;
}
/**
 * Panneau d'information consultable pendant un dialogue sans y répondre (ex. journal du combat, liste des ennemis).
 * `key` : la touche qui l'ouvre ; `lines` est calculé à l'ouverture, donc toujours à jour.
 */
export interface PromptInfo {
	key: string;
	label: string;
	title: string;
	lines: () => string[];
}
/** Dialogue bloquant du moteur (évènement, combat…). Le jeu est arrêté tant qu'il est ouvert. */
export interface Prompt {
	title: string;
	text: string;
	options: PromptOption[];
	infos?: PromptInfo[];
}
export interface PromptView {
	title: string;
	text: string;
	options: string[];
	infos: { key: string; label: string }[];
}

/** Messages que le moteur envoie à l'interface (voix, sons). */
export type GameEvent =
	/** Retour direct à une action du joueur : lu par NVDA. */
	| { type: "speak"; text: string; log?: boolean }
	/** Évènement de fond : son, + voix seulement si game.json > speak[cue]. */
	| { type: "note"; text: string; cue: SoundCue; quiet?: boolean }
	| { type: "cue"; cue: SoundCue }
	/** Son (fichier de public/sounds) joué une fois ; x = colonne, pour le panoramique stéréo. */
	| { type: "sample"; name: string; x?: number }
	/** La musique de fond change : playlist de music.json, ou null pour le silence. */
	| { type: "music"; playlist: Id | null };

/* ---------- 3. VUE ---------- */

export interface UnitView {
	id: string;
	name: string;
	kind: Id;
	cell: Cell;
	moving: boolean;
	activity: Activity;
	status: string;
	selected: boolean;
	/** Vrai pour l'unité sélectionnée, ou un membre du groupe sélectionné : on l'entend en plein volume. */
	inSelection: boolean;
	sounds: UnitSounds;
}

/** Un son d'ambiance lié au terrain (ex. la rivière) : on l'entend en s'approchant de ses cases. */
export interface AmbientView {
	key: string;
	sound: string;
	cells: Cell[];
	/** Distance (en cases) à partir de laquelle on ne l'entend plus. */
	range: number;
}

export interface GameView {
	scenarioName: string;
	width: number;
	height: number;
	/** Cases encore inconnues (libellés) : la carte visuelle les laisse vides. */
	unknownCells: string[];
	time: number;
	stock: Stock;
	stockText: string;
	supplyText: string;
	paused: boolean;
	/** Vrai quand le temps est arrêté (pause, dialogue ou menu ouvert). */
	frozen: boolean;
	objective: string;
	town: Cell;
	buildings: Id[];
	resources: { id: Id; name: string; kind: Id; cell: Cell; amount: number }[];
	units: UnitView[];
	selected: UnitView | null;
	/** D'où l'on écoute : l'unité sélectionnée, sinon le premier membre du groupe sélectionné, sinon null. */
	listener: Cell | null;
	/** Mode curseur : la case ciblée, ou null. */
	cursor: Cell | null;
	/** Sons d'ambiance des terrains DÉCOUVERTS. */
	ambient: AmbientView[];
	prompt: PromptView | null;
	log: string[];
}
