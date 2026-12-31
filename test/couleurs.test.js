// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Lisibilité : contraste des couleurs de l'application (WCAG 2.2, critères 1.4.3 et 1.4.11), en clair, en sombre et à l'écran de projection.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const css = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', 'css', f), 'utf8');
const lum = (h) => { h = h.slice(1); if (h.length === 3) h = [...h].map((c) => c + c).join(''); const [r, g, b] = [0, 2, 4].map((i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const variables = (bloc) => Object.fromEntries([...bloc.matchAll(/--([\w-]+): ([^;}]+)/g)].map((m) => [m[1], m[2].match(/#[0-9a-f]{3,6}/gi) || []]));
const app = css('app.css'), blocs = [...app.matchAll(/:root[^{]*\{ color-scheme: (light|dark);([^}]*)\}/g)].map((m) => [m[1], variables(m[2])]);
const verifier = (nom, texte, fonds, seuil) => { for (const t of texte) for (const f of fonds) { const c = contraste(t, f); assert.ok(c >= seuil, `${nom} : ${t} sur ${f} = ${c.toFixed(2)} (minimum ${seuil})`); } };

test('application : textes, liens, états et contours lisibles sur tout le dégradé', () => {
  assert.equal(blocs.length, 3); assert.deepEqual(blocs[1][1], blocs[2][1], 'le thème sombre est écrit deux fois : les deux doivent rester identiques');
  const clair = blocs[0][1];
  for (const [nom, v0] of blocs) {
    const v = { ...clair, ...v0 }, fonds = [...v.degrade, ...v.fond, ...v.carte, ...v.creux];
    for (const c of ['encre', 'doux', 'vif', 'bon', 'non', 'garde']) verifier(`${nom} ${c}`, v[c], fonds, 4.5);
    for (const c of ['vif', 'bon', 'non', 'garde']) verifier(`${nom} ${c} sur fond teinté`, [...v[c], ...v.encre], v[`${c}-fond`], 4.5);
    verifier(`${nom} menu`, v['sur-nuit'], v.profond, 4.5); verifier(`${nom} bouton`, ['#fff'], v.nuit, 4.5); verifier(`${nom} contour de champ`, v['trait-fort'], v.carte, 3);
  }
});

test('écran de projection : contraste renforcé pour être lu de loin', () => {
  const e = css('ecran.css'), v = variables(e.match(/:root \{([^}]*)\}/)[1]), fonds = e.match(/height: 100%; background: (linear-gradient\([^;]*)/)[1].match(/#[0-9a-f]{3,6}/gi);
  assert.ok(fonds.length >= 3); verifier('texte', [...v.encre, ...v.nuit], fonds, 7); verifier('texte secondaire', [...v.doux, ...v.vif, ...v.bon, ...v.non], fonds, 4.5);
});
