/*
 * PANNEAU DES OPTIONS (Échap > Options…) — une ligne par option (engine/optionsMenu.ts > optionRows), puis « Fermer ».
 *
 * Les options sont des boutons dans le même modal que les autres choix. À l'ouverture, le titre, le chapo et le premier bouton
 * sont annoncés ensemble ; Tab ne parcourt que les boutons et les flèches haut/bas incluent le titre et le chapo.
 *
 * Clavier : flèches haut / bas (Début, Fin) passent d'une ligne à l'autre, flèches gauche / droite CHANGENT la valeur de la ligne
 * (`onAdjust`). Le nom accessible du bouton reste stable ; la valeur actuelle est sa description, et un changement annonce
 * uniquement la nouvelle valeur dans la région vocale. Les graduations sont pour le regard (`visual`, aria-hidden).
 * Composant « bête » : aucune règle, il affiche les lignes et transmet les flèches. Il se redessine quand les options ou la langue changent.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { Game } from '../engine/game';
import { optionRows } from '../engine/optionsMenu';
import { useT } from '../i18n/react';
import { Modal, type ModalItem } from './Modal';

const CHOICES = { display: 'flex', flexWrap: 'wrap', gap: '0.8rem', marginTop: '0.2rem', color: 'var(--mut)' } as const;
const CURRENT = { color: 'var(--ac)', fontWeight: 700, textDecoration: 'underline' } as const;

export function OptionsDialog({ game, onClose }: { game: Game; onClose: () => void }) {
  const t = useT(); // le panneau suit la langue en cours
  const subscribe = useCallback((notify: () => void) => game.options.subscribe(() => notify()), [game]);
  useSyncExternalStore(subscribe, () => game.options.get()); // se redessine quand une option change
  const rows = optionRows(game);

  const items: ModalItem[] = [
    ...rows.map((row) => ({
      label: row.label,
      description: row.description,
      visual: (
        <span style={CHOICES}>
          {row.choices.map((c, k) => (
            <span key={k} style={c.current ? CURRENT : undefined}>{c.text}</span>
          ))}
        </span>
      ),
    })),
    { label: t('dialogs:close') },
  ];

  return (
    <Modal
      menu
      title={t('options:title')}
      text={t('options:text')}
      items={items}
      onSelect={(i) => {
        if (i === rows.length) onClose(); // Entrée sur une option ne fait rien : seules les flèches la changent
      }}
      onAdjust={(i, delta) => rows[i]?.change(delta)} // sur « Fermer » (i = rows.length) : rien
    />
  );
}
