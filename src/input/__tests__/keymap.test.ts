import { describe, expect, it } from 'vitest';
import { BINDINGS, KEYMAP, isAltLetter, keyId, keysMenu } from '../keymap';

/** Un évènement « Alt + flèche » : key = 'ArrowLeft', etc. */
const alt = (key: string) => keyId({ key, code: key, altKey: true });

describe('table des touches', () => {
  it("aucune touche n'est utilisée par deux actions", () => {
    const all = BINDINGS.flatMap((b) => b.keys);
    expect(new Set(all).size).toBe(all.length);
  });
  it('chaque action a au moins une touche et une phrase', () => {
    for (const b of BINDINGS) {
      expect(b.keys.length, b.action).toBeGreaterThan(0);
      expect(b.shown && b.label, b.action).toBeTruthy();
    }
  });
  it('les flèches seules déplacent l’unité', () => {
    expect(KEYMAP.get(keyId({ key: 'ArrowUp', code: 'ArrowUp' }))).toBe('move-8');
    expect(KEYMAP.get(keyId({ key: 'ArrowDown', code: 'ArrowDown' }))).toBe('move-2');
    expect(KEYMAP.get(keyId({ key: 'ArrowLeft', code: 'ArrowLeft' }))).toBe('move-4');
    expect(KEYMAP.get(keyId({ key: 'ArrowRight', code: 'ArrowRight' }))).toBe('move-6');
  });
  it('Alt + gauche / droite changent d’unité, Alt + haut / bas changent de lieu', () => {
    expect(KEYMAP.get(alt('ArrowLeft'))).toBe('select-prev');
    expect(KEYMAP.get(alt('ArrowRight'))).toBe('select-next');
    expect(KEYMAP.get(alt('ArrowUp'))).toBe('place-prev');
    expect(KEYMAP.get(alt('ArrowDown'))).toBe('place-next');
  });
  it('AltGr (Ctrl + Alt sur un clavier AZERTY) n’est pas pris pour Alt', () => {
    expect(keyId({ key: 'ArrowLeft', code: 'ArrowLeft', altKey: true, ctrlKey: true })).toBe('ArrowLeft');
  });
  it('Alt + P identifie la touche physique, sans confondre AltGr avec Alt', () => {
    expect(KEYMAP.get(keyId({ key: 'p', code: 'KeyP', altKey: true }))).toBe('cursor');
    expect(KEYMAP.get(keyId({ key: 'π', code: 'KeyP', altKey: true }))).toBe('cursor');
    expect(KEYMAP.get(keyId({ key: 'p', code: 'KeyP' }))).toBe('plan');
    expect(isAltLetter({ key: 'p', code: 'KeyP', altKey: true, ctrlKey: true })).toBe(false);
    expect(KEYMAP.get(keyId({ key: 'p', code: 'KeyP', altKey: true, ctrlKey: true }))).toBe('plan');
  });
  it('Page suivante / précédente ne sont plus utilisées (elles sont sur le pavé numérique de certains claviers)', () => {
    expect(KEYMAP.has('PageDown')).toBe(false);
    expect(KEYMAP.has('PageUp')).toBe(false);
  });
  it('le pavé numérique et la rangée de chiffres marchent par leur code, quelle que soit la disposition', () => {
    expect(KEYMAP.get(keyId({ key: '9', code: 'Numpad9' }))).toBe('move-9');
    expect(KEYMAP.get(keyId({ key: '&', code: 'Digit1' }))).toBe('move-1'); // AZERTY
    expect(KEYMAP.get(keyId({ key: '5', code: 'Numpad5' }))).toBe('cell');
  });
  it('les lettres sont reconnues en majuscule aussi ; V ouvre l’inventaire, X le lit vite, H la liste des touches', () => {
    expect(KEYMAP.get(keyId({ key: 'V', code: 'KeyV' }))).toBe('inventory');
    expect(KEYMAP.get(keyId({ key: 'X', code: 'KeyX' }))).toBe('quick-inventory');
    expect(KEYMAP.get(keyId({ key: 'h', code: 'KeyH' }))).toBe('keys');
    expect(KEYMAP.get(keyId({ key: ' ', code: 'Space' }))).toBe('pause');
  });
  it('keysMenu liste toutes les touches, F1, F2 et Échap comprises', () => {
    const labels = keysMenu().items.map((i) => i.label);
    expect(labels.length).toBe(BINDINGS.length + 3);
    expect(labels.some((l) => l.startsWith('F1 :'))).toBe(true);
    expect(labels.some((l) => l.startsWith('Alt + flèche gauche :'))).toBe(true);
  });
});
