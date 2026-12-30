// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Police TrueType : lecture des tables utiles (cmap, hmtx, glyf…) et extraction des seuls glyphes employés, pour
// incorporer la police dans le PDF (même rendu sur tous les appareils, tous les caractères des noms propres).
const fs = require('node:fs');

class Police {
  constructor(fichier, nom) {
    const b = this.b = fs.readFileSync(fichier);
    this.nom = nom;
    this.tables = {};
    for (let i = 0; i < b.readUInt16BE(4); i++) {
      const p = 12 + 16 * i;
      this.tables[b.toString('latin1', p, p + 4)] = { debut: b.readUInt32BE(p + 8), taille: b.readUInt32BE(p + 12) };
    }
    const t = (n) => this.tables[n].debut;
    this.unites = b.readUInt16BE(t('head') + 18);
    this.boite = [0, 1, 2, 3].map((i) => this.mille(b.readInt16BE(t('head') + 36 + 2 * i)));
    this.locaLong = b.readInt16BE(t('head') + 50) === 1;
    this.nbGlyphes = b.readUInt16BE(t('maxp') + 4);
    this.montant = this.mille(b.readInt16BE(t('hhea') + 4));
    this.descente = this.mille(b.readInt16BE(t('hhea') + 6));
    this.nbMesures = b.readUInt16BE(t('hhea') + 34);
    this.capitale = this.mille(b.readInt16BE(t('OS/2') + 88)) || 716;
    this.carte = this.lireCarte(t('cmap'));
    this.employes = new Map([[0, '']]); // glyphe → texte (table ToUnicode)
  }

  mille(v) { return Math.round((v * 1000) / this.unites); }

  lireCarte(base) {
    const b = this.b, carte = new Map();
    let choix = null;
    for (let i = 0; i < b.readUInt16BE(base + 2); i++) {
      const p = base + 4 + 8 * i, plate = b.readUInt16BE(p), enc = b.readUInt16BE(p + 2), deb = base + b.readUInt32BE(p + 4);
      if (plate === 3 && enc === 1 && b.readUInt16BE(deb) === 4) choix = deb;
    }
    if (choix === null) throw new Error('Police sans table de caractères Unicode');
    const n = b.readUInt16BE(choix + 6) / 2, fins = choix + 14, debuts = fins + 2 * n + 2, deltas = debuts + 2 * n, decalages = deltas + 2 * n;
    for (let s = 0; s < n; s++) {
      const fin = b.readUInt16BE(fins + 2 * s), deb = b.readUInt16BE(debuts + 2 * s), delta = b.readUInt16BE(deltas + 2 * s), dec = b.readUInt16BE(decalages + 2 * s);
      for (let c = deb; c <= fin && c < 0xffff; c++) {
        let g;
        if (dec === 0) g = (c + delta) & 0xffff;
        else { g = b.readUInt16BE(decalages + 2 * s + dec + 2 * (c - deb)); if (g) g = (g + delta) & 0xffff; }
        if (g) carte.set(c, g);
      }
    }
    return carte;
  }

  glyphe(car) {
    const c = car.codePointAt(0);
    const g = this.carte.get(c) ?? this.carte.get({ 0x202f: 0xa0, 0x2009: 0x20, 0x2011: 0x2d, 0x2028: 0x20 }[c]) ?? null;
    if (g !== null) return g;
    const nu = car.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    return (nu && nu !== car && nu.length === 1 && this.carte.get(nu.codePointAt(0))) || 0;
  }

  avance(g) {
    const i = Math.min(g, this.nbMesures - 1);
    return (this.b.readUInt16BE(this.tables.hmtx.debut + 4 * i) * 1000) / this.unites;
  }

  largeur(texte, corps) { let l = 0; for (const c of texte) l += this.avance(this.glyphe(c)); return (l * corps) / 1000; }

