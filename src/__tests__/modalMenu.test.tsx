// @vitest-environment jsdom
/* Menus : boutons sélectionnables, titre et explication atteignables aux flèches, lecture d'ouverture en une fois. */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from '../ui/Modal';

afterEach(cleanup);

const press = async (key: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement as HTMLElement, { key });
  });
};
const here = () => document.activeElement?.textContent;

describe('menu sobre', () => {
  const items = [{ label: 'Ferme, 10 or', shortcut: 'f' }, { label: 'Caserne, 20 or' }];

  it("à l'ouverture, une seule lecture « titre. explication. première option » et un vrai bouton focalisé", () => {
    render(<Modal menu title="Titre" text="Explication" items={items} onSelect={() => undefined} />);
    expect(here()).toBe('Titre. Explication. Ferme, 10 or (F)');
    expect(document.querySelector('[role=dialog],[role=menu],[role=menuitem],[role=list],ul,li')).toBeNull();
    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(document.querySelector('[aria-keyshortcuts]')?.getAttribute('aria-keyshortcuts')).toBe('F');
  });

  it("pas de double point, et le texte d'attaque est invisible (sr-only) puis retiré quand le focus part", async () => {
    render(<Modal menu title="Titre" text="Une phrase." items={items} onSelect={() => undefined} />);
    expect(here()).toBe('Titre. Une phrase. Ferme, 10 or (F)');
    const first = document.activeElement as HTMLElement;
    expect(first.querySelector('.sr-only')?.textContent).toBe('Titre. Une phrase. ');
    await press('ArrowDown');
    expect(first.querySelector('.sr-only')).toBeNull();
  });

  it("dès que le focus quitte la ligne, son texte normal revient ; haut remonte à l'explication puis au titre", async () => {
    render(<Modal menu title="Titre" text="Explication" items={items} onSelect={() => undefined} />);
    await press('ArrowDown');
    expect(here()).toBe('Caserne, 20 or');
    await press('ArrowUp');
    expect(here()).toBe('Ferme, 10 or (F)');
    await press('ArrowUp');
    expect(here()).toBe('Explication');
    await press('ArrowUp');
    expect(here()).toBe('Titre');
  });

  it("ouvrir deux fois de suite la même ligne (StrictMode) ne double pas le texte d'attaque", () => {
    render(<Modal menu title="Titre" items={items} onSelect={() => undefined} />);
    const first = document.querySelector<HTMLElement>('[data-item]')!;
    first.blur();
    expect(first.textContent).toBe('Ferme, 10 or (F)');
    expect(first.querySelectorAll('.sr-only')).toHaveLength(0);
  });

  it('activation choisit ; droite entre dans un sous-menu, gauche revient', async () => {
    const onSelect = vi.fn();
    const onBack = vi.fn();
    render(<Modal menu title="T" items={[{ label: 'A', shortcut: 'a', opens: true }, { label: 'B' }]} onSelect={onSelect} onBack={onBack} />);
    await act(async () => {
      fireEvent.click(document.activeElement as HTMLElement);
    });
    expect(onSelect).toHaveBeenLastCalledWith(0, 0);
    await press('ArrowRight');
    expect(onSelect).toHaveBeenCalledTimes(2);
    await press('ArrowDown');
    await press('ArrowRight'); // B n'ouvre rien
    expect(onSelect).toHaveBeenCalledTimes(2);
    await press('a');
    expect(onSelect).toHaveBeenCalledTimes(3);
    await press('ArrowLeft');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('navigation par boutons', () => {
  it("les choix restent des boutons, et les flèches haut / bas les parcourent", async () => {
    render(<Modal menu title="Ouvrier construit" text="Choisir une catégorie." items={[{ label: 'Ressources', opens: true }, { label: 'Militaire', opens: true }]} onSelect={() => undefined} />);
    expect(here()).toBe('Ouvrier construit. Choisir une catégorie. Ressources');
    expect([...document.querySelectorAll('.choices button')].map((button) => button.textContent)).toEqual(['Ressources', 'Militaire']);
    await press('ArrowDown');
    expect(here()).toBe('Militaire');
    await press('ArrowUp');
    expect(here()).toBe('Ressources');
  });
});

describe('menu à valeurs (onAdjust : options)', () => {
  const rows = [{ label: 'Volume : 3', visual: <span>0 1 2 3</span> }, { label: 'Fermer' }];

  it('gauche / droite sur une ligne appellent onAdjust avec son indice ; sur le titre, rien', async () => {
    const onAdjust = vi.fn();
    render(<Modal menu title="Options" items={rows} onSelect={() => undefined} onAdjust={onAdjust} />);
    await press('ArrowRight');
    expect(onAdjust).toHaveBeenLastCalledWith(0, 1);
    await press('ArrowLeft');
    expect(onAdjust).toHaveBeenLastCalledWith(0, -1);
    onAdjust.mockClear();
    await press('Home'); // le titre
    await press('ArrowRight');
    expect(onAdjust).not.toHaveBeenCalled();
  });

  it('les valeurs du regard (visual) sont cachées : le texte lu reste le libellé seul', () => {
    render(<Modal menu title="Options" items={rows} onSelect={() => undefined} onAdjust={() => undefined} />);
    const row = document.querySelector<HTMLElement>('[data-item="0"]')!;
    expect(row.querySelector('[aria-hidden="true"]')?.textContent).toBe('0 1 2 3');
  });

  it("sans onAdjust, gauche appelle onBack comme avant", async () => {
    const onBack = vi.fn();
    render(<Modal menu title="T" items={rows} onSelect={() => undefined} onBack={onBack} />);
    await press('ArrowLeft');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('touche traitée par un menu', () => {
  it('un raccourci ne remonte pas au clavier du jeu (R de « Reprendre la partie »), une autre touche si', async () => {
    const onSelect = vi.fn();
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    try {
      render(<Modal menu title="Menu du jeu" items={[{ label: 'Reprendre la partie', shortcut: 'r' }, { label: 'Sauvegarder', shortcut: 's' }]} onSelect={onSelect} />);
      let prevented = false;
      await act(async () => {
        prevented = !fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'r' });
      });
      expect(onSelect).toHaveBeenCalledWith(0, 0);
      expect(prevented).toBe(true);
      expect(onWindow).not.toHaveBeenCalled();
      await press('x'); // pas un raccourci : la touche suit son chemin
      expect(onWindow).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', onWindow);
    }
  });
});

