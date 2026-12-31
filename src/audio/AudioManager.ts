/*
 * AUDIO — tout ce qui fait du bruit, via l'API Web Audio du navigateur.
 *
 * Trois sortes de sons :
 *  1. cue()        : petits bips SYNTHÉTISÉS (aucun fichier) pour les évènements de fond ;
 *  2. play()       : un fichier de public/sounds joué UNE fois (ex. cri d'attaque) ;
 *  3. syncLoops()  : fichiers joués EN BOUCLE tant que l'action dure (ex. pas pendant la marche).
 *
 * VOLUMES PAR CANAL (options/options.ts) : chaque son appartient à un canal (bips : « cues », fichiers joués une fois : « effects »
 * par défaut, boucles : le canal de leur LoopSpec). Son volume final = réglage de base de game.json > audio x gain du canal
 * (options du joueur, de 0 à 1 : 0 = désactivé, rien ne joue). Le gain est demandé à CHAQUE son (`options.gain`), donc il est
 * toujours à jour ; pour les boucles déjà en cours, App appelle refreshGains() quand une option change.
 *
 * Les fichiers sont cherchés dans public/sounds/<nom>.ogg puis <nom>.mp3. S'il est absent ou illisible,
 * le son est ignoré et la raison est écrite UNE fois dans le journal (onWarn), pour que ça se diagnostique.
 *
 * Les navigateurs interdisent de jouer du son avant un geste de l'utilisateur : App appelle unlock()
 * à la première touche / au premier clic.
 */
import type { VolumeChannel } from '../options/options';
import type { GameSettings, SoundCue } from '../engine/types';

/** Canal des sons qui n'en disent pas : les sons ponctuels (sélection d'une unité, cris d'attaque). */
const DEFAULT_CHANNEL: VolumeChannel = 'effects';

/** Une boucle voulue : `key` identifie qui la produit (l'id de l'unité). */
export interface LoopSpec {
  key: string;
  sound: string;
  /** -1 (gauche) à 1 (droite). */
  pan: number;
  /** 0 à 1, multiplié par game.json > audio.sampleVolume et par le gain du canal. */
  volume: number;
  /** Canal de volume (options du joueur). Absent : « effects ». */
  channel?: VolumeChannel;
}

/** Bips : [fréquence Hz, durée s]. */
const CUES: Record<SoundCue, [number, number][]> = {
  arrive: [[660, 0.08]],
  gathered: [[440, 0.06], [550, 0.06]],
  deposit: [[784, 0.07], [988, 0.12]],
  depleted: [[440, 0.15], [330, 0.15], [220, 0.3]],
  built: [[523, 0.1], [659, 0.1], [784, 0.25]],
  income: [[880, 0.07], [1175, 0.15]],
  alert: [[440, 0.15], [660, 0.15], [440, 0.15]],
  ok: [[600, 0.06]],
  error: [[180, 0.18]],
  win: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]],
  lose: [[330, 0.2], [262, 0.2], [196, 0.4]],
  hit: [[150, 0.1]],
  save: [[392, 0.07], [523, 0.07], [659, 0.09]],
  discover: [[660, 0.06], [880, 0.06], [1100, 0.12]],
  dissipate: [[330, 0.1], [440, 0.1], [550, 0.1], [660, 0.2]],
};

const EXTENSIONS = ['ogg', 'mp3'];

interface ActiveLoop {
  sound: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private readonly samples = new Map<string, Promise<AudioBuffer | null>>();
  private readonly loops = new Map<string, ActiveLoop>();
  private readonly starting = new Set<string>();
  /** Les boucles voulues ET audibles (canal au-dessus de 0). */
  private wanted = new Map<string, LoopSpec>();
  /** La dernière liste demandée, telle quelle : refreshGains() la rejoue quand un volume change. */
  private lastSpecs: LoopSpec[] = [];

  constructor(
    private readonly settings: GameSettings['audio'],
    /** Appelé pour signaler un problème (fichier absent…) : App l'écrit dans le journal. */
    private readonly onWarn: (message: string) => void = () => undefined,
    /**
     * samples: false = aucun fichier son (ni boucle, ni son joué une fois) : seuls les bips synthétisés restent (voir src/environment.ts).
     * gain : le gain (0 à 1) d'un canal de volume, lu à chaque son (options du joueur). Absent : 1 partout.
     */
    private readonly options: { samples?: boolean; gain?: (channel: VolumeChannel) => number } = {},
  ) {
    if (options.samples === false && import.meta.env.MODE !== "test") {
      console.info("[SteamRTS] Sons de fichiers désactivés dans cet environnement (voir src/environment.ts et game.json > audio.sampleEnvironments).");
    }
  }

  /** Le gain actuel d'un canal (0 = désactivé). */
  private channelGain = (channel: VolumeChannel): number => this.options.gain?.(channel) ?? 1;

  /** Volume final d'une boucle : réglage de base x volume de la boucle (distance) x gain de son canal. */
  private loopGain = (spec: LoopSpec): number => this.settings.sampleVolume * spec.volume * this.channelGain(spec.channel ?? DEFAULT_CHANNEL);

  unlock(): void {
    const ctx = this.context();
    if (ctx.state === 'suspended') void ctx.resume();
  }

  private context(): AudioContext {
    return (this.ctx ??= new AudioContext());
  }

  /* ---------- 1. Bips ---------- */

