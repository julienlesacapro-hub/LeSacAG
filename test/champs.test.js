// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Chaque champ à enregistrement automatique présent dans l'interface doit être retrouvé après relecture.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { demarrer, png } = require('./helpers/app');

const VUES = path.join(__dirname, '..', 'public', 'js', 'vues');
const VALEURS = {
  'ag:type': 'mixte', 'ag:titre': 'Titre essayé', 'ag:date': '2031-05-06', 'ag:heure': '19:45', 'ag:lieu': 'Lieu essayé', 'ag:distanciel': 'Lien essayé',
  'regles:quorum': 'tiers', 'regles:majorite': 'trois_quarts', 'regles:pouvoirs_max': '4', 'regles:delai_convocation': '21', 'regles:verifiees': true, 'regles:titre_document': 'Procès-verbal',
  'convocation:date_envoi': '2031-04-01', 'convocation:signataire': 'Signataire essayé', 'convocation:cloture': 'Clôture essayée', 'convocation:informations': 'Informations essayées',
  'entete:nom': 'Nom essayé', 'entete:titre': 'Titre long essayé', 'entete:adresse': '1 rue de l\'Essai', 'entete:ville': 'Essaiville',
  'point:titre': 'Point essayé', 'point:detail': 'Détail essayé', 'point:notes': 'Note essayée', 'point:partie': 'extraordinaire',
  'annexe:titre': 'Annexe essayée', 'annexe:au_cr': false, 'annexe:joindre': false, 'annexe:point_id': null,
  'bloc:texte': 'Texte essayé', 'bloc:intitule': 'Intitulé essayé', 'bloc:majorite': 'unanimite', 'bloc:mode': 'choix', 'bloc:scrutin': 'secret', 'bloc:sieges': '3',
};
function clesDeLInterface() {
  const cles = new Set();
  for (const f of fs.readdirSync(VUES)) {
    const s = fs.readFileSync(path.join(VUES, f), 'utf8');
    for (const [, a, b] of s.matchAll(/(?:saisie|zone|liste|case_)\(['`](ag|regles|convocation|entete):([a-z_]+)['`]/g)) cles.add(`${a}:${b}`);
    for (const [, a, b] of s.matchAll(/(?:saisie|zone|liste|case_)\(`(point|annexe|bloc):\$\{[^}]+\}:([a-z_]+)`/g)) cles.add(`${a}:${b}`);
  }
  return [...cles];
}

test('chaque champ de l\'interface est enregistré et relu', async () => {
  const { requeteDe } = await import('../public/js/cles.js'), x = await demarrer(), c = x.admin;
  try {
    const cles = clesDeLInterface();
    assert.ok(cles.length >= 28, `${cles.length} champs trouvés dans l'interface`);
    assert.deepEqual(cles.filter((k) => !(k in VALEURS)), [], 'champ sans valeur d\'essai');
    let a = await c.ok('POST', '/api/assemblees', { type: 'age', date: '2031-03-22', heure: '14:30', lieu: 'Salle', points: ['Vote du logo'] });
    const A = `/api/assemblees/${a.id}`;
    a = await c.ok('POST', `${A}/annexes?nom=logo.png`, png(), { brut: true }).then(() => c.ok('GET', A));
    const reso = a.points[0].blocs.find((b) => b.type === 'resolution').id, id = { point: a.points[0].id, annexe: a.annexes[0].id, bloc: reso };
    const lire = (g, k) => (g === 'ag' ? a[k] : g === 'point' ? a.points[0][k] : g === 'annexe' ? a.annexes[0][k] : g === 'bloc' ? a.points[0].blocs.find((b) => b.id === reso).contenu[k] : a[g][k]);
    for (const cle of cles) {
      const [g, k] = cle.split(':'), rev = g === 'bloc' ? a.points[0].blocs.find((b) => b.id === reso).rev : undefined;
      const [m, suite, corps] = requeteDe(id[g] ? `${g}:${id[g]}:${k}` : cle, VALEURS[cle], rev);
      await c.ok(m, A + suite, corps); a = await c.ok('GET', A);
      const lu = lire(g, k), v = VALEURS[cle];
      assert.ok(typeof v === 'boolean' ? !!lu === v : v === null ? lu === null : String(lu) === String(v), `${cle} : envoyé ${v}, relu ${lu}`);
    }
  } finally { await x.fin(); }
});

test('un champ inconnu est refusé au lieu d\'être ignoré', async () => {
  const { requeteDe } = await import('../public/js/cles.js'), x = await demarrer(), c = x.admin;
  try {
    const a = await c.ok('POST', '/api/assemblees', { type: 'ago', date: '2031-03-22', points: ['Rapport moral'] }), A = `/api/assemblees/${a.id}`, b = a.points[0].blocs[0];
    for (const [suite, corps] of [['', { undefined: 'x' }], ['', { regles: { undefined: 'simple' } }], ['', { entete: { non: 1 } }], ['', { convocation: { non: 1 } }], [`/points/${a.points[0].id}`, { non: 1 }], [`/blocs/${b.id}`, { contenu: { non: 1 } }], [`/blocs/${b.id}`, {}]]) assert.equal((await c('PATCH', A + suite, corps)).statut, 400, JSON.stringify(corps));
    assert.deepEqual((await c.ok('GET', A)).points[0].blocs[0].contenu, b.contenu, 'paragraphe intact');
    for (const k of ['regles', 'regles:', 'ag:1:date', 'bloc:3', 'autre:x']) assert.throws(() => requeteDe(k, 1), /Champ inconnu/);
  } finally { await x.fin(); }
});
