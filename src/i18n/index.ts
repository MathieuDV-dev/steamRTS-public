/*
 * TRADUCTION — la SEULE porte d'entrée des textes visibles par le joueur : `t("espace:cle", { variables })`.
 *
 * Ce fichier ne connaît pas React (le moteur l'importe). La partie React est dans i18n/react.ts.
 *
 * Règles (voir src/locales/LISEZ-MOI.md) :
 *  - le français est la langue de secours : une clé absente d'une langue s'affiche en français ;
 *  - PLURIEL : t("cle", { count: n }) cherche cle_one / cle_other (en français 0 et 1 sont au singulier) ;
 *  - GENRE : t("cle", { context: "female" }) cherche cle_female, puis cle ;
 *  - LISTE : « {{items, list}} » donne « a, b et c » (français) ou « a, b, and c » (anglais) ;
 *  - NOMBRE : « {{n, num}} » donne « 2,5 » (français) ou « 2.5 » (anglais), sans séparateur de milliers (NVDA) ;
 *  - MINUSCULE / MAJUSCULE : « {{label, lowercase}} », « {{label, capitalize}} ».
 */
import i18next, { type TOptions } from "i18next";
import { RESOURCES } from "./resources";

export const FALLBACK = "fr";

/** Langue de test : le français, entre ⟦ ⟧. Tout ce qui est dit SANS ces crochets est un texte oublié dans le code. */
/** Code de langue valide pour Intl (listes, nombres, pluriels du français) : « x » ouvre un usage privé. */
export const PSEUDO = "fr-x-qps";
export const PSEUDO_OPEN = "⟦";
export const PSEUDO_CLOSE = "⟧";

/** Les langues livrées (un dossier dans src/locales), le français d'abord. */
export const LANGUAGES: string[] = [
	FALLBACK,
	...Object.keys(RESOURCES)
		.filter((l) => l !== FALLBACK)
		.sort(),
];

export const i18n = i18next.createInstance();

const NAMESPACES = [...new Set(Object.values(RESOURCES).flatMap((r) => Object.keys(r)))];

/* ---------- Clés manquantes ---------- */

const missing: string[] = [];
/** Les clés demandées mais absentes (« langue:espace:clé »), depuis le dernier appel de takeMissing(). */
export const takeMissing = (): string[] => missing.splice(0);

/* ---------- Langue de test ---------- */

const pseudo = {
	type: "postProcessor" as const,
	name: "pseudo",
	process(value: unknown, _key: unknown, options: { lng?: string } | undefined, translator: { language?: string }): unknown {
		const lng = options?.lng ?? translator.language;
		return lng?.toLowerCase() === PSEUDO && typeof value === "string" ? `${PSEUDO_OPEN}${value}${PSEUDO_CLOSE}` : value;
	},
};

void i18n.use(pseudo).init({
	resources: RESOURCES,
	lng: FALLBACK,
	fallbackLng: FALLBACK,
	ns: NAMESPACES,
	defaultNS: NAMESPACES[0],
	initAsync: false, // les ressources sont dans le paquet : tout est prêt tout de suite, les tests restent synchrones
	postProcess: ["pseudo"],
	interpolation: { escapeValue: false }, // du texte lu par NVDA, pas du HTML : « l'ouvrier » ne doit pas devenir « l&#39;ouvrier »
	saveMissing: true,
	// une {{variable}} oubliée dans un appel à t() : notée (et fait échouer le test qui l'a provoquée), au lieu d'un trou silencieux
	missingInterpolationHandler: (text: string, value: string[]) => {
		missing.push(`${i18n.language}:interpolation:${value[1]} dans « ${text} »`);
		return "";
	},
	missingKeyHandler: (lngs, ns, key) => void missing.push(`${lngs.join(",")}:${ns}:${key}`),
	react: { useSuspense: false },
});

/* ---------- Formats ---------- */

