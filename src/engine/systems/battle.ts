/*
 * SYSTÈME : DÉROULÉ D’UN COMBAT — relie la logique pure (combat.ts) aux dialogues du jeu.
 * L’état du combat vit dans des variables locales (closures) : il n’est pas sauvegardé, car on ne
 * sauvegarde pas pendant un dialogue.
 *
 * ANNONCE (NVDA) : le dialogue du combat est « silencieux » (voir ui/Modal.tsx) ; la région vocale (événement 'speak')
 * dit, dans l’ordre :
 *   - au DÉBUT du combat, une fois : la situation complète (alliés, ennemis, par ligne), « Le combat commence ! »
 *   - à CHAQUE tour : ce qui vient de se passer (« Fantassin 1 attaque Loup 1. 8 dégâts. Loup 1 est mort. »),
 *     puis « Tour 2, Ouvrier 1. », puis NVDA lit le bouton qui a le focus (« Attaquer »).
 *   - au choix de la cible : rien de plus (NVDA lit la cible qui prend le focus) ; le dernier bouton est « Retour ».
 * La situation à tout moment : touches E (ennemis) et A (mes troupes) ; le journal complet : touche J.
 *
 * Menu du tour : Attaquer (puis la cible, ou Retour) · Défendre · Fuir (met fin au combat).
 * Les points de vie perdus restent après le combat (systems/health.ts). Ceux des ennemis aussi après une défaite sur une
 * tuile (systems/events.ts).
 */
import { battleRecap } from "./battleRecap";
import { applyCombatHealth } from "./health";
import { combatXpLines } from "./heroes/xp";
import { chooseDefense, continueWith, eventOrigin, type Defense } from "./defense";
import { signal } from "./signals";
import type { GameContext } from "../context";
import { answerCombat, combatPrompt, combatStatus, createCombat, listFighters, staminaLine, type CombatOutcome, type Fighter } from "../combat";
import type { Id, PromptInfo } from "../types";
import { t } from "../../i18n";

/**
 * Les marqueurs « Tour 2. » sont dans le journal (touche J) mais inutiles à entendre : le tour est annoncé à part.
 * On les reconnaît en les refaisant (et non par une expression régulière : le mot « Tour » change avec la langue).
 */
const isTurnMarker = (turn: number, line: string): boolean => {
	for (let n = 1; n <= turn; n++) if (line === t("combat:turnLine", { n })) return true;
	return false;
};

/**
 * `music` : la playlist du combat (music.json). Absent : celle de music.json > combat. `null` : la musique ne change pas.
 * `foeHp` : points de vie des ennemis restés d'un combat perdu (absent : ennemis indemnes).
 * Elle se coupe à la fin du combat (victoire ou fuite) et la musique « normale » reprend (voir Game.music).
 */
type OnEnd = (outcome: CombatOutcome, foes: Fighter[]) => void;

export function startBattle(ctx: GameContext, enemyId: Id, count: number, onEnd?: OnEnd, music?: Id | null, foeHp?: number[]): void {
	const playlist = music === undefined ? (ctx.data.music?.combat ?? null) : music;
	// Qui défend ? (le choix éventuel du groupe est dans systems/defense.ts), puis le combat proprement dit.
	chooseDefense(ctx, eventOrigin(ctx), (defense) => {
		const combat = createCombat([], ctx.data, enemyId, count); // les ennemis seuls
		if (foeHp) combat.foes.forEach((f, i) => (f.hp = foeHp[i] ?? f.hp));
		runBattle(ctx, enemyId, count, onEnd, defense, combat.foes, playlist);
	});
}

