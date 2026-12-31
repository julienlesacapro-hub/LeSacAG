'use strict';
// Démarre l'application sur un dossier temporaire et fournit un client HTTP minimal. Toutes les données sont fictives.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { creerApp } = require('../../server/app');
const { ecrireZip } = require('../../server/lib/zip');

async function demarrer(options = {}) {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'lesacag-test-'));
  const app = creerApp({ dossier, cout: 2 ** 12, codeInstallation: 'CODE-TEST', ...options });
  await new Promise((r) => { app.serveur.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${app.serveur.address().port}`;
  function client() {
    let cookie = '';
    const c = async (methode, chemin, corps, { brut = false, entetes = {} } = {}) => {
      const r = await fetch(base + chemin, { method: methode, headers: { 'X-Requested-With': 'lesacag', cookie, ...(corps !== undefined && !brut ? { 'Content-Type': 'application/json' } : {}), ...entetes }, body: corps === undefined ? undefined : brut ? corps : JSON.stringify(corps) });
      const s = r.headers.get('set-cookie'); if (s) cookie = s.split(';')[0];
      const b = Buffer.from(await r.arrayBuffer()); let json = null;
      if (/json/.test(r.headers.get('content-type') || '')) json = JSON.parse(b.toString('utf8'));
      return { statut: r.status, json, corps: b, entetes: r.headers };
    };
    c.ok = async (...a) => { const r = await c(...a); if (r.statut !== 200) throw new Error(`${a[0]} ${a[1]} → ${r.statut} ${r.json?.erreur || r.corps.toString().slice(0, 200)}`); return r.json ?? r.corps; };
    return c;
  }
  const admin = client();
  await admin.ok('POST', '/api/installation', { code: 'code-test', nom: 'Camille Test', identifiant: 'camille', mot_de_passe: 'un mot de passe long' });
  return { app, base, dossier, client, admin, async fin() { await app.fermer(); fs.rmSync(dossier, { recursive: true, force: true }); } };
}

// Petite image PNG unie, 8 bits, avec transparence.
function png(l = 8, h = 6, rvba = [10, 80, 120, 255]) {
  const crc = (b) => { let c, n = ~0; for (const x of b) { c = (n ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; n = (n >>> 8) ^ c; } return ~n >>> 0; };
  const bloc = (t, d) => { const c = Buffer.concat([Buffer.from(t, 'latin1'), d]), o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length, 0); c.copy(o, 4); o.writeUInt32BE(crc(c), 8 + d.length); return o; };
  const i = Buffer.alloc(13); i.writeUInt32BE(l, 0); i.writeUInt32BE(h, 4); i[8] = 8; i[9] = 6;
  const px = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), ...Array.from({ length: l }, () => Buffer.from(rvba))])));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloc('IHDR', i), bloc('IDAT', zlib.deflateSync(px)), bloc('IEND', Buffer.alloc(0))]);
}
// Document Word minimal : chaque ligne devient un paragraphe ; « # » en tête en fait un élément de liste.
function docx(lignes) {
  const e = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const p = lignes.map((l) => `<w:p>${l.startsWith('#') ? '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>' : ''}<w:r><w:t xml:space="preserve">${e(l.replace(/^#/, ''))}</w:t></w:r></w:p>`).join('');
  return ecrireZip([{ nom: '[Content_Types].xml', contenu: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { nom: '_rels/.rels', contenu: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { nom: 'word/document.xml', contenu: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p}</w:body></w:document>` }]);
}
const CONVOCATION = ['Les Amis du Port', 'Association de sauvegarde du patrimoine maritime', '12 quai des Exemples', '29000 Exempleville', 'Exempleville, le 2 mars 2031', 'À l\'attention des membres', 'CONVOCATION À L\'ASSEMBLÉE GÉNÉRALE EXTRAORDINAIRE',
  'Madame, Monsieur,', 'Date : samedi 22 mars 2031 à 14h30', 'Lieu : Salle des Voiles, 3 rue Fictive, Exempleville', 'Accès dématérialisé : aucun', 'ORDRE DU JOUR',
  '#Élection du président de séance', '#Élection du secrétaire de séance', '#Vote du logo', '#Vote des nouveaux statuts', '#Finances (changement de banque, budget prévisionnel)', '#INFORMATIONS PRATIQUES ET POUVOIR',
  'Chaque membre peut détenir dans la limite de deux pouvoirs.', 'Comptant sur votre présence,', 'Le Président des Amis du Port', 'Alix EXEMPLE'];

module.exports = { demarrer, png, docx, CONVOCATION };
