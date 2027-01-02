'use strict';
// Connexion chiffrée et transferts. « local » simule l'ordinateur lui-même (vrai) ou un appareil du réseau (faux).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const tls = require('node:tls');
const { Readable } = require('node:stream');
const { demarrer } = require('./helpers/app');
const { creerCertificats, privee } = require('../server/lib/certificat');
const { chiffreur, dechiffrer, TRANCHE } = require('../server/transferts');

const pem = (der) => new crypto.X509Certificate(der).toString();
// Client qui vérifie réellement le certificat, comme une tablette qui a approuvé la racine.
function appareil(app, { clair = false } = {}) {
  // Connexion maintenue d'une requête à l'autre, comme dans un navigateur.
  let cookie = ''; const port = app.serveur.address().port, ca = pem(app.certificats.racine), agent = new (clair ? http : https).Agent({ keepAlive: true, maxSockets: 1 });
  const c = (methode, chemin, corps, brut = false) => new Promise((ok, ko) => {
    const d = corps === undefined ? null : brut ? corps : Buffer.from(JSON.stringify(corps));
    const r = (clair ? http : https).request({ host: '127.0.0.1', port, path: chemin, method: methode, ca, agent, headers: { 'X-Requested-With': 'lesacag', cookie, ...(d ? { 'Content-Length': d.length } : {}) } }, (s) => {
      const l = []; if (s.headers['set-cookie']) { c.cookieRecu = s.headers['set-cookie'][0]; cookie = c.cookieRecu.split(';')[0]; }
      s.on('data', (x) => l.push(x)); s.on('error', ko); s.on('end', () => { const b = Buffer.concat(l); ok({ statut: s.statusCode, entetes: s.headers, corps: b, json: /json/.test(s.headers['content-type'] || '') ? JSON.parse(b) : null }); });
    });
    r.on('error', ko); r.end(d);
  });
  c.entrer = async (identifiant = 'camille', mot_de_passe = 'un mot de passe long') => { const r = await c('POST', '/api/connexion', { identifiant, mot_de_passe }); assert.equal(r.statut, 200); return c; };
  return c;
}
async function reseau(options = {}) {
  let local = true; const x = await demarrer({ estLocal: () => local, adresses: () => ['192.168.1.20'], ...options });
  local = false; return { ...x, auPoste: async (f) => { local = true; try { return await f(); } finally { local = false; } } };
}
const ID = { a: 'appareil-aaaaaaaa', b: 'appareil-bbbbbbbb', c: 'appareil-cccccccc' };
const envoyer = (c, id, nom, contenu, pour = 'moi') => c('POST', `/api/transferts?${new URLSearchParams({ nom, appareil: id, de: `Nom ${id.slice(-1)}`, pour })}`, contenu, true);

test('certificat : vérifié par un client qui approuve la racine, refusé sinon ; adresses privées seulement', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cert-')), c = creerCertificats(d), s = c.pour(['192.168.1.20', '8.8.8.8']);
  const feuille = new crypto.X509Certificate(s.cert);
  assert.equal(feuille.checkIP('192.168.1.20'), '192.168.1.20'); assert.equal(feuille.checkIP('8.8.8.8'), undefined);
  assert.equal(c.pour(['192.168.1.20']).change, false); assert.equal(c.pour(['172.20.10.2']).change, true);
  assert.equal(new crypto.X509Certificate(c.pour([]).cert).checkIP('192.168.1.20'), '192.168.1.20', 'un réseau déjà connu reste valable');
  assert.equal(creerCertificats(d).empreinte, c.empreinte, 'la racine approuvée ne change pas au redémarrage');
  assert.deepEqual(fs.readdirSync(path.join(d, 'certificat')).filter((f) => f.endsWith('.key')).sort(), ['intermediaire.key', 'serveur.key'], 'la clé de la racine n\'est jamais écrite');
  fs.writeFileSync(path.join(d, 'certificat', 'racine.crt'), 'abîmé'); assert.notEqual(creerCertificats(d).empreinte, c.empreinte);
  assert.deepEqual(['10.1.2.3', '172.31.0.1', '172.32.0.1', '192.168.0.9', '192.169.0.1', '100.64.0.1'].map(privee), [true, true, false, true, false, true]);
  fs.rmSync(d, { recursive: true });
});

