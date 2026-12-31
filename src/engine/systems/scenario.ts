/*
 * SYSTÈME : FIN DE SCÉNARIO
 *
 * Quand les objectifs sont atteints (tous, ou un seul selon `victory` : voir objectives.ts) :
 *   1. les RÉCOMPENSES du scénario sont appliquées (revenu, joker… : voir rewards.ts) ;
 *   2. un dialogue annonce la suite ;
 *   3. on passe au scénario `next`, ou sinon on retourne à `returnTo`.
 * Rien n'est codé en dur pour un scénario particulier : tout vient du JSON.
 */
import { bringBack } from './expeditions';
import type { GameContext } from '../context';
import { describeObjective } from '../describe';
import { createWorld } from '../state';
import { updateObjectives } from './objectives';
import { enterNextPhase } from './phases';
import { applyReward, describeRewards } from './rewards';
import type { World } from '../types';
import { t } from '../../i18n';

export function checkObjective(ctx: GameContext): void {
  const w = ctx.world;
  if (!w.objectiveDone && updateObjectives(ctx, w)) completeScenario(ctx, w);
}

/** Déclenche la victoire du scénario en cours (codes de triche). Retourne false si elle l'est déjà. */
export function forceWin(ctx: GameContext): boolean {
  if (ctx.world.objectiveDone) return false;
  completeScenario(ctx, ctx.world);
  return true;
}

function completeScenario(ctx: GameContext, w: World): void {
  w.objectiveDone = true;
  ctx.emit({ type: 'cue', cue: 'win' });
  const def = w.def;
  const next = def.next ? ctx.data.scenarios[def.next] : null;
  for (const r of def.rewards) applyReward(ctx, r, def);
  if (def.nextBy === "expedition") {
    ctx.ask({
      title: t('endScenario:titleDone'),
      text: [t('expeditions:searchNext'), describeRewards(ctx, def)].filter(Boolean).join(' '),
      options: [{ label: t('common:continue'), run: () => undefined }],
    });
    return;
  }

  const text = [next ? t('endScenario:announceNext', { name: next.name }) : t('endScenario:announceBack', { name: ctx.data.scenarios[def.returnTo].name }), describeRewards(ctx, def)]
    .filter(Boolean)
    .join(' ');

  ctx.ask({
    title: next ? t('endScenario:titleNext') : t('endScenario:titleDone'),
    text,
    options: [
      {
        label: t('common:continue'),
        run: () => {
          if (next) {
            ctx.state.worlds[next.id] = createWorld(next, ctx.data, () => ctx.rng());
            ctx.state.currentId = next.id;
            ctx.say(t('endScenario:started', { name: next.name, count: ctx.world.units.length, town: next.town, objective: describeObjective(ctx) }));
          } else {
            bringBack(ctx, w, def.returnTo);
            ctx.state.currentId = def.returnTo;
            const phaseText = enterNextPhase(ctx, def); // la base passe-t-elle à la phase suivante ? (voir phases.ts) ; '' sinon
            const name = ctx.world.def.name;
            const objective = [phaseText, describeObjective(ctx)].filter(Boolean).join(' ');
            if (phaseText) {
              // Nouvelle phase : son introduction mérite un dialogue (qui est lu à voix haute : pas besoin de le dire en plus).
              ctx.ask({ title: t('endScenario:titleBack', { name }), text: objective, options: [{ label: t('common:continue'), run: () => undefined }] });
            } else ctx.say(t('endScenario:back', { name, objective }));
          }
        },
      },
    ],
  });
}
