// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Comparaison de deux suites (paragraphes ou mots) par plus longue sous-suite commune.
// Résultat : liste d'étapes { op: '=' | '-' | '+', a, b } où a et b sont les rangs dans chaque suite.
const MAX = 6e6; // au-delà, tout le milieu est considéré comme remplacé

function comparer(A, B) {
  let d = 0, fa = A.length, fb = B.length;
  while (d < fa && d < fb && A[d] === B[d]) d++;
  while (fa > d && fb > d && A[fa - 1] === B[fb - 1]) { fa--; fb--; }
  const out = [], n = fa - d, m = fb - d;
  for (let i = 0; i < d; i++) out.push({ op: '=', a: i, b: i });
  if (n && m && n * m <= MAX) {
    const L = m + 1, t = new Uint32Array((n + 1) * L);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * L + j] = A[d + i] === B[d + j] ? t[(i + 1) * L + j + 1] + 1 : Math.max(t[(i + 1) * L + j], t[i * L + j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[d + i] === B[d + j]) out.push({ op: '=', a: d + i++, b: d + j++ });
      else if (i < n && (j >= m || t[(i + 1) * L + j] >= t[i * L + j + 1])) out.push({ op: '-', a: d + i++, b: d + j });
      else out.push({ op: '+', a: d + i, b: d + j++ });
    }
  } else {
    for (let i = d; i < fa; i++) out.push({ op: '-', a: i, b: d });
    for (let j = d; j < fb; j++) out.push({ op: '+', a: fa, b: j });
  }
  for (let i = fa; i < A.length; i++) out.push({ op: '=', a: i, b: fb + i - fa });
  return out;
}

// Mots, suites d'espaces et signes de ponctuation, chacun pour soi : une correction ne touche que ce qui change.
const jetons = (s) => String(s).match(/\s+|[\p{L}\p{N}\p{M}_]+|[^\s\p{L}\p{N}\p{M}_]/gu) || [];

// Remplacements à faire dans « avant » pour obtenir « apres » : [début, fin, texte], en rangs de caractères.
function retouches(avant, apres) {
  const A = jetons(avant), B = jetons(apres), pos = [0], out = [];
  for (const x of A) pos.push(pos.at(-1) + x.length);
  let r = null;
  for (const { op, a, b } of comparer(A, B)) {
    if (op === '=') { r = null; continue; }
    if (!r) out.push(r = [pos[a], pos[a], '']);
    if (op === '-') r[1] = pos[a + 1]; else r[2] += B[b];
  }
  return out;
}

// Les deux textes découpés en morceaux { t, m }, m = morceau modifié. Une espace isolée entre deux modifications en fait partie.
function morceaux(avant, apres) {
  const A = jetons(avant), B = jetons(apres), va = [], vb = [];
  for (const { op, a, b } of comparer(A, B)) { if (op !== '+') va.push({ t: A[a], m: op === '-' }); if (op !== '-') vb.push({ t: B[b], m: op === '+' }); }
  const lier = (l) => { l.forEach((x, i) => { if (!x.m && /^\s+$/.test(x.t) && l[i - 1]?.m && l[i + 1]?.m) x.m = true; }); const o = []; for (const x of l) if (o.length && o.at(-1).m === x.m) o.at(-1).t += x.t; else o.push({ ...x }); return o; };
  return { avant: lier(va), apres: lier(vb) };
}

// Part du texte conservée, de 0 à 1.
function proximite(a, b) {
  const A = jetons(a).filter((x) => x.trim()), B = jetons(b).filter((x) => x.trim());
  if (!A.length || !B.length) return 0;
  return (2 * comparer(A, B).filter((x) => x.op === '=').length) / (A.length + B.length);
}

module.exports = { comparer, retouches, morceaux, proximite };
