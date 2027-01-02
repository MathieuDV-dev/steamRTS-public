/*
 * COMMANDES D'INFORMATION : ce que lisent les touches I, O, L, E, T et 5. Aucune modification de l'état.
 */
import type { GameContext } from '../context';
import { describeActivity, describeCell, describeJokers, describeLook, describeObjective, describeStock } from '../describe';
import { cellLabel } from '../grid';
import { describeUnknownAround } from '../systems/discovery';
import { describeOrdersNow } from '../systems/orders';
import { describeSupply } from '../systems/supply';
import { selectedUnit } from './orders';
import { t } from '../../i18n';

export type InfoKind = 'inventory' | 'objective' | 'look' | 'units' | 'time' | 'cell';

export function info(ctx: GameContext, kind: InfoKind): void {
  const w = ctx.world;
  switch (kind) {
    case 'inventory':
      return ctx.say(`${describeStock(ctx)} ${describeSupply(ctx)} ${describeJokers(ctx)}`);
    case 'objective':
      return ctx.say([describeObjective(ctx), describeOrdersNow(ctx)].filter(Boolean).join(' '));
    case 'look':
      return ctx.say(describeLook(ctx));
    case 'units':
      return ctx.say(w.units.length ? w.units.map((u) => t('describe:units.line', { name: u.name, cell: cellLabel(u.cell), activity: describeActivity(ctx, u) })).join('. ') + '.' : t('common:noUnits'));
    case 'time':
      return ctx.say(t('describe:time', { duration: t('common:seconds', { count: Math.floor(w.time) }) }));
    case 'cell': {
      // Touche 5 : la case, puis les cases inconnues tout autour (« Attention, case inconnue au sud. »).
      const cell = selectedUnit(ctx)?.cell ?? w.town;
      const around = describeUnknownAround(w, cell);
      return ctx.say(`${describeCell(ctx, cell)}${around ? `. ${around}` : ''}`);
    }
  }
}
