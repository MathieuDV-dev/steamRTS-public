// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { keepFocusInside } from '../input/focusTrap';

const page = (html: string) => {
  document.body.innerHTML = html;
};
const focused = () => document.activeElement?.textContent || document.activeElement?.id;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Tab ne sort pas de la page', () => {
  it('sans dialogue, le focus reste sur le jeu', () => {
    page('<div id="game" tabindex="0"></div>');
    keepFocusInside(false);
    expect(document.activeElement?.id).toBe('game');
    keepFocusInside(true);
    expect(document.activeElement?.id).toBe('game');
  });

  it("dans un dialogue, Tab passe au bouton suivant et boucle ; Maj+Tab revient en arrière", () => {
    page('<div id="game" tabindex="0"></div><div class="dialog"><button>A</button><button>B</button><button>C</button></div>');
    (document.querySelector('button') as HTMLElement).focus();
    keepFocusInside(false);
    expect(focused()).toBe('B');
    keepFocusInside(false);
    expect(focused()).toBe('C');
    keepFocusInside(false);
    expect(focused()).toBe('A'); // boucle
    keepFocusInside(true);
    expect(focused()).toBe('C'); // boucle à l'envers
  });

  it('focus hors du dialogue : Tab va au premier bouton, Maj+Tab au dernier', () => {
    page('<div id="game" tabindex="0"></div><div class="dialog"><button>A</button><button>B</button></div>');
    (document.getElementById('game') as HTMLElement).focus();
    keepFocusInside(false);
    expect(focused()).toBe('A');
    (document.getElementById('game') as HTMLElement).focus();
    keepFocusInside(true);
    expect(focused()).toBe('B');
  });

  it('ignore les éléments tabindex -1 (lignes d\'une liste, titre de l\'aide) et les boutons désactivés', () => {
    page('<div class="dialog"><h2 tabindex="-1">Titre</h2><button disabled>X</button><button>Fermer</button></div>');
    (document.querySelector('h2') as HTMLElement).focus();
    keepFocusInside(false);
    expect(focused()).toBe('Fermer');
    keepFocusInside(false);
    expect(focused()).toBe('Fermer'); // un seul élément : le focus reste dans le dialogue
  });

  it('avec deux dialogues, c\'est le dernier ouvert qui garde le focus', () => {
    page('<div class="dialog"><button>Ancien</button></div><div class="dialog"><button>Un</button><button>Deux</button></div>');
    keepFocusInside(false);
    expect(focused()).toBe('Un');
  });
});
