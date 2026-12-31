import { describe, expect, it } from "vitest";
import { classicData } from "../../test/fixtures";
import { MemoryStore } from "../../save/storage";
import { describeCursorCell } from "../commands/cursor";
import { Game } from "../game";
import { parseCell } from "../grid";

const newGame = () => {
  const game = new Game(classicData(), { rng: () => 0.5, store: new MemoryStore() });
  game.answerPrompt(0);
  return game;
};

const heard = (game: Game) => {
  const said: string[] = [];
  game.onEvent((event) => event.type === "speak" && said.push(event.text));
  return said;
};

describe("mode curseur", () => {
  it("entre en A1 en le lisant, rappelle la touche, puis quitte le mode", () => {
    const game = newGame();
    const said = heard(game);
    game.toggleCursor();
    expect(game.cursorActive).toBe(true);
    expect(game.getView().cursor).toEqual({ x: 0, y: 0 });
    expect(said.at(-1)).toContain("A1, rivière.");
    expect(said.at(-1)).toContain("Alt + P");
    game.toggleCursor();
    expect(game.cursorActive).toBe(false);
    expect(game.getView().cursor).toBeNull();
  });

  it("déplace le curseur sans déplacer les unités et annonce le bord de carte", () => {
    const game = newGame();
    const said = heard(game);
    game.toggleCursor();
    game.moveDir(8);
    expect(said.at(-1)).toBe("Bord de la carte.");
    expect(game.getView().cursor).toEqual({ x: 0, y: 0 });
    game.moveDir(2);
    expect(said.at(-1)).toBe("A2, rivière.");
    game.moveDir(6);
    expect(said.at(-1)).toBe("B2, mine d'or.");
    expect(game.world.units.every((unit) => unit.path.length === 0)).toBe(true);
  });

  it("compte les groupes une fois et les unités seules par type", () => {
    const game = newGame();
    const said = heard(game);
    game.toggleCursor();
    game.moveDir(3);
    game.moveDir(3);
    expect(said.at(-1)).toBe("C3, campement. Groupe 1 (2 unités) et 2 ouvriers.");
  });

  it("ne révèle sur une case inconnue que sa vapeur", () => {
    const game = newGame();
    const cell = parseCell("C5");
    game.world.discovered = game.world.discovered.filter((label) => label !== "C5");
    game.world.resources.push({ id: "secret", name: "Secret", kind: "gold", cell, amount: 5 });
    game.world.veils.C5 = "vapeur-epaisse";
    expect(describeCursorCell(game, cell)).toBe("C5, vapeur épaisse.");
    game.world.veils.C5 = "vapeur-legere";
    expect(describeCursorCell(game, cell)).toBe("C5, case inconnue.");
  });

  it("fonctionne en pause sans créer d'ordre, de modification sauvegardable ni de journal", () => {
    const game = newGame();
    const said = heard(game);
    game.togglePause();
    game.toggleCursor();
    game.moveDir(2);
    expect(said.at(-1)).toBe("A2, rivière.");
    expect(game.planner.labels()).toHaveLength(0);
    expect(game.unsavedChanges).toBe(false);
    expect(game.state.log.join(" ")).not.toContain("A2, rivière");
  });

  it("la touche 5 lit le détail de la case du curseur", () => {
    const game = newGame();
    const said = heard(game);
    game.toggleCursor();
    game.moveDir(3);
    game.info("cell");
    expect(said.at(-1)).toContain("mine d'or (100 or)");
  });
});
