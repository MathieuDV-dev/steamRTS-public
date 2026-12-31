import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../audio/AudioManager';
import { resolveEnv, samplesEnabled } from '../environment';
import type { GameSettings } from '../engine/types';

const settings: GameSettings['audio'] = { enabled: true, volume: 0.1, sampleVolume: 0.6, hearOnlySelected: true };

afterEach(() => vi.unstubAllGlobals());

describe('environnement', () => {
  it('se déduit du mode de Vite', () => {
    expect(resolveEnv({ MODE: 'development' })).toBe('local');
    expect(resolveEnv({ MODE: 'test' })).toBe('local');
    expect(resolveEnv({ MODE: 'preprod' })).toBe('preprod');
    expect(resolveEnv({ MODE: 'production' })).toBe('prod');
    expect(resolveEnv({})).toBe('local');
  });

  it('VITE_APP_ENV est prioritaire ; une valeur inconnue est ignorée', () => {
    expect(resolveEnv({ MODE: 'development', VITE_APP_ENV: 'preprod' })).toBe('preprod');
    expect(resolveEnv({ MODE: 'production', VITE_APP_ENV: 'nimporte' })).toBe('prod');
  });

  it('les sons de fichiers ne jouent pas en local par défaut', () => {
    expect(samplesEnabled(undefined, 'local')).toBe(false);
    expect(samplesEnabled(undefined, 'preprod')).toBe(true);
    expect(samplesEnabled(undefined, 'prod')).toBe(true);
    expect(samplesEnabled(['prod'], 'preprod')).toBe(false);
    expect(samplesEnabled(['local', 'prod'], 'local')).toBe(true);
  });
});

describe('AudioManager et environnement', () => {
  it('samples: false -> aucun fichier son n’est demandé (ni son isolé, ni boucle)', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const audio = new AudioManager(settings, undefined, { samples: false });
    await audio.play('pieton_terre');
    audio.syncLoops([{ key: 'ouvrier-1', sound: 'pieton_terre', pan: 0, volume: 1 }]);
    await Promise.resolve();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('samples: true -> le fichier est demandé (et l’absence du fichier est signalée)', async () => {
    class FakeContext {
      state = 'running';
      resume() {}
    }
    vi.stubGlobal('AudioContext', FakeContext);
    const fetchSpy = vi.fn().mockResolvedValue({ ok: false, status: 404, headers: { get: () => '' } });
    vi.stubGlobal('fetch', fetchSpy);
    const warn = vi.fn();
    const audio = new AudioManager(settings, warn, { samples: true });
    await audio.play('pieton_terre');
    expect(fetchSpy).toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });
});
