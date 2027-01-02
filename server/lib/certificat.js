// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Certificats de la connexion chiffrée, créés sur cet ordinateur (X.509 v3, RFC 5280, écrits en DER sans dépendance).
//   racine (approuvée une fois par la tablette) → intermédiaire → serveur.
// La clé de la racine est détruite aussitôt. Celle qui reste, l'intermédiaire, ne peut signer que pour des adresses de réseau privé :
// même volée, elle ne permet pas d'imiter un site internet auprès de la tablette.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const JOUR = 86400e3;
// ------------------------------------------------------------------ DER
function der(type, ...parties) {
  const c = Buffer.concat(parties.map((x) => (Buffer.isBuffer(x) ? x : Buffer.from(x)))), n = c.length;
  return Buffer.concat([Buffer.from(n < 128 ? [type, n] : n < 256 ? [type, 0x81, n] : [type, 0x82, n >> 8, n & 255]), c]);
}
const suite = (...p) => der(0x30, ...p), octets = (b) => der(0x04, b), VRAI = Buffer.from([1, 1, 255]);
const entier = (b) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; const c = b.subarray(i); return der(0x02, c[0] & 0x80 ? Buffer.concat([Buffer.from([0]), c]) : c); };
function oid(s) {
  const [a, b, ...r] = s.split('.').map(Number), l = [a * 40 + b];
  for (let v of r) { const g = [v & 127]; while ((v = Math.floor(v / 128))) g.unshift((v & 127) | 128); l.push(...g); }
  return der(0x06, l);
}
const date = (t) => { const s = new Date(t).toISOString().replace(/[-:T]/g, ''), a = +s.slice(0, 4); return a < 2050 ? der(0x17, `${s.slice(2, 14)}Z`) : der(0x18, `${s.slice(0, 14)}Z`); };
const nom = (cn) => suite(der(0x31, suite(oid('2.5.4.3'), der(0x0c, cn))));
const extension = (id, critique, valeur) => suite(oid(id), ...(critique ? [VRAI] : []), octets(valeur));
const ECDSA_SHA256 = suite(oid('1.2.840.10045.4.3.2')), SERVEUR_WEB = extension('2.5.29.37', false, suite(oid('1.3.6.1.5.5.7.3.1')));

// Réseaux privés (RFC 1918), partagés (RFC 6598), de liaison locale (RFC 3927) et boucle locale.
const PRIVES = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['169.254.0.0', 16], ['127.0.0.0', 8]];
const quatre = (ip) => Buffer.from(ip.split('.').map(Number)), masque = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE((0xffffffff << (32 - n)) >>> 0); return b; };
const privee = (ip) => PRIVES.some(([r, n]) => ((quatre(ip).readUInt32BE() & masque(n).readUInt32BE()) >>> 0) === quatre(r).readUInt32BE());

