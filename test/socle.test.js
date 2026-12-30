'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { creerJournal } = require('../server/lib/journal');
const { creerCoffre } = require('../server/lib/coffre');
const { lireZip, ecrireZip } = require('../server/lib/zip');
const { lireImage, typeImage } = require('../server/lib/image');
const smtp = require('../server/lib/smtp');
const { png } = require('./helpers/app');
const { serveurSmtp } = require('./helpers/smtp');

test('journal : modification interdite et rupture détectée', () => {
  const db = new DatabaseSync(':memory:'), j = creerJournal(db);
  j.inscrire('a', 1, 'x', { n: 1 }); j.inscrire('b', 1, 'y'); j.inscrire(null, null, 'z');
  assert.deepEqual([j.verifier().ok, j.verifier().lignes], [true, 3]);
  assert.throws(() => db.exec('UPDATE ag_journal SET action = \'faux\''), /interdite/);
  assert.throws(() => db.exec('DELETE FROM ag_journal'), /interdite/);
  db.exec('DROP TRIGGER ag_journal_fige_u; UPDATE ag_journal SET details = \'{"n":2}\' WHERE id = 1');
  assert.deepEqual([j.verifier().ok, j.verifier().rupture], [false, 1]);
});
test('coffre : secret illisible sans la clé, altération refusée', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'coffre-')), c = creerCoffre(d), s = c.fermer('secret été');
  assert.doesNotMatch(s, /secret/); assert.equal(c.ouvrir(s), 'secret été'); assert.equal(creerCoffre(d).ouvrir(s), 'secret été');
  assert.throws(() => { const v = c.ouvrir(`${s.slice(0, -4)}AAAA`); if (v === null) throw new Error('refusé'); });
  fs.rmSync(d, { recursive: true });
});
test('zip : aller et retour, accents, fichier endommagé', () => {
  const z = ecrireZip([{ nom: 'dossier/été.txt', contenu: 'Bonjour à tous' }, { nom: 'b.bin', contenu: Buffer.alloc(5000, 7) }]), l = lireZip(z);
  assert.equal(l.get('dossier/été.txt')().toString('utf8'), 'Bonjour à tous'); assert.equal(l.get('b.bin')().length, 5000);
  assert.throws(() => lireZip(Buffer.from('pas un zip du tout, vraiment pas')));
});
test('image : PNG avec transparence lu, contenu étranger refusé', () => {
  const i = lireImage(png(8, 6)); assert.deepEqual([i.largeur, i.hauteur, !!i.masque], [8, 6, true]);
  assert.equal(typeImage(Buffer.from('<svg></svg> et du remplissage')), null);
  assert.throws(() => lireImage(png().subarray(0, 50)));
});
test('courriel : un message par personne, accents et pièce jointe, refus signalé', async () => {
  const s = await serveurSmtp((a) => a.startsWith('refuse')), srv = { hote: '127.0.0.1', port: s.port, mode: 'aucun' };
  const m = { de: 'asso@exemple.fr', deNom: 'Les Amis du Port', objet: 'Compte rendu signé – été', corps: 'Bonjour à tous,\n.ligne commençant par un point', pieces: [{ nom: 'cr.pdf', mime: 'application/pdf', contenu: Buffer.from('%PDF-1.7 essai') }] };
  await smtp.envoyer(srv, { ...m, a: 'un@exemple.fr', aNom: 'Un' });
  await assert.rejects(smtp.envoyer(srv, { ...m, a: 'refuse@exemple.fr' }), /550|inconnu|refus/i);
  assert.equal(s.recus.length, 1);
  const t = s.recus[0].message;
  assert.match(t, /Subject: =\?UTF-8\?/i); assert.match(t, /filename="?cr\.pdf/); assert.ok(t.replace(/\r\n/g, '').includes(Buffer.from('%PDF-1.7 essai').toString('base64')));
  assert.doesNotMatch(t, /refuse@exemple\.fr/);
  await assert.rejects(smtp.envoyer(srv, { ...m, a: 'x@exemple.fr>\r\nRCPT TO:<y@exemple.fr' }));
  await s.fermer();
});
