// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Texte d'un fichier Word (.docx) : une ligne par paragraphe ou saut de ligne ; les éléments de liste sont repérés,
// car Word ne range pas leur numéro dans le texte. Les images (dont une éventuelle signature) ne sont pas lues.
const { lireZip } = require('./zip');
const { ErreurHttp } = require('./commun');

const decoder = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');

function lignesDocx(buf) {
  const lire = lireZip(buf).get('word/document.xml');
  if (!lire) throw new ErreurHttp(400, 'Ce fichier n\'est pas un document Word (.docx)');
  const xml = lire().toString('utf8');
  const lignes = [];
  for (const p of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []) {
    const liste = /<w:numPr>/.test(p);
    let t = '';
    for (const m of p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(br|cr)(?: [^>]*)?\/>|<w:(tab)(?: [^>]*)?\/>/g)) t += m[1] !== undefined ? decoder(m[1]) : m[2] ? '\n' : ' ';
    t.split('\n').forEach((x, i) => { const s = x.replace(/[\u00a0\u202f ]+/g, ' ').trim(); if (s) lignes.push({ texte: s, liste: liste && i === 0 }); });
  }
  return lignes;
}

module.exports = { lignesDocx };
