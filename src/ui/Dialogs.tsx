/*
 * Dialogues spécialisés (tous construits sur <Modal> sauf la saisie de texte) :
 *  FlowsDialog   tableau des flux de ressources (touche F)
 *  ListDialog    liste parcourable ligne par ligne (journal, journal du combat, ennemis, troupes)
 *  JournalDialog historique complet des messages (touche J)
 *  HelpDialog    aide contextuelle (touche F1)
 *  TextDialog    saisie d'un texte (nom d'une sauvegarde)
 * Les textes sont dans src/locales/<langue>/dialogs.json ; chaque composant relit la langue en cours (useT).
 */
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { FlowRow } from '../engine/flows';
import type { HelpDoc } from '../engine/help';
import { useT } from '../i18n/react';
import { Modal } from './Modal';

/** Listes sans puces : NVDA lisait « puce » devant chaque ligne. */
const PLAIN_LIST = { listStyle: 'none', paddingLeft: 0 } as const;

/** Le bouton « Fermer » des dialogues, dans la langue en cours. */
function useCloseItems() {
  const t = useT();
  return [{ label: t('dialogs:close') }];
}

/** Résumé lu à l'ouverture + vrai tableau navigable avec NVDA (Ctrl+Alt+flèches). */
export function FlowsDialog({ rows, onClose }: { rows: FlowRow[]; onClose: () => void }) {
  const t = useT();
  const close = useCloseItems();
  // Une phrase par ligne (chacune finit par un point), puis la phrase qui renvoie au tableau.
  const summary = rows.length
    ? `${rows.map((r) => t('dialogs:flows.row', { direction: r.direction, source: r.source, quantity: r.quantity, next: r.next })).join(' ')} ${t('dialogs:flows.seeTable')}`
    : t('dialogs:flows.none');
  return (
    <Modal title={t('dialogs:flows.title')} text={summary} items={close} onSelect={onClose}>
      {rows.length > 0 && (
        <table>
          <caption>{t('dialogs:flows.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('dialogs:flows.colDirection')}</th><th scope="col">{t('dialogs:flows.colSource')}</th><th scope="col">{t('dialogs:flows.colQuantity')}</th>
              <th scope="col">{t('dialogs:flows.colFrequency')}</th><th scope="col">{t('dialogs:flows.colNext')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}><td>{r.direction}</td><td>{r.source}</td><td>{r.quantity}</td><td>{r.frequency}</td><td>{r.next}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

/**
 * Liste parcourable, SANS pollution : dialogue silencieux (ni « dialogue », ni titre, ni description), posé dans le jeu.
 * Chaque ligne est un élément de liste <li> FOCALISABLE : flèches haut/bas (Début, Fin, Page précédente/suivante : 10 lignes)
 * passent de ligne en ligne, et NVDA lit le texte de la ligne qui a le focus (braille compris), quel que soit son mode.
 * À l'ouverture NVDA dit une seule fois : « Ennemis liste de 2 éléments Loup 1, … » (nom, nombre, première ligne).
 * Ne PAS utiliser <p> ou <div> pour les lignes : NVDA n'y lit que le rôle (« paragraphe »).
 */
export function ListDialog({ title, text, lines, label, onClose }: { title: string; text?: string; lines: string[]; label?: string; onClose: () => void }) {
  const t = useT();
  const close = useCloseItems();
  const list = useRef<HTMLUListElement>(null);
  const rows = lines.length ? lines : [t('dialogs:nothing')];

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => {
      e.preventDefault();
      e.stopPropagation(); // la liste gère ses flèches : le dialogue ne doit pas déplacer le focus vers les boutons
      items[Math.max(0, Math.min(items.length - 1, n))]?.focus();
    };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'PageDown') go(i + 10);
    else if (e.key === 'PageUp') go(i - 10);
  };

  return (
    <Modal quiet title={title} text={text} items={close} onSelect={onClose}>
      <div className="log-scroll">
        <ul ref={list} style={PLAIN_LIST} aria-label={label ?? title} onKeyDown={onKeyDown}>
          {rows.map((line, i) => (
            <li key={i} data-row tabIndex={i === 0 ? 0 : -1} {...(i === 0 ? { 'data-autofocus': true } : {})}>{line}</li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

/** Historique complet des messages, le plus récent en premier. */
export function JournalDialog({ log, onClose }: { log: string[]; onClose: () => void }) {
  const t = useT();
  const latest = [...log].reverse();
  return (
    <ListDialog
      title={t('dialogs:journal.title')}
      text={log.length ? t('dialogs:journal.text', { count: log.length, last: latest[0] }) : t('dialogs:journal.empty')}
      lines={latest}
      label={t('dialogs:journal.label')}
      onClose={onClose}
    />
  );
}

/** Chaque section a un titre (NVDA : H saute de titre en titre). */
export function HelpDialog({ doc, onClose }: { doc: HelpDoc; onClose: () => void }) {
  const close = useCloseItems();
  return (
    <Modal title={doc.title} items={close} onSelect={onClose} focusTitle>
      {doc.sections.map((s) => (
        <section key={s.heading}>
          <h3>{s.heading}</h3>
          <ul style={PLAIN_LIST}>{s.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </section>
      ))}
    </Modal>
  );
}

interface TextSpec { title: string; label: string; initial?: string }

/** Saisie d'un texte : Entrée valide ; Échap (géré par App) ou le bouton Annuler annulent. */
export function TextDialog({ spec, onSubmit, onCancel }: { spec: TextSpec; onSubmit: (text: string) => void; onCancel: () => void }) {
  const t = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(spec.initial ?? '');

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus();
    input.current?.select();
    return () => (previous && previous !== document.body && document.contains(previous) ? previous : document.getElementById('game'))?.focus();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(value);
  };

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`}>{spec.title}</h2>
      <form onSubmit={submit}>
        <label htmlFor={`${id}-i`}>{spec.label}</label>
        <input id={`${id}-i`} ref={input} type="text" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} />
        <div className="choices">
          <button type="submit">{t('dialogs:text.submit')}</button>
          <button type="button" onClick={onCancel}>{t('dialogs:text.cancel')}</button>
        </div>
      </form>
    </div>
  );
}
