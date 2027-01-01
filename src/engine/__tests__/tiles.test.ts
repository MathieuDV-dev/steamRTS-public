import { describe, expect, it } from "vitest";
import { GAME_DATA } from "../../data";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { exportState, importState } from "../../save/serialize";
import { describeCell } from "../describe";
import { Game } from "../game";
import { parseCell } from "../grid";
import { tilesOf, type TileTrigger } from "../tileData";

/** Une base calme (ni loups ni objectif atteignable) avec les tuiles voulues. */
const gameWith = (tiles: TileTrigger[], rng = () => 0.5) => {
  const data = classicData();
  data.scenarios.base.objectives = [{ type: "survive", duration: 99999 }];
  data.scenarios.base.events = [];
  (data.scenarios.base as unknown as { tiles: TileTrigger[] }).tiles = tiles;
  const g = new Game(data, { rng, store: new MemoryStore() });
  g.answerPrompt(0);
  g.select(1);
  return g;
};
const run = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds / 0.2); i++) g.tick(0.2); };
const heard = (g: Game, text: string) => g.state.log.filter((l) => l === text).length;
/** D2 est sur la route de C3 vers la forêt E1 : on la traverse sans s’y arrêter. */
const toForest = (g: Game) => { g.goTo("foret-1"); run(g, 6.5); };
const toD2AndBack = (g: Game) => { g.goTo("bois"); run(g, 2.4); g.goTo("campement"); run(g, 2.4); };

describe("tuiles déclencheuses", () => {
  it("un texte se dit quand l’unité s’arrête sur la tuile (stop par défaut)", () => {
    const g = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois." }]);
    toD2AndBack(g);
    expect(heard(g, "Un vieux bois.")).toBe(1);
  });

  it("stop : pas quand on traverse ; pass : oui", () => {
    const stop = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois." }]);
    toForest(stop);
    expect(heard(stop, "Un vieux bois.")).toBe(0);
    const pass = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois.", trigger: "pass" }]);
    toForest(pass);
    expect(heard(pass, "Un vieux bois.")).toBe(1);
  });

  it("par défaut : une fois par session, même si l’unité repasse", () => {
    const g = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois." }]);
    toD2AndBack(g);
    toD2AndBack(g);
    expect(heard(g, "Un vieux bois.")).toBe(1);
  });

  it("always : à chaque passage", () => {
    const g = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois.", always: true }]);
    toD2AndBack(g);
    toD2AndBack(g);
    expect(heard(g, "Un vieux bois.")).toBe(2);
  });

  it("la mémoire de session n’est PAS sauvegardée : une partie rechargée relit le texte", () => {
    const g = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois." }]);
    toD2AndBack(g);
    const saved = JSON.parse(JSON.stringify(exportState(g.state)));
    expect(saved.worlds.base.fired).toEqual([]);
    g.state = importState(saved, g.data);
    g.select(1);
    toD2AndBack(g);
    expect(heard(g, "Un vieux bois.")).toBe(2);
  });

  it("unique : une seule fois pour toute la partie, et c’est sauvegardé", () => {
    const g = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois.", unique: true }]);
    toD2AndBack(g);
    expect(g.world.fired).toContain("tile:t");
    const saved = JSON.parse(JSON.stringify(exportState(g.state)));
    g.state = importState(saved, g.data);
    g.select(1);
    toD2AndBack(g);
    expect(heard(g, "Un vieux bois.")).toBe(1);
  });

  it("chance : 0 % ne se déclenche jamais ; un tirage raté n’est pas mémorisé", () => {
    const never = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois.", chance: 0 }]);
    toD2AndBack(never);
    expect(heard(never, "Un vieux bois.")).toBe(0);
    // tirage 0,5 -> 50 : raté pour 40 %, réussi pour 60 %
    const miss = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois.", chance: 40, unique: true }]);
    toD2AndBack(miss);
    expect(heard(miss, "Un vieux bois.")).toBe(0);
    expect(miss.world.fired).not.toContain("tile:t");
    const hit = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois.", chance: 60 }]);
    toD2AndBack(hit);
    expect(heard(hit, "Un vieux bois.")).toBe(1);
  });

  it("un évènement se déclenche (embuscade) et ouvre son dialogue", () => {
    const g = gameWith([{ id: "emb", cell: "D2", event: "attaque-loups", trigger: "pass", unique: true }]);
    toForest(g);
    expect(g.getView().prompt?.title).toBe("Attaque de loups !");
  });

  it("who : seulement les types d’unités voulus", () => {
    const g = gameWith([{ id: "t", cell: "D2", text: "Un vieux bois.", who: "fantassin" }]);
    toD2AndBack(g); // l’ouvrier
    expect(heard(g, "Un vieux bois.")).toBe(0);
    g.select(1); g.select(1); // Ouvrier 1 -> Ouvrier 2 -> Fantassin 1
    toD2AndBack(g);
    expect(heard(g, "Un vieux bois.")).toBe(1);
  });

  it("la touche 5 relit le texte de la tuile avec le reste de la case ; describe:false le cache", () => {
    const g = gameWith([
      { id: "a", cell: "D2", text: "Un vieux bois." },
      { id: "b", cell: "D2", text: "Secret.", describe: false },
    ]);
    const text = describeCell(g, parseCell("D2"));
    expect(text).toContain("Un vieux bois.");
    expect(text).toContain("bois (");
    expect(text).not.toContain("Secret.");
  });

  it("toutes les tuiles des vrais scénarios sont valides", () => {
    for (const s of Object.values(GAME_DATA.scenarios)) {
      const ids = new Set<string>();
      for (const t of tilesOf(s)) {
        expect(ids.has(t.id), `${s.id} : id en double "${t.id}"`).toBe(false);
        ids.add(t.id);
        const p = parseCell(t.cell);
        expect(p.x < s.width && p.y < s.height, `${s.id} > ${t.id} : case hors carte`).toBe(true);
        expect(t.text || t.event, `${s.id} > ${t.id} : ni text ni event`).toBeTruthy();
        if (t.event) expect(GAME_DATA.events[t.event], `${s.id} > ${t.id} : évènement inconnu`).toBeDefined();
        if (t.chance !== undefined) expect(t.chance >= 0 && t.chance <= 100, `${s.id} > ${t.id} : chance 0-100`).toBe(true);
        for (const k of Array.isArray(t.who) ? t.who : t.who ? [t.who] : []) expect(GAME_DATA.units[k], `${s.id} > ${t.id} : unité inconnue`).toBeDefined();
      }
    }
  });
});

