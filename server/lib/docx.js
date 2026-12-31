// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Fichiers Word (.docx) : lecture du texte, et modification d'un paragraphe sans toucher au reste du fichier.
// Une modification remplace seulement les caractères qui changent dans word/document.xml : police, gras, tableaux,
// images, en-têtes et pieds de page restent ceux du document d'origine.
const { lireZip, ecrireZip } = require('./zip');
const { ErreurHttp } = require('./commun');
const { retouches } = require('./comparer');

const DOCUMENT = 'word/document.xml';
const decoder = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
const coder = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Caractères interdits en XML 1.0 (commandes, demi-codets isolés).
const nettoyer = (s) => String(s ?? '').replace(/\r\n?/g, '\n').toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd-\uffff]/g, '');

function xmlDe(buf) {
  const zip = lireZip(buf), lire = zip.get(DOCUMENT);
  if (!lire) throw new ErreurHttp(400, 'Ce fichier n\'est pas un document Word (.docx)');
  return { zip, xml: lire().toString('utf8') };
}

// Une ligne par paragraphe ou saut de ligne ; les éléments de liste sont repérés, car Word ne range pas leur numéro
// dans le texte. Les images (dont une éventuelle signature) ne sont pas lues.
function lignesDocx(buf) {
  const { xml } = xmlDe(buf), lignes = [];
  for (const p of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []) {
    const liste = /<w:numPr>/.test(p);
    let t = '';
    for (const m of p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(br|cr)(?: [^>]*)?\/>|<w:(tab)(?: [^>]*)?\/>/g)) t += m[1] !== undefined ? decoder(m[1]) : m[2] ? '\n' : ' ';
    t.split('\n').forEach((x, i) => { const s = x.replace(/[\u00a0\u202f ]+/g, ' ').trim(); if (s) lignes.push({ texte: s, liste: liste && i === 0 }); });
  }
  return lignes;
}

const BALISE = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
// Contenu non modifiable ici : images, zones de texte, formules, texte supprimé en suivi des modifications.
const EXCLUS = new Set(['w:drawing', 'w:pict', 'w:object', 'mc:AlternateContent', 'w:del', 'w:moveFrom', 'm:oMath', 'm:oMathPara']);
const attribut = (s, nom) => new RegExp(`${nom}="([^"]*)"`).exec(s)?.[1];

