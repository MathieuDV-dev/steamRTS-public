// @vitest-environment jsdom
/* Dialogues du moteur (quiet, sans children) : le titre et le texte se relisent avec les flèches, comme les boutons. */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { keepFocusInside } from '../input/focusTrap';
import { Modal } from '../ui/Modal';

afterEach(cleanup);

const TITLE = 'Attaque de loups !';
const TEXT = '2 loups approchent du campement. Que faites-vous ?';

const show = (props: Partial<ComponentProps<typeof Modal>> = {}) =>
  render(<Modal quiet title={TITLE} text={TEXT} items={[{ label: 'Combattre' }, { label: 'Fuir' }]} onSelect={() => undefined} {...props} />);
const press = async (key: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement as HTMLElement, { key });
  });
};
const here = () => document.activeElement?.textContent;

describe('relecture du titre et du texte (dialogues du moteur)', () => {
  it('le focus de départ reste sur le premier bouton', () => {
    show();
    expect(here()).toBe('Combattre');
  });

  it('flèche haut depuis le premier bouton : le texte, puis le titre ; flèche bas revient aux boutons', async () => {
    show();
    await press('ArrowUp');
    expect(here()).toBe(TEXT);
    await press('ArrowUp');
    expect(here()).toBe(TITLE);
    await press('ArrowDown');
    expect(here()).toBe(TEXT);
    await press('ArrowDown');
    expect(here()).toBe('Combattre');
    await press('ArrowDown');
    expect(here()).toBe('Fuir');
  });

  it('Début mène au titre, Fin au dernier bouton', async () => {
    show();
    await press('Home');
    expect(here()).toBe(TITLE);
    await press('End');
    expect(here()).toBe('Fuir');
  });

  it("Tab ne s'arrête ni sur le titre ni sur le texte", () => {
    show();
    keepFocusInside(false);
    expect(here()).toBe('Fuir');
    keepFocusInside(false);
    expect(here()).toBe('Combattre');
  });

  it("le titre et le texte ne sont plus cachés, mais ne sont pas lus tout seuls (ni aria-labelledby ni aria-describedby)", () => {
    show();
    expect(document.querySelector('h2')?.hasAttribute('aria-hidden')).toBe(false);
    const dialog = document.querySelector('.dialog')!;
    expect(dialog.getAttribute('role')).toBe('group');
    expect(dialog.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('un dialogue quiet avec du contenu en plus (ListDialog) ne change pas', () => {
    show({ children: <ul><li>ligne</li></ul> });
    expect(document.querySelectorAll('[data-nav]')).toHaveLength(2); // les choix restent des boutons navigables
    expect(document.querySelector('h2')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('un dialogue normal (menu, aide) ne change pas', () => {
    show({ quiet: false });
    expect(document.querySelectorAll('[data-nav]')).toHaveLength(4); // titre, chapo et deux boutons
    expect(document.querySelector('.dialog')?.getAttribute('role')).toBe('dialog');
  });
});
