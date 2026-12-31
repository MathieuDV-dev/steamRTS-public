import { registerRegion } from '../a11y/announcer';

/** Région vocale unique (voir a11y/announcer.ts) : invisible, lue par NVDA. */
export function Announcer() {
  return <div ref={registerRegion} className="sr-only" aria-live="polite" />;
}
