// @vitest-environment jsdom
/* Le panneau des options (menu sobre) au clavier : haut / bas parcourent les lignes, gauche / droite changent la valeur. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GAME_DATA } from '../data';
import { Game } from '../engine/game';
import { MemoryStore } from '../save/storage';
import { OptionsDialog } from '../ui/OptionsDialog';

afterEach(cleanup);

const newGame = () => {
  const g = new Game(GAME_DATA, { rng: () => 0.5, store: new MemoryStore() });
  g.answerPrompt(0);
  return g;
};
/** Tous les choix du menu : les options, puis « Fermer » en dernier. */
const choices = () => [...document.querySelectorAll<HTMLElement>('.dialog [data-item]')];
/** Les lignes d'options (sans « Fermer »). */
const rows = () => choices().slice(0, -1);
/** Le nom du bouton : le libellé seul, sans les graduations visuelles (aria-hidden). */
const readText = (el: HTMLElement) =>
  [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('');
const labels = () => rows().map(readText);
const rowOf = (start: string) => rows().find((r) => readText(r).startsWith(start))!;
const here = () => document.activeElement?.textContent;
const press = async (el: HTMLElement, key: string) => {
  await act(async () => {
    fireEvent.keyDown(el, { key });
  });
};

describe('panneau des options', () => {
  it('affiche une ligne par option, et le focus arrive sur la première', () => {
    render(<OptionsDialog game={newGame()} onClose={() => undefined} />);
    expect(labels()).toContain('Volume des pas');
    expect(labels()).toContain('Volume de la musique');
    expect(document.activeElement).toBe(rows()[0]);
    expect(rows()[0].getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(rows()[0].getAttribute('aria-describedby')!)?.textContent).toBe('5');
  });

  it("NVDA lit une ligne à la fois comme bouton ; les valeurs visuelles sont cachées", () => {
    render(<OptionsDialog game={newGame()} onClose={() => undefined} />);
    expect(document.querySelector('[role=dialog],[role=menu],[role=menuitem],[role=list],ul,li')).toBeNull();
    expect(choices().every((choice) => choice.tagName === 'BUTTON')).toBe(true);
    expect(rows()[0].querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(readText(choices()[choices().length - 1])).toBe('Fermer'); // « Fermer », pas « bouton Fermer »
  });

  it("à l'ouverture, une seule lecture : le titre, l'explication, puis la première ligne", () => {
    render(<OptionsDialog game={newGame()} onClose={() => undefined} />);
    const lead = document.activeElement!.querySelector('.sr-only')?.textContent ?? '';
    expect(lead).toContain('Options.');
    expect(lead).toContain('Flèches gauche et droite : modifier une option');
  });

  it("les flèches haut et bas passent d'une ligne à l'autre jusqu'à « Fermer »", async () => {
    render(<OptionsDialog game={newGame()} onClose={() => undefined} />);
    await press(rows()[0], 'ArrowDown');
    expect(document.activeElement).toBe(rows()[1]);
    await press(rows()[1], 'ArrowUp');
    expect(document.activeElement).toBe(rows()[0]);
    await press(rows()[0], 'End');
    expect(document.activeElement).toBe(choices()[choices().length - 1]);
    expect(here()).toBe('Fermer');
  });

  it("flèche haut depuis la première ligne : l'explication, puis le titre ; Début mène au titre", async () => {
    render(<OptionsDialog game={newGame()} onClose={() => undefined} />);
    await press(rows()[0], 'ArrowUp');
    expect(here()).toContain('Flèches gauche et droite : modifier une option');
    await press(document.activeElement as HTMLElement, 'ArrowUp');
    expect(here()).toBe('Options');
    await press(document.activeElement as HTMLElement, 'ArrowDown');
    await press(document.activeElement as HTMLElement, 'ArrowDown');
    expect(document.activeElement).toBe(rows()[0]);
    await press(rows()[0], 'Home');
    expect(here()).toBe('Options');
  });

  it('gauche et droite changent la valeur de la ligne qui a le focus, et la ligne se met à jour', async () => {
    const game = newGame();
    render(<OptionsDialog game={game} onClose={() => undefined} />);
    rowOf('Volume des pas').focus();
    await press(rowOf('Volume des pas'), 'ArrowLeft');
    expect(game.options.volume('movement')).toBe(4);
    expect(labels()).toContain('Volume des pas');
    expect(document.getElementById(rowOf('Volume des pas').getAttribute('aria-describedby')!)?.textContent).toBe('4');
    expect(document.activeElement).toBe(rowOf('Volume des pas')); // le focus reste sur la ligne
    await press(rowOf('Volume des pas'), 'ArrowRight');
    expect(document.getElementById(rowOf('Volume des pas').getAttribute('aria-describedby')!)?.textContent).toBe('5');
    expect(game.options.volume('work')).toBe(5); // les autres lignes ne bougent pas
  });

  it("descendre jusqu'à 0 désactive le canal", async () => {
    const game = newGame();
    render(<OptionsDialog game={game} onClose={() => undefined} />);
    rowOf('Volume des effets').focus();
    for (let i = 0; i < 6; i++) await press(rowOf('Volume des effets'), 'ArrowLeft');
    expect(game.options.volume('effects')).toBe(0);
    expect(document.getElementById(rowOf('Volume des effets').getAttribute('aria-describedby')!)?.textContent).toBe('0');
  });

  it('gauche et droite ne font rien sur « Fermer » ni sur le titre', async () => {
    let closed = 0;
    render(<OptionsDialog game={newGame()} onClose={() => closed++} />);
    const close = choices()[choices().length - 1];
    close.focus();
    await press(close, 'ArrowLeft');
    await press(close, 'ArrowRight');
    await press(rows()[0], 'Home'); // le titre
    await press(document.activeElement as HTMLElement, 'ArrowRight');
    expect(closed).toBe(0);
    expect(labels()).toContain('Volume des pas');
  });

  it('Entrée sur « Fermer » ferme le panneau ; Entrée sur une option ne le ferme pas', async () => {
    let closed = 0;
    render(<OptionsDialog game={newGame()} onClose={() => closed++} />);
    await press(rows()[0], 'Enter');
    expect(closed).toBe(0);
    await act(async () => {
      fireEvent.click(screen.getByText('Fermer'));
    });
    expect(closed).toBe(1);
  });
});