const formatter = i18n.services.formatter!;
/** Nombre à la française (« 2,5 »), 2 décimales au plus, sans séparateur de milliers. */
formatter.add("num", (value, lng) => new Intl.NumberFormat(lng, { maximumFractionDigits: 2, useGrouping: false }).format(Number(value)));
formatter.add("lowercase", (value, lng) => String(value).toLocaleLowerCase(lng));
formatter.add("capitalize", (value, lng) => {
	const s = String(value);
	return s.charAt(0).toLocaleUpperCase(lng) + s.slice(1);
});

/* ---------- t() ---------- */

/** LA fonction de traduction du jeu. Clé inconnue : la clé elle-même (et elle est notée, voir takeMissing). */
export function t(key: string, options?: TOptions): string {
	return (options ? i18n.t(key, options) : i18n.t(key)) as unknown as string;
}

/** Majuscule initiale selon la langue en cours (« ferme » -> « Ferme »). */
export function capitalize(text: string): string {
	return text.charAt(0).toLocaleUpperCase(i18n.language) + text.slice(1);
}

/** Minuscules selon la langue en cours (pour les noms de données écrits avec une majuscule : « Ferme » -> « ferme »). */
export const lower = (text: string): string => text.toLocaleLowerCase(i18n.language);

/** Nombre selon la langue (« 2,5 » / « 2.5 »), `digits` décimales au plus, sans séparateur de milliers. */
export const num = (value: number, digits = 2): string => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits, useGrouping: false }).format(value);

/** Date et heure selon la langue (« 15/11/2026 13:11:03 »). */
export const formatDateTime = (ms: number): string => new Date(ms).toLocaleString(i18n.language);

/** « a, b, c » : les éléments d'une énumération, avec le séparateur de la langue (common.json > listSeparator). */
export const joinList = (items: string[]): string => items.join(t("common:listSeparator"));

/** « a, b et c » : liste avec conjonction, selon la langue (Intl.ListFormat). */
export const andList = (items: string[]): string => t("common:and", { items });

/** « a, b ou c » : liste avec « ou », selon la langue. */
export const orList = (items: string[]): string => t("common:or", { items });

/** Tout le contenu d'un fichier de langue (pour construire une structure à partir de ses clés, voir data/localize.ts). */
export const bundleOf = (ns: string, lng: string = FALLBACK): Record<string, unknown> => (i18n.getResourceBundle(lng, ns) ?? {}) as Record<string, unknown>;

/** Le nom d'une langue, écrit dans cette langue (src/locales/<langue>/meta.json > name) : « Français », « English ». */
export const languageName = (lng: string): string => String((bundleOf("meta", lng).name as string | undefined) ?? lng);

/** Le texte existe-t-il dans cette langue (sans repli) ? Sert à savoir si un texte facultatif est fourni. */
export const hasText = (key: string, lng: string = FALLBACK): boolean => i18n.exists(key, { lng, fallbackLng: false });

/* ---------- Choix de la langue ---------- */

export const getLanguage = (): string => i18n.language;

/** Change la langue du jeu ; met aussi à jour l'attribut lang de la page (NVDA choisit sa voix d'après lui). */
export function setLanguage(lng: string): void {
	void i18n.changeLanguage(lng);
	if (typeof document !== "undefined") document.documentElement.lang = lng === PSEUDO ? FALLBACK : lng;
}

/**
 * Langue à utiliser au démarrage : la langue mémorisée si on la livre, sinon celle du navigateur (« fr-FR » -> « fr »),
 * sinon le français. Fonction pure : testable.
 */
export function resolveLanguage(vars: { stored?: string | null; browser?: readonly string[] }, available: readonly string[] = LANGUAGES): string {
	const ok = (l: string | null | undefined): l is string => !!l && (available.includes(l) || l === PSEUDO);
	if (ok(vars.stored)) return vars.stored;
	for (const b of vars.browser ?? []) {
		const base = b.split("-")[0].toLowerCase();
		if (ok(base)) return base;
	}
	return FALLBACK;
}
