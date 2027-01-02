// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { creerComptes } = require('../server/comptes');
const { creerAssemblees } = require('../server/assemblees');
const serveur = require('../server/lib/casse');
const { demarrer, docx, CONVOCATION } = require('./helpers/app');

test('prénom, nom et courriel : mêmes règles à l\'écran et sur le serveur', async () => {
  const ecran = await import('../public/js/casse.js');
  const cas = { prenom: [['alix', 'Alix'], ['ANNE-LAURE', 'Anne-Laure'], ['  marie   claire ', 'Marie Claire'], ['élodie', 'Élodie'], ['e\u0301lodie', 'Élodie'], ['j.-p.', 'J.-P.'], ['', ''], [null, '']],
    nom: [['lefèvre', 'LEFÈVRE'], ['de la tour', 'DE LA TOUR'], ['d’Arc', 'D’ARC']], courriel: [['Alix.Exemple@Exemple.FR ', 'alix.exemple@exemple.fr']] };
  for (const [g, l] of Object.entries(cas)) for (const [avant, apres] of l) { assert.equal(ecran.CASSES[g](avant), apres); assert.equal(serveur.CASSES[g](avant), apres); }
  const { ecrire } = ecran;
  assert.equal(ecrire('nom', '', 'de la Tour'), 'DE LA TOUR', 'première saisie');
  assert.equal(ecrire('nom', 'DE LA TOUR', 'de LA TOUR'), 'de LA TOUR', 'retouche de la casse');
  assert.equal(ecrire('nom', 'de LA TOUR', 'de LA TOURELLE'), 'de LA TOURELLE', 'un champ retouché n\'est plus remis en forme');
  assert.equal(ecrire('nom', 'EXEMPLE', 'modèle'), 'MODÈLE', 'autre nom');
  assert.equal(ecrire('courriel', 'a@b.fr', 'A@b.fr'), 'A@b.fr');
});

test('fiches, import, comptes et dossier : mise en forme, retouches gardées', async (t) => {
  const x = await demarrer(), c = x.admin; t.after(() => x.fin());
  const m = await c.ok('POST', '/api/membres', { prenom: 'anne-laure', nom: 'de la tour', courriel: 'Anne@Exemple.FR', categorie: 'actif', a_jour: true });
  assert.deepEqual([m.prenom, m.nom, m.courriel], ['Anne-Laure', 'DE LA TOUR', 'anne@exemple.fr']);
  const ag = await c.ok('POST', '/api/assemblees', { analyse: await c.ok('POST', '/api/assemblees/analyser?nom=convocation.docx', docx(CONVOCATION), { brut: true }) }), A = `/api/assemblees/${ag.id}`;
  const nom = async () => (await c.ok('GET', A)).participants.find((p) => p.membre_id === m.id).nom;
  assert.equal(await nom(), 'Anne-Laure DE LA TOUR');

  // Le texte qui propose cette personne au bureau suit la retouche de sa fiche.
  const lire = async () => (await c.ok('GET', A)).points.flatMap((p) => p.blocs).find((b) => b.contenu.effets?.some((e) => e.type === 'bureau'));
  const b = await lire(); assert.ok(b, 'la convocation d\'essai propose un bureau');
  await c.ok('PATCH', `${A}/blocs/${b.id}`, { contenu: { texte: 'Anne-Laure DE LA TOUR est proposée.', effets: b.contenu.effets.map((e) => ({ ...e, membre_id: m.id })) } });
  const r = await c.ok('PUT', `/api/membres/${m.id}`, { ...m, nom: 'de LA TOUR', mis_en_forme: true });
  assert.equal(r.nom, 'de LA TOUR'); assert.equal(await nom(), 'Anne-Laure de LA TOUR');
  assert.equal((await lire()).contenu.texte, 'Anne-Laure de LA TOUR est proposée.');

  const i = await c.ok('POST', '/api/membres/import', { lignes: [{ prenom: 'ANNE-LAURE', nom: 'De La Tour', courriel: 'ANNE@exemple.fr', fonction: 'Trésorière' }, { prenom: 'élodie', nom: 'Lefèvre', courriel: 'E@Exemple.fr', a_jour: true }, { prenom: 'Élodie', nom: 'LEFÈVRE', fonction: 'Secrétaire' }] });
  assert.deepEqual([i.crees, i.modifies], [1, 2], 'accents et casse n\'ajoutent pas de double');
  const l = await c.ok('GET', '/api/membres'), de = (n) => l.find((y) => y.nom === n);
  assert.deepEqual([de('de LA TOUR').fonction, de('de LA TOUR').courriel, de('LEFÈVRE').prenom, de('LEFÈVRE').courriel, de('LEFÈVRE').fonction], ['Trésorière', 'anne@exemple.fr', 'Élodie', 'e@exemple.fr', 'Secrétaire']);

  const dossier = (await c('GET', `${A}/export`)).corps, y = await demarrer(); t.after(() => y.fin());
  await y.admin.ok('POST', '/api/assemblees/importer', dossier, { brut: true });
  assert.ok((await y.admin.ok('GET', '/api/membres')).some((z) => z.nom === 'de LA TOUR'), 'retouche gardée dans le dossier de séance');

  const k = await c.ok('POST', '/api/comptes', { identifiant: 'noa', prenom: 'noa', nom: 'modèle', role: 'conseil', mot_de_passe: 'provisoire12345' });
  assert.deepEqual([k.prenom, k.nom], ['Noa', 'Noa MODÈLE']);
  const k2 = await c.ok('PUT', `/api/comptes/${k.id}`, { prenom: 'Noa', nom: 'Modèle', mis_en_forme: true });
  assert.equal(k2.nom, 'Noa Modèle'); assert.equal((await c.ok('PUT', `/api/comptes/${k.id}`, { role: 'conseil' })).prenom, 'Noa');
  assert.equal((await c.ok('PUT', '/api/envoi', { hote: 'smtp.exemple.fr', de: 'Asso@Exemple.fr' })).de, 'asso@exemple.fr');
});

