// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Images incorporables dans un PDF : JPEG (recopié tel quel) et PNG 8 bits non entrelacé (transparence conservée).
const zlib = require('node:zlib');
const { ErreurHttp } = require('./commun');

const refus = (m) => new ErreurHttp(400, `Image : ${m}`);
const typeImage = (b) => (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 ? 'png' : b.length > 4 && b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : null);

function lireJpeg(b) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { i += 2; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const canaux = b[i + 9];
      if (![1, 3].includes(canaux)) throw refus('JPEG en couleurs d\'impression (CMJN) non pris en charge');
      return { largeur: b.readUInt16BE(i + 7), hauteur: b.readUInt16BE(i + 5), espace: canaux === 1 ? 'DeviceGray' : 'DeviceRGB', filtre: 'DCTDecode', donnees: b };
    }
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw refus('JPEG illisible');
}

function lirePng(b) {
  const largeur = b.readUInt32BE(16), hauteur = b.readUInt32BE(20), bits = b[24], type = b[25];
  if (bits !== 8 || b[28] !== 0) throw refus('PNG 8 bits non entrelacé attendu');
  if (!largeur || !hauteur || largeur * hauteur > 50e6) throw refus('dimensions non prises en charge');
  const canaux = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!canaux) throw refus('PNG illisible');
  const idat = []; let palette = null, transparence = null;
  for (let p = 8; p + 8 <= b.length;) {
    const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (t === 'IDAT') idat.push(d); else if (t === 'PLTE') palette = d; else if (t === 'tRNS') transparence = d; else if (t === 'IEND') break;
    p += 12 + n;
  }
  const pas = largeur * canaux;
  let brut;
  try { brut = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: (pas + 1) * hauteur }); } catch { throw refus('PNG endommagé'); }
  if (brut.length !== (pas + 1) * hauteur) throw refus('PNG incomplet');
  const px = Buffer.alloc(pas * hauteur);
  for (let y = 0; y < hauteur; y++) { // filtres de ligne (PNG, § 9)
    const f = brut[y * (pas + 1)], e = y * (pas + 1) + 1, s = y * pas;
    for (let x = 0; x < pas; x++) {
      const g = x >= canaux ? px[s + x - canaux] : 0, h = y ? px[s + x - pas] : 0, hg = y && x >= canaux ? px[s + x - pas - canaux] : 0;
      let v = brut[e + x];
      if (f === 1) v += g; else if (f === 2) v += h; else if (f === 3) v += (g + h) >> 1;
      else if (f === 4) { const q = g + h - hg, a = Math.abs(q - g), c = Math.abs(q - h), d = Math.abs(q - hg); v += a <= c && a <= d ? g : c <= d ? h : hg; }
      px[s + x] = v & 255;
    }
  }
  const total = largeur * hauteur, gris = type === 0 || type === 4;
  const couleur = Buffer.alloc(total * (gris ? 1 : 3)), alpha = type === 4 || type === 6 || (type === 3 && transparence) ? Buffer.alloc(total, 255) : null;
  for (let i = 0; i < total; i++) {
    if (type === 3) { const c = px[i]; palette.copy(couleur, i * 3, c * 3, c * 3 + 3); if (alpha && c < transparence.length) alpha[i] = transparence[c]; }
    else if (gris) { couleur[i] = px[i * canaux]; if (alpha) alpha[i] = px[i * 2 + 1]; }
    else { px.copy(couleur, i * 3, i * canaux, i * canaux + 3); if (alpha) alpha[i] = px[i * 4 + 3]; }
  }
  return { largeur, hauteur, espace: gris ? 'DeviceGray' : 'DeviceRGB', filtre: 'FlateDecode', donnees: zlib.deflateSync(couleur, { level: 9 }), masque: alpha ? zlib.deflateSync(alpha, { level: 9 }) : null };
}

function lireImage(b) {
  const t = typeImage(b);
  if (!t) throw refus('format PNG ou JPEG attendu');
  return t === 'png' ? lirePng(b) : lireJpeg(b);
}

module.exports = { lireImage, typeImage };
