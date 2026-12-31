// @vitest-environment jsdom
/* Tests de l'interface : on simule le clavier comme le ferait le joueur (F1, F2, Échap, J…). */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

// App crée son jeu avec les vraies données : on les remplace par le départ de test (voir src/test/fixtures.ts),
// pour que ces tests ne changent pas à chaque réglage de l'équilibrage.
vi.mock('../data', async (importOriginal) => {
  const real = await importOriginal<typeof import('../data')>();
  const { classicOf } = await import('../test/classic');
  return { ...real, GAME_DATA: classicOf(real.GAME_DATA, { groups: false }) }; // soldats seuls : Alt + flèche les choisit un par un
});

beforeAll(() => {
  // jsdom n'a pas Web Audio : faux AudioContext minimal (les sons ne sont pas testés ici)
  class FakeCtx {
    state = 'running';
    currentTime = 0;
    destination = {};
    resume() {}
    createOscillator() { return { frequency: {}, connect: () => ({ connect: () => ({}) }), start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => ({}) }; }
  }
  (globalThis as unknown as { AudioContext: unknown }).AudioContext = FakeCtx;
  globalThis.fetch = (() => Promise.resolve({ ok: false })) as unknown as typeof fetch;
});
beforeEach(() => {
  localStorage.clear();
  // App n'a pas d'entrée pour l'aléa : on le fixe (le genre des recrues est tiré au hasard : « Ouvrier 1 » ou « Ouvrière 1 »)
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const press = async (key: string, code = '', shiftKey = false, altKey = false) => {
  const target = (document.activeElement ?? document.body) as HTMLElement;
  await act(async () => { fireEvent.keyDown(target, { key, code, shiftKey, altKey }); });
};
/** Alt + flèche droite / gauche : unité suivante / précédente. */
const selectNext = () => press('ArrowRight', 'ArrowRight', false, true);
const selectPrev = () => press('ArrowLeft', 'ArrowLeft', false, true);
const start = async () => {
  render(<App />);
  await act(async () => { fireEvent.click(screen.getByText('Commencer')); });
};
const dialog = () => document.querySelector<HTMLElement>('.dialog');
/** Les lignes de la liste ouverte. */
const listRows = () => [...document.querySelectorAll<HTMLElement>('.dialog [data-row]')].map((r) => r.textContent);
const spoken = () => document.querySelector('.sr-only')!.textContent ?? '';

describe('F2 : menu des actions', () => {
  it("sans unité sélectionnée, F2 n'ouvre rien et le dit", async () => {
    await start();
    await press('F2');
    expect(dialog()).toBeNull();
    expect(spoken()).toContain('Aucune unité sélectionnée');
  });

  it("avec un ouvrier : F2 ouvre le menu, A puis 1 l'envoie vers un lieu, F2 referme", async () => {
    await start();
    await selectNext();
    await press('F2');
    expect(dialog()!.textContent).toContain('Actions de Ouvrier 1');
    expect(dialog()!.textContent).not.toContain('Arrêter'); // rien à arrêter : action impossible, donc absente
    await press('F2');
    expect(dialog()).toBeNull();

    await press('F2');
    await press('a');
    expect(dialog()!.textContent).toContain('Aller vers');
    await press('1'); // première destination : la mine d'or
    expect(dialog()).toBeNull();
    expect(document.querySelector('.status')!.textContent).toContain('en route vers B2');
  });
});

describe('F1 : aide contextuelle', () => {
  it("l'aide dépend de la sélection", async () => {
    await start();
    await press('F1');
    expect(dialog()!.textContent).toContain("Aide : aucune unité sélectionnée");
    await press('F1'); // referme
    expect(dialog()).toBeNull();

    await selectNext(); // Ouvrier 1
    await press('F1');
    expect(dialog()!.textContent).toContain('Aide : Ouvrier 1');
    expect(dialog()!.textContent).toContain("L'ouvrier récolte");
    expect(dialog()!.textContent).toContain('construire (il est sur le campement)'); // il est sur le campement au départ
    expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThanOrEqual(3);
    await press('Escape');
    expect(dialog()).toBeNull();
  });

  it("loin du campement, l'ouvrier est invité à y retourner pour construire", async () => {
    await start();
    await selectNext();
    await press('F2');
    await press('a');
    await press('1'); // il part vers la mine : il est en déplacement
    await press('F1');
    expect(dialog()!.textContent).toContain('en déplacement');
  });

  it("l'aide du fantassin ne parle ni de récolte ni de construction", async () => {
    await start();
    await selectPrev(); // dernière unité : le fusillier
    await selectPrev(); // puis le fantassin
    await press('F1');
    expect(dialog()!.textContent).toContain('Aide : Fantassin 1');
    expect(dialog()!.textContent).toContain('combattant');
    expect(dialog()!.textContent).toContain('corps à corps');
    expect(dialog()!.textContent).not.toContain('R : récolter');
    expect(dialog()!.textContent).not.toContain('construire (il est sur le campement)');
  });
});

describe('Échap : menu du jeu, sauvegarde et chargement', () => {
  it('sauvegarde sous un nom, puis la retrouve dans le menu de chargement', async () => {
    await start();
    await press('Escape');
    expect(dialog()!.textContent).toContain('Menu du jeu');
    await press('s');
    const input = screen.getByLabelText('Nom de la sauvegarde') as HTMLInputElement;
    await act(async () => { fireEvent.change(input, { target: { value: 'Ma partie' } }); });
    await act(async () => { fireEvent.click(screen.getByText('Valider')); });
    expect(dialog()).toBeNull();
    expect(localStorage.getItem('steamrts:save:manual:ma partie')).not.toBeNull();

    await press('Escape');
    await press('c');
    expect(dialog()!.textContent).toContain('Charger une sauvegarde');
    expect(dialog()!.textContent).toContain('Ma partie');
    await press('1');
    expect(dialog()!.textContent).toContain('Charger la sauvegarde ?'); // confirmation
  });
});

describe('touche déjà traitée', () => {
  it("le clavier du jeu ne rejoue pas une touche qu'un dialogue a déjà traitée (R de « Reprendre la partie » ne lance pas « récolter »)", async () => {
    await start();
    await selectNext();
    // Un écouteur en capture passe avant celui du jeu : c'est ce que fait un menu qui vient de traiter son raccourci.
    const handled = (e: Event) => e.preventDefault();
    window.addEventListener('keydown', handled, true);
    await press('j');
    window.removeEventListener('keydown', handled, true);
    expect(dialog()).toBeNull();
    await press('j'); // contrôle : sans cela, J ouvre bien le journal
    expect(dialog()!.textContent).toContain('Journal');
  });
});

describe('J : journal', () => {
  it("ouvre l'historique complet dans une zone focalisable et défilante", async () => {
    await start();
    await selectNext();
    await press('j');
    expect(dialog()!.textContent).toContain('Journal');
    expect(listRows().join(' ')).toContain('Ouvrier 1');
    expect(document.activeElement).toBe(document.querySelector('.dialog [data-row]')); // le focus arrive sur la première ligne
    await press('Escape');
    expect(dialog()).toBeNull();
  });
});

describe('aide du fusillier et des outils', () => {
  it('le fusillier : à distance, depuis l\'arrière', async () => {
    await start();
    await selectPrev(); // dernière unité : le fusillier
    await press('F1');
    expect(dialog()!.textContent).toContain('Aide : Fusillier 1');
    expect(dialog()!.textContent).toContain('à distance');
    expect(dialog()!.textContent).toContain('arrière');
  });

  it("l'ouvrier voit ses statistiques de travail et les outils à acheter", async () => {
    await start();
    await selectNext();
    await press('F1');
    expect(dialog()!.textContent).toContain('Capacité de portage : 1. Vitesse de travail : x1.');
    expect(dialog()!.textContent).toContain('Améliorations possibles : Sac (3 bois : capacité x2)');
  });
});

describe('Échap', () => {
  it("ferme l'aide sans ouvrir le menu du jeu ; un second Échap ouvre le menu du jeu", async () => {
    await start();
    await press('F1');
    expect(dialog()!.textContent).toContain('Aide');
    await press('Escape');
    expect(dialog()).toBeNull(); // fermé, et PAS de menu du jeu à sa place
    await press('Escape');
    expect(dialog()!.textContent).toContain('Menu du jeu');
    await press('Escape');
    expect(dialog()).toBeNull();
  });

  it("marche même si le focus n'est pas dans la fenêtre", async () => {
    await start();
    await press('F1');
    (document.activeElement as HTMLElement).blur();
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
    expect(dialog()).toBeNull();
  });

  it("ne fait rien tant qu'un dialogue du moteur attend une réponse", async () => {
    render(<App />);
    expect(dialog()!.textContent).toContain('SteamRTS'); // écran de départ
    await press('Escape');
    expect(dialog()!.textContent).toContain('SteamRTS');
  });

  it('dans un sous-menu, Échap revient au menu précédent, puis le ferme', async () => {
    await start();
    await selectNext();
    await press('F2');
    await press('a');
    expect(dialog()!.textContent).toContain('Aller vers');
    await press('Escape');
    expect(dialog()!.textContent).toContain('Actions de Ouvrier 1');
    await press('Escape');
    expect(dialog()).toBeNull();
  });
});

describe('combat : journal, ennemis et troupes', () => {
  const w = window as unknown as Record<string, (...a: unknown[]) => string>;

  it('J, E et A ouvrent des listes ligne par ligne ; Échap revient au combat', async () => {
    await start();
    await act(async () => { w.cevent('attaque-loups'); }); // cheat de la console
    expect(dialog()!.textContent).toContain('Attaque de loups !');
    await act(async () => { fireEvent.click(screen.getByText('Combattre')); });
    expect(dialog()!.textContent).toContain('Tour 1, Fantassin 1');

    await press('e');
    expect(dialog()!.textContent).toContain('Ennemis');
    expect(listRows()).toEqual([
      'Loup 1, 18 points de vie sur 18, première ligne, corps à corps',
      'Loup 2, 18 points de vie sur 18, première ligne, corps à corps',
    ]);
    await press('Escape');
    expect(dialog()!.textContent).toContain('Tour 1, Fantassin 1');

    await press('a');
    const troops = listRows();
    expect(troops).toHaveLength(4);
    expect(troops).toContain('Fusillier 1, 25 points de vie sur 25, arrière, à distance');

    await press('j'); // on passe directement d'une liste à l'autre
    expect(dialog()!.textContent).toContain('Journal du combat');
    expect(listRows()).toContain('Le combat commence !');
    await press('Escape');
    await press('Escape'); // le dialogue du combat n'est pas fermable par Échap
    expect(dialog()!.textContent).toContain('Tour 1, Fantassin 1');
  });

  it('les panneaux sont aussi des boutons du dialogue (atteignables aux flèches)', async () => {
    await start();
    await act(async () => { w.cevent(); });
    await act(async () => { fireEvent.click(screen.getByText('Combattre')); });
    expect(screen.getByRole('button', { name: 'Journal du combat' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Liste des ennemis' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mes troupes' })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mes troupes' })); });
    expect(dialog()!.textContent).toContain('Mes troupes');
  });
});

describe('cheats dans la console', () => {
  const w = window as unknown as Record<string, unknown> & { caddgold: (x?: number) => string; caddwood: (x?: string) => string; cevent: (id?: string) => string };

  it('addgold, addwood, event("help") et win sont disponibles sur window', async () => {
    await start();
    await act(async () => { w.caddgold(); w.caddwood('7'); });
    await press('i');
    expect(spoken()).toContain('Or 100 sur 500, bois 7 sur 500');
    expect(w.cevent('help')).toContain('attaque-loups');
    await act(async () => { void w.cwin; }); // taper `win` suffit, sans parenthèses
    expect(dialog()!.textContent).toContain('Objectif accompli !');
  });

  it('sont retirés quand le jeu se ferme', async () => {
    const { unmount } = render(<App />);
    expect(typeof w.caddgold).toBe('function');
    unmount();
    expect(w.caddgold).toBeUndefined();
  });
});

describe('lecture rapide et navigation entre les lieux', () => {
  const altArrow = (key: string) => press(key, key, false, true);

  it('sélectionner une unité ne lit plus son équipement ; X le lit en une phrase', async () => {
    await start();
    await selectNext();
    expect(spoken()).toContain('Ouvrier 1');
    expect(spoken()).not.toContain('équipé');
    await press('x', 'KeyX');
    expect(spoken()).toContain('Ouvrier 1, ne porte rien, équipé : hache, pioche');
  });

  it('X sans unité sélectionnée le dit', async () => {
    await start();
    await press('x', 'KeyX');
    expect(spoken()).toContain('Aucune unité sélectionnée');
  });

  it('Alt + flèche bas lit le lieu suivant, Alt + flèche haut le précédent', async () => {
    await start();
    await altArrow('ArrowDown');
    expect(spoken()).toContain('Campement');
    await altArrow('ArrowDown');
    expect(spoken()).toMatch(/Mine d'or, en B2\. 2 sur \d+/);
    await altArrow('ArrowUp');
    expect(spoken()).toContain('Campement');
  });

  it('Alt + flèche gauche est bloquée : Firefox ne revient pas à la page précédente', async () => {
    await start();
    const target = (document.activeElement ?? document.body) as HTMLElement;
    let allowed = true;
    await act(async () => { allowed = fireEvent.keyDown(target, { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }); });
    expect(allowed).toBe(false);
  });
});