test('données d\'une version antérieure : reprises une seule fois', () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'casse-')), db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE comptes (id INTEGER PRIMARY KEY, identifiant TEXT NOT NULL UNIQUE, nom TEXT NOT NULL, role TEXT NOT NULL, mdp TEXT NOT NULL, a_changer INTEGER NOT NULL DEFAULT 0, actif INTEGER NOT NULL DEFAULT 1, cree_le TEXT NOT NULL);
    INSERT INTO comptes (id, identifiant, nom, role, mdp, cree_le) VALUES (1,'a','camille test','admin','x','x'), (2,'b','TEST Camille','conseil','x','x'), (3,'c','Anne Laure Dupont','conseil','x','x'), (4,'d','Accueil','conseil','x','x')`);
  assert.deepEqual(creerComptes(db).lister().sort((a, b) => a.id - b.id).map((c) => [c.prenom, c.nom]), [['Camille', 'Camille TEST'], ['Camille', 'Camille TEST'], ['', 'Anne Laure Dupont'], ['', 'Accueil']]);
  creerAssemblees({ db, dossier });
  db.exec(`DELETE FROM ag_reglages WHERE cle = 'mise_en_forme'; INSERT INTO ag_membres (nom, prenom, cree_le, modifie_le) VALUES ('Lefèvre','élodie','x','x'), ('Exemple','JoAnn','x','x'), ('Seul',NULL,'x','x')`);
  creerAssemblees({ db, dossier });
  const lire = () => db.prepare('SELECT nom, prenom FROM ag_membres ORDER BY id').all().map((m) => [m.nom, m.prenom]);
  assert.deepEqual(lire(), [['LEFÈVRE', 'Élodie'], ['EXEMPLE', 'JoAnn'], ['SEUL', null]]);
  db.exec('UPDATE ag_membres SET nom = \'Lefèvre\' WHERE id = 1'); creerAssemblees({ db, dossier });
  assert.equal(lire()[0][0], 'Lefèvre', 'une retouche ultérieure n\'est pas reprise au démarrage suivant');
  db.close(); fs.rmSync(dossier, { recursive: true });
});
