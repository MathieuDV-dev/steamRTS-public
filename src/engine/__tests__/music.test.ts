import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../../data';
import { MemoryStore } from '../../save/storage';
import { Game } from '../game';
import { triggerEventById } from '../systems/events';
import type { GameData, GameEvent } from '../types';

/** Les données du jeu avec deux playlists (les vraies n'ont pas encore de liens). */
const withMusic = (over: Partial<GameData['music']> = {}): GameData => ({
  ...GAME_DATA,
  music: {
    tracks: { a: { url: 'https://exemple.org/a.mp3' }, b: { url: 'https://exemple.org/b.mp3' }, c: { url: 'https://exemple.org/c.mp3' } },
    playlists: { normal: { tracks: ['a'] }, combat: { tracks: ['b'] }, calme: { tracks: ['c'] } },
    default: 'normal',
    combat: 'combat',
    ...over,
  },
});

const newGame = (data: GameData) => {
  const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
  const music: (string | null)[] = [];
  g.onEvent((e: GameEvent) => e.type === 'music' && music.push(e.playlist));
  g.answerPrompt(0);
  return { g, music };
};

describe('musique du moteur', () => {
  it('joue la playlist par défaut, et rien si music.json est vide', () => {
    expect(newGame(withMusic()).g.music).toBe('normal');
    expect(newGame(GAME_DATA).g.music).toBe(null);
  });

  it('la couche combat passe devant, puis la musique normale revient (une seule annonce à chaque changement)', () => {
    const { g, music } = newGame(withMusic());
    g.setMusic('battle', 'combat');
    expect(g.music).toBe('combat');
    g.setMusic('battle', 'combat'); // rien de nouveau
    g.setMusic('battle', null);
    expect(g.music).toBe('normal');
    expect(music).toEqual(['combat', 'normal']);
  });

  it("un évènement d'attaque joue la musique de combat, et la coupe à la fin du combat", () => {
    const { g, music } = newGame(withMusic());
    triggerEventById(g, 'attaque-loups'); // menu Combattre / Joker / Fuir
    g.answerPrompt(0); // Combattre
    expect(g.music).toBe('combat');
    expect(music.at(-1)).toBe('combat');
    // On répond toujours au premier choix (Attaquer, première cible, Continuer…) jusqu'à la fin du combat
    for (let i = 0; i < 400 && g.getView().prompt; i++) g.answerPrompt(0);
    expect(g.music).toBe('normal');
    expect(music.at(-1)).toBe('normal');
  });

  it("la musique d'une carte et celle d'un évènement remplacent la musique par défaut", () => {
    const { g } = newGame(withMusic());
    const def = g.world.def; // partagée par tous les tests : on la remet comme elle était
    try {
      def.music = 'calme';
      g.setMusic('scene', null);
      expect(g.music).toBe('calme');
      g.setMusic('scene', 'combat');
      expect(g.music).toBe('combat');
      g.setMusic('scene', 'inconnue'); // une playlist inconnue est ignorée
      expect(g.music).toBe('calme');
    } finally {
      delete def.music;
    }
  });
});