  cue(name: SoundCue): void {
    const level = this.channelGain('cues');
    if (!this.settings.enabled || level <= 0) return;
    try {
      const ctx = this.context();
      let t = ctx.currentTime;
      for (const [freq, dur] of CUES[name]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(this.settings.volume * level, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur);
        t += dur;
      }
    } catch {
      /* audio indisponible : on ignore */
    }
  }

  /* ---------- 2. Un fichier, une fois ---------- */

  async play(name: string, pan = 0, volume = 1, channel: VolumeChannel = DEFAULT_CHANNEL): Promise<void> {
    if (!this.settings.enabled || this.options.samples === false || this.channelGain(channel) <= 0) return;
    const buffer = await this.sample(name);
    if (!buffer) return;
    const ctx = this.context();
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    src.buffer = buffer;
    gain.gain.value = this.settings.sampleVolume * volume * this.channelGain(channel); // relu après le chargement : le joueur a pu baisser entre-temps
    panner.pan.value = pan;
    src.connect(gain).connect(panner).connect(ctx.destination);
    src.start();
  }

  /* ---------- 3. Boucles ---------- */

  /**
   * Fait correspondre les boucles qui jouent à la liste voulue : démarre les nouvelles, arrête celles qui
   * ne sont plus voulues (ou dont le canal est désactivé), met à jour le panoramique et le volume des autres.
   * Peut être appelée souvent.
   */
  syncLoops(specs: LoopSpec[]): void {
    this.lastSpecs = specs;
    if (this.options.samples === false) specs = [];
    specs = specs.filter((s) => this.channelGain(s.channel ?? DEFAULT_CHANNEL) > 0); // un canal à 0 ne joue rien
    this.wanted = new Map(specs.map((s) => [s.key, s]));
    for (const [key, loop] of this.loops) {
      const w = this.wanted.get(key);
      if (!w || w.sound !== loop.sound) this.stopLoop(key);
    }
    for (const spec of specs) {
      const loop = this.loops.get(spec.key);
      if (loop) {
        loop.panner.pan.value = spec.pan;
        loop.gain.gain.value = this.loopGain(spec);
      } else {
        void this.startLoop(spec);
      }
    }
  }

  /** Un volume a changé dans les options : les boucles en cours prennent le nouveau gain (ou s'arrêtent, ou démarrent). */
  refreshGains(): void {
    this.syncLoops(this.lastSpecs);
  }

  stopAll(): void {
    this.lastSpecs = [];
    this.wanted = new Map();
    for (const key of [...this.loops.keys()]) this.stopLoop(key);
  }

  private stopLoop(key: string): void {
    const loop = this.loops.get(key);
    if (!loop) return;
    try {
      loop.src.stop();
    } catch {
      /* déjà arrêtée */
    }
    loop.src.disconnect();
    this.loops.delete(key);
  }

  private async startLoop(spec: LoopSpec): Promise<void> {
    if (!this.settings.enabled || this.starting.has(spec.key)) return;
    this.starting.add(spec.key);
    const buffer = await this.sample(spec.sound);
    this.starting.delete(spec.key);
    const wanted = this.wanted.get(spec.key);
    if (!wanted) return; // plus voulue entre-temps (ou canal désactivé)
    if (wanted.sound !== spec.sound) return void this.startLoop(wanted); // le son voulu a changé pendant le chargement
    if (!buffer || this.loops.has(spec.key)) return;
    const ctx = this.context();
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    src.buffer = buffer;
    src.loop = true;
    gain.gain.value = this.loopGain(wanted);
    panner.pan.value = wanted.pan;
    src.connect(gain).connect(panner).connect(ctx.destination);
    src.start();
    this.loops.set(spec.key, { sound: spec.sound, src, gain, panner });
  }

  /* ---------- Chargement des fichiers (avec cache) ---------- */

  private sample(name: string): Promise<AudioBuffer | null> {
    let p = this.samples.get(name);
    if (!p) {
      p = this.loadSample(name);
      this.samples.set(name, p);
    }
    return p;
  }

  private async loadSample(name: string): Promise<AudioBuffer | null> {
    const ctx = this.context();
    const problems: string[] = [];
    // Un lien https:// complet (son hébergé ailleurs, libre de droits) : une seule tentative. Le site doit autoriser notre origine (CORS).
    const isLink = /^https?:\/\//i.test(name);
    for (const ext of isLink ? [''] : EXTENSIONS) {
      try {
        const res = await fetch(isLink ? name : `${import.meta.env.BASE_URL}sounds/${name}.${ext}`);
        const type = res.headers?.get('content-type') ?? '';
        // Le serveur de dev renvoie index.html (code 200) pour un fichier absent : on le détecte ici.
        if (!res.ok || type.includes('text/html')) {
          problems.push(`${ext ? `.${ext} : ` : ''}absent (HTTP ${res.status}, ${type || 'type inconnu'})`);
          continue;
        }
        const bytes = await res.arrayBuffer();
        try {
          return await ctx.decodeAudioData(bytes);
        } catch {
          problems.push(`${ext ? `.${ext} : ` : ''}reçu (${type || 'type inconnu'}, ${Math.round(bytes.byteLength / 1024)} Ko) mais illisible par le navigateur`);
        }
      } catch (e) {
        // La requête elle-même a échoué : réseau, extension du navigateur ou gestionnaire de téléchargement qui l'intercepte…
        problems.push(`${ext ? `.${ext} : ` : ''}requête échouée (${e instanceof Error ? e.message : e})`);
      }
    }
    this.onWarn(`Son indisponible : « ${name} ». ${problems.join(' ; ')}. ${isLink ? '' : `Fichier attendu : public/sounds/${name}.ogg ou .mp3`}`);
    return null;
  }
}
