// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Démarrage : « npm start ». Variables facultatives :
//   PORT (8080), HOTE (0.0.0.0 : accessible aux tablettes du même réseau ; 127.0.0.1 : cet ordinateur seulement),
//   DOSSIER (./donnees), COOKIES_SURS=1 derrière HTTPS, PROXYS=1 derrière un reverse-proxy, LIBREOFFICE=chemin (ou « non »), FUSEAU=Europe/Paris,
//   OUVRIR=1 ouvre le navigateur au démarrage (utilisé par les lanceurs).
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) { console.error(`Node.js 22.13 ou plus récent est nécessaire (version installée : ${process.versions.node}). Téléchargement : https://nodejs.org`); process.exit(1); }
process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.warn(w.message); });

const os = require('node:os');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { creerApp } = require('./app');
const { libreOffice } = require('./assemblees/annexes');

const port = +process.env.PORT || 8080, hote = process.env.HOTE || '0.0.0.0';
const app = creerApp({ dossier: path.resolve(process.env.DOSSIER || path.join(__dirname, '..', 'donnees')), cookiesSurs: process.env.COOKIES_SURS === '1', proxys: parseInt(process.env.PROXYS, 10) || 0, codeInstallation: process.env.CODE_INSTALLATION });

function ouvrirNavigateur(adresse) {
  if (process.env.OUVRIR !== '1') return;
  const [c, a] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', adresse]] : process.platform === 'darwin' ? ['open', [adresse]] : ['xdg-open', [adresse]];
  spawn(c, a, { stdio: 'ignore', detached: true }).on('error', () => { /* pas de navigateur : l'adresse reste affichée */ }).unref();
}
app.serveur.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Le port ${port} est déjà utilisé : l'application est peut-être déjà ouverte (http://localhost:${port}).` : e.message);
  process.exit(1);
});
app.serveur.listen(port, hote, () => {
  console.log(`\nLeSacAG est démarré.\n  Sur cet ordinateur : http://localhost:${port}${app.code ? `/#installation=${app.code}` : ''}`);
  if (hote === '0.0.0.0') for (const i of Object.values(os.networkInterfaces()).flat()) if (i && i.family === 'IPv4' && !i.internal) console.log(`  Tablette, téléphone (même réseau, connexion chiffrée) : http://${i.address}:${port}`);
  if (app.code) console.log(`\n  Première utilisation – code d'installation : ${app.code}`);
  if (!libreOffice()) console.log('\n  LibreOffice n\'est pas installé : les PowerPoint déposés demanderont une version PDF pour être projetés.');
  ouvrirNavigateur(`http://localhost:${port}${app.code ? `/#installation=${app.code}` : ''}`);
  console.log('\n  Laissez cette fenêtre ouverte pendant la séance. Ctrl+C pour arrêter.\n');
});
const copie = () => { try { app.sauvegarder(); } catch (e) { console.error('Sauvegarde impossible :', e.message); } };
copie(); setInterval(copie, 24 * 3600e3).unref();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.fermer().finally(() => process.exit(0)));
