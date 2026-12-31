/*
 * VALIDATION des déclencheurs d'un scénario (.json/scenarios/*.json > events), appelée par data/loader.ts.
 * Chaque entrée : { id, event, at } OU { id, event, on, match?, after? } (voir engine/systems/signals.ts).
 * Les messages disent le fichier, l'évènement et le champ fautifs, comme le reste du chargeur.
 */
import { SIGNALS } from "../engine/systems/signals";
import { checkCondition } from "./validateStory";

type Need = (ok: boolean, message: string) => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- on valide à la main : le contenu est inconnu ici
type Loose = Record<string, any>;

const afterList = (ev: Loose): string[] => (ev.after === undefined ? [] : Array.isArray(ev.after) ? ev.after : [ev.after]);
const isScalar = (x: unknown): boolean => typeof x === "string" || typeof x === "number";

export function checkTriggers(s: Loose, at: string, need: Need): void {
	const list: Loose[] = Array.isArray(s.events) ? s.events : [];
	const ids = list.map((e) => e.id);

	list.forEach((ev, i) => {
		const who = `${at} : évènement "${ev.id}"`;
		need(typeof ev.id === "string" && ev.id !== "", `${at} : l'évènement n° ${i + 1} n'a pas d'id`);
		need(ids.indexOf(ev.id) === i, `${who} : id en double`);

		if (ev.on === undefined) {
			need(typeof ev.at === "number" && ev.at >= 0, `${who} : sans "on", il faut "at" (un nombre de secondes >= 0)`);
			need(ev.match === undefined, `${who} : "match" ne sert qu'avec "on"`);
		} else {
			need(typeof ev.on === "string" && (SIGNALS as readonly string[]).includes(ev.on), `${who} : signal inconnu « ${ev.on} » (disponibles : ${SIGNALS.join(", ")})`);
			need(ev.at === undefined, `${who} : "at" et "on" s'excluent`);
		}

		if (ev.match !== undefined) {
			const ok = ev.match && typeof ev.match === "object" && !Array.isArray(ev.match) && Object.values(ev.match).every((v) => isScalar(v) || (Array.isArray(v) && v.length > 0 && v.every(isScalar)));
			need(!!ok, `${who} : "match" doit être { paramètre: valeur ou liste de valeurs }`);
		}

		if (ev.if !== undefined) checkCondition(ev.if, who, need);
		const after = afterList(ev);
		need(ev.after === undefined || after.every((x) => typeof x === "string"), `${who} : "after" doit être un id ou une liste d'ids`);
		for (const id of after) {
			need(id !== ev.id, `${who} : after « ${id} » : un évènement ne peut pas s'attendre lui-même`);
			need(ids.includes(id), `${who} : after « ${id} » n'existe pas dans ce scénario`);
		}
	});

	// Une boucle (a attend b, b attend a) : aucun des deux n'écouterait jamais.
	const deps = new Map(list.map((e) => [e.id, afterList(e)]));
	const visiting = new Set<string>();
	const done = new Set<string>();
	const visit = (id: string, path: string[]): void => {
		if (done.has(id)) return;
		if (visiting.has(id)) return need(false, `${at} : "after" forme une boucle : ${[...path, id].join(" -> ")}`);
		visiting.add(id);
		for (const d of deps.get(id) ?? []) if (deps.has(d)) visit(d, [...path, id]);
		visiting.delete(id);
		done.add(id);
	};
	for (const id of deps.keys()) visit(id, []);
}
