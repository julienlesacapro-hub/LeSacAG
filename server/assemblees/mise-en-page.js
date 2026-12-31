// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Met en page A4 la suite d'éléments produite par composition.js.
const { Pdf, A4 } = require('../lib/pdf');

const M = { g: 56, d: 56, h: 46, b: 52 }, L = A4.l - M.g - M.d;
const C = { titre: '#0b3a66', filet: '#2f6fa8', texte: '#1f2933', doux: '#5b6b7b', fond: '#eef4f9', bon: '#13714f', non: '#b3261e', attente: '#8a5a00', trait: '#c9d4de', manque: '#ffe9a8' };

// Découpe un texte enrichi (**gras**, *italique*, [à compléter]) en mots stylés.
function mots(s, base = 'n') {
  const out = [];
  let espace = false;
  const pousser = (t, police, manque) => {
    for (const m of t.split(/( +)/)) {
      if (!m) continue;
      if (/^ +$/.test(m)) { espace = true; continue; }
      out.push({ t: m, police, manque, colle: !espace && out.length > 0 }); espace = false;
    }
  };
  const gras = base === 'g' || base === 'gi', ital = base === 'i' || base === 'gi';
  const style = (g, i) => (g ? (i ? 'gi' : 'g') : i ? 'i' : 'n');
  const insecable = String(s).replace(/ (?=[:;?!»€%])/g, '\u00a0').replace(/« /g, '«\u00a0').replace(/\b(n°|p\.|art\.) (?=\d)/g, '$1\u00a0');
  for (const m of insecable.matchAll(/\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|([^*]+|\*)/g)) {
    const t = m[1] ?? m[2] ?? m[3], police = style(gras || m[1] !== undefined, ital || m[2] !== undefined);
    for (const x of t.split(/(\[[^\][\n]{1,300}\])/)) if (x) pousser(x, police, /^\[.*\]$/.test(x));
  }
  return out;
}

// Texte cité tel quel (annexe amendée) : ni gras ni crochets interprétés ; les morceaux modifiés sont en gras.
function bruts(morceaux) {
  const out = []; let espace = true;
  for (const { t, m } of morceaux) for (const x of t.replace(/[\u2007\u202f]/g, '\u00a0').replace(/\u2011/g, '-').split(/([ \n\t]+)/)) { if (!x) continue; if (/^[ \n\t]/.test(x)) { espace = true; continue; } out.push({ t: x, police: m ? 'g' : 'n', colle: !espace }); espace = false; }
  return out;
}

class Mise {
  constructor(doc, { entete, logo, nature, reference, projet }) {
    Object.assign(this, { doc, entete, nature, reference, projet });
    this.logo = logo ? doc.charger(logo) : null;
    this.nouvellePage(true);
  }

  nouvellePage(premiere = false) {
    this.doc.page();
    if (premiere) return this.papierEntete();
    this.doc.texte(this.entete.nom || '', M.g, 34, { police: 'g', corps: 8, encre: C.titre });
    const t = this.nature;
    this.doc.texte(t, A4.l - M.d - this.doc.largeur(t, 'n', 8), 34, { corps: 8, encre: C.doux });
    this.doc.ligne(M.g, 40, A4.l - M.d, 40, { trait: C.trait });
    this.y = 58;
    return undefined;
  }

  papierEntete() {
    const { doc, entete } = this;
    let x = M.g, y = M.h, bas = M.h;
    if (this.logo !== null) {
      const im = doc.images[this.logo], k = Math.min(96 / im.largeur, 78 / im.hauteur), l = im.largeur * k, h = im.hauteur * k;
      doc.image(this.logo, x, y - 8, l, h); x += l + 14; bas = y - 8 + h;
    }
    const droite = this.reference?.lieuDate || '', lDroite = droite ? doc.largeur(droite, 'i', 9.5) + 16 : 0;
    if (droite) doc.texte(droite, A4.l - M.d - lDroite + 16, y + 9, { police: 'i', corps: 9.5 });
    y += 10;
    doc.texte(entete.nom || '', x, y, { police: 'g', corps: 14, encre: C.titre }); y += 13;
    const place = Math.min(300, A4.l - M.d - x - lDroite);
    for (const l of this.lignes(entete.titre || '', 8.5, 'n', place)) { doc.texte(l.mots.map((m, i) => (i && !m.colle ? ' ' : '') + m.t).join(''), x, y, { corps: 8.5, encre: C.texte }); y += 10.5; }
    for (const a of String(entete.adresse || '').split('\n').filter(Boolean)) { doc.texte(a, x, y, { corps: 8.5, encre: C.doux }); y += 10.5; }
    this.y = Math.max(y, bas) + 10;
    doc.ligne(M.g, this.y, A4.l - M.d, this.y, { trait: C.filet, epaisseur: 1.5 });
    this.y += 22;
  }

