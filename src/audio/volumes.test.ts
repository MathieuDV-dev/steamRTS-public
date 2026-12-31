import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_DATA } from '../data';
import { Game } from '../engine/game';
import { optionRows } from '../engine/optionsMenu';
import type { GameEvent, GameSettings } from '../engine/types';
import { MemoryStore } from '../save/storage';
import { AudioManager, type LoopSpec } from './AudioManager';
import { CHANNEL_OF_ACTIVITY, computeLoops } from './soundscape';

const settings: GameSettings['audio'] = { enabled: true, volume: 0.1, sampleVolume: 0.6, hearOnlySelected: true };

afterEach(() => vi.unstubAllGlobals());

/** Un faux Web Audio : on compte ce qui est créé et on garde les gains pour les relire. */
function fakeAudio() {
  const log = {
    oscillators: 0,
    gains: [] as { gain: { value: number } }[],
    sources: [] as { started: boolean; stopped: boolean }[],
  };
  const link = (n: unknown) => n;
  class FakeContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    resume() {}
    createOscillator() {
      log.oscillators++;
      return { frequency: { value: 0 }, connect: link, start() {}, stop() {} };
    }
    createGain() {
      const g = {
        gain: {
          value: 1,
          setValueAtTime(v: number) {
            this.value = v;
          },
          exponentialRampToValueAtTime() {},
        },
        connect: link,
      };
      log.gains.push(g);
      return g;
    }
    createBufferSource() {
      const s = {
        buffer: null,
        loop: false,
        started: false,
        stopped: false,
        connect: link,
        disconnect() {},
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
      };
      log.sources.push(s);
      return s;
    }
    createStereoPanner() {
      return { pan: { value: 0 }, connect: link };
    }
    async decodeAudioData() {
      return {};
    }
  }
  vi.stubGlobal('AudioContext', FakeContext);
  const fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: { get: () => 'audio/ogg' }, arrayBuffer: async () => new ArrayBuffer(8) });
  vi.stubGlobal('fetch', fetchSpy);
  return { log, fetchSpy };
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('canal des signaux (bips)', () => {
  it('à 0 rien ne joue ; sinon le volume de base est multiplié par le gain du canal', () => {
    const { log } = fakeAudio();
    new AudioManager(settings, undefined, { gain: () => 0 }).cue('ok');
    expect(log.oscillators).toBe(0);
    new AudioManager(settings, undefined, { gain: () => 0.5 }).cue('ok');
    expect(log.oscillators).toBe(1);
    expect(log.gains[0].gain.value).toBeCloseTo(0.05);
  });

  it('sans fonction de gain, tout joue à fond (comportement d\'avant)', () => {
    const { log } = fakeAudio();
    new AudioManager(settings).cue('ok');
    expect(log.gains[0].gain.value).toBeCloseTo(0.1);
  });
});

describe('canal des effets (un fichier, une fois)', () => {
  it('à 0 le fichier n\'est même pas demandé', async () => {
    const { fetchSpy, log } = fakeAudio();
    await new AudioManager(settings, undefined, { samples: true, gain: () => 0 }).play('cri');
    expect(fetchSpy).not.toHaveBeenCalled();
    await new AudioManager(settings, undefined, { samples: true, gain: () => 1 }).play('cri');
    expect(log.sources).toHaveLength(1);
  });
});

describe('boucles : le gain de leur canal', () => {
  const spec: LoopSpec = { key: 'ouvrier-1', sound: 'pas', pan: 0, volume: 1, channel: 'movement' };

  it('un canal à 0 ne joue pas ; monter le volume la démarre, le baisser l\'ajuste, 0 l\'arrête', async () => {
    const { log } = fakeAudio();
    let level = 0;
    const audio = new AudioManager(settings, undefined, { samples: true, gain: () => level });

    audio.syncLoops([spec]);
    await flush();
    expect(log.sources).toHaveLength(0); // canal désactivé

    level = 1;
    audio.refreshGains();
    await flush();
    expect(log.sources).toHaveLength(1);
    expect(log.sources[0].started).toBe(true);
    expect(log.gains[0].gain.value).toBeCloseTo(0.6); // sampleVolume x 1 x gain du canal

    level = 0.5;
    audio.refreshGains();
    expect(log.gains[0].gain.value).toBeCloseTo(0.3);

    level = 0;
    audio.refreshGains();
    expect(log.sources[0].stopped).toBe(true);
  });

  it('un canal ne touche pas les autres', async () => {
    const { log } = fakeAudio();
    const audio = new AudioManager(settings, undefined, { samples: true, gain: (c) => (c === 'movement' ? 0 : 1) });
    audio.syncLoops([spec, { ...spec, key: 'ouvrier-2', channel: 'work' }]);
    await flush();
    expect(log.sources).toHaveLength(1); // seule la boucle du travail joue
  });

  it('après stopAll, un changement de volume ne rallume rien', async () => {
    const { log } = fakeAudio();
    const audio = new AudioManager(settings, undefined, { samples: true, gain: () => 1 });
    audio.syncLoops([spec]);
    await flush();
    audio.stopAll();
    audio.refreshGains();
    await flush();
    expect(log.sources).toHaveLength(1);
    expect(log.sources[0].stopped).toBe(true);
  });
});

describe('paysage sonore et options', () => {
  const newGame = () => {
    const g = new Game(GAME_DATA, { rng: () => 0.5, store: new MemoryStore() });
    g.answerPrompt(0);
    return g;
  };

  it('la marche est sur le canal des pas, la récolte et la construction sur celui du travail', () => {
    expect(CHANNEL_OF_ACTIVITY).toEqual({ walk: 'movement', gather: 'work', build: 'work' });
    const g = newGame();
    g.select(1);
    g.goTo('mine-or');
    expect(computeLoops(g.getView(), true)[0].channel).toBe('movement');
  });

  it('régler le volume des signaux joue un bip de contrôle (sauf à 0) ; les autres canaux restent muets', () => {
    const g = newGame();
    const events: GameEvent[] = [];
    g.onEvent((e) => events.push(e));
    const row = (start: string) => optionRows(g).find((r) => r.label.startsWith(start))!;
    row('Volume des signaux').change(-1);
    expect(events.some((e) => e.type === 'cue' && e.cue === 'ok')).toBe(true);
    events.length = 0;
    row('Volume des pas').change(-1);
    expect(events.some((e) => e.type === 'cue')).toBe(false);
    g.options.setVolume('cues', 1);
    events.length = 0;
    row('Volume des signaux').change(-1); // 1 -> 0 : désactivé, pas de bip
    expect(events.some((e) => e.type === 'cue')).toBe(false);
  });
});
