// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Annexes Word amendées en séance : ce qui a changé entre deux versions, et quel document chaque vote engage.
const { paragraphesDocx } = require('../lib/docx');
const { comparer, morceaux, proximite } = require('../lib/comparer');

const norme = (s) => s.replace(/\s+/g, ' ').trim();
const utiles = (buf) => paragraphesDocx(buf).filter((p) => !p.sommaire && p.texte.trim()).map((p) => ({ ...p, cle: norme(p.texte) }));

// « Article 12.1 », « Article 12 », « Annexe 3 »… d'après la numérotation du paragraphe ou le dernier titre rencontré.
function repere(l, k) {
  for (let i = k; i >= 0; i--) {
    const t = l[i].cle, titre = t.length < 160 && /^(article|annexe|titre|chapitre|section)\s+([\divxlc]+(?:\s?(?:er|bis|ter))?)(?=\s|[.:–—-]|$)/i.exec(t);
    if (titre) return `${titre[1][0].toUpperCase()}${titre[1].slice(1).toLowerCase()} ${titre[2]}`;
    const num = /^(\d{1,3}(?:\.\d{1,3})+)\.?\s/.exec(t);
    if (num) return `Article ${num[1]}`;
  }
  return `Paragraphe ${l[k].i + 1}`;
}

// Dans un passage remanié, chaque paragraphe supprimé est rapproché du paragraphe ajouté qui lui ressemble, sans croisement.
function apparier(ds, fs) {
  const n = ds.length, m = fs.length;
  if (n * m > 900) return Array.from({ length: Math.max(n, m) }, (_, i) => [ds[i] || null, fs[i] || null]);
  const s = ds.map((d) => fs.map((f) => { const p = proximite(d.cle, f.cle); return p >= 0.35 ? p : 0; })), t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = Math.max(t[i + 1][j], t[i][j + 1], s[i][j] ? s[i][j] + t[i + 1][j + 1] : 0);
  const out = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && s[i][j] && t[i][j] === s[i][j] + t[i + 1][j + 1]) out.push([ds[i++], fs[j++]]);
    else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) out.push([ds[i++], null]);
    else out.push([null, fs[j++]]);
  }
  return out;
}

// [{ repere, i, avant, apres, morceaux }] : i = rang du paragraphe dans la version finale (celui qui précède, s'il a été supprimé).
function amendements(initiale, finale) {
  const A = utiles(initiale), B = utiles(finale), out = [];
  let ds = [], fs = [], suivant = 0;
  const clore = () => {
    let b = suivant - fs.length - 1; // dernier paragraphe final inchangé
    for (const [d, f] of apparier(ds, fs)) {
      if (f) b = B.indexOf(f);
      out.push({ repere: f ? repere(B, b) : repere(A, A.indexOf(d)), i: f ? f.i : B[b]?.i ?? null, avant: d?.texte ?? null, apres: f?.texte ?? null, morceaux: d && f ? morceaux(d.texte, f.texte) : null });
    }
    ds = []; fs = [];
  };
  for (const { op, a, b } of comparer(A.map((p) => p.cle), B.map((p) => p.cle))) {
    if (op === '=') { if (ds.length || fs.length) clore(); suivant = b + 1; } else if (op === '-') ds.push(A[a]); else { fs.push(B[b]); suivant = b + 1; }
  }
  if (ds.length || fs.length) clore();
  return out;
}

// Documents qu'une résolution soumet au vote : ceux cochés, sinon ceux que son texte cite (« annexe 4 », « annexés »).
function documentsDe(r, pointId, annexes) {
  if (r.etat === 'votee' && r.resultat?.documents) return r.resultat.documents.map((d) => d.annexe_id);
  if (Array.isArray(r.documents)) return r.documents.filter((id) => annexes.some((x) => x.id === id));
  const numeros = [...String(r.texte).matchAll(/\bannexes?\s+(?:n°\s*)?(\d+(?:\s*(?:,|et)\s*\d+)*)/gi)].flatMap((m) => m[1].match(/\d+/g).map(Number));
  if (numeros.length) return annexes.filter((x) => numeros.includes(x.numero)).map((x) => x.id);
  return /\bannex[eé]/i.test(String(r.texte).normalize('NFC')) ? annexes.filter((x) => x.point_id === pointId).map((x) => x.id) : [];
}

module.exports = { amendements, documentsDe };