/** Le combat d'un groupe. `carriedFoes` : les ennemis d'un combat précédent, qui gardent leurs points de vie. */
function runBattle(
	ctx: GameContext,
	enemyId: Id,
	count: number,
	onEnd: OnEnd | undefined,
	defense: Defense,
	carriedFoes: Fighter[],
	music: Id | null,
): void {
	ctx.setMusic?.("battle", music); // la musique de combat (un autre groupe qui reprend après une défaite la remet)
	const settings = ctx.data.game.combat;
	const combat = createCombat(defense.units, ctx.data, enemyId, count);
	combat.foes = carriedFoes; // groupe suivant ou nouvelle visite : les ennemis n'ont pas guéri

	/** Panneaux consultables à chaque dialogue du combat. */
	const infos: PromptInfo[] = [
		{
			key: "j",
			label: t("battle:log"),
			title: t("battle:log"),
			lines: () => [...combat.history].reverse(),
		},
		{ key: "e", label: t("battle:foesLabel"), title: t("battle:foesTitle"), lines: () => listFighters(combat, "foes", settings) },
		{ key: "a", label: t("battle:allies"), title: t("battle:allies"), lines: () => listFighters(combat, "allies", settings) },
	];

	/** Nombre d’entrées du journal déjà dites à voix haute. */
	let spoken = 0;
	/** Entrées écrites depuis la dernière annonce (sans les marqueurs de tour). */
	const newEntries = (): string[] => {
		const lines = combat.history.slice(spoken).filter((l) => !isTurnMarker(combat.turn, l));
		spoken = combat.history.length;
		return lines;
	};
	const speakAll = (lines: string[]) => lines.forEach((text) => ctx.emit({ type: "speak", text, log: false }));

	let started = false;
	/** Affiche le choix du tour en cours et l'annonce. */
	const showTurn = () => {
		const p = combatPrompt(combat, settings);
		if (!combat.choosingTarget) {
			const situation = started ? [] : [combatStatus(combat, settings)]; // la situation complète : une seule fois, au début
			started = true;
			const stamina = staminaLine(combat.allies[combat.actor]); // seulement les héros
			speakAll([...situation, ...newEntries(), `${p.title}.`, ...(stamina ? [stamina] : [])]);
		}
		ctx.ask({
			title: p.title,
			text: p.text,
			options: p.options.map((label, i) => ({ label, run: () => answer(i) })),
			infos,
		});
	};

	/** Applique la réponse du joueur, joue les sons, puis continue ou conclut. */
	const answer = (index: number) => {
		const outcome = answerCombat(combat, index, settings, () => ctx.rng());
		if (outcome !== "fled") ctx.emit({ type: "cue", cue: "hit" });
		for (const name of combat.sounds.splice(0)) ctx.emit({ type: "sample", name });
		if (!outcome) return showTurn();
		if (outcome !== "defeat") ctx.setMusic?.("battle", null); // gagné ou fui : la musique normale reprend tout de suite
		const title = outcome === "victory" ? t("battle:victory") : outcome === "defeat" ? t("battle:defeat") : t("battle:fled");
		speakAll([...newEntries(), title]);
		const recap = [...battleRecap(combat, outcome), ...applyCombatHealth(ctx, combat)];
		ctx.emit({ type: "speak", text: recap.join(" ") }); // dit une fois, et gardé dans le journal (touche J)
		const gains =
			outcome === "victory"
				? combatXpLines(
						ctx,
						combat.allies.flatMap((f) => (f.unitId ? [f.unitId] : [])),
						enemyId,
						count,
					)
				: []; // l'expérience des héros qui ont combattu
		if (gains.length) ctx.emit({ type: "speak", text: gains.join(" ") });
		if (outcome !== "fled") ctx.emit({ type: "cue", cue: outcome === "victory" ? "win" : "lose" });
		ctx.ask({
			title,
			text: [...combat.messages, ...recap, ...gains].join(" "),
			options: [{ label: t("common:continue"), run: () => finish(outcome) }],
			infos,
		});
	};

	/** Fin du combat : après une défaite, un autre groupe peut reprendre (sans renfort) ; sinon l'issue est celle de l'évènement. */
	const finish = (outcome: CombatOutcome) => {
		if (outcome !== "defeat") {
			signal(ctx, "combat.end", { outcome, enemy: enemyId }); // évènements à signal et objectifs comptés (systems/signals.ts)
			return onEnd?.(outcome, combat.foes);
		}
		const standing = combat.foes.filter((f) => f.hp > 0).length;
		const extra = t("recap:foesHold", { count: standing });
		continueWith(
			ctx,
			defense,
			extra,
			(next) => runBattle(ctx, enemyId, count, onEnd, next, combat.foes, music),
			() => {
				ctx.setMusic?.("battle", null); // personne ne reprend : le combat est perdu, la musique normale revient
				signal(ctx, "combat.end", { outcome, enemy: enemyId });
				onEnd?.(outcome, combat.foes);
			},
		);
	};

	showTurn(); // situation, « Le combat commence ! », « Tour 1, … »
}
