# Retouches dans les fichiers existants

Copiez d'abord les fichiers de `src/` (buildings.json remplace l'ancien).

## src/engine/types.ts
- `BuildingEffect` : remplacez la variante recruit par `{ type: "recruit"; units: Id[]; requires?: { phase?: number } }` et ajoutez `| { type: "expedition" }`.
- `ScenarioDef` : `nextBy?: "expedition";`
- `WorldState` :
```ts
expedition?: boolean;
found?: Id[];
explorations?: { target: Id; timer: number; duration: number; unit: Unit }[];
```

## src/data/checkContent.ts
Ajoutez `"expedition"` à `EFFECT_TYPES`, et dans le `switch` : `case "expedition": break;`

## src/engine/systems/effectText.ts
```ts
case "recruit":
	if ((e.requires?.phase ?? 1) > (ctx.world.phase ?? 1)) return null;
	return t("effects:recruit", { units: joinList(e.units.map((k) => unitName(ctx, k))) });
case "expedition":
	return t("effects:expedition");
```
Et dans `src/locales/fr/effects.json` : `"expedition": "permet de lancer des expéditions",`

## src/engine/systems/recruit.ts
```ts
export function recruitableKinds(ctx: GameContext): Id[] {
	const open = effectsOfType(builtEffects(ctx), "recruit").filter((e) => (e.requires?.phase ?? 1) <= (ctx.world.phase ?? 1));
	return [...new Set([...(townLevel(ctx).recruit ?? []), ...open.flatMap((e) => e.units)])];
}
```

## src/engine/game.ts
Import `updateExplorations` depuis `./systems/expeditions`, puis dans `tick()` après `updateRecruits` :
`updateExplorations(this, dt);`

## src/engine/kindSheets.ts (buildingSheet)
`items: [...expeditionEntries(game, key), loreItem(def.label, def.lore)],`
(import depuis `./expeditionMenu`)

## src/engine/systems/scenario.ts
Import `bringBack` depuis `./expeditions`.
Juste après la boucle des récompenses :
```ts
if (def.nextBy === "expedition") {
  ctx.ask({
    title: t('endScenario:titleDone'),
    text: [t('expeditions:searchNext'), describeRewards(ctx, def)].filter(Boolean).join(' '),
    options: [{ label: t('common:continue'), run: () => undefined }],
  });
  return;
}
```
Dans le `else` du bouton Continuer, avant `ctx.state.currentId = def.returnTo;` :
`bringBack(ctx, w, def.returnTo);`

## src/App.tsx
```tsx
import { isAdventureItem } from './engine/expeditionMenu';
import { AdventureDialog } from './ui/AdventureDialog';

// type Overlay
| { kind: 'adventure'; target: string; back: Menu[] }

// selectInMenu, après le test isPanelItem
if (isAdventureItem(item)) return setOverlay({ kind: 'adventure', target: item.adventure, back: menuStack });

// onEscape
if (overlay) return overlay.kind === 'menus' ? backInMenu() : overlay.kind === 'options' || overlay.kind === 'adventure' ? leaveOptions(overlay.back) : close();

// rendu, avant la branche 'text'
) : overlay?.kind === 'adventure' ? (
  <AdventureDialog game={game} target={overlay.target} onClose={() => leaveOptions(overlay.back)} onSent={close} />
```

## src/locales/fr/scenarios.json
```json
"carriere": { "name": "La Carrière", "resources": { "pierre-1": { "name": "Carrière" } } }
```

## Suite de l'histoire par exploration
Dans `scenarios/base.json`, ajoutez `"nextBy": "expedition"`.

## Tests à adapter
- `src/test/classic.ts`, dans `classicOf` :
```ts
delete d.scenarios.base.nextBy;
for (const b of Object.values(d.buildings)) for (const e of b.effects ?? []) if (e.type === "recruit") delete e.requires;
```
- `data.test.ts` : la liste des scénarios devient `["base", "carriere", "survie"]`.
