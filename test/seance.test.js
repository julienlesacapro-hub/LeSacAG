'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { demarrer, png, docx, CONVOCATION } = require('./helpers/app');
const { serveurSmtp } = require('./helpers/smtp');

const SIGNATURE = `data:image/png;base64,${png(60, 20, [0, 0, 80, 255]).toString('base64')}`;
const sansOutil = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return false; } catch (e) { return e.code === 'ENOENT'; } })();
function textePdf(b) { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-')), 'x.pdf'); fs.writeFileSync(f, b); const t = execFileSync('pdftotext', ['-layout', f, '-']).toString(); fs.rmSync(path.dirname(f), { recursive: true }); return t; }

async function preparer(o) {
  const x = await demarrer(o), c = x.admin;
  const gens = [['Alix', 'Exemple', 'Président', 'alix@exemple.fr', true], ['Noa', 'Modèle', 'Secrétaire', 'noa@exemple.fr', true], ['Lou', 'Fictif', '', 'lou@exemple.fr', true], ['Sam', 'Imaginaire', '', '', true], ['Jo', 'Retard', '', 'jo@exemple.fr', false]];
  await c.ok('POST', '/api/membres/import', { lignes: gens.map(([prenom, nom, fonction, courriel, a_jour]) => ({ prenom, nom, fonction, courriel, a_jour })) });
  const analyse = await c.ok('POST', '/api/assemblees/analyser?nom=convocation.docx', docx(CONVOCATION), { brut: true });
  const ag = await c.ok('POST', '/api/assemblees', { analyse });
  return { ...x, c, ag, A: `/api/assemblees/${ag.id}`, id: (n) => ag.participants.find((p) => p.nom.includes(n)).membre_id };
}
const resolutions = (ag) => ag.points.flatMap((p) => p.blocs.filter((b) => b.type === 'resolution'));

test('parcours complet : convocation, séance, votes, en-tête, signatures, PDF, envoi', async (t) => {
  const s = await serveurSmtp((a) => a.startsWith('lou')), x = await preparer(), { c, A, id } = x;
  t.after(async () => { await x.fin(); await s.fermer(); });
  let ag = x.ag;
  assert.equal(ag.points.length, 5); assert.equal(ag.entete.nom, 'Les Amis du Port'); assert.equal(ag.regles.pouvoirs_max, 2); assert.equal(ag.regles.verifiees, false);
  assert.equal(ag.effectifs.inscrits, 4, 'le membre non à jour ne vote pas');
  assert.equal((await c('POST', `${A}/seance`, { action: 'lever' })).statut, 409);

  // Annexe : logo ; vote qui le porte dans l'en-tête.
  ag = await c.ok('POST', `${A}/annexes?nom=logo.png&point=${ag.points[2].id}`, png(40, 30), { brut: true });
  const [rp, rs, rl, rst, rf] = resolutions(ag);
  await c.ok('PATCH', `${A}/blocs/${rp.id}`, { rev: rp.rev, contenu: { effets: [{ type: 'bureau', role: 'president', membre_id: id('EXEMPLE') }] } });
  await c.ok('PATCH', `${A}/blocs/${rs.id}`, { rev: rs.rev, contenu: { effets: [{ type: 'bureau', role: 'secretaire', membre_id: id('MODÈLE') }] } });
  await c.ok('PATCH', `${A}/blocs/${rl.id}`, { rev: rl.rev, contenu: { effets: [{ type: 'logo', annexe_id: ag.annexes[0].id }] } });
  await c.ok('PATCH', `${A}/blocs/${rst.id}`, { rev: rst.rev, contenu: { effets: [{ type: 'siege', adresse: '99 rue Nouvelle\n29999 Ailleurs', ville: 'Ailleurs' }] } });
  assert.equal((await c('PATCH', `${A}/blocs/${rst.id}`, { rev: rst.rev, contenu: { texte: 'écrase' } })).statut, 409, 'deux appareils sur le même paragraphe');

  // Pointage et pouvoirs.
  for (const n of ['EXEMPLE', 'MODÈLE']) await c.ok('PATCH', `${A}/participants/${id(n)}`, { presence: 'present' });
  await c.ok('PATCH', `${A}/participants/${id('FICTIF')}`, { mandataire_id: id('EXEMPLE') });
  assert.equal((await c('PATCH', `${A}/participants/${id('FICTIF')}`, { mandataire_id: id('FICTIF') })).statut, 400);
  assert.equal((await c('POST', `${A}/blocs/${rp.id}/vote`, { action: 'enregistrer', pour: 1 })).statut, 409, 'pas de vote avant l\'ouverture');

  ag = await c.ok('POST', `${A}/seance`, { action: 'ouvrir' });
  assert.deepEqual([ag.statut, ag.seance.constat.voix, ag.seance.constat.quorum], ['en_seance', 3, true]);
  assert.ok(Math.abs(Date.now() - Date.parse(ag.seance.debut)) < 5000);
  await c.ok('POST', `${A}/points/${ag.points[0].id}/conduite`, { action: 'demarrer' });
  assert.equal((await c('POST', `${A}/blocs/${rp.id}/vote`, { action: 'enregistrer', pour: 4 })).statut, 400, 'plus de voix que de présents');
  for (const r of [rp, rs, rl]) await c.ok('POST', `${A}/blocs/${r.id}/vote`, { action: 'enregistrer', pour: 3 });
  ag = await c.ok('POST', `${A}/blocs/${rst.id}/vote`, { action: 'enregistrer', pour: 1, contre: 2 });
  assert.equal(ag.entete_courant.adresse, '12 quai des Exemples\n29000 Exempleville', 'statuts rejetés : siège inchangé');
  assert.equal(ag.entete_courant.logo_actuel.empreinte, ag.annexes[0].empreinte);
  await c.ok('POST', `${A}/blocs/${rst.id}/vote`, { action: 'annuler' });
  ag = await c.ok('POST', `${A}/blocs/${rst.id}/vote`, { action: 'enregistrer', pour: 3 });
  assert.equal(ag.entete_courant.adresse, '99 rue Nouvelle\n29999 Ailleurs', 'statuts adoptés : nouveau siège');
  assert.equal((await c('PATCH', `${A}/blocs/${rst.id}`, { contenu: { texte: 'autre texte' } })).statut, 409, 'texte voté figé');
  assert.deepEqual([ag.bureau.president_id, ag.bureau.secretaire_id], [id('EXEMPLE'), id('MODÈLE')]);
  // Une arrivée tardive ne réécrit pas le constat d'ouverture.
  ag = await c.ok('PATCH', `${A}/participants/${id('IMAGINAIRE')}`, { presence: 'present' });
  assert.deepEqual([ag.seance.constat.voix, ag.effectifs.voix], [3, 4]);
  await c.ok('POST', `${A}/blocs/${rf.id}/vote`, { action: 'enregistrer', pour: 4 });

  await c.ok('POST', `${A}/seance`, { action: 'suspendre' }); await c.ok('POST', `${A}/seance`, { action: 'reprendre' });
  ag = await c.ok('POST', `${A}/seance`, { action: 'lever' });
  assert.ok(ag.seance.fin >= ag.seance.debut);
  let cr = await c.ok('GET', `${A}/cr`);
  assert.equal((await c('POST', `${A}/signatures`, { role: 'president', image: SIGNATURE, empreinte: cr.empreinte })).statut, 409, 'des résolutions n\'ont pas de résultat');
  for (const r of resolutions(ag).filter((y) => y.contenu.etat === 'a_voter')) await c.ok('POST', `${A}/blocs/${r.id}/vote`, { action: 'ajourner' });

  cr = await c.ok('GET', `${A}/cr`);
  assert.equal((await c('POST', `${A}/signatures`, { role: 'president', image: SIGNATURE, empreinte: 'x' })).statut, 409);
  await c.ok('POST', `${A}/signatures`, { role: 'president', image: SIGNATURE, empreinte: cr.empreinte });
  ag = await c.ok('POST', `${A}/signatures`, { role: 'secretaire', image: SIGNATURE, empreinte: cr.empreinte });
  assert.ok(ag.signatures.president.valide && ag.signatures.secretaire.valide);
  // Une correction après signature invalide les signatures.
  const texte = ag.points[2].blocs.find((b) => b.type === 'texte');
  ag = await c.ok('PATCH', `${A}/blocs/${texte.id}`, { contenu: { texte: 'Le logo est présenté.' } });
  assert.equal(ag.signatures.president.valide, false);
  assert.equal((await c('POST', `${A}/finaliser`, { malgre_mentions: true })).statut, 409);
  cr = await c.ok('GET', `${A}/cr`);
  for (const role of ['president', 'secretaire']) await c.ok('POST', `${A}/signatures`, { role, image: SIGNATURE, empreinte: cr.empreinte });
  assert.equal((await c('POST', `${A}/finaliser`, {})).json.details.code, 'mentions');
  assert.equal((await c('POST', `${A}/envois`, { type: 'cr', membres: [id('EXEMPLE')], objet: 'o', message: 'm' })).statut, 400, 'serveur d\'envoi non réglé');
  await c.ok('PUT', '/api/envoi', { hote: '127.0.0.1', port: s.port, mode: 'aucun', de: 'asso@exemple.fr', de_nom: 'Les Amis du Port', mot_de_passe: 'motsecret' });
  assert.equal((await c('POST', `${A}/envois`, { type: 'cr', membres: [id('EXEMPLE')], objet: 'o', message: 'm' })).statut, 409, 'pas d\'envoi avant la version définitive');
  ag = await c.ok('POST', `${A}/finaliser`, { malgre_mentions: true });
  assert.equal(ag.statut, 'final');
  assert.equal((await c('PATCH', `${A}/blocs/${texte.id}`, { contenu: { texte: 'trop tard' } })).statut, 409);

  const doc = ag.documents.find((d) => d.type === 'cr'), pdf = await c.ok('GET', `/api/documents/${doc.id}`);
  assert.equal(pdf.toString('latin1', 0, 5), '%PDF-');
  if (!sansOutil) {
    const tx = textePdf(pdf);
    assert.match(tx, /99 rue Nouvelle/); assert.match(tx, /adoptée à l'unanimité/); assert.match(tx, /Signé sur écran le/); assert.match(tx, /M?\s*Alix EXEMPLE/);
    assert.doesNotMatch(tx, /@exemple\.fr/, 'aucune adresse de courriel dans le document'); assert.doesNotMatch(tx, /PROJET/);
  }
  assert.doesNotMatch(JSON.stringify(ag), /@exemple\.fr/, 'ni dans la vue de l\'assemblée');
  const as = await c.ok('GET', '/api/association');
  assert.equal(as.adresse, '99 rue Nouvelle\n29999 Ailleurs', 'les prochaines assemblées partent du nouvel en-tête'); assert.equal(as.logo.empreinte, ag.annexes[0].empreinte);

  // Envoi : un message par membre, échec isolé.
  await c.ok('POST', `${A}/envois`, { type: 'cr', membres: ag.participants.map((p) => p.membre_id), objet: 'Compte rendu', message: 'Bonjour', annexes: [ag.annexes[0].id] });
  await x.app.ag.attendreEnvois();
  ag = await c.ok('GET', A);
  assert.deepEqual(ag.envois.map((e) => e.statut).sort(), ['echec', 'envoye', 'envoye', 'envoye']);
  assert.deepEqual(s.recus.map((r) => r.rcpt).sort(), ['alix@exemple.fr', 'jo@exemple.fr', 'noa@exemple.fr']);
  for (const r of s.recus) assert.equal((r.message.match(/@exemple\.fr/g) || []).filter((_, i) => i >= 0).length >= 1 && ['alix', 'noa', 'jo', 'lou'].filter((n) => r.message.includes(`${n}@exemple.fr`)).length, 1, 'chacun ne voit que sa propre adresse');

  // Réouverture : l'ancienne version reste, les signatures sont à refaire.
  assert.equal((await c('POST', `${A}/rouvrir`, {})).statut, 400);
  ag = await c.ok('POST', `${A}/rouvrir`, { motif: 'faute de frappe' });
  assert.deepEqual([ag.statut, Object.keys(ag.signatures).length, ag.documents.filter((d) => d.type === 'cr').length], ['levee', 0, 1]);
  ag = await c.ok('POST', `${A}/finaliser-papier?malgre_mentions=1`, pdf, { brut: true });
  assert.deepEqual([ag.statut, ag.documents[0].origine, ag.documents[0].version], ['final', 'papier', 2]);
  const j = await c.ok('GET', `${A}/journal`); assert.equal(j.controle.ok, true); assert.ok(j.lignes.some((l) => l.action === 'vote.annuler'));

  // Assemblée suivante : ordre du jour repris, votes non repris, nouvel en-tête.
  const suite = await c.ok('POST', '/api/assemblees', { modele_id: ag.id, type: 'ago', date: '2032-03-20' });
  assert.equal(suite.points.length, 5); assert.equal(suite.entete.adresse, '99 rue Nouvelle\n29999 Ailleurs'); assert.ok(resolutions(suite).every((r) => r.contenu.etat === 'a_voter'));
});

test('écran de projection : montre l\'élément choisi et rien d\'autre', async (t) => {
  const x = await preparer(), { c, A } = x; t.after(() => x.fin());
  let ag = await c.ok('POST', `${A}/annexes?nom=statuts.pdf`, Buffer.from('%PDF-1.4 premier document fictif'), { brut: true });
  ag = await c.ok('POST', `${A}/annexes?nom=interne.txt`, Buffer.from('document interne non projeté'), { brut: true });
  await c.ok('PATCH', `${A}/points/${ag.points[0].id}`, { notes: 'NOTE SECRETE' });
  const pub = x.client(), E = `/api/ecran/${ag.cle_ecran}`;
  await c.ok('PUT', `${A}/projection`, { mode: 'annexe', annexe_id: ag.annexes[0].id, page: 3 });
  let e = await pub.ok('GET', E);
  assert.deepEqual([e.projection.page, e.annexe.numero], [3, 1]);
  assert.equal((await pub('GET', `${E}/fichier/${ag.annexes[0].version_id}`)).statut, 200);
  assert.equal((await pub('GET', `${E}/fichier/${ag.annexes[1].version_id}`)).statut, 403);
  for (const mode of ['accueil', 'point', 'cr', 'vote', 'noir']) { await c.ok('PUT', `${A}/projection`, { mode, point_id: ag.points[0].id, bloc_id: ag.points[0].blocs[1].id }); const s = JSON.stringify(await pub.ok('GET', E)); assert.doesNotMatch(s, /SECRETE|@exemple\.fr/, mode); }
  assert.equal((await pub('GET', '/api/ecran/mauvaisecle')).statut, 404);
  assert.equal((await pub('GET', A)).statut, 401);
  assert.equal((await pub('GET', `/api/fichiers/${ag.annexes[0].version_id}`)).statut, 401);
  e = await c('PUT', `${A}/projection`, { mode: 'inconnu' }); assert.equal(e.statut, 400);
});

test('annexes : versions, contrôle du contenu, lecture partielle, page web isolée', async (t) => {
  const x = await preparer(), { c, A } = x; t.after(() => x.fin());
  assert.equal((await c('POST', `${A}/annexes?nom=virus.exe`, Buffer.alloc(50, 1), { brut: true })).statut, 400);
  assert.equal((await c('POST', `${A}/annexes?nom=faux.pdf`, Buffer.alloc(50, 1), { brut: true })).statut, 400);
  let ag = await c.ok('POST', `${A}/annexes?nom=projet_statuts.pdf`, Buffer.from('%PDF-1.4 version un'), { brut: true });
  const id = ag.annexe_id; assert.equal(ag.annexes[0].titre, 'projet statuts'); assert.equal(ag.annexes[0].reference, 'AGE-2031-03-22-A01');
  ag = await c.ok('POST', `${A}/annexes/${id}/version?nom=projet_statuts.pdf`, Buffer.from('%PDF-1.4 version deux'), { brut: true });
  assert.deepEqual([ag.annexes[0].version, ag.annexes[0].versions.length], [2, 2]);
  const u = `/api/fichiers/${ag.annexes[0].version_id}`, r = await c('GET', u, undefined, { entetes: { Range: 'bytes=0-4' } });
  assert.deepEqual([r.statut, r.corps.toString(), r.entetes.get('content-range')], [206, '%PDF-', 'bytes 0-4/21']);
  assert.equal((await c('GET', u, undefined, { entetes: { Range: 'bytes=900-' } })).statut, 416);
  ag = await c.ok('POST', `${A}/annexes?nom=page.html`, Buffer.from('<!doctype html><script>alert(1)</script>'), { brut: true });
  const h = await c('GET', `/api/fichiers/${ag.annexes[1].version_id}`); assert.match(h.entetes.get('content-security-policy'), /^sandbox allow-scripts/); assert.doesNotMatch(h.entetes.get('content-security-policy'), /allow-same-origin/);
  // Fichier modifié sur le disque : détecté à la lecture.
  const f = fs.readdirSync(path.join(x.dossier, 'annexes')).find((n) => n.startsWith(ag.annexes[0].empreinte)); fs.appendFileSync(path.join(x.dossier, 'annexes', f), 'x');
  assert.equal((await c('GET', u)).statut, 500);
});

test('dossier de séance : export puis import dans une autre installation, sans adresse de courriel', async (t) => {
  const x = await preparer(), y = await demarrer(), { c, A, id } = x; t.after(async () => { await x.fin(); await y.fin(); });
  let ag = await c.ok('POST', `${A}/annexes?nom=logo.png&point=${x.ag.points[2].id}`, png(), { brut: true });
  const [rp, , rl] = resolutions(ag);
  await c.ok('PATCH', `${A}/blocs/${rl.id}`, { contenu: { effets: [{ type: 'logo', annexe_id: ag.annexes[0].id }] } });
  await c.ok('PATCH', `${A}/blocs/${rp.id}`, { contenu: { effets: [{ type: 'bureau', role: 'president', membre_id: id('EXEMPLE') }] } });
  await c.ok('PATCH', A, { regles: { verifiees: true } });
  const zip = await c.ok('GET', `${A}/export`);
  assert.doesNotMatch(zip.toString('latin1'), /@exemple\.fr/);
  const b = await y.admin.ok('POST', '/api/assemblees/importer', zip, { brut: true });
  assert.equal(b.points.length, 5); assert.equal(b.annexes[0].point_id, b.points[2].id); assert.equal(b.participants.length, 5);
  const r = resolutions(b); assert.equal(r[2].contenu.effets[0].annexe_id, b.annexes[0].id); assert.equal(b.participants.find((p) => p.membre_id === r[0].contenu.effets[0].membre_id).nom, 'Alix EXEMPLE');
  assert.equal(b.regles.verifiees, false, 'la vérification des statuts est à refaire');
  assert.equal((await y.admin('POST', '/api/assemblees/importer', Buffer.from('n\'importe quoi, vraiment n\'importe quoi'), { brut: true })).statut >= 400, true);
});

test('envoi de la convocation : datée du jour, archivée, interdite après ouverture', async (t) => {
  const s = await serveurSmtp(), x = await preparer(), { c, A, id } = x; t.after(async () => { await x.fin(); await s.fermer(); });
  await c.ok('PUT', '/api/envoi', { hote: '127.0.0.1', port: s.port, mode: 'aucun', de: 'asso@exemple.fr' });
  const e = { type: 'convocation', membres: [id('EXEMPLE')], objet: 'Convocation', message: 'Bonjour' };
  let ag = await c.ok('POST', `${A}/envois`, e); await x.app.ag.attendreEnvois();
  assert.equal(s.recus.length, 1); assert.equal(ag.convocation.date_envoi, new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()));
  ag = await c.ok('GET', A); assert.equal(ag.documents[0].type, 'convocation');
  await c.ok('PATCH', `${A}/participants/${id('EXEMPLE')}`, { presence: 'present' }); await c.ok('POST', `${A}/seance`, { action: 'ouvrir' });
  assert.equal((await c('POST', `${A}/envois`, e)).statut, 409);
});

test('heures corrigées : motif obligatoire, ordre respecté, trace au journal', async (t) => {
  const x = await preparer(), { c, A, id } = x; t.after(() => x.fin());
  await c.ok('PATCH', `${A}/participants/${id('EXEMPLE')}`, { presence: 'present' });
  const ag = await c.ok('POST', `${A}/seance`, { action: 'ouvrir' }), S = `${A}/seance`;
  assert.equal((await c('POST', S, { action: 'corriger_heure', champ: 'debut', heure: '00:01' })).statut, 400);
  assert.equal((await c('POST', S, { action: 'corriger_heure', champ: 'debut', heure: '23:59', date: '2999-01-01', motif: 'erreur' })).statut, 400);
  const b = await c.ok('POST', S, { action: 'corriger_heure', champ: 'debut', heure: '00:00', motif: 'ouverture tardive du logiciel' });
  assert.ok(b.seance.debut <= ag.seance.debut);
  const l = (await c.ok('GET', `${A}/journal`)).lignes.find((y) => y.action === 'seance.corriger_heure'); assert.equal(l.details.avant, ag.seance.debut);
  const an = await c.ok('POST', S, { action: 'annuler_ouverture' }); assert.deepEqual([an.statut, an.seance.debut], ['preparation', undefined]);
});

test('accès : rôles, requête forgée, essais répétés, mot de passe provisoire', async (t) => {
  const x = await demarrer(); t.after(() => x.fin());
  const { admin: c } = x, u = x.client();
  assert.equal((await u('POST', '/api/installation', { code: 'CODE-TEST', nom: 'Z', identifiant: 'zzz', mot_de_passe: 'un mot de passe long' })).statut, 409);
  assert.equal((await c('POST', '/api/comptes', { identifiant: 'noa', nom: 'Noa', role: 'conseil', mot_de_passe: 'court' })).statut, 400);
  await c.ok('POST', '/api/comptes', { identifiant: 'noa', nom: 'Noa', role: 'conseil', mot_de_passe: 'provisoire12345' });
  await u.ok('POST', '/api/connexion', { identifiant: 'noa', mot_de_passe: 'provisoire12345' });
  assert.equal((await u('GET', '/api/assemblees')).statut, 428);
  await u.ok('POST', '/api/moi/mot-de-passe', { ancien: 'provisoire12345', nouveau: 'definitif 6789 long' });
  assert.equal((await u('GET', '/api/assemblees')).statut, 200);
  for (const ch of ['/api/comptes', '/api/envoi']) assert.equal((await u('GET', ch)).statut, 403);
  assert.equal((await c('POST', '/api/assemblees', { points: [] }, { entetes: { 'X-Requested-With': 'autre' } })).statut, 403);
  const v = x.client(); let der; for (let i = 0; i < 7; i++) der = await v('POST', '/api/connexion', { identifiant: 'noa', mot_de_passe: 'faux' }); assert.equal(der.statut, 429);
  for (const ch of ['/..%2f..%2fpackage.json', '/%2e%2e/server/app.js', '/js/../../package.json']) assert.notEqual((await v('GET', ch)).statut, 200, ch);
  assert.equal((await v('GET', '/vendor/pdfjs/pdf.min.mjs')).entetes.get('content-type'), 'text/javascript; charset=utf-8');
});

test('création à blanc : les points peuvent arriver en liste ou en texte', async () => {
  const x = await demarrer(), c = x.admin, corps = { type: 'ago', date: '2027-03-01', heure: '18:00', lieu: 'Salle' };
  try {
    assert.equal((await c.ok('POST', '/api/assemblees', { ...corps, points: ['Rapport moral', 'Budget'] })).points.length, 2);
    assert.equal((await c.ok('POST', '/api/assemblees', { ...corps, points: 'Rapport moral\n\nBudget' })).points.length, 2);
    assert.equal((await c.ok('POST', '/api/assemblees', corps)).points.length, 0);
  } finally { await x.fin(); }
});