test('réseau : rien de l\'application sans chiffrement, tout en https sur le même port', async () => {
  const x = await reseau();
  try {
    const clair = appareil(x.app, { clair: true }), sur = appareil(x.app), port = x.app.serveur.address().port;
    const r = await clair('GET', '/'); assert.deepEqual([r.statut, r.entetes.location], [307, '/appareil.html']);
    assert.equal((await clair('GET', '/ecran.html')).entetes.location, '/appareil.html?vers=ecran');
    for (const p of ['/appareil.html', '/js/appareil.js', '/css/app.css', '/logo.png']) assert.equal((await clair('GET', p)).statut, 200, p);
    for (const p of ['/api/etat', '/api/moi', '/api/assemblees']) assert.equal((await clair('GET', p)).statut, 403, p);
    assert.equal((await clair('POST', '/api/connexion', { identifiant: 'camille', mot_de_passe: 'un mot de passe long' })).statut, 403);
    const cert = await clair('GET', '/api/certificat'); assert.equal(cert.entetes['content-type'], 'application/x-x509-ca-cert'); assert.equal(new crypto.X509Certificate(cert.corps).fingerprint256, x.app.certificats.empreinte);

    assert.equal((await sur('GET', '/api/moi')).statut, 401); await sur.entrer();
    assert.match(sur.cookieRecu, /^__Host-ag=.*; HttpOnly; SameSite=Strict; Secure$/);
    assert.equal((await sur('GET', '/api/moi')).json.compte.identifiant, 'camille');
    const temoin = await sur('GET', '/joignable'); assert.deepEqual([temoin.statut, temoin.entetes['cross-origin-resource-policy']], [204, 'cross-origin']);
    const ouvertes = () => new Promise((r) => { x.app.serveur.getConnections((e, n) => r(n)); }), avant = await ouvertes();
    for (let i = 0; i < 5; i++) await assert.rejects(new Promise((ok, ko) => { https.get({ host: '127.0.0.1', port, path: '/', agent: false }, ok).on('error', ko); }), /certificate|self.signed/i);
    await new Promise((r) => { setTimeout(r, 100); }); assert.ok(await ouvertes() <= avant, 'un appareil qui refuse le certificat ne laisse pas de connexion ouverte');
    await assert.rejects(new Promise((ok, ko) => { const s = tls.connect({ host: '127.0.0.1', port, ca: pem(x.app.certificats.racine), maxVersion: 'TLSv1.1' }, ok); s.on('error', ko); }));
  } finally { await x.fin(); }
});

test('mode de secours : décidé à l\'ordinateur, sans transferts, réversible', async () => {
  const x = await reseau();
  try {
    const sur = await appareil(x.app).entrer(), clair = appareil(x.app, { clair: true });
    assert.equal((await sur('POST', '/api/secours', { actif: true })).statut, 403);
    await x.auPoste(() => x.admin.ok('POST', '/api/secours', { actif: true }));
    await clair.entrer(); assert.equal((await clair('GET', '/api/assemblees')).statut, 200);
    assert.equal((await envoyer(clair, ID.a, 'x.txt', Buffer.from('x'))).statut, 403);
    assert.equal((await clair('GET', `/api/transferts?appareil=${ID.a}`)).statut, 403);
    const a = await x.auPoste(() => x.admin.ok('GET', '/api/adresses')); assert.equal(a.secours, true); assert.equal(a.reglable, true);
    await x.auPoste(() => x.admin.ok('POST', '/api/secours', { actif: false }));
    assert.equal((await clair('GET', '/api/assemblees')).statut, 403);
  } finally { await x.fin(); }
});

test('transfert : contenu identique, illisible sur le disque, avis de réception, effacement', async () => {
  const x = await reseau({ transferts: { limite: 6 * 1024 * 1024 } });
  try {
    const a = await appareil(x.app).entrer(), b = await appareil(x.app).entrer(), dossier = path.join(x.dossier, 'transferts'), lire = async (c, id) => (await c('GET', `/api/transferts?appareil=${id}`)).json;
    const secret = Buffer.from('Budget prévisionnel confidentiel. '.repeat(100000)), avis = [];
    const ferme = await new Promise((ok, ko) => { const r = https.get({ host: '127.0.0.1', port: x.app.serveur.address().port, ca: pem(x.app.certificats.racine), agent: false, path: `/api/appareils/${ID.b}/flux?nom=iPad`, headers: { cookie: b.cookieRecu.split(';')[0] } }, (s) => { s.on('data', (d) => avis.push(d.toString())); s.on('error', () => {}); ok(() => r.destroy()); }); r.on('error', ko); });
    const vu = await lire(a, ID.a); assert.deepEqual(vu.appareils.map((y) => [y.nom, y.relie]), [['iPad', true]]);

    const e = await envoyer(a, ID.a, 'Budget été.docx', secret, vu.appareils[0].cle); assert.equal(e.statut, 200); assert.equal(e.json.taille, secret.length);
    const [f] = fs.readdirSync(dossier); assert.equal(fs.readFileSync(path.join(dossier, f)).includes('Budget'), false); assert.equal(fs.readdirSync(x.dossier).includes('Budget été.docx'), false);
    const [t] = (await lire(b, ID.b)).transferts; assert.deepEqual([t.nom, t.pour_ici, t.recu_ici, t.de], ['Budget été.docx', true, false, 'Nom a']);
    const g = await b('GET', `/api/transferts/${t.id}/fichier?appareil=${ID.b}`);
    assert.ok(g.corps.equals(secret)); assert.match(g.entetes['content-disposition'], /^attachment; .*Budget%20%C3%A9t%C3%A9\.docx$/); assert.equal(g.entetes['content-security-policy'], 'sandbox');
    await new Promise((r) => { setTimeout(r, 50); });
    assert.deepEqual((await lire(a, ID.a)).transferts[0].recus.map((r) => r.nom), ['iPad']); assert.ok(avis.join('').includes('"transferts":true'));

    for (const n of [0, 1, TRANCHE, TRANCHE + 1, 2 * TRANCHE]) { const d = crypto.randomBytes(n), r = (await envoyer(a, ID.a, `${n}.bin`, d)).json; assert.ok((await b('GET', `/api/transferts/${r.id}/fichier?appareil=${ID.b}`)).corps.equals(d), `${n} octets`); }
    assert.equal((await envoyer(a, ID.a, 'gros.bin', Buffer.alloc(6 * 1024 * 1024 + 1))).statut, 413);
    assert.equal((await b('DELETE', `/api/transferts/${t.id}`)).statut, 200); assert.equal((await a('GET', `/api/transferts/${t.id}/fichier?appareil=${ID.a}`)).statut, 404);
    await new Promise((r) => { setTimeout(r, 50); }); assert.equal(fs.existsSync(path.join(dossier, t.id)), false); ferme();
  } finally { await x.fin(); }
});