  // Texte codé en numéros de glyphes (Identity-H), et mémorisation des glyphes employés.
  coder(texte) {
    let h = '';
    for (const c of texte) { const g = this.glyphe(c); if (!this.employes.has(g)) this.employes.set(g, c); h += g.toString(16).padStart(4, '0'); }
    return h;
  }

  position(g) {
    const l = this.tables.loca.debut;
    return this.locaLong ? [this.b.readUInt32BE(l + 4 * g), this.b.readUInt32BE(l + 4 * g + 4)] : [2 * this.b.readUInt16BE(l + 2 * g), 2 * this.b.readUInt16BE(l + 2 * g + 2)];
  }

  // Fichier de police réduit : numéros de glyphes inchangés, contours des glyphes inutilisés retirés.
  extraire() {
    const b = this.b, garder = new Set(this.employes.keys()), file = [...garder];
    while (file.length) {
      const [d, f] = this.position(file.pop());
      let p = this.tables.glyf.debut + d;
      if (f <= d || b.readInt16BE(p) >= 0) continue; // glyphe vide ou simple
      p += 10;
      for (let drap; ;) { // glyphe composé (lettres accentuées) : ses composants sont nécessaires
        drap = b.readUInt16BE(p); const g = b.readUInt16BE(p + 2);
        if (!garder.has(g)) { garder.add(g); file.push(g); }
        p += 4 + (drap & 1 ? 4 : 2) + (drap & 8 ? 2 : drap & 0x40 ? 4 : drap & 0x80 ? 8 : 0);
        if (!(drap & 0x20)) break;
      }
    }
    const loca = Buffer.alloc(4 * (this.nbGlyphes + 1)), morceaux = [];
    let pos = 0;
    for (let g = 0; g < this.nbGlyphes; g++) {
      loca.writeUInt32BE(pos, 4 * g);
      if (!garder.has(g)) continue;
      const [d, f] = this.position(g);
      const c = b.subarray(this.tables.glyf.debut + d, this.tables.glyf.debut + f), pad = Buffer.alloc((4 - (c.length % 4)) % 4);
      morceaux.push(c, pad); pos += c.length + pad.length;
    }
    loca.writeUInt32BE(pos, 4 * this.nbGlyphes);
    const table = (n) => Buffer.from(b.subarray(this.tables[n].debut, this.tables[n].debut + this.tables[n].taille));
    const head = table('head'); head.writeInt16BE(1, 50); head.writeUInt32BE(0, 8);
    const tables = { head, hhea: table('hhea'), maxp: table('maxp'), hmtx: table('hmtx'), loca, glyf: Buffer.concat(morceaux) };
    for (const n of ['cvt ', 'fpgm', 'prep']) if (this.tables[n]) tables[n] = table(n);
    const noms = Object.keys(tables).sort(), n = noms.length, puiss = 2 ** Math.floor(Math.log2(n));
    const entete = Buffer.alloc(12 + 16 * n);
    entete.writeUInt32BE(0x00010000, 0); entete.writeUInt16BE(n, 4); entete.writeUInt16BE(puiss * 16, 6); entete.writeUInt16BE(Math.log2(puiss), 8); entete.writeUInt16BE(n * 16 - puiss * 16, 10);
    const somme = (x) => { let s = 0; for (let i = 0; i < x.length; i += 4) s = (s + x.readUInt32BE(i)) >>> 0; return s; };
    const suite = [entete];
    let place = entete.length;
    noms.forEach((nom, i) => {
      const t = Buffer.concat([tables[nom], Buffer.alloc((4 - (tables[nom].length % 4)) % 4)]);
      entete.write(nom, 12 + 16 * i, 'latin1'); entete.writeUInt32BE(somme(t), 16 + 16 * i); entete.writeUInt32BE(place, 20 + 16 * i); entete.writeUInt32BE(tables[nom].length, 24 + 16 * i);
      suite.push(t); place += t.length;
    });
    return Buffer.concat(suite);
  }
}

module.exports = { Police };
