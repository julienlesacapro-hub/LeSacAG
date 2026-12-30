// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Lecture et écriture d'archives ZIP (format PKWARE APPNOTE), sans dépendance. Sert à lire les fichiers Word (.docx)
// et à exporter ou importer un dossier de séance. Zip64 et chiffrement non pris en charge.
const zlib = require('node:zlib');
const { ErreurHttp } = require('./commun');

const refus = (m) => new ErreurHttp(400, `Archive illisible : ${m}`);
const MAX_DECOMPRESSE = 600 * 1024 * 1024;

// Retourne une Map nom → fonction de lecture. Rien n'est décompressé avant l'appel (protection contre les « bombes »).
function lireZip(buf) {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw refus('fin d\'archive introuvable');
  const nb = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16), total = 0;
  const entrees = new Map();
  for (let n = 0; n < nb; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw refus('répertoire endommagé');
    const drapeaux = buf.readUInt16LE(p + 8), methode = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16);
    const compresse = buf.readUInt32LE(p + 20), taille = buf.readUInt32LE(p + 24);
    const lNom = buf.readUInt16LE(p + 28), lExtra = buf.readUInt16LE(p + 30), lCom = buf.readUInt16LE(p + 32), debut = buf.readUInt32LE(p + 42);
    const nom = buf.subarray(p + 46, p + 46 + lNom).toString('utf8');
    p += 46 + lNom + lExtra + lCom;
    if (nom.endsWith('/')) continue;
    if (drapeaux & 1) throw refus('archive protégée par mot de passe');
    total += taille;
    if (total > MAX_DECOMPRESSE) throw refus('contenu trop volumineux');
    entrees.set(nom, () => {
      if (debut + 30 > buf.length || buf.readUInt32LE(debut) !== 0x04034b50) throw refus(nom);
      const d = debut + 30 + buf.readUInt16LE(debut + 26) + buf.readUInt16LE(debut + 28);
      const brut = buf.subarray(d, d + compresse);
      let contenu;
      try { contenu = methode === 0 ? Buffer.from(brut) : methode === 8 ? zlib.inflateRawSync(brut, { maxOutputLength: Math.max(taille, 1) }) : null; } catch { throw refus(nom); }
      if (!contenu) throw refus(`compression inconnue (${nom})`);
      if (contenu.length !== taille || zlib.crc32(contenu) !== crc) throw refus(`contenu altéré (${nom})`);
      return contenu;
    });
  }
  return entrees;
}

function ecrireZip(fichiers, date = new Date()) {
  const heure = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const jour = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const corps = [], repertoire = [];
  let position = 0;
  for (const { nom, contenu } of fichiers) {
    const n = Buffer.from(nom, 'utf8'), brut = Buffer.isBuffer(contenu) ? contenu : Buffer.from(String(contenu), 'utf8');
    const serre = zlib.deflateRawSync(brut), garde = serre.length < brut.length;
    const donnees = garde ? serre : brut, crc = zlib.crc32(brut);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x800, 6); l.writeUInt16LE(garde ? 8 : 0, 8);
    l.writeUInt16LE(heure, 10); l.writeUInt16LE(jour, 12); l.writeUInt32LE(crc, 14); l.writeUInt32LE(donnees.length, 18); l.writeUInt32LE(brut.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(garde ? 8 : 0, 10);
    c.writeUInt16LE(heure, 12); c.writeUInt16LE(jour, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(donnees.length, 20); c.writeUInt32LE(brut.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(position, 42);
    corps.push(l, n, donnees); repertoire.push(c, n);
    position += 30 + n.length + donnees.length;
  }
  const rep = Buffer.concat(repertoire), f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(fichiers.length, 8); f.writeUInt16LE(fichiers.length, 10); f.writeUInt32LE(rep.length, 12); f.writeUInt32LE(position, 16);
  return Buffer.concat([...corps, rep, f]);
}

module.exports = { lireZip, ecrireZip };
