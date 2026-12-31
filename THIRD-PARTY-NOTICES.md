# Composants tiers

Ces fichiers sont inclus dans le dépôt pour que l'application fonctionne sans accès à internet.

| Composant | Version | Usage | Emplacement | Licence |
|---|---|---|---|---|
| PDF.js (`pdfjs-dist`) | 6.5.438 | Affichage des PDF | `public/vendor/pdfjs` | Apache-2.0 (`public/vendor/pdfjs/LICENSE`) ; modules et polices annexes : licences dans `wasm/`, `iccs/` et `standard_fonts/` |
| docx-preview | 0.4.1 | Affichage des fichiers Word sans conversion | `public/vendor/docx-preview.min.js` | Apache-2.0 (`docx-preview-LICENSE.txt`) |
| JSZip | 3.10.2 | Lecture des fichiers Word (requis par docx-preview) | `public/vendor/jszip.min.js` | MIT ou GPL-3.0, au choix ; utilisé sous MIT (`jszip-LICENSE.md`) |
| qrcode-generator | 2.0.4 | QR codes | `public/vendor/qrcode.mjs` | MIT, © 2009 Kazuhiko Arase (en-tête du fichier) |
| Inter (`@fontsource-variable/inter`) | 6.0.2 | Police de l'interface | `public/polices` | SIL OFL 1.1 (`LICENSE-Inter-OFL.txt`) |
| Liberation Sans | voir `server/polices/LICENSE-Liberation.txt` | Police des PDF produits | `server/polices` | SIL OFL 1.1 |

Le serveur n'utilise aucun paquet npm : seulement Node.js et ses modules intégrés.
LibreOffice, facultatif, sert à convertir les fichiers Word et PowerPoint en PDF ; il n'est pas inclus.
