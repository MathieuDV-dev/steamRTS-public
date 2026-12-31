/*
 * BILAN DE COMBAT — le résumé dit et écrit dans le journal (touche J) à la fin d'un combat.
 *
 * « Bilan : 4 tours. Fusillier 1, 12 points de vie sur 25. Fantassin 1, à terre. Tous les ennemis sont vaincus. »
 * Une phrase courte par unité (NVDA marque une pause à chaque point). Logique PURE : elle ne lit que l'état du combat.
 * Les points de vie sont ceux de la fin du combat : ils ne se conservent pas ensuite (voir combat.ts), le bilan est donc
 * le seul endroit où on les retrouve. Pendant le combat, A = mes troupes, E = ennemis, J = journal du combat.
 */
import type { CombatOutcome, CombatState } from "../combat";
import { t } from "../../i18n";

const alive = <T extends { hp: number }>(list: T[]): T[] => list.filter((f) => f.hp > 0);

export function battleRecap(c: CombatState, outcome: CombatOutcome): string[] {
	const lines = [t("recap:turns", { count: c.turn })];
	for (const f of c.allies) lines.push(f.hp > 0 ? t("recap:hp", { name: f.name, count: f.hp, max: f.maxHp }) : t("recap:down", { name: f.name }));

	const standing = alive(c.foes);
	if (standing.length === 0) lines.push(t("recap:foesNone"));
	else {
		lines.push(t(outcome === "victory" ? "recap:foesRemain" : "recap:foesHold", { count: standing.length }));
		for (const f of standing) lines.push(t("recap:hp", { name: f.name, count: f.hp, max: f.maxHp }));
	}
	return lines;
}