  place(h) { if (this.y + h > A4.h - M.b) { this.nouvellePage(); return true; } return false; }

  lignes(s, corps, base, largeur) {
    const { doc } = this, out = [], esp = doc.largeur(' ', 'n', corps);
    let l = { mots: [], l: 0 };
    const finir = () => { if (l.mots.length) out.push(l); l = { mots: [], l: 0 }; };
    const tous = typeof s === 'string' ? mots(s, base) : s;
    for (let i = 0; i < tous.length; i++) {
      const m = tous[i];
      let w = doc.largeur(m.t, m.police, corps);
      // Fragments sans espace entre eux (« [montant] » suivi de « € ») : gardés sur la même ligne.
      let attache = 0;
      for (let j = i + 1; j < tous.length && tous[j].colle; j++) attache += doc.largeur(tous[j].t, tous[j].police, corps);
      if (!m.colle && l.mots.length && w + attache <= largeur && l.l + esp + w + attache > largeur) finir();
      while (w > largeur) { // mot plus long que la ligne (adresse, empreinte) : coupé au caractère
        let n = m.t.length;
        while (n > 1 && doc.largeur(m.t.slice(0, n), m.police, corps) > largeur) n--;
        finir(); l.mots.push({ ...m, t: m.t.slice(0, n), l: doc.largeur(m.t.slice(0, n), m.police, corps) }); finir();
        m.t = m.t.slice(n); w = doc.largeur(m.t, m.police, corps);
      }
      const e = l.mots.length && !m.colle ? esp : 0;
      if (l.l + e + w > largeur && l.mots.length) finir();
      l.l += (l.mots.length && !m.colle ? esp : 0) + w; l.mots.push({ ...m, l: w });
    }
    finir();
    return out;
  }

  ecrireLigne(l, x, y, { corps, largeur, encre = C.texte, aligne = 'g' }) {
    const { doc } = this, esp = doc.largeur(' ', 'n', corps), vides = l.mots.filter((m, i) => i && !m.colle).length;
    const plus = aligne === 'j' && vides ? Math.min((largeur - l.l) / vides, esp * 2.2) : 0;
    let cx = aligne === 'c' ? x + (largeur - l.l) / 2 : aligne === 'd' ? x + largeur - l.l : x;
    let suite = null;
    const vider = () => { if (suite) doc.texte(suite.t, suite.x, y, { police: suite.police, corps, encre, espaceMots: plus }); suite = null; };
    l.mots.forEach((m, i) => {
      const avant = i && !m.colle ? esp + plus : 0;
      if (m.manque) { vider(); doc.rect(cx + avant - 1, y - corps * 0.82, m.l + 2, corps * 1.12, { fond: C.manque }); }
      if (suite && suite.police === m.police && !m.manque) suite.t += (avant ? ' ' : '') + m.t;
      else { vider(); suite = { t: m.t, x: cx + avant, police: m.police }; if (m.manque) { cx += avant + m.l; vider(); return; } }
      cx += avant + m.l;
    });
    vider();
  }

  para(s, { corps = 10, base = 'n', x = M.g, largeur = L, aligne = 'j', apres = 6, encre, fond, barre, inter = 1.38, marque } = {}) {
    const ls = this.lignes(s, corps, base, largeur), h = corps * inter;
    ls.forEach((l, i) => {
      this.place(i === 0 && ls.length > 1 ? 2 * h : h);
      if (i === 0 && marque) this.doc.texte(marque.t, marque.x, this.y + 10, { police: marque.police || 'n' });
      if (fond) this.doc.rect(x - 12, this.y, largeur + 24, h + (i === ls.length - 1 ? apres : 0) + 0.3, { fond });
      if (barre) this.doc.rect(x - 12, this.y, 3, h + (i === ls.length - 1 ? apres : 0) + 0.3, { fond: barre });
      this.ecrireLigne(l, x, this.y + corps * 0.95 + (h - corps * 1.2) / 2, { corps, largeur, encre, aligne: aligne === 'j' && i === ls.length - 1 ? 'g' : aligne });
      this.y += h;
    });
    this.y += apres;
  }

