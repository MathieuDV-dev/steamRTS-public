import { describe, expect, it } from 'vitest';
import type { MusicData } from '../engine/types';
import { MusicPlayer } from './MusicPlayer';

/** Un faux élément <audio> : garde les écouteurs, pour déclencher « ended » / « error » à la main. */
class FakeAudio {
  paused = true;
  loop = false;
  volume = 1;
  private readonly handlers: Record<string, (() => void)[]> = {};
  constructor(public url: string) {}
  addEventListener(name: string, fn: () => void) {
    (this.handlers[name] ??= []).push(fn);
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  fire(name: string) {
    this.handlers[name]?.forEach((fn) => fn());
  }
}

const library: MusicData = {
  tracks: { a: { url: 'https://exemple.org/a.mp3' }, b: { url: 'https://exemple.org/b.mp3', volume: 0.5 }, c: { url: 'https://exemple.org/c.mp3' }, local: { url: 'calme.mp3' } },
  playlists: { normal: { tracks: ['a', 'b'] }, combat: { tracks: ['c'] }, fichier: { tracks: ['local'] } },
};

const setup = (over: { gain?: () => number; samples?: boolean; lib?: MusicData } = {}) => {
  const made: FakeAudio[] = [];
  const warnings: string[] = [];
  const player = new MusicPlayer(
    over.lib ?? library,
    {
      enabled: true,
      samples: over.samples,
      baseVolume: 0.8,
      gain: over.gain ?? (() => 1),
      fadeMs: 0,
      createAudio: (url) => {
        const a = new FakeAudio(url);
        made.push(a);
        return a as unknown as HTMLAudioElement;
      },
    },
    (m) => warnings.push(m),
  );
  const playing = () => made.filter((a) => !a.paused).map((a) => a.url);
  return { player, made, warnings, playing };
};

describe('lecteur de musique', () => {
  it('joue la playlist demandée, enchaîne les pistes, et le volume tient compte de la piste', () => {
    const { player, made, playing } = setup();
    player.set('normal');
    expect(playing()).toEqual(['https://exemple.org/a.mp3']);
    expect(made[0].volume).toBeCloseTo(0.8);
    made[0].fire('ended');
    expect(playing()).toEqual(['https://exemple.org/b.mp3']);
    expect(made[1].volume).toBeCloseTo(0.4); // 0,8 x 0,5
    made[1].fire('ended');
    expect(playing()).toEqual(['https://exemple.org/a.mp3']); // la liste recommence
  });

  it('un combat coupe la musique normale ; à la fin elle reprend avec la piste suivante', () => {
    const { player, made, playing } = setup();
    player.set('normal');
    player.set('combat');
    expect(playing()).toEqual(['https://exemple.org/c.mp3']);
    expect(made[0].paused).toBe(true); // la musique normale est coupée
    expect(made[1].loop).toBe(true); // une seule piste : en boucle
    player.set('normal');
    expect(made[1].paused).toBe(true); // la musique de combat s'arrête
    expect(playing()).toEqual(['https://exemple.org/b.mp3']); // et la normale reprend à la piste suivante
  });

  it('null = silence ; demander deux fois la même playlist ne relance rien', () => {
    const { player, made, playing } = setup();
    player.set('normal');
    player.set('normal');
    expect(made).toHaveLength(1);
    player.set(null);
    expect(playing()).toEqual([]);
  });

  it('un fichier de public/music est cherché sous music/', () => {
    const { player, made } = setup();
    player.set('fichier');
    expect(made[0].url.endsWith('music/calme.mp3')).toBe(true);
  });

  it('une piste illisible est signalée une fois puis sautée ; si toutes échouent, on s\'arrête', () => {
    const { player, made, warnings, playing } = setup();
    player.set('normal');
    made[0].fire('error');
    expect(warnings).toHaveLength(1);
    expect(playing()).toEqual(['https://exemple.org/b.mp3']);
    made[1].fire('error');
    expect(playing()).toEqual([]);
    expect(made).toHaveLength(2); // pas de boucle infinie
  });

  it('volume à 0 : rien ne joue ; le remonter lance la musique', () => {
    let gain = 0;
    const { player, playing } = setup({ gain: () => gain });
    player.set('normal');
    expect(playing()).toEqual([]);
    gain = 1;
    player.refreshGain();
    expect(playing()).toEqual(['https://exemple.org/a.mp3']);
    gain = 0;
    player.refreshGain();
    expect(playing()).toEqual([]); // baissé à 0 : en pause
  });

  it("environnement local (samples: false) ou pas de musique configurée : silence, sans erreur", () => {
    const local = setup({ samples: false });
    local.player.set('normal');
    expect(local.made).toHaveLength(0);
    const empty = setup({ lib: { tracks: {}, playlists: {} } });
    empty.player.set('normal');
    expect(empty.made).toHaveLength(0);
  });
});
