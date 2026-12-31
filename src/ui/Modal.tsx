/*
 * MODAL ACCESSIBLE — le composant de dialogue utilisé partout (menus, aide, journal, tableau, évènements).
 *
 * Les fenêtres avec des choix partagent le même contenu : un titre h2, un chapo en paragraphe, puis des boutons.
 * Haut / bas parcourent le titre, le chapo et les boutons ; Tab / Maj+Tab parcourent les seuls contrôles.
 * Un sous-menu s'ouvre par Entrée ou droite ; gauche revient au niveau précédent. Les raccourcis clavier restent disponibles.
 *
 * `menu` et `quiet` sont rendus dans #game (role="application"), comme groupe sans nom. `quiet` sert aux prompts du moteur,
 * dont l'annonce d'ouverture est gérée par la région vocale. Les fenêtres normales gardent role="dialog" pour leur contenu
 * riche (aide, tableaux). F1 est la seule fenêtre qui conserve le focus initial sur le titre.
 *
 * Échap n'est PAS géré ici : c'est App qui décide. À la fermeture, le focus retourne là où il était, ou au jeu (#game).
 */
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { leadIn, sentence } from "./leadIn";

export interface ModalItem {
	label: string;
	/** Description stable, annoncée à l'entrée dans le bouton (ex. valeur actuelle d'une option). */
	description?: string;
	/** L'entrée reste focalisable mais son activation ne fait rien. */
	disabled?: boolean;
	shortcut?: string;
	/** Ouvre un sous-menu : la flèche droite le choisit (menus sans onglets). */
	opens?: boolean;
	/** Menus : affichage pour le regard seulement (aria-hidden, NVDA ne le lit pas), après le libellé. */
	visual?: ReactNode;
}

export interface ModalTab {
	label: string;
	items: ModalItem[];
}

interface Props {
	title: string;
	text?: string;
	items: ModalItem[];
	/** `index` : le choix ; `tab` est conservé pour compatibilité et vaut toujours 0. */
	onSelect: (index: number, tab: number) => void;
	/** Contenu supplémentaire entre le texte et les boutons (tableau, liste…). */
	children?: ReactNode;
	/** Dialogue silencieux, posé dans le jeu : ni titre, ni « dialogue », ni description lus par NVDA. */
	quiet?: boolean;
	/** Le focus arrive sur le TITRE (et non sur le dernier bouton) : NVDA lit alors le texte du haut vers le bas (aide F1). */
	focusTitle?: boolean;
	/** Quand cette valeur change (nouveau tour de combat), le focus revient au premier bouton. */
	focusKey?: string;
	/** Menus : flèche gauche = revenir au menu précédent (absent : la flèche gauche ne fait rien). */
	onBack?: () => void;
	/** Menu sobre (voir plus haut). */
	menu?: boolean;
	/** @deprecated Construire les catégories avec des `submenu` ; gardé pour compatibilité de type. */
	tabs?: ModalTab[];
	/** Menus : flèche gauche (-1) ou droite (1) sur la ligne `index` en change la valeur (options). */
	onAdjust?: (index: number, delta: -1 | 1) => void;
}

/** Nombre de dialogues ouverts : au remplacement d'un dialogue par un autre, le focus ne repasse pas par le jeu. */
let openModals = 0;

const firstFocusable = (root: HTMLElement | null): HTMLElement | null | undefined =>
	root?.querySelector<HTMLElement>("[data-autofocus]") ?? root?.querySelector<HTMLElement>("button");

