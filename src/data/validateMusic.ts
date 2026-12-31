/*
 * VALIDATION de data/json/music.json : pistes, playlists, et les playlists citées ailleurs (cartes, évènements, récompenses).
 * Même principe que loader.ts : toutes les fautes d'un coup, avec le fichier et le champ.
 */
import type { MusicData } from "../engine/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- on valide à la main : le contenu est inconnu ici
type Loose = Record<string, any>;
type Need = (ok: boolean, msg: string) => void;

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Vérifie music.json et retourne sa forme propre (jamais undefined, `null` devient « absent »). */
export function checkMusic(raw: Loose | undefined, need: Need): MusicData {
	const m = raw ?? {};
	const tracks: Loose = m.tracks ?? {};
	const playlists: Loose = m.playlists ?? {};
	need(typeof tracks === "object" && !Array.isArray(tracks), "music.json : tracks doit être un objet { id: { url } }");
	need(typeof playlists === "object" && !Array.isArray(playlists), "music.json : playlists doit être un objet { id: { tracks: [...] } }");
	for (const [id, t] of Object.entries<Loose>(tracks)) {
		need(typeof t?.url === "string" && t.url.trim() !== "", `music.json : la piste "${id}" doit avoir une url (lien https:// ou fichier de public/music)`);
		need(
			t?.volume === undefined || (typeof t.volume === "number" && t.volume >= 0 && t.volume <= 1),
			`music.json : la piste "${id}".volume doit être un nombre de 0 à 1`,
		);
	}
	for (const [id, p] of Object.entries<Loose>(playlists)) {
		need(Array.isArray(p?.tracks) && p.tracks.length > 0, `music.json : la playlist "${id}" doit lister au moins une piste (tracks)`);
		for (const k of p?.tracks ?? []) need(has(tracks, k), `music.json : la playlist "${id}" référence la piste inconnue "${k}"`);
		need(p?.shuffle === undefined || typeof p.shuffle === "boolean", `music.json : la playlist "${id}".shuffle doit être true ou false`);
	}
	for (const key of ["default", "combat"]) {
		const v = m[key];
		if (v === undefined || v === null) continue;
		need(typeof v === "string" && has(playlists, v), `music.json : ${key} référence la playlist inconnue "${v}"`);
	}
	return {
		tracks,
		playlists,
		...(typeof m.default === "string" ? { default: m.default } : {}),
		...(typeof m.combat === "string" ? { combat: m.combat } : {}),
	} as MusicData;
}

/** Une playlist citée par une carte, un évènement ou une récompense : vide / null (= « pas de changement » ou « retour ») est permis. */
export function checkPlaylistRef(music: MusicData, where: string, value: unknown, need: Need): void {
	if (value === undefined || value === null || value === "") return;
	need(typeof value === "string" && has(music.playlists, value), `${where} : playlist inconnue "${value}" (music.json > playlists)`);
}
