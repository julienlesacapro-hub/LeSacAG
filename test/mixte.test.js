// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Assemblée mixte : deux parties, chacune avec sa majorité, dans la convocation, le compte rendu et la projection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { demarrer, docx } = require('./helpers/app');
const { lirePartie } = require('../server/assemblees/parties');

const CONVOCATION = ['Les Amis du Port', 'Association de sauvegarde', '12 quai des Exemples', '29000 Exempleville', 'Exempleville, le 2 mars 2031', 'CONVOCATION À L\'ASSEMBLÉE GÉNÉRALE MIXTE', 'Date : samedi 22 mars 2031 à 14h30', 'Lieu : Salle des Voiles', 'ORDRE DU JOUR',
  'Ouverture de la séance', '#Élection du Président de séance', 'Partie extraordinaire', '#Nouveaux statuts de l\'association', 'Partie ordinaire', '#Élection des membres du conseil d\'administration, sous réserve de l\'adoption des nouveaux statuts', '#Budget prévisionnel', 'INFORMATIONS PRATIQUES ET POUVOIR', 'Limite de 3 pouvoirs par mandataire.'];

test('intertitres reconnus, points ordinaires préservés', () => {
  for (const [l, v] of [['Partie extraordinaire', 'extraordinaire'], ['À titre ordinaire :', 'ordinaire'], ['II. Partie ordinaire', 'ordinaire'], ['Résolutions relevant de l\'assemblée générale extraordinaire', 'extraordinaire'], ['Date de la prochaine assemblée générale ordinaire', null], ['Ouverture de la séance', null], ['Dépense extraordinaire', null]]) assert.equal(lirePartie(l), v, l);
});

test('convocation mixte : lecture, majorités, documents, projection, reprise, export', async () => {
  const x = await demarrer(), c = x.admin;
  try {
    const analyse = await c.ok('POST', '/api/assemblees/analyser?nom=convocation.docx', docx(CONVOCATION), { brut: true });
    assert.equal(analyse.type, 'mixte');
    let a = await c.ok('POST', '/api/assemblees', { analyse }); const A = `/api/assemblees/${a.id}`;
    assert.deepEqual(a.points.map((p) => p.partie), [null, 'extraordinaire', 'ordinaire', 'ordinaire']);
    const maj = (p) => p.blocs.filter((b) => b.type === 'resolution').map((b) => b.contenu.majorite);
    assert.ok(maj(a.points[1])[0] === 'deux_tiers' && maj(a.points[0])[0] === 'simple' && maj(a.points[3])[0] === 'simple');
    assert.equal(a.points[2].blocs.find((b) => b.type === 'resolution').contenu.mode, 'choix', 'élection, et non vote des statuts');

    const n = (await c.ok('GET', `${A}/cr`)).noeuds, i = n.findIndex((y) => y.texte === 'Ordre du jour');
    assert.deepEqual(n.slice(i + 1, i + 7).map((y) => y.texte || `${y.debut}×${y.items.length}`), ['**Ouverture de la séance**', '1×1', '**Partie extraordinaire**', '2×1', '**Partie ordinaire**', '3×2']);
    assert.deepEqual(n.filter((y) => y.t === 'h1').map((y) => y.texte).filter((y) => /partie/i.test(y) && !/quorum/.test(y)), ['Partie extraordinaire', 'Partie ordinaire']);
    const e = await x.client()('GET', `/api/ecran/${a.cle_ecran}`);
    assert.deepEqual(e.json.ordre_du_jour.map((p) => p.partie || null), ['Ouverture de la séance', 'Partie extraordinaire', 'Partie ordinaire', null]);

    assert.equal((await c('PATCH', `${A}/points/${a.points[3].id}`, { partie: 'autre' })).statut, 400);
    a = await c.ok('POST', `${A}/points`, { titre: 'Questions diverses' }); assert.equal(a.points.at(-1).partie, 'ordinaire', 'un point ajouté suit la partie précédente');
    const b = await c.ok('POST', '/api/assemblees', { modele_id: a.id, type: 'mixte', date: '2032-03-20' });
    assert.deepEqual(b.points.map((p) => [p.titre, p.partie]), a.points.map((p) => [p.titre, p.partie]), 'reprise pour l\'assemblée suivante');
    // Une assemblée d'un seul type n'affiche aucune partie.
    await c.ok('PATCH', A, { type: 'age' }); assert.ok(!(await c.ok('GET', `${A}/cr`)).noeuds.some((y) => /^\*{0,2}Partie /.test(y.texte || '')));
  } finally { await x.fin(); }
});

test('une base créée avant les parties est complétée sans perte', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-')), db = new DatabaseSync(path.join(d, 'x.sqlite'));
  try {
    db.exec("CREATE TABLE ag_points (id INTEGER PRIMARY KEY, assemblee_id INTEGER, ordre INTEGER, titre TEXT, detail TEXT, notes TEXT, statut TEXT, debut TEXT, fin TEXT); INSERT INTO ag_points (titre) VALUES ('Ancien')");
    const { migrer } = require('../server/assemblees/schema'); migrer(db); migrer(db);
    assert.deepEqual({ ...db.prepare('SELECT titre, partie FROM ag_points').get() }, { titre: 'Ancien', partie: null });
  } finally { db.close(); fs.rmSync(d, { recursive: true, force: true }); }
});
