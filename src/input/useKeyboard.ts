/*
 * CLAVIER — tous les raccourcis globaux. La liste des touches est dans input/keymap.ts (touche H en jeu) ;
 * ce fichier dit seulement CE QUE FAIT chaque action (actionsFor).
 *
 *  F1  aide contextuelle          F2  menu des actions de l'unité
 *  Échap : ferme la fenêtre ouverte si elle est fermable, sinon ouvre le menu du jeu (sauvegardes) — décidé par App
 *
 * Pourquoi F1/F2 et pas Ctrl ? Ctrl est déjà utilisé par NVDA (il coupe la parole).
 *
 * Quand un dialogue ou un menu est ouvert, ce fichier ne fait rien (le composant Modal gère ses touches),
 * sauf F1 / F2 qui sont des interrupteurs (les mêmes touches referment l'aide / le menu).
 */
import { unitsMenu } from '../engine/groupMenus';
import { useEffect, useRef } from 'react';
import type { Game } from '../engine/game';
import { t } from '../i18n';
import { inventoryMenu } from '../engine/inventoryMenu';
import { planMenu } from '../engine/planMenu';
import { actionMenu, buildMenu, equipMenu, findByShortcut, goToMenu, recruitMenu, type Menu, type MenuItem } from '../engine/menus';
import { buildingsMenu, selectedSheetMenu } from '../engine/kindSheets';
import { keepFocusInside } from './focusTrap';
import { KEYMAP, isAltArrow, isAltLetter, keyId, keysMenu } from './keymap';

export interface KeyboardControls {
  game: Game;
  /** Un dialogue bloquant du moteur est ouvert (évènement, combat…). */
  promptOpen: boolean;
  /** Un menu, l'aide, le journal, le tableau ou une saisie est ouvert. */
  overlayOpen: boolean;
  /** Touches des panneaux d'information du dialogue ouvert (ex. j, e, a pendant un combat). */
  promptKeys: string[];
  onPromptKey: (key: string) => void;
  /** Échap : à App de décider (fermer la fenêtre, ou ouvrir le menu du jeu). */
  onEscape: () => void;
  onF1: () => void;
  onF2: () => void;
  openMenu: (m: Menu) => void;
  showFlows: () => void;
  showJournal: () => void;
}

/** Lance une entrée de menu : l'action directe, ou ouvre son sous-menu. */
export function runItem(item: MenuItem, openMenu: (m: Menu) => void): void {
  if (item.run) item.run();
  else if (item.submenu) openMenu(item.submenu());
}

/** Ce que fait chaque action de keymap.ts. */
function actionsFor(c: KeyboardControls): Record<string, () => void> {
  const g = c.game;
  const actions: Record<string, () => void> = {
    cell: () => g.info('cell'),
    cursor: () => g.toggleCursor(),
    'select-next': () => g.select(1),
    'select-prev': () => g.select(-1),
    'place-next': () => g.browsePlaces(1),
    'place-prev': () => g.browsePlaces(-1),
    'quick-inventory': () => g.quickInventory(),
    recruit: () => c.openMenu(recruitMenu(g)),
    sheet: () => c.openMenu(selectedSheetMenu(g)),
    buildings: () => c.openMenu(buildingsMenu(g)),
    deselect: () => g.deselect(),
    pause: () => g.togglePause(),
    plan: () => c.openMenu(planMenu(g)),
    undo: () => g.undoOrder(),
    harvest: () => {
      const menu = actionMenu(g);
      const item = findByShortcut(menu, 'r');
      if (item) runItem(item, c.openMenu);
      else g.say(menu.text ?? t('keyboard:cannotHarvest'));
    },
    goto: () => c.openMenu(goToMenu(g)),
    build: () => c.openMenu(buildMenu(g)),
    equip: () => c.openMenu(equipMenu(g)),
    stop: () => g.stop(),
    stock: () => g.info('inventory'),
    inventory: () => c.openMenu(inventoryMenu(g)),
    objective: () => g.info('objective'),
    look: () => g.info('look'),
    units: () => c.openMenu(unitsMenu(g)),
    time: () => g.info('time'),
    flows: () => c.showFlows(),
    journal: () => c.showJournal(),
    keys: () => c.openMenu(keysMenu()),
  };
  for (const n of [1, 2, 3, 4, 6, 7, 8, 9]) actions[`move-${n}`] = () => g.moveDir(n);
  return actions;
}

export function useKeyboard(controls: KeyboardControls): void {
  // Toujours la dernière version des paramètres, sans ré-abonner l'écouteur à chaque rendu.
  const ref = useRef(controls);
  ref.current = controls;

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const c = ref.current;

      // Échap marche partout (même si le focus n'est pas dans la fenêtre).
      if (e.key === 'Escape') {
        e.preventDefault();
        c.onEscape();
        return;
      }

      // Une touche déjà traitée par un dialogue (raccourci d'un menu, flèche d'une liste…) n'est pas rejouée par le jeu :
      // sans ça, R de « Reprendre la partie » ferme le menu puis lance « récolter » (l'interface s'est déjà redessinée sans menu).
      if (e.defaultPrevented) return;

      // Tab / Maj+Tab : le focus ne sort jamais de la page (onglets, barre d'adresse). Ctrl+Tab, F6 et Ctrl+L restent libres.
      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        keepFocusInside(e.shiftKey);
        return;
      }

      // F1 / F2 : interrupteurs (ouvrent ou referment). On bloque toujours l'aide du navigateur.
      if (e.key === 'F1' || e.key === 'F2') {
        e.preventDefault();
        if (!c.promptOpen) (e.key === 'F1' ? c.onF1 : c.onF2)();
        return;
      }
      // Alt + flèche : Firefox en fait « page précédente / suivante ». On les bloque toujours, même pendant un menu.
      if (isAltArrow(e)) e.preventDefault();
      if (e.ctrlKey || e.metaKey) return;
      if (e.altKey && !isAltArrow(e) && !(isAltLetter(e) && KEYMAP.has(keyId(e)))) return; // Alt + autre chose : pas pour nous
      if (c.promptOpen) {
        // Pendant un dialogue du moteur : seules les touches de ses panneaux d'information (J, E, A en combat)
        const key = e.key.toLowerCase();
        if (c.promptKeys.includes(key)) {
          e.preventDefault();
          c.onPromptKey(key);
        }
        return;
      }
      if (c.overlayOpen) return;

      // Le focus est retombé sur la page : on le rend au jeu. Sinon NVDA reste en mode navigation, lit la page
      // (« SteamRTS », lettre par lettre avec ← →) et ne laisse pas toujours passer les touches.
      const game = document.getElementById('game');
      if (game && (document.activeElement === document.body || document.activeElement === null)) game.focus();

      const action = KEYMAP.get(keyId(e));
      if (!action) return;
      e.preventDefault();
      actionsFor(c)[action]?.();
    };
    window.addEventListener('keydown', onDown);
    return () => window.removeEventListener('keydown', onDown);
  }, []);
}
