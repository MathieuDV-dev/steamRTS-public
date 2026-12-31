/* PRÉPARATION D'UNE EXPÉDITION — même principe que le panneau des options : une ligne par choix, gauche / droite pour la quantité. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatCost } from '../engine/describe';
import { adjustCargo, cargoLines, emptyCargo, initialCargo, launchSite, requiredText, siteName, type CargoLine } from '../engine/systems/expeditions';
import { useT } from '../i18n/react';
import { Modal } from './Modal';

/** `target` : l'id du lieu découvert (world.found). */
export function AdventureDialog({ game, target, onClose, onSent }: { game: Game; target: string; onClose: () => void; onSent: () => void }) {
  const t = useT();
  const site = game.world.found?.find((s) => s.id === target);
  const [cargo, setCargo] = useState(() => (site ? initialCargo(game, site) : emptyCargo()));
  if (!site) return null;
  const lines = cargoLines(game, cargo, site);

  const name = (l: CargoLine): string => {
    if (l.section === 'units') return game.data.units[l.id].label;
    if (l.section === 'resources') return game.data.resources[l.id].label;
    const b = game.data.buildings[l.id];
    return t('expeditions:buildingLabel', { label: b.label, cost: formatCost(game, b.cost) });
  };

  const required = requiredText(game, site);
  const help = [
    required ? t('expeditions:required', { items: required }) : '',
    site.scenario ? '' : t('expeditions:idleOnly'),
    t('expeditions:help'),
  ].filter(Boolean).join(' ');

  const send = () => {
    let sent = false;
    game.runInstant(() => {
      sent = launchSite(game, target, cargo);
      if (sent) game.planner.begin();
    });
    if (sent) onSent();
  };

  return (
    <Modal
      menu
      title={t('expeditions:prepare', { place: siteName(game, site) })}
      text={help}
      items={[
        ...lines.map((l) => ({
          label: t(l.min > 0 ? 'expeditions:lineRequired' : 'expeditions:line', { section: t(`expeditions:section.${l.section}`), label: name(l), value: cargo[l.section][l.id] ?? 0, max: l.have }),
        })),
        { label: t('expeditions:send') },
        { label: t('dialogs:close') },
      ]}
      onSelect={(i) => {
        if (i === lines.length) send();
        else if (i === lines.length + 1) onClose();
      }}
      onAdjust={(i, delta) => {
        const line = lines[i];
        if (!line) return;
        const next = adjustCargo(cargo, line, delta);
        setCargo(next);
        game.emit({ type: 'speak', text: String(next[line.section][line.id] ?? 0), log: false });
      }}
    />
  );
}