describe("attaque sur une tuile, avec un groupe (vrai scénario, C4)", () => {
  const setup = (wolfAttack: number) => {
    const data = structuredClone(GAME_DATA);
    data.enemies.loup.attack = wolfAttack;
    data.enemies.loup.hp = 200; // assez solides pour survivre au combat perdu
    const g = new Game(data, { rng: () => 0.5, store: new MemoryStore() });
    while (g.getView().prompt) g.answerPrompt(0);
    for (let i = 0; i < 12 && !g.world.selectedGroup; i++) g.select(1);
    return g;
  };
  const walk = (g: Game, dir: number) => { g.moveDir(dir); for (let i = 0; i < 200 && !g.getView().prompt; i++) g.tick(0.2); };
  const toC4 = (g: Game) => walk(g, 2);
  const toC3 = (g: Game) => walk(g, 8);
  /** Choisit toujours la première option (Combattre, Attaquer, première cible, Continuer). */
  const playOut = (g: Game) => { for (let i = 0; i < 200 && g.getView().prompt; i++) g.answerPrompt(0); };
  const open = (g: Game) => g.world.openAttacks?.["embuscade-1"];

  it("un groupe de trois ne déclenche qu’une attaque", () => {
    const g = setup(0);
    expect(g.world.units.filter((u) => u.groupId === g.world.selectedGroup).length).toBe(3);
    toC4(g);
    g.answerPrompt(0); // Combattre
    let fights = 1;
    for (let i = 0; i < 200 && g.getView().prompt; i++) {
      if (g.getView().prompt!.title === "Attaque de loups !") fights++;
      g.answerPrompt(0);
    }
    expect(fights).toBe(1);
  });

  it("défaite : l’attaque reste ouverte, les loups gardent leurs blessures, et la victoire la clôt", () => {
    const g = setup(1000);
    toC4(g);
    playOut(g);
    const left = [...open(g)!];
    expect(left.length).toBe(2);
    expect(left.reduce((a, b) => a + b, 0)).toBeLessThan(400); // ils ont été touchés
    expect(g.world.units.filter((u) => u.kind === "fantassin")).toEqual([]);

    // la sauvegarde conserve l'attaque en cours
    const saved = JSON.parse(JSON.stringify(exportState(g.state)));
    expect(importState(saved, g.data).worlds.base.openAttacks).toEqual({ "embuscade-1": left });

    // retour avec Garreth : les mêmes loups, avec les mêmes points de vie
    g.data.enemies.loup.attack = 0;
    g.data.units.garreth.attack = 1000;
    for (let i = 0; i < 12 && !g.world.selectedGroup; i++) g.select(1);
    toC3(g);
    expect(g.getView().prompt).toBeFalsy();
    toC4(g);
    expect(g.getView().prompt?.title).toBe("Attaque de loups !");
    g.answerPrompt(0); // Combattre
    const foes = g.promptInfo("e")!.lines.join(" ");
    for (const hp of left.filter((h) => h > 0)) expect(foes).toContain(`${hp} points de vie sur 200`);
    playOut(g);
    expect(open(g)).toBeUndefined();
  });

  it("défaite sur une tuile unique : elle se redéclenche quand même", () => {
    const g = setup(1000);
    const tile = tilesOf(g.world.def).find((t) => t.id === "embuscade-1")!;
    Object.assign(tile, { unique: true, always: false, chance: 100 });
    toC4(g);
    playOut(g);
    for (let i = 0; i < 12 && !g.world.selectedGroup; i++) g.select(1);
    toC3(g);
    toC4(g);
    expect(g.getView().prompt?.title).toBe("Attaque de loups !");
  });
});
