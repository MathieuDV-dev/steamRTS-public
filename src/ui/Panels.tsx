/*
 * PANNEAUX VISUELS (état, carte, derniers messages). Tout est aria-hidden côté App : NVDA passe par la
 * région vocale et les dialogues, jamais par ces éléments qui se mettent à jour 5 fois par seconde.
 * Composants "bêtes" : ils reçoivent la vue et l'affichent, sans aucune logique de jeu.
 * Les textes sont dans src/locales/<langue>/panels.json.
 */
import { cellLabel } from '../engine/grid';
import { TERRAINS } from '../engine/terrain';
import type { TerrainView } from '../engine/terrain';
import type { GameView } from '../engine/types';
import { useT } from '../i18n/react';

/** La vue du jeu, avec (si le moteur les fournit) les cases de terrain : voir engine/view.ts. */
type MapData = GameView & { terrain?: TerrainView[] };

export function StatusBar({ view }: { view: GameView }) {
  const t = useT();
  return (
    <p className="status">
      {view.scenarioName} · {t('panels:time', { n: Math.floor(view.time) })} · {view.stockText} · {view.supplyText}
      {view.paused ? ` · ${t('panels:paused')}` : ''} · {view.objective}
      {view.selected ? ` · ${view.selected.status}` : ` · ${t('panels:noUnit')}`}
    </p>
  );
}

export function MapView({ view }: { view: MapData }) {
  const t = useT();
  const { width, height } = view;
  const unknown = new Set(view.unknownCells);
  const cells = [];

  // Ligne d'en-tête : un coin vide, puis les lettres des colonnes (A, B, C…)
  cells.push(<div key="corner" className="axis" />);
  for (let x = 0; x < width; x++) {
    cells.push(<div key={`col-${x}`} className="axis">{String.fromCharCode(65 + x)}</div>);
  }

  for (let y = 0; y < height; y++) {
    // Début de chaque ligne : son numéro (1, 2, 3…)
    cells.push(<div key={`row-${y}`} className="axis">{y + 1}</div>);
    for (let x = 0; x < width; x++) {
      const label = cellLabel({ x, y }); // "C3" : lu par la bulle au survol (data-coord)
      const isCursor = view.cursor?.x === x && view.cursor?.y === y;
      // Case inconnue : vide, sans même le point central.
      if (unknown.has(label)) {
        cells.push(<div key={`${x}-${y}`} className={`cell unknown${isCursor ? ' cursor' : ''}`} data-coord={label} />);
        continue;
      }
      const res = view.resources.find((r) => r.cell.x === x && r.cell.y === y && r.amount > 0);
      const ground = view.terrain?.find((g) => g.cell.x === x && g.cell.y === y);
      const isTown = view.town.x === x && view.town.y === y;
      const here = view.units.filter((u) => u.cell.x === x && u.cell.y === y);
      const kinds = [...new Set(here.map((u) => u.kind))];
      const units = kinds.map((k) => `${here.filter((u) => u.kind === k).length}${k[0]}`).join(' ');
      const letter = isTown ? 'H' : res ? res.name[0].toUpperCase() : ground ? ground.letter : '·';
      cells.push(
        <div key={`${x}-${y}`} className={`cell${here.some((u) => u.selected) ? ' sel' : ''}${isCursor ? ' cursor' : ''}`} data-coord={label}>
          <b>{letter}</b>
          <small>{isTown && view.buildings.length ? `${t('panels:buildings', { n: view.buildings.length })} ` : ''}{units}</small>
        </div>,
      );
    }
  }

  // Attention : pas de variable locale nommée `t` ici, elle masquerait la fonction de traduction.
  const terrains = Object.values(TERRAINS).map((kind) => t('panels:terrain', { letter: kind.letter, label: kind.label })).join(' · ');
  return (
    <div>
      {/* +1 colonne étroite pour les numéros de ligne */}
      <div className="map" style={{ gridTemplateColumns: `1.6rem repeat(${width}, minmax(0, 1fr))` }}>{cells}</div>
      <p className="legend">{t('panels:legend', { terrains })}</p>
    </div>
  );
}

/** Les derniers messages, pour le regard. L'historique complet (accessible) est le dialogue Journal (J). */
export function RecentLog({ log }: { log: string[] }) {
  return (
    <ol className="recent">
      {log.slice(-6).reverse().map((l, i) => <li key={log.length - i}>{l}</li>)}
    </ol>
  );
}