const paire = () => crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const spki = (k) => k.export({ type: 'spki', format: 'der' });
// Identifiant de clé : SHA-1 des octets de la clé publique (RFC 5280, § 4.2.1.2) ; les 65 derniers octets d'une clé P-256.
const idCle = (k) => crypto.createHash('sha1').update(spki(k).subarray(-65)).digest();
const pem = (d) => `-----BEGIN CERTIFICATE-----\n${d.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;

function emettre({ sujet, cle, emetteur, cleEmetteur, signataire, jours, extensions }) {
  const serie = crypto.randomBytes(16); serie[0] = (serie[0] & 0x7f) | 0x40;
  const t = Date.now(), tbs = suite(der(0xa0, entier(Buffer.from([2]))), entier(serie), ECDSA_SHA256, nom(emetteur), suite(date(t - JOUR), date(t + jours * JOUR)), nom(sujet), spki(cle),
    der(0xa3, suite(...extensions, extension('2.5.29.14', false, octets(idCle(cle))), extension('2.5.29.35', false, suite(der(0x80, idCle(cleEmetteur)))))));
  return pem(suite(tbs, ECDSA_SHA256, der(0x03, [0], crypto.sign('sha256', tbs, signataire))));
}
const autorite = (profondeur) => [extension('2.5.29.19', true, suite(VRAI, entier(Buffer.from([profondeur])))), extension('2.5.29.15', true, der(0x03, [1, 0x06]))];

function creerAutorite() {
  const r = paire(), i = paire(), marque = crypto.createHash('sha256').update(spki(r.publicKey)).digest('hex').slice(0, 4).toUpperCase(), cn = `LeSacAG ${marque}`, cnI = `${cn} - reseau prive`;
  const permis = [der(0x82, 'localhost'), ...PRIVES.map(([ip, n]) => der(0x87, quatre(ip), masque(n)))].map((x) => suite(x));
  return {
    racine: emettre({ sujet: cn, cle: r.publicKey, emetteur: cn, cleEmetteur: r.publicKey, signataire: r.privateKey, jours: 3650, extensions: autorite(1) }),
    intermediaire: emettre({ sujet: cnI, cle: i.publicKey, emetteur: cn, cleEmetteur: r.publicKey, signataire: r.privateKey, jours: 3649, extensions: [...autorite(0), SERVEUR_WEB, extension('2.5.29.30', true, suite(der(0xa0, ...permis)))] }),
    cle: i.privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
}
// Apple : 825 jours au plus, nom alternatif et usage « serveur » obligatoires (support.apple.com/103769).
function creerServeur(a, adresses) {
  const s = paire(), inter = new crypto.X509Certificate(a.intermediaire);
  const cert = emettre({ sujet: 'LeSacAG', cle: s.publicKey, emetteur: inter.subject.replace(/^CN=/, ''), cleEmetteur: inter.publicKey, signataire: crypto.createPrivateKey(a.cle), jours: 397,
    extensions: [extension('2.5.29.19', true, suite()), extension('2.5.29.15', true, der(0x03, [7, 0x80])), SERVEUR_WEB, extension('2.5.29.17', false, suite(der(0x82, 'localhost'), ...adresses.map((ip) => der(0x87, quatre(ip)))))] });
  return { cert, cle: s.privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

// ------------------------------------------------------------------ fichiers
function creerCertificats(dossier) {
  const d = path.join(dossier, 'certificat'), f = (n) => path.join(d, n), lire = (n) => fs.readFileSync(f(n), 'utf8');
  const ecrire = (n, t) => { fs.writeFileSync(`${f(n)}.tmp`, t, { mode: 0o600 }); fs.renameSync(`${f(n)}.tmp`, f(n)); };
  const valable = (c, jours) => Date.parse(c.validTo) - Date.now() > jours * JOUR && Date.parse(c.validFrom) <= Date.now();
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  let a, s = null;
  try {
    a = { racine: lire('racine.crt'), intermediaire: lire('intermediaire.crt'), cle: lire('intermediaire.key') };
    const r = new crypto.X509Certificate(a.racine), i = new crypto.X509Certificate(a.intermediaire);
    if (!valable(r, 400) || !i.verify(r.publicKey) || !i.checkPrivateKey(crypto.createPrivateKey(a.cle))) throw new Error('à refaire');
  } catch { a = creerAutorite(); ecrire('racine.crt', a.racine); ecrire('intermediaire.crt', a.intermediaire); ecrire('intermediaire.key', a.cle); }
  const racine = new crypto.X509Certificate(a.racine);
  const adressesDe = (c) => [...String(c.subjectAltName || '').matchAll(/IP Address:([\d.]+)/g)].map((m) => m[1]);
  try {
    const c = new crypto.X509Certificate(lire('serveur.crt')), cle = lire('serveur.key');
    if (c.verify(new crypto.X509Certificate(a.intermediaire).publicKey) && c.checkPrivateKey(crypto.createPrivateKey(cle))) s = { cert: lire('serveur.crt'), cle };
  } catch { /* premier démarrage : créé ci-dessous */ }

  return {
    racine: racine.raw, nom: racine.subject.replace(/^CN=/, ''), empreinte: racine.fingerprint256,
    // Certificat du serveur pour ces adresses. Les anciennes restent : revenir sur un réseau connu ne redemande rien.
    pour(ips) {
      const voulues = ['127.0.0.1', ...ips.filter(privee)], c = s && new crypto.X509Certificate(s.cert), avant = c ? adressesDe(c) : [], change = !c || !valable(c, 30) || voulues.some((x) => !avant.includes(x));
      if (change) { s = creerServeur(a, [...new Set([...voulues, ...avant])].slice(0, 30)); ecrire('serveur.key', s.cle); ecrire('serveur.crt', s.cert); }
      return { change, cert: s.cert + a.intermediaire, key: s.cle };
    },
  };
}

module.exports = { creerCertificats, creerAutorite, creerServeur, privee };