  tableau(n) {
    const corps = n.petit ? 7.8 : 8.8, h = corps * 1.35, total = n.largeurs.reduce((a, b) => a + b, 0), ls = n.largeurs.map((x) => (x / total) * L);
    const cellules = (row, base) => row.map((c, i) => String(c).split('\n').flatMap((s) => this.lignes(s, corps, base, ls[i] - 10)));
    const enTete = () => {
      this.doc.rect(M.g, this.y, L, h + 7, { fond: C.titre });
      let x = M.g; n.colonnes.forEach((c, i) => { this.doc.texte(c, x + 5, this.y + h + 0.5, { police: 'g', corps, encre: '#ffffff' }); x += ls[i]; });
      this.y += h + 7;
    };
    if (n.titre) { this.place(70); this.para(n.titre, { base: 'g', corps: 10, encre: C.titre, apres: 3 }); } else this.place(50);
    enTete();
    n.lignes.forEach((row, r) => {
      const cs = cellules(row, 'n'), hauteur = Math.max(...cs.map((c) => c.length), 1) * h + 6;
      if (this.place(hauteur)) enTete();
      if (r % 2) this.doc.rect(M.g, this.y, L, hauteur, { fond: '#f6f9fb' });
      let x = M.g; cs.forEach((c, i) => { c.forEach((l, k) => this.ecrireLigne(l, x + 5, this.y + 3 + corps + k * h, { corps, largeur: ls[i] - 10 })); x += ls[i]; });
      this.y += hauteur;
      this.doc.ligne(M.g, this.y, M.g + L, this.y, { trait: C.trait, epaisseur: 0.5 });
    });
    this.y += 10;
  }

