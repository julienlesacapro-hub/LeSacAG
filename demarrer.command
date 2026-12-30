#!/bin/sh
# LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
# Lanceur pour macOS (double-clic) et Linux (./demarrer.command).
cd "$(dirname "$0")" || exit 1
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé. Installez la version LTS depuis https://nodejs.org puis relancez ce fichier."
  printf "Appuyez sur Entrée pour fermer."; read -r _; exit 1
fi
OUVRIR=1 exec node server/index.js
