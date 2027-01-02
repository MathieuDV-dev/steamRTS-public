#!/usr/bin/env bash
# Crée la branche « feat/commandes-crise » avec les changements (commandes de la métropole + jauge de crise) et les commit.
# À lancer depuis n'importe où DANS le dépôt, par exemple :  bash tools/appliquer-metropole.sh
# Un autre nom de branche peut être donné :                   bash tools/appliquer-metropole.sh feat/autre-nom
# Le script ne pousse rien : c'est à toi de faire « git push -u origin <branche> » ensuite.
# Si un fichier a changé de ton côté (génération procédurale des expéditions…), git laisse des marqueurs de conflit
# (<<<<<<<) dans ce fichier : tu les résous, puis « git add » et « git commit ».
set -euo pipefail

BRANCH="${1:-feat/commandes-crise}"
PATCH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/commandes-crise.patch"
cd "$(git rev-parse --show-toplevel)"

if ! git diff --quiet || ! git diff --cached --quiet; then
	echo "Des modifications de fichiers suivis ne sont pas commitées : fais un commit (ou « git stash ») avant." >&2
	exit 1
fi

git checkout -b "$BRANCH"
if ! git apply --3way --whitespace=nowarn "$PATCH"; then
	echo >&2
	echo "Le patch ne s'applique pas entièrement : cherche « <<<<<<< » dans « git status », résous, puis « git add » et « git commit »." >&2
	echo "Pour tout annuler :  git reset --hard && git checkout - && git branch -D $BRANCH" >&2
	exit 1
fi
git commit -q -m "feat: commandes de la métropole et jauge de crise

- orders.json : chrono selon la jauge, moments précis (récompense order), quantités en part du stockage max, soldats demandés
- systems/orders.ts, crisis.ts, orderItems.ts, ordersDialog.ts + menu (Échap > Commandes de la métropole, comptoir, touche O)
- jauge crise et choix guerre (story.json) ; signal order.done ; les convois de commande sont à sens unique"
echo "Branche $BRANCH créée et commitée. Pousse-la : git push -u origin $BRANCH"
