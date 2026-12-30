// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Écriture d'un PDF (ISO 32000-1) sans dépendance : pages A4, polices incorporées, images, tracés.
const zlib = require('node:zlib');
const path = require('node:path');
const crypto = require('node:crypto');
const { Police } = require('./police');
const { lireImage } = require('./image');

const A4 = { l: 595.28, h: 841.89 };
const POLICES = { n: 'LiberationSans-Regular', g: 'LiberationSans-Bold', i: 'LiberationSans-Italic', gi: 'LiberationSans-BoldItalic' };
const f2 = (x) => String(Math.round(x * 100) / 100);
const couleur = (hex) => [1, 3, 5].map((i) => f2(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
const chaine = (s) => `<FEFF${Buffer.from(String(s), 'utf16le').swap16().toString('hex').toUpperCase()}>`;
const dateD = (d) => `(D:${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z)`;

class Pdf {
  constructor({ titre = '', auteur = '', sujet = '', date = new Date() } = {}) {
    this.infos = { titre, auteur, sujet, date };
    this.pages = [];
    this.images = [];
    this.polices = Object.fromEntries(Object.entries(POLICES).map(([k, n]) => [k, new Police(path.join(__dirname, '..', 'polices', `${n}.ttf`), n)]));
  }

  page() { this.pages.push([]); this.courante = this.pages.length - 1; return this.courante; }
  dire(ops) { this.pages[this.courante].push(ops); }
  largeur(s, police, corps) { return this.polices[police].largeur(s, corps); }

  // y mesuré depuis le haut de la page ; il désigne la ligne de base du texte.
  texte(s, x, y, { police = 'n', corps = 10, encre = '#1f2933', espaceMots = 0 } = {}) {
    if (!s) return;
    const p = this.polices[police];
    if (!espaceMots) { this.dire(`BT /P${police} ${f2(corps)} Tf ${couleur(encre)} rg ${f2(x)} ${f2(A4.h - y)} Td <${p.coder(s)}> Tj ET`); return; }
    // Justification : avec des codes sur deux octets, l'opérateur Tw est sans effet ; l'écart est inséré par TJ.
    const morceaux = s.split(' ').map((m, i, t) => `<${p.coder(m + (i < t.length - 1 ? ' ' : ''))}>`);
    this.dire(`BT /P${police} ${f2(corps)} Tf ${couleur(encre)} rg ${f2(x)} ${f2(A4.h - y)} Td [${morceaux.join(` ${f2((-espaceMots * 1000) / corps)} `)}] TJ ET`);
  }

  rect(x, y, l, h, { fond, trait, epaisseur = 0.75 } = {}) {
    const r = `${f2(x)} ${f2(A4.h - y - h)} ${f2(l)} ${f2(h)} re`;
    if (fond) this.dire(`${couleur(fond)} rg ${r} f`);
    if (trait) this.dire(`${couleur(trait)} RG ${f2(epaisseur)} w ${r} S`);
  }

  ligne(x1, y1, x2, y2, { trait = '#c5d0da', epaisseur = 0.75, pointille = null } = {}) {
    this.dire(`q ${couleur(trait)} RG ${f2(epaisseur)} w ${pointille ? `[${pointille.join(' ')}] 0 d ` : ''}${f2(x1)} ${f2(A4.h - y1)} m ${f2(x2)} ${f2(A4.h - y2)} l S Q`);
  }

  charger(tampon) { this.images.push(lireImage(tampon)); return this.images.length - 1; }
  image(n, x, y, l, h) { this.dire(`q ${f2(l)} 0 0 ${f2(h)} ${f2(x)} ${f2(A4.h - y - h)} cm /I${n} Do Q`); }

  // Mention en diagonale (« PROJET »), placée sous le texte de la page.
  filigrane(page, s) {
    const corps = 110, l = this.largeur(s, 'g', corps), a = Math.PI / 4, c = Math.cos(a), k = Math.sin(a);
    this.pages[page].unshift(`q ${couleur('#eef1f4')} rg BT /Pg ${corps} Tf ${f2(c)} ${f2(k)} ${f2(-k)} ${f2(c)} ${f2(A4.l / 2 - (c * l) / 2 + k * 35)} ${f2(A4.h / 2 - (k * l) / 2 - c * 35)} Tm <${this.polices.g.coder(s)}> Tj ET Q`);
  }

  produire() {
    const objets = [], ajouter = (o) => { objets.push(Buffer.isBuffer(o) ? o : Buffer.from(o, 'latin1')); return objets.length; };
    const flux = (dict, d) => ajouter(Buffer.concat([Buffer.from(`<< ${dict} /Length ${d.length} >>\nstream\n`, 'latin1'), d, Buffer.from('\nendstream', 'latin1')]));
    const catalogue = ajouter(''), racine = ajouter('');
    const refs = [];
    for (const [k, p] of Object.entries(this.polices)) {
      if (p.employes.size < 2) continue;
      const lettres = [...new Set([...p.employes.keys()])].sort((a, b) => a - b);
      const marque = crypto.createHash('sha256').update(lettres.join(',')).digest('hex').slice(0, 6).replace(/./g, (c) => String.fromCharCode(65 + parseInt(c, 16)));
      const nom = `${marque}+${p.nom}`, brut = p.extraire();
      const fichier = flux(`/Filter /FlateDecode /Length1 ${brut.length}`, zlib.deflateSync(brut, { level: 9 }));
      const desc = ajouter(`<< /Type /FontDescriptor /FontName /${nom} /Flags 32 /FontBBox [${p.boite.join(' ')}] /ItalicAngle ${k.includes('i') ? -12 : 0} /Ascent ${p.montant} /Descent ${p.descente} /CapHeight ${p.capitale} /StemV ${k.startsWith('g') ? 120 : 80} /FontFile2 ${fichier} 0 R >>`);
      const w = lettres.map((g) => `${g} [${f2(p.avance(g))}]`).join(' ');
      const cid = ajouter(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${nom} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /W [${w}] /DW 1000 /CIDToGIDMap /Identity >>`);
      const paires = lettres.filter((g) => p.employes.get(g)).map((g) => `<${g.toString(16).padStart(4, '0')}> <${Buffer.from(p.employes.get(g), 'utf16le').swap16().toString('hex')}>`);
      const blocs = [];
      for (let i = 0; i < paires.length; i += 100) { const x = paires.slice(i, i + 100); blocs.push(`${x.length} beginbfchar\n${x.join('\n')}\nendbfchar`); }
      const uni = flux('/Filter /FlateDecode', zlib.deflateSync(Buffer.from(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocs.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`, 'latin1')));
      refs.push(`/P${k} ${ajouter(`<< /Type /Font /Subtype /Type0 /BaseFont /${nom} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${uni} 0 R >>`)} 0 R`);
    }
    const imgs = this.images.map((im, n) => {
      const masque = im.masque ? flux(`/Type /XObject /Subtype /Image /Width ${im.largeur} /Height ${im.hauteur} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, im.masque) : null;
      return `/I${n} ${flux(`/Type /XObject /Subtype /Image /Width ${im.largeur} /Height ${im.hauteur} /ColorSpace /${im.espace} /BitsPerComponent 8 /Filter /${im.filtre}${masque ? ` /SMask ${masque} 0 R` : ''}`, im.donnees)} 0 R`;
    });
    const ressources = ajouter(`<< /Font << ${refs.join(' ')} >> /XObject << ${imgs.join(' ')} >> >>`);
    const pages = this.pages.map((ops) => {
      const c = flux('/Filter /FlateDecode', zlib.deflateSync(Buffer.from(ops.join('\n'), 'latin1'), { level: 9 }));
      return ajouter(`<< /Type /Page /Parent ${racine} 0 R /MediaBox [0 0 ${A4.l} ${A4.h}] /Resources ${ressources} 0 R /Contents ${c} 0 R >>`);
    });
    objets[catalogue - 1] = Buffer.from(`<< /Type /Catalog /Pages ${racine} 0 R /Lang (fr-FR) /ViewerPreferences << /DisplayDocTitle true >> >>`, 'latin1');
    objets[racine - 1] = Buffer.from(`<< /Type /Pages /Kids [${pages.map((p) => `${p} 0 R`).join(' ')}] /Count ${pages.length} >>`, 'latin1');
    const { titre, auteur, sujet, date } = this.infos;
    const info = ajouter(`<< /Title ${chaine(titre)} /Author ${chaine(auteur)} /Subject ${chaine(sujet)} /Producer (LeSacAG) /CreationDate ${dateD(date)} >>`);
    const parts = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')], places = [];
    let pos = parts[0].length;
    objets.forEach((o, i) => { places.push(pos); const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), o, Buffer.from('\nendobj\n', 'latin1')]); parts.push(b); pos += b.length; });
    const id = crypto.createHash('sha256').update(Buffer.concat(parts)).digest('hex').slice(0, 32);
    parts.push(Buffer.from(`xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objets.length + 1} /Root ${catalogue} 0 R /Info ${info} 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${pos}\n%%EOF\n`, 'latin1'));
    return Buffer.concat(parts);
  }
}

module.exports = { Pdf, A4 };