test('transfert : un autre compte ne voit que ce qui lui est adressé', async () => {
  const x = await reseau();
  try {
    await x.auPoste(() => x.admin.ok('POST', '/api/comptes', { identifiant: 'dominique', nom: 'Dominique Test', role: 'conseil', mot_de_passe: 'provisoire trop long' }));
    const a = await appareil(x.app).entrer(), d = await appareil(x.app).entrer('dominique', 'provisoire trop long');
    assert.equal((await d('GET', `/api/transferts?appareil=${ID.c}`)).statut, 428); assert.equal((await d('POST', '/api/moi/mot-de-passe', { ancien: 'provisoire trop long', nouveau: 'choisi par Dominique' })).statut, 200);
    const prive = (await envoyer(a, ID.a, 'prive.txt', Buffer.from('a'))).json, tous = (await envoyer(a, ID.a, 'tous.txt', Buffer.from('b'), 'tous')).json;
    const l = (await d('GET', `/api/transferts?appareil=${ID.c}`)).json.transferts; assert.deepEqual(l.map((t) => [t.nom, t.pour_ici, t.effacable, t.de_compte]), [['tous.txt', true, false, 'Camille Test']]);
    assert.equal((await d('GET', `/api/transferts/${prive.id}/fichier?appareil=${ID.c}`)).statut, 404);
    assert.equal((await d('DELETE', `/api/transferts/${tous.id}`)).statut, 403); assert.equal((await d('DELETE', `/api/transferts/${prive.id}`)).statut, 404);
    assert.equal((await envoyer(a, ID.a, 'x', Buffer.from('x'), '99.inconnu-inconnu')).statut, 409);
    assert.equal((await appareil(x.app)('GET', `/api/transferts/${tous.id}/fichier?appareil=${ID.c}`)).statut, 401);
  } finally { await x.fin(); }
});

test('transfert : fichier altéré, tronqué ou à l\'ordre changé refusé ; rien ne survit à l\'arrêt', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tranches-')), f = path.join(d, 'x'), cle = crypto.randomBytes(32), clair = crypto.randomBytes(2 * TRANCHE + 10), pas = TRANCHE + 16;
  const sceller = async () => { const l = []; for await (const b of Readable.from([clair], { objectMode: false }).pipe(chiffreur(cle, 1e9))) l.push(b); return Buffer.concat(l); }, ouvrir = async (b, n = clair.length) => { fs.writeFileSync(f, b); const l = []; for await (const y of dechiffrer(f, cle, n)) l.push(y); return Buffer.concat(l); };
  const b = await sceller(); assert.ok((await ouvrir(b)).equals(clair));
  const altere = Buffer.from(b); altere[5] ^= 1; await assert.rejects(ouvrir(altere));
  await assert.rejects(ouvrir(Buffer.concat([b.subarray(pas, 2 * pas), b.subarray(0, pas), b.subarray(2 * pas)])));
  await assert.rejects(ouvrir(b.subarray(0, 2 * pas), 2 * TRANCHE), 'fichier coupé à la limite d\'une tranche'); fs.rmSync(d, { recursive: true });
  const x = await demarrer({ transferts: { duree: 60 } });
  await x.admin.ok('POST', `/api/transferts?nom=a&appareil=${ID.a}`, 'contenu', { brut: true }); const ici = path.join(x.dossier, 'transferts'); assert.equal(fs.readdirSync(ici).length, 1);
  await new Promise((r) => { setTimeout(r, 250); }); assert.equal(fs.readdirSync(ici).length, 0, 'effacé à l\'échéance');
  await x.admin.ok('POST', `/api/transferts?nom=b&appareil=${ID.a}`, 'contenu', { brut: true }); await x.app.fermer(); assert.equal(fs.existsSync(ici), false); fs.rmSync(x.dossier, { recursive: true, force: true });
});
