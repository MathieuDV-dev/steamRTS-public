/*
 * GENRE DES UNITÉS — masculin, féminin ou neutre (« iel »). Les textes s'accordent avec le genre de l'unité.
 *
 * Dans units.json (et dans un fichier de héros), le champ « gender » dit comment le genre est choisi à la CRÉATION de l'unité :
 *   "random"                     (défaut) tirage au sort entre masculin et féminin : ouvrier ou ouvrière
 *   "male" | "female" | "neutral"  fixé
 *   ["female", "neutral"]         tirage au sort parmi la liste
 * Le genre choisi est mémorisé dans unit.gender (sauvegardé). Un héros se fixe à la main : "gender": "neutral".
 *
 * LE NOM suit le genre : « Ouvrier 1 » / « Ouvrière 2 ». Chaque langue écrit ses formes dans src/locales/<langue>/units.json
 * (label, label_female, label_neutral : sans forme féminine ou neutre, le nom de base sert). Aucune règle de grammaire ici.
 *
 * LES TEXTES : pronom() donne il / elle / iel (gender.json). Dans l'aide : {il} et {Il}.
 */
import type { Gender, GenderSpec, UnitDef } from "./types";
import { capitalize, t } from "../i18n";

export const GENDERS: Gender[] = ["male", "female", "neutral"];

/** Le genre d'une unité ; les vieilles sauvegardes et les ennemis n'en ont pas : masculin. */
export const genderOf = (u: { gender?: Gender } | undefined): Gender => u?.gender ?? "male";

/** « il », « elle » ou « iel » : gender.json, clés pronoun_male / pronoun_female / pronoun_neutral. */
export const pronom = (g: Gender | undefined): string => t("gender:pronoun", { context: g ?? "male" });
/** « Il », « Elle » ou « Iel » (début de phrase). */
export const Pronom = (g: Gender | undefined): string => capitalize(pronom(g));

/**
 * Le nom du type d'unité selon le genre (« Ouvrière »). Les formes se déclarent dans la langue, unité par unité
 * (units.json : label, label_female, label_neutral) ; sans forme féminine ou neutre, le nom de base sert.
 */
export function labelFor(def: Pick<UnitDef, "label"> & { labelFemale?: string; labelNeutral?: string }, g: Gender | undefined): string {
	if (g === "female") return def.labelFemale ?? def.label;
	if (g === "neutral") return def.labelNeutral ?? def.label;
	return def.label;
}

/**
 * Tire un genre. « random » = féminin si le tirage est sous 0,5 : avec un tirage fixé à 0,5 (les tests) tout le monde est masculin.
 * Sans générateur, même résultat (pas de hasard caché : une partie de test reste reproductible).
 */
export function pickGender(spec: GenderSpec | undefined, rng: () => number = () => 0.5): Gender {
	if (spec === "male" || spec === "female" || spec === "neutral") return spec;
	if (Array.isArray(spec) && spec.length > 0) return spec[Math.min(spec.length - 1, Math.floor(rng() * spec.length))];
	return rng() < 0.5 ? "female" : "male";
}

/** Le genre d'une nouvelle unité de ce type (units.json > gender). */
export const pickUnitGender = (data: { units: Record<string, UnitDef> }, kind: string, rng?: () => number): Gender => pickGender(data.units[kind]?.gender, rng);

/** « homme », « femme », « neutre » → un genre, ou null. Pour la validation des données. */
export const isGenderSpec = (x: unknown): x is GenderSpec =>
	x === "random" || (typeof x === "string" && (GENDERS as string[]).includes(x)) || (Array.isArray(x) && x.length > 0 && x.every((g) => (GENDERS as string[]).includes(g)));