// Paragraphes du corps, avec la position de chaque caractère dans le XML.
function analyser(xml) {
  const paras = [], sections = [], cellules = [];
  let p = null, exclus = null, prof = 0, pPr = false, run = null, texte = null;
  BALISE.lastIndex = 0;
  for (let m; (m = BALISE.exec(xml));) {
    const [tout, ferme, nom, attrs, seul] = m, debut = m.index, fin = debut + tout.length;
    if (!nom) continue;
    if (exclus) { if (nom === exclus && !seul) { prof += ferme ? -1 : 1; if (!prof) exclus = null; } continue; }
    if (EXCLUS.has(nom) && !ferme) { if (p) p.objet = true; if (!seul) { exclus = nom; prof = 1; } continue; }
    switch (nom) {
      case 'w:sdt': if (ferme) sections.pop(); else if (!seul) sections.push({ sommaire: false }); break;
      case 'w:docPartGallery': if (sections.length && /table of contents/i.test(attribut(attrs, 'w:val') || '')) sections.at(-1).sommaire = true; break;
      case 'w:tc': if (ferme) cellules.pop(); else if (!seul) cellules.push({ reste: 0 }); break;
      case 'w:p':
        if (ferme) { p.fin = fin; p.finContenu = debut; p.texte = p.atomes.map((a) => a.c).join(''); paras.push(p); p = null; run = null; } else {
          p = { debut, finOuverture: fin, atomes: [], noeuds: [], style: '', liste: false, objet: false, champs: 0, reperes: '', cellule: cellules.at(-1) || null, sommaire: sections.some((s) => s.sommaire) };
          if (p.cellule) p.cellule.reste++;
          if (seul) { p.vide = true; p.fin = fin; p.finContenu = fin; p.texte = ''; paras.push(p); p = null; }
        }
        break;
      default:
        if (!p) break;
        if (nom === 'w:pPr') { if (ferme) { p.pPr = xml.slice(p.pPrDebut, fin); pPr = false; } else if (!seul) { pPr = true; p.pPrDebut = debut; } break; }
        if (pPr) {
          if (nom === 'w:pStyle') { p.style = attribut(attrs, 'w:val') || ''; if (/^(TOC|TM|Tabledesmatires)\d/i.test(p.style)) p.sommaire = true; }
          if (nom === 'w:numPr') p.liste = true;
          if (nom === 'w:sectPr') p.section = true;
          break;
        }
        if (nom === 'w:r') { run = ferme || seul ? null : { rPr: '' }; break; }
        if (/^w:(bookmarkStart|bookmarkEnd|commentRangeStart|commentRangeEnd|permStart|permEnd)$/.test(nom)) { p.reperes += tout; break; }
        if (!run) break;
        if (nom === 'w:rPr') { if (ferme) run.rPr = xml.slice(run.debut, fin); else if (!seul) run.debut = debut; break; }
        if (nom === 'w:fldChar') { const k = attribut(attrs, 'w:fldCharType'); p.champs += k === 'begin' ? 1 : k === 'end' ? -1 : 0; break; }
        if (nom === 'w:t' && !ferme && !seul) { texte = { ouv: debut, contenu: fin, balise: tout }; break; }
        if (nom === 'w:t' && ferme && texte) {
          const n = p.noeuds.push({ ...texte, rPr: run.rPr }) - 1;
          for (const c of xml.slice(texte.contenu, debut).matchAll(/&[^;]{1,10};|[\s\S]/g)) { const d = texte.contenu + c.index, x = decoder(c[0]); for (let k = 0; k < x.length; k++) p.atomes.push({ c: x[k], s: d, e: d + c[0].length, n }); }
          p.rPr = run.rPr; texte = null; break;
        }
        if (nom === 'w:tab' || nom === 'w:cr' || (nom === 'w:br' && !/w:type="(page|column)"/.test(attrs)) || nom === 'w:noBreakHyphen') p.atomes.push({ c: nom === 'w:tab' ? '\t' : nom === 'w:noBreakHyphen' ? '\u2011' : '\n', s: debut, e: fin, n: -1 });
    }
  }
  return paras;
}

// Un sommaire est recalculé par Word : il n'est ni proposé à la modification, ni compté comme un amendement.
const paragraphesDocx = (buf) => analyser(xmlDe(buf).xml).map((p, i) => ({ i, texte: p.texte, liste: p.liste, sommaire: p.sommaire, tableau: !!p.cellule, objet: p.objet || p.champs !== 0 }));

const COUPURE = { '\n': '<w:br/>', '\t': '<w:tab/>' };
const OUVRE = '<w:t xml:space="preserve">';
// Texte placé à l'intérieur d'une balise <w:t>, ou formant un passage complet.
const dansTexte = (s) => coder(s).replace(/[\n\t]/g, (c) => `</w:t>${COUPURE[c]}${OUVRE}`);
const passage = (s, rPr = '') => `<w:r>${rPr}${OUVRE}${dansTexte(s)}</w:t></w:r>`;

