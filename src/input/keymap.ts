/*
 * TABLE DES TOUCHES — la SEULE source de vérité des raccourcis du jeu.
 *  - useKeyboard.ts s'en sert pour savoir quelle action lancer ;
 *  - la touche H en fait la liste lue par NVDA (keysMenu) ;
 *  - keymap.test.ts vérifie qu'aucune touche n'est utilisée deux fois.
 *
 * Pour changer une touche : modifier la ligne de BINDINGS (les `keys`), rien d'autre.
 * Pour ajouter une action : une ligne ici + son texte dans src/locales/<langue>/keymap.json (bindings > <action>) + son code
 * dans actionsFor() de useKeyboard.ts.
 *
 * Les NOMS lus (`shown`, `label`) ne sont pas écrits ici : ce sont des accesseurs qui relisent keymap.json à chaque accès,
 * comme STATS[...].label (systems/stats.ts). La liste suit donc la langue en cours sans rien recharger.
 *
 * Identifiants de touche (voir keyId) :
 *  - chiffres : le CODE physique ('Numpad8', 'Digit8') — ne dépend pas de la disposition AZERTY / QWERTY ;
 *  - lettres : le caractère tapé, en minuscule ('r') ;
 *  - Alt + flèche : 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+ArrowUp', 'Alt+ArrowDown' ;
 *  - Alt + lettre : identifiant physique, par exemple 'Alt+KeyP' ;
 *  - autres : le nom de la touche ('ArrowUp', 'Backspace', 'Space').
 * Pourquoi pas Ctrl ? Ctrl est déjà utilisé par NVDA (il coupe la parole). F1, F2 et Échap sont gérés à part
 * (useKeyboard.ts / App.tsx) : ils figurent dans GLOBAL_KEYS pour l'affichage seulement.
 * Pourquoi pas Page suivante / précédente ? Sur certains claviers elles sont sur le pavé numérique.
 */
import type { Menu } from '../engine/menus';
import { t } from '../i18n';

export interface Binding {
  /** Identifiant de l'action (clé de actionsFor dans useKeyboard.ts, et de keymap.json > bindings). */
  action: string;
  /** Touches qui la déclenchent. */
  keys: string[];
  /** Nom de la touche, tel que NVDA doit le lire (keymap.json). */
  readonly shown: string;
  /** Ce que fait la touche (keymap.json). */
  readonly label: string;
}

const b = (action: string, keys: string[]): Binding => ({
  action,
  keys,
  get shown() {
    return t(`keymap:bindings.${action}.shown`);
  },
  get label() {
    return t(`keymap:bindings.${action}.label`);
  },
});

/** Une touche gérée ailleurs (F1, F2, Échap) : keymap.json > global > <id>. */
const g = (id: string): Pick<Binding, 'shown' | 'label'> => ({
  get shown() {
    return t(`keymap:global.${id}.shown`);
  },
  get label() {
    return t(`keymap:global.${id}.label`);
  },
});

/** Déplacement : flèches pour les 4 directions, pavé numérique pour tout (diagonales comprises). */
const MOVES: Binding[] = [
  b('move-8', ['ArrowUp', 'Numpad8', 'Digit8']),
  b('move-2', ['ArrowDown', 'Numpad2', 'Digit2']),
  b('move-4', ['ArrowLeft', 'Numpad4', 'Digit4']),
  b('move-6', ['ArrowRight', 'Numpad6', 'Digit6']),
  b('move-7', ['Numpad7', 'Digit7']),
  b('move-9', ['Numpad9', 'Digit9']),
  b('move-1', ['Numpad1', 'Digit1']),
  b('move-3', ['Numpad3', 'Digit3']),
  b('cell', ['Numpad5', 'Digit5']),
];

/** Naviguer : Alt + gauche/droite parmi les unités, Alt + haut/bas parmi les lieux d'intérêt. */
const NAVIGATION: Binding[] = [
  b('select-prev', ['Alt+ArrowLeft']),
  b('select-next', ['Alt+ArrowRight']),
  b('place-prev', ['Alt+ArrowUp']),
  b('place-next', ['Alt+ArrowDown']),
  b('cursor', ['Alt+KeyP']),
];

export const BINDINGS: Binding[] = [
  ...MOVES,
  ...NAVIGATION,
  b('deselect', ['Backspace']),
  b('harvest', ['r']),
  b('goto', ['g']),
  b('build', ['b']),
  b('equip', ['u']),
  b('stop', ['s']),
  b('recruit', ['n']),
  b('stock', ['i']),
  b('inventory', ['v']),
  b('sheet', ['c']),
  b('buildings', ['m']),
  b('quick-inventory', ['x']),
  b('objective', ['o']),
  b('look', ['l']),
  b('units', ['e']),
  b('time', ['t']),
  b('flows', ['f']),
  b('journal', ['j']),
  b('keys', ['h']),
  b('pause', ['Space']),
  b('plan', ['p']),
  b('undo', ['z']),
];

/** Touches gérées ailleurs, listées pour l'affichage. */
export const GLOBAL_KEYS: Pick<Binding, 'shown' | 'label'>[] = [g('F1'), g('F2'), g('Escape')];

/** touche -> action. Construit une fois. */
export const KEYMAP: ReadonlyMap<string, string> = new Map(BINDINGS.flatMap((x) => x.keys.map((k) => [k, x.action] as const)));

/** Ce qu'il faut savoir d'un évènement clavier pour l'identifier (altKey et ctrlKey sont facultatifs : les tests peuvent les omettre). */
type KeyInfo = Pick<KeyboardEvent, 'key' | 'code'> & Partial<Pick<KeyboardEvent, 'altKey' | 'ctrlKey'>>;

/** Alt + flèche, hors AltGr (sur un clavier AZERTY, AltGr = Ctrl + Alt : on ne le confond pas avec Alt). */
export const isAltArrow = (e: KeyInfo): boolean => !!e.altKey && !e.ctrlKey && e.key.startsWith('Arrow');

/** Alt + lettre hors AltGr ; le code physique préserve la touche sur les claviers où Alt change le caractère tapé. */
export const isAltLetter = (e: KeyInfo): boolean => !!e.altKey && !e.ctrlKey && /^Key[A-Z]$/.test(e.code);

/** Identifiant normalisé d'un évènement clavier (voir l'en-tête). */
export function keyId(e: KeyInfo): string {
  if (isAltArrow(e)) return `Alt+${e.key}`;
  if (isAltLetter(e)) return `Alt+${e.code}`;
  if (/^(Numpad|Digit)[0-9]$/.test(e.code)) return e.code;
  if (e.key === ' ') return 'Space';
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}

/** Les touches du jeu, une par ligne : touche H. */
export function keysMenu(): Menu {
  const lines = [...BINDINGS, ...GLOBAL_KEYS].map((x) => ({ label: t('keymap:line', { shown: x.shown, label: x.label }) }));
  return { title: t('keymap:title'), text: t('keymap:text', { count: lines.length }), items: lines };
}