export function Modal({ title, text, items: itemsProp, onSelect, children, quiet = false, focusKey, focusTitle = false, onBack, menu = false, onAdjust }: Props) {
	const ref = useRef<HTMLDivElement>(null);
	const id = useId();
	const items = itemsProp;
	/** Posé dans le jeu (#game), sans nom ni description : les dialogues du moteur et les menus. */
	const silent = quiet || menu;
	// Dialogue silencieux : il est affiché dans #game (via un portail), dès que cet élément existe.
	const [host, setHost] = useState<HTMLElement | null>(null);
	useLayoutEffect(() => {
		if (silent) setHost(document.getElementById("game") ?? document.body);
	}, [silent]);
	const ready = !silent || host !== null;

	useEffect(() => {
		if (!ready) return;
		openModals++;
		const previous = document.activeElement as HTMLElement | null;
		if (menu) {
			// NVDA lit le titre, le chapo et le premier choix à la prise de focus.
			const target =
				ref.current?.querySelector<HTMLElement>("[data-info-item]") ??
				ref.current?.querySelector<HTMLElement>("[data-item]") ??
				ref.current?.querySelector<HTMLElement>("[data-nav]");
			if (target) {
				leadIn(
					target,
					[title, text]
						.filter((line): line is string => Boolean(line))
						.map(sentence)
						.join(" "),
				);
				target.focus();
			}
		} else firstFocusable(ref.current)?.focus();
		return () => {
			openModals--;
			queueMicrotask(() => {
				if (openModals > 0) return; // un autre dialogue vient de s'ouvrir : il a déjà le focus
				const usable = previous && previous !== document.body && document.contains(previous);
				(usable ? previous : document.getElementById("game"))?.focus();
			});
		};
	}, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

	// Nouveau tour (même dialogue, autre contenu) : le focus revient au premier bouton.
	const firstRun = useRef(true);
	useEffect(() => {
		if (firstRun.current) {
			firstRun.current = false;
			return;
		}
		firstFocusable(ref.current)?.focus();
	}, [focusKey]);

	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		const rows = [...(ref.current?.querySelectorAll<HTMLElement>("[data-nav], button") ?? [])]; // titre, texte, [catégorie], choix (ordre du DOM)
		const i = rows.indexOf(document.activeElement as HTMLElement);
		const focus = (n: number) => rows[(n + rows.length) % rows.length]?.focus();
		const itemAt = menu && i >= 0 && rows[i].dataset.item !== undefined ? Number(rows[i].dataset.item) : -1;
		// Dans une zone qui défile (liste, tableau) les flèches ne doivent pas changer de bouton.
		const inScroll = (e.target as HTMLElement).closest("[data-autofocus]") !== null;
		if (e.key === "ArrowDown" && !inScroll) {
			e.preventDefault();
			focus(i + 1);
		} else if (e.key === "ArrowUp" && !inScroll) {
			e.preventDefault();
			focus(i - 1);
		} else if (e.key === "Home" && !inScroll) {
			e.preventDefault();
			focus(0);
		} else if (e.key === "End" && !inScroll) {
			e.preventDefault();
			focus(rows.length - 1);
		} else if (menu && onAdjust && (e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.altKey && !e.ctrlKey && !e.metaKey) {
			if (itemAt >= 0) {
				e.preventDefault();
				e.stopPropagation();
				onAdjust(itemAt, e.key === "ArrowLeft" ? -1 : 1);
			}
		} else if (menu && e.key === "ArrowRight") {
			if (itemAt >= 0 && !items[itemAt]?.disabled && items[itemAt]?.opens) {
				e.preventDefault();
				onSelect(itemAt, 0);
			}
		} else if (menu && e.key === "ArrowLeft") {
			if (onBack) {
				e.preventDefault();
				onBack();
			}
		} else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
			const idx = items.findIndex((it) => !it.disabled && it.shortcut === e.key.toLowerCase());
			// Touche traitée ici : le clavier du jeu (useKeyboard) ne doit pas la rejouer (R de « Reprendre la partie » lançait « récolter »).
			if (idx >= 0) {
				e.preventDefault();
				e.stopPropagation();
				onSelect(idx, 0);
			}
		}
	};

	const attrs = silent ? { role: "group" } : { role: "dialog", "aria-modal": true, "aria-labelledby": `${id}-t`, "aria-describedby": `${id}-d` };

	const hiddenLead = quiet && !!children;
	const leadIsNavigable = !focusTitle && !hiddenLead;
	const body = (
		<>
			<h2
				id={`${id}-t`}
				aria-hidden={hiddenLead || undefined}
				{...(focusTitle
					? { tabIndex: -1, "data-autofocus": true }
					: leadIsNavigable
						? { tabIndex: -1, "data-nav": true }
						: {})}
			>
				{title}
			</h2>
			{text ? (
				<div
					id={`${id}-d`}
					role="group"
					aria-label={text}
					aria-hidden={hiddenLead || undefined}
					{...(leadIsNavigable ? { tabIndex: -1, "data-nav": true } : {})}
				>
					<p>{text}</p>
				</div>
			) : null}
			{children}
			<div className="choices">
				{items.map((it, i) => (
					<Fragment key={i}>
						<button
							type="button"
							data-nav
							data-item={i}
							aria-disabled={it.disabled || undefined}
							aria-describedby={it.description ? `${id}-choice-description-${i}` : undefined}
							aria-keyshortcuts={it.shortcut?.toUpperCase()}
							onClick={() => {
								if (!it.disabled) onSelect(i, 0);
							}}
						>
							{it.label}
							{it.shortcut ? (
								<span aria-hidden={menu || undefined} className="shortcut">
									{" "}
									({it.shortcut.toUpperCase()})
								</span>
							) : null}
							{it.visual ? <span aria-hidden="true">{it.visual}</span> : null}
						</button>
						{it.description ? <span className="sr-only" id={`${id}-choice-description-${i}`}>{it.description}</span> : null}
					</Fragment>
				))}
			</div>
		</>
	);

	const node = (
		<div ref={ref} className="dialog" {...attrs} onKeyDown={onKeyDown}>
			{body}
		</div>
	);
	if (!silent) return node;
	return host ? createPortal(node, host) : null;
}