  poser(n, signatures) {
    const { doc } = this;
    switch (n.t) {
      case 'titre':
        this.para(n.texte.toUpperCase(), { corps: 14, base: 'g', aligne: 'c', encre: C.titre, apres: n.sous ? 2 : 10, inter: 1.3 });
        if (n.sous) this.para(n.sous, { corps: 12, base: 'g', aligne: 'c', encre: C.titre, apres: 12 });
        break;
      case 'h1':
        this.place(n.reserve || 70); this.y += 8;
        this.para(n.texte.toUpperCase(), { corps: 11.5, base: 'g', aligne: 'g', encre: C.titre, apres: 2 });
        doc.ligne(M.g, this.y, A4.l - M.d, this.y, { trait: C.filet, epaisseur: 1 }); this.y += 9;
        break;
      case 'h2': this.place(64); this.y += 6; this.para(n.texte, { corps: 11, base: 'g', aligne: 'g', encre: C.titre, apres: 4 }); break;
      case 'p': if (n.reserve || /:\s*$/.test(n.texte)) this.place(n.reserve || 48); this.para(n.texte, { corps: n.petit ? 8.8 : 10, base: n.italique ? 'i' : 'n', aligne: n.centre ? 'c' : 'j', encre: n.petit ? C.doux : undefined }); break;
      case 'puces': n.items.forEach((s, i) => { this.para(s, { marque: { t: '•', x: M.g + 8 }, x: M.g + 20, largeur: L - 20, apres: i === n.items.length - 1 ? 6 : 1.5 }); }); break;
      case 'numeros': n.items.forEach((s, i) => { const k = `${(n.debut || 1) + i}.`, police = n.gras ? 'g' : 'n'; this.para(s, { marque: { t: k, x: M.g + 24 - doc.largeur(k, police, 10), police }, x: M.g + 31, largeur: L - 31, aligne: 'g', base: n.gras ? 'g' : 'n', apres: i === n.items.length - 1 ? 6 : 1 }); }); break;
      case 'encadre': {
        this.place(n.lignes.length * 15 + 16);
        this.para(' ', { x: M.g + 12, largeur: L - 24, apres: 6 });
        this.y -= 6;
        const cle = Math.max(...n.lignes.map(([k]) => doc.largeur(`${k} :`, 'g', 10))) + 10;
        doc.rect(M.g, this.y, L, 7, { fond: C.fond }); doc.rect(M.g, this.y, 3, 7, { fond: C.titre }); this.y += 7;
        for (const [k, v] of n.lignes) {
          const y0 = this.y, ls = this.lignes(v, 10, 'n', L - 24 - cle);
          const h = Math.max(1, ls.length) * 13.8 + 1.5;
          if (this.place(h) || y0 !== this.y) { /* page suivante */ }
          doc.rect(M.g, this.y, L, h + 0.3, { fond: C.fond }); doc.rect(M.g, this.y, 3, h + 0.3, { fond: C.titre });
          doc.texte(`${k} :`, M.g + 14, this.y + 10, { police: 'g', encre: C.titre });
          ls.forEach((l, i) => this.ecrireLigne(l, M.g + 14 + cle, this.y + 10 + i * 13.8, { corps: 10, largeur: L - 24 - cle }));
          this.y += h;
        }
        doc.rect(M.g, this.y, L, 7, { fond: C.fond }); doc.rect(M.g, this.y, 3, 7, { fond: C.titre }); this.y += 17;
        break;
      }
      case 'table': this.tableau(n); break;
      case 'amendements': {
        this.place(76); this.y += 2; this.para(n.titre, { base: 'g', aligne: 'g', encre: C.titre, apres: 1 }); this.para(n.versions, { corps: 8.8, encre: C.doux, aligne: 'g' });
        const o = { x: M.g + 14, largeur: L - 14, aligne: 'g', corps: 9.5 };
        for (const a of n.lignes) {
          this.place(46); this.para(a.repere, { ...o, base: 'g', apres: 2 });
          if (a.avant !== null) this.para([...mots(a.apres === null ? 'Supprimé :' : 'Texte initial :', 'i'), ...bruts(a.morceaux?.avant || [{ t: a.avant }])], { ...o, encre: C.doux, apres: 2 });
          if (a.apres !== null) this.para([...mots(a.avant === null ? 'Ajouté :' : 'Texte amendé :', 'i'), ...bruts(a.morceaux?.apres || [{ t: a.apres }])], { ...o, apres: 7 }); else this.y += 5;
        }
        this.y += 4;
        break;
      }
      case 'resolution': {
        const encre = n.etat === 'votee' ? (n.adopte ? C.bon : C.non) : C.attente, o = { x: M.g + 14, largeur: L - 28, fond: C.fond, barre: encre };
        this.place(78); this.y += 2;
        this.para(' ', { ...o, corps: 2, apres: 3 });
        this.para(`Résolution n° ${n.numero} – ${n.intitule}`, { ...o, base: 'g', aligne: 'g', encre: C.titre, apres: 3 });
        if (n.texte) for (const s of n.texte.split('\n').filter((x) => x.trim())) this.para(s, { ...o, apres: 4 });
        this.para(`${n.heure ? `${n.heure} – ` : ''}${n.resultat}`, { ...o, base: 'g', aligne: 'g', corps: 9.5, encre, apres: 6 });
        this.y += 8;
        break;
      }
      case 'droite': {
        const im = n.image ? doc.charger(Buffer.from(n.image, 'base64')) : null;
        this.place(n.lignes.length * 14 + (im !== null ? 60 : 0));
        n.lignes.forEach((s) => this.para(s, { base: 'g', aligne: 'd', apres: 0 }));
        if (im !== null) { const g = doc.images[im], k = Math.min(150 / g.largeur, 56 / g.hauteur); doc.image(im, A4.l - M.d - g.largeur * k, this.y + 2, g.largeur * k, g.hauteur * k); this.y += 60; }
        this.y += 12;
        break;
      }
      case 'signatures': {
        this.place(150); this.y += 10;
        const w = (L - 24) / 2, haut = this.y;
        [['president', 'Le président de séance', n.president], ['secretaire', 'Le secrétaire de séance', n.secretaire]].forEach(([role, titre, nom], i) => {
          const x = M.g + i * (w + 24), s = signatures?.[role];
          doc.rect(x, haut, w, 128, { trait: C.trait });
          doc.texte(titre, x + 10, haut + 16, { police: 'g', encre: C.titre });
          this.ecrireLigne(this.lignes(nom, 10, 'n', w - 20)[0] || { mots: [], l: 0 }, x + 10, haut + 31, { corps: 10, largeur: w - 20 });
          if (!s) { doc.texte('Signature :', x + 10, haut + 48, { corps: 8.5, encre: C.doux }); return; }
          const im = doc.charger(Buffer.from(s.image, 'base64')), g = doc.images[im], k = Math.min((w - 20) / g.largeur, 64 / g.hauteur);
          doc.image(im, x + 10, haut + 40, g.largeur * k, g.hauteur * k);
          doc.texte(`Signé sur écran le ${s.quand}`, x + 10, haut + 118, { police: 'i', corps: 7.8, encre: C.doux });
        });
        this.y = haut + 144;
        break;
      }
      case 'pouvoir': {
        if (this.y > A4.h - M.b - 230) this.nouvellePage();
        this.y += 8;
        const t = 'BON DE POUVOIR (à renvoyer au secrétariat en cas d\'absence)';
        doc.texte(t, M.g + (L - doc.largeur(t, 'i', 9.5)) / 2, this.y + 8, { police: 'i', corps: 9.5, encre: C.filet }); this.y += 14;
        doc.ligne(M.g, this.y, A4.l - M.d, this.y, { trait: C.filet, epaisseur: 1.2, pointille: [5, 3] }); this.y += 16;
        const champ = (avant, apres = '') => { doc.texte(avant, M.g + 8, this.y + 10); const x = M.g + 12 + doc.largeur(avant, 'n', 10), fin = A4.l - M.d - 8 - (apres ? doc.largeur(apres, 'n', 10) + 4 : 0); doc.ligne(x, this.y + 11, fin, this.y + 11, { trait: C.doux, pointille: [1, 2] }); if (apres) doc.texte(apres, fin + 4, this.y + 10); this.y += 22; };
        champ('Je soussigné(e) M. / Mme'); this.para(`membre actif de l'association ${n.association}, donne procuration à :`, { x: M.g + 8, largeur: L - 16, aligne: 'g', apres: 8 });
        champ('M. / Mme'); this.para(`afin de me représenter et de voter en mon nom lors de ${n.assemblee}${n.max ? ` (${n.max} pouvoir${n.max > 1 ? 's' : ''} au plus par mandataire)` : ''}.`, { x: M.g + 8, largeur: L - 16, aligne: 'g', apres: 10 });
        doc.texte('Fait à', M.g + 8, this.y + 10); doc.ligne(M.g + 42, this.y + 11, M.g + 220, this.y + 11, { trait: C.doux, pointille: [1, 2] }); doc.texte(', le', M.g + 223, this.y + 10); doc.ligne(M.g + 242, this.y + 11, M.g + 400, this.y + 11, { trait: C.doux, pointille: [1, 2] }); this.y += 24;
        doc.texte('Signature (précédée de la mention manuscrite « Bon pour pouvoir ») :', M.g + 8, this.y + 10); this.y += 60;
        break;
      }
      default: throw new Error(`Élément inconnu : ${n.t}`);
    }
  }
}

function produirePdf({ noeuds, entete }, { logo = null, nature, reference = {}, projet = false, signatures = null, titre, date = new Date() }) {
  const doc = new Pdf({ titre: titre || nature, auteur: entete.nom || '', sujet: nature, date });
  const m = new Mise(doc, { entete, logo, nature, reference, projet });
  for (const n of noeuds) m.poser(n, signatures);
  const total = doc.pages.length, siege = String(entete.adresse || '').split('\n').filter(Boolean).join(', ');
  for (let i = 0; i < total; i++) {
    doc.courante = i;
    doc.ligne(M.g, A4.h - 38, A4.l - M.d, A4.h - 38, { trait: C.trait });
    doc.texte([entete.nom, siege].filter(Boolean).join(' – ').slice(0, 95), M.g, A4.h - 27, { corps: 7.5, encre: C.doux });
    const p = `${reference.code ? `${reference.code} – ` : ''}page ${i + 1} / ${total}`;
    doc.texte(p, A4.l - M.d - doc.largeur(p, 'n', 7.5), A4.h - 27, { corps: 7.5, encre: C.doux });
    if (projet) doc.filigrane(i, 'PROJET');
  }
  return doc.produire();
}

module.exports = { produirePdf };