function remplacerTexte(xml, p, nouveau, ops) {
  if (p.vide) { ops.push([p.debut, p.fin, `${xml.slice(p.debut, p.fin).replace(/\s*\/>$/, '>')}${passage(nouveau)}</w:p>`]); return; }
  if (!p.atomes.length) { ops.push([p.finContenu, p.finContenu, passage(nouveau)]); return; }
  const touches = new Set();
  for (const [d, f, ajout] of retouches(p.texte, nouveau)) {
    // Le texte ajouté prend la forme de ce qu'il remplace, sinon du caractère qui précède.
    const cible = p.atomes.slice(d, f).find((a) => a.n >= 0) || (p.atomes[d - 1]?.n >= 0 ? p.atomes[d - 1] : p.atomes[d]?.n >= 0 && d === f ? p.atomes[d] : null);
    let ou = null, quoi = '';
    if (ajout) {
      if (cible) { ou = p.atomes.indexOf(cible) < d ? cible.e : cible.s; quoi = dansTexte(ajout); touches.add(cible.n); } else { const v = p.atomes[d - 1]; ou = v ? v.e : p.atomes[d].s; quoi = `${OUVRE}${dansTexte(ajout)}</w:t>`; }
    }
    const plages = [];
    for (const a of p.atomes.slice(d, f)) { if (a.n >= 0) touches.add(a.n); const x = plages.at(-1); if (x && x[1] >= a.s) x[1] = Math.max(x[1], a.e); else plages.push([a.s, a.e]); }
    const i = ou === null ? -1 : plages.findIndex((x) => x[0] === ou);
    plages.forEach((x, k) => ops.push([x[0], x[1], k === i ? quoi : '']));
    if (ou !== null && i < 0) ops.push([ou, ou, quoi]);
  }
  for (const n of touches) { const t = p.noeuds[n]; if (!/xml:space="preserve"/.test(t.balise)) ops.push([t.ouv, t.contenu, OUVRE]); }
}

// modifs : [{ i, action: 'remplacer' | 'ajouter' | 'supprimer', texte }] ; i = rang du paragraphe (paragraphesDocx).
function modifierDocx(buf, modifs) {
  const { zip, xml } = xmlDe(buf), paras = analyser(xml), ops = [], vus = new Set(), refus = (m) => { throw new ErreurHttp(400, m); };
  const norme = (s) => s.replace(/\s+/g, ' ').trim();
  for (const m of modifs) {
    const p = paras[m.i];
    if (!p) refus('Paragraphe introuvable');
    if (p.sommaire) refus('Le sommaire se met à jour dans Word');
    if (m.action !== 'ajouter') { if (vus.has(m.i)) refus('Un paragraphe est modifié deux fois'); vus.add(m.i); }
    const s = nettoyer(m.texte).slice(0, 20000);
    if (m.action === 'supprimer') {
      if (p.objet || p.champs) refus('Ce paragraphe contient une image ou un champ : supprimez-le dans Word');
      // Word exige un paragraphe dans chaque cellule, et range la mise en page d'une section dans son dernier paragraphe.
      if (p.section || (p.cellule && --p.cellule.reste < 1)) { if (p.texte) remplacerTexte(xml, p, '', ops); } else ops.push([p.debut, p.fin, p.reperes]);
      continue;
    }
    if (!s.trim()) refus('Texte vide : supprimez plutôt le paragraphe');
    if (m.action === 'ajouter') {
      const pPr = (p.pPr || '').replace(/<w:sectPr[\s\S]*?<\/w:sectPr>|<w:sectPr[^>]*\/>|<w:pageBreakBefore[^>]*\/>/g, '');
      ops.push([p.fin, p.fin, s.split('\n').filter((x) => x.trim()).map((x) => `<w:p>${pPr}${passage(x, p.rPr)}</w:p>`).join('')]);
    } else if (m.action === 'remplacer') {
      if (s === p.texte) continue;
      remplacerTexte(xml, p, s, ops);
      // Titre repris au sommaire : l'entrée suit, son numéro de page reste.
      const e = norme(p.texte) && paras.find((x) => x.sommaire && norme(x.texte.replace(/\s*\d*$/, '')) === norme(p.texte));
      if (e) remplacerTexte(xml, e, s + /\s*\d*$/.exec(e.texte)[0], ops);
    } else refus('Modification inconnue');
  }
  if (!ops.length) return null;
  // Les insertions à un même endroit gardent l'ordre demandé ; une suppression au même endroit passe après elles.
  const tri = ops.map((o, k) => [...o, k]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[3] - b[3]);
  let out = '', pos = 0;
  for (const [d, f, t] of tri) { if (d < pos) refus('Modifications incompatibles'); out += xml.slice(pos, d) + t; pos = f; }
  out += xml.slice(pos);
  return ecrireZip([...zip].map(([nom, lire]) => ({ nom, contenu: nom === DOCUMENT ? out : lire() })));
}

module.exports = { lignesDocx, paragraphesDocx, modifierDocx };
