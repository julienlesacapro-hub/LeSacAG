// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Envoi de courriels avec pièces jointes (SMTP : RFC 5321 ; message : RFC 5322, 2045, 2046, 2231), sans dépendance.
// Un message par destinataire : personne ne voit l'adresse des autres. Le certificat du serveur est vérifié.
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');
const { estCourriel } = require('./commun');

const LOCAUX = new Set(['localhost', '127.0.0.1', '::1']);
const uneLigne = (s) => String(s ?? '').replace(/[\r\n\0]+/g, ' ').trim();
const ascii = (s) => /^[\x20-\x7e]*$/.test(s);
const enBase64 = (b) => Buffer.from(b).toString('base64').replace(/.{76}(?=.)/g, '$&\r\n');

// En-tête non ASCII : mots encodés de 75 caractères au plus (RFC 2047 § 2), sans couper un caractère.
function motEncode(s) {
  if (ascii(s)) return s;
  const mots = [];
  let lot = '';
  for (const c of s) {
    if (Buffer.byteLength(lot + c, 'utf8') > 42) { mots.push(lot); lot = ''; }
    lot += c;
  }
  mots.push(lot);
  return mots.map((m) => `=?UTF-8?B?${Buffer.from(m, 'utf8').toString('base64')}?=`).join('\r\n ');
}
const adresse = (nom, mail) => (nom ? `${ascii(nom) ? `"${nom.replace(/["\\]/g, '')}"` : motEncode(nom)} <${mail}>` : `<${mail}>`);

function composer({ de, deNom, a, aNom, repondreA, objet, corps, pieces = [], date = new Date() }) {
  for (const x of [de, a, repondreA].filter(Boolean)) if (!estCourriel(x)) throw new Error(`Adresse invalide : ${uneLigne(x)}`);
  const limite = `=_lesacag_${crypto.randomBytes(18).toString('hex')}`;
  const id = `<${crypto.randomBytes(16).toString('hex')}@${de.split('@')[1]}>`;
  const lignes = [
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`, `From: ${adresse(uneLigne(deNom), de)}`, `To: ${adresse(uneLigne(aNom), a)}`,
    ...(repondreA ? [`Reply-To: <${repondreA}>`] : []), `Subject: ${motEncode(uneLigne(objet).slice(0, 200))}`, `Message-ID: ${id}`,
    'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${limite}"`, '',
    `--${limite}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', enBase64(String(corps ?? '').replace(/\r?\n/g, '\r\n')),
  ];
  for (const p of pieces) {
    const nom = uneLigne(p.nom).replace(/["\\]/g, ''), simple = nom.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
    lignes.push(`--${limite}`, `Content-Type: ${p.mime || 'application/octet-stream'}; name="${simple}"`, 'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${simple}"${simple === nom ? '' : `;\r\n filename*=UTF-8''${encodeURIComponent(nom)}`}`, '', enBase64(p.contenu));
  }
  lignes.push(`--${limite}--`, '');
  return { id, donnees: lignes.join('\r\n') };
}

function envoyer(serveur, courriel) {
  const { hote, port, mode = 'starttls', identifiant, motDePasse, delai = 60000, tlsOptions = {} } = serveur;
  if (!hote || !port) return Promise.reject(new Error('Serveur d\'envoi non configuré'));
  if (!['tls', 'starttls', 'aucun'].includes(mode)) return Promise.reject(new Error('Mode de chiffrement inconnu'));
  if (mode === 'aucun' && !LOCAUX.has(hote)) return Promise.reject(new Error('Envoi sans chiffrement refusé vers un serveur distant'));
  let message;
  try { message = composer(courriel); } catch (e) { return Promise.reject(e); }
  return new Promise((ok, ko) => {
    let prise = null, tampon = '', attente = null, fini = false;
    const minuterie = setTimeout(() => terminer(new Error('Le serveur d\'envoi ne répond pas')), delai);
    const terminer = (err, val) => {
      if (fini) return;
      fini = true; clearTimeout(minuterie);
      prise?.destroy();
      if (err) ko(err); else ok(val);
    };
    const lire = () => {
      if (!attente) return;
      const m = tampon.match(/^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\n/);
      if (!m) return;
      tampon = tampon.slice(m[0].length);
      const suite = attente; attente = null;
      suite({ code: +m[1], texte: m[0].trim() });
    };
    const brancher = (s) => {
      prise = s;
      s.on('data', (d) => { tampon += d.toString('utf8'); lire(); });
      s.on('error', (e) => terminer(new Error(`Connexion au serveur d'envoi : ${e.message}`)));
      s.on('close', () => terminer(new Error('Connexion fermée par le serveur d\'envoi')));
    };
    const reponse = () => new Promise((r) => { attente = r; lire(); });
    const dire = async (ligne, attendus, etape) => {
      if (ligne !== null) prise.write(`${ligne}\r\n`);
      const r = await reponse();
      if (!attendus.includes(r.code)) throw new Error(`${etape} refusé(e) par le serveur : ${r.texte.slice(0, 200)}`);
      return r.texte;
    };
    const dialogue = async () => {
      await dire(null, [220], 'Connexion');
      let capacites = await dire('EHLO lesacag.localhost', [250], 'Présentation');
      if (mode === 'starttls') {
        if (!/STARTTLS/i.test(capacites)) throw new Error('Le serveur ne propose pas le chiffrement : envoi refusé');
        await dire('STARTTLS', [220], 'Chiffrement');
        const claire = prise;
        for (const ev of ['data', 'error', 'close']) claire.removeAllListeners(ev);
        tampon = '';
        await new Promise((r, e) => { const s = tls.connect({ socket: claire, servername: hote, ...tlsOptions }, r); s.once('error', e); brancher(s); });
        capacites = await dire('EHLO lesacag.localhost', [250], 'Présentation');
      }
      if (identifiant) {
        const b64 = (x) => Buffer.from(x, 'utf8').toString('base64');
        if (/AUTH[^\n]*PLAIN/i.test(capacites)) await dire(`AUTH PLAIN ${b64(`\0${identifiant}\0${motDePasse || ''}`)}`, [235], 'Authentification');
        else {
          await dire('AUTH LOGIN', [334], 'Authentification');
          await dire(b64(identifiant), [334], 'Authentification');
          await dire(b64(motDePasse || ''), [235], 'Authentification');
        }
      }
      await dire(`MAIL FROM:<${courriel.de}>`, [250], 'Expéditeur');
      await dire(`RCPT TO:<${courriel.a}>`, [250, 251], 'Destinataire');
      await dire('DATA', [354], 'Envoi');
      await dire(`${message.donnees.replace(/^\./gm, '..')}.`, [250], 'Message');
      prise.write('QUIT\r\n');
      return { id: message.id };
    };
    const partir = () => dialogue().then((v) => terminer(null, v), terminer);
    brancher(mode === 'tls' ? tls.connect({ host: hote, port, servername: hote, ...tlsOptions }, partir) : net.connect({ host: hote, port }, partir));
  });
}

module.exports = { envoyer, composer };
