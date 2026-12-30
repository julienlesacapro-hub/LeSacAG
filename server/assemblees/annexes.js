// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Fichiers annexés : formats admis, contrôle du contenu, stockage par empreinte, version d'affichage (PDF ou PNG).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { ErreurHttp, empreinte } = require('../lib/commun');

const zip = (b) => b.readUInt32BE(0) === 0x504b0304, ole = (b) => b.readUInt32BE(0) === 0xd0cf11e0;
const debut = (b) => b.subarray(0, 4096).toString('utf8').replace(/^\ufeff/, '').trimStart().toLowerCase();
const FORMATS = {
  pdf: { mime: 'application/pdf', genre: 'pdf', ok: (b) => b.toString('latin1', 0, 5) === '%PDF-' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', genre: 'word', ok: zip, bureau: true },
  doc: { mime: 'application/msword', genre: 'bureau', ok: ole, bureau: true },
  odt: { mime: 'application/vnd.oasis.opendocument.text', genre: 'bureau', ok: zip, bureau: true },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', genre: 'bureau', ok: zip, bureau: true },
  ppt: { mime: 'application/vnd.ms-powerpoint', genre: 'bureau', ok: ole, bureau: true },
  odp: { mime: 'application/vnd.oasis.opendocument.presentation', genre: 'bureau', ok: zip, bureau: true },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', genre: 'bureau', ok: zip, bureau: true },
  xls: { mime: 'application/vnd.ms-excel', genre: 'bureau', ok: ole, bureau: true },
  ods: { mime: 'application/vnd.oasis.opendocument.spreadsheet', genre: 'bureau', ok: zip, bureau: true },
  png: { mime: 'image/png', genre: 'image', ok: (b) => b.readUInt32BE(0) === 0x89504e47 },
  jpg: { mime: 'image/jpeg', genre: 'image', ok: (b) => b[0] === 0xff && b[1] === 0xd8 },
  webp: { mime: 'image/webp', genre: 'image', ok: (b) => b.toString('latin1', 8, 12) === 'WEBP' },
  gif: { mime: 'image/gif', genre: 'image', ok: (b) => b.toString('latin1', 0, 4) === 'GIF8' },
  svg: { mime: 'image/svg+xml', genre: 'image', ok: (b) => /<svg[\s>]/.test(debut(b)) },
  mp4: { mime: 'video/mp4', genre: 'video', ok: (b) => b.toString('latin1', 4, 8) === 'ftyp' },
  webm: { mime: 'video/webm', genre: 'video', ok: (b) => b.readUInt32BE(0) === 0x1a45dfa3 },
  html: { mime: 'text/html; charset=utf-8', genre: 'page', ok: (b) => /<(!doctype html|html|head|body)[\s>]/.test(debut(b)) || /^<(title|meta|link|style|script|div|section|main|header|h1|p)[\s>]/.test(debut(b)) },
  txt: { mime: 'text/plain; charset=utf-8', genre: 'texte', ok: (b) => !b.subarray(0, 4096).includes(0) },
};
const ALIAS = { jpeg: 'jpg', htm: 'html', m4v: 'mp4' };
const extension = (nom) => { const e = (String(nom || '').match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase(); return ALIAS[e] || e; };

function controler(nom, tampon) {
  const ext = extension(nom), f = FORMATS[ext];
  if (!f) throw new ErreurHttp(400, `Format non pris en charge (${nom || 'sans nom'}). Formats admis : ${Object.keys(FORMATS).join(', ')}`);
  if (!tampon?.length || tampon.length < 12) throw new ErreurHttp(400, 'Fichier vide');
  if (!f.ok(tampon)) throw new ErreurHttp(400, `Le contenu du fichier ne correspond pas à son extension .${ext}`);
  return ext;
}

function creerStockage(dossier) {
  const racine = path.join(dossier, 'annexes');
  fs.mkdirSync(racine, { recursive: true });
  const chemin = (h, ext) => { if (!/^[0-9a-f]{64}$/.test(h) || !/^[a-z0-9]{2,5}$/.test(ext)) throw new ErreurHttp(400, 'Référence de fichier invalide'); return path.join(racine, `${h}.${ext}`); };
  return {
    chemin,
    deposer(tampon, ext) {
      const h = empreinte(tampon), f = chemin(h, ext);
      if (!fs.existsSync(f)) { fs.writeFileSync(`${f}.tmp`, tampon); fs.renameSync(`${f}.tmp`, f); }
      return h;
    },
    // Relit le fichier et vérifie qu'il est identique à celui qui a été déposé.
    lire(h, ext) {
      let b;
      try { b = fs.readFileSync(chemin(h, ext)); } catch { throw new ErreurHttp(404, 'Fichier absent du serveur'); }
      if (empreinte(b) !== h) throw new ErreurHttp(500, 'Fichier altéré : son empreinte ne correspond plus à celle du dépôt');
      return b;
    },
  };
}

// Conversion des fichiers bureautiques en PDF par LibreOffice, s'il est installé sur la machine qui exécute l'application.
const CANDIDATS = [process.env.LIBREOFFICE, '/usr/bin/soffice', '/usr/bin/libreoffice', '/usr/local/bin/soffice', '/opt/libreoffice/program/soffice', '/snap/bin/libreoffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice', 'C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'];
// LIBREOFFICE=non désactive la conversion.
const libreOffice = () => (process.env.LIBREOFFICE === 'non' ? null : CANDIDATS.find((c) => c && fs.existsSync(c)) || null);

function enPdf(tampon, ext) {
  const outil = libreOffice();
  if (!outil) return Promise.resolve(null);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'lesacag-'));
  const source = path.join(dossier, `source.${ext}`);
  fs.writeFileSync(source, tampon);
  return new Promise((ok) => {
    execFile(outil, ['--headless', '--norestore', `-env:UserInstallation=${pathToFileURL(path.join(dossier, 'profil')).href}`, '--convert-to', 'pdf', '--outdir', dossier, source],
      { timeout: 120000, windowsHide: true }, () => {
        let pdf = null;
        try { pdf = fs.readFileSync(path.join(dossier, 'source.pdf')); } catch { /* conversion impossible : l'annexe reste consultable au téléchargement */ }
        fs.rmSync(dossier, { recursive: true, force: true });
        ok(pdf && FORMATS.pdf.ok(pdf) ? pdf : null);
      });
  });
}

module.exports = { FORMATS, controler, extension, creerStockage, enPdf, libreOffice };
