// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Annexe Word modifiée en séance : mise en forme gardée, amendements au compte rendu, version votée verrouillée.
process.env.LIBREOFFICE = 'non'; // la conversion en PDF est essayée ailleurs ; ici, seul le texte compte
const test = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, docx } = require('./helpers/app');
const { ecrireZip, lireZip } = require('../server/lib/zip');
const { paragraphesDocx, modifierDocx } = require('../server/lib/docx');
const { retouches, morceaux } = require('../server/lib/comparer');
const { amendements, documentsDe } = require('../server/assemblees/amendements');

const word = (corps) => ecrireZip([{ nom: '[Content_Types].xml', contenu: '<Types/>' }, { nom: 'word/document.xml', contenu: `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${corps}</w:body></w:document>` }, { nom: 'word/media/i.png', contenu: Buffer.from([1, 2, 3, 250]) }]);
const xml = (b) => lireZip(b).get('word/document.xml')().toString();
const textes = (b) => paragraphesDocx(b).map((p) => p.texte);

test('modifier un mot garde la mise en forme du reste du paragraphe', () => {
  const b = word('<w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>12.1</w:t></w:r><w:r><w:t xml:space="preserve"> Le conseil compte </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>trois &amp; neuf</w:t></w:r><w:r><w:t xml:space="preserve"> membres.</w:t></w:r></w:p>');
  const r = modifierDocx(b, [{ i: 0, action: 'remplacer', texte: '12.1 Le conseil compte quatre & neuf membres élus <2 ans>.' }]);
  assert.equal(textes(r)[0], '12.1 Le conseil compte quatre & neuf membres élus <2 ans>.');
  assert.match(xml(r), /<w:rPr><w:b\/><\/w:rPr><w:t>12\.1<\/w:t>/); assert.match(xml(r), /<w:i\/><\/w:rPr><w:t xml:space="preserve">quatre &amp; neuf<\/w:t>/);
  assert.deepEqual(lireZip(r).get('word/media/i.png')(), Buffer.from([1, 2, 3, 250]), 'les autres fichiers du document sont intacts');
  assert.equal(modifierDocx(b, [{ i: 0, action: 'remplacer', texte: textes(b)[0] }]), null, 'texte identique : aucune version');
});

test('ajouter, supprimer, tableaux, sommaire, images', () => {
  const sommaire = '<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/></w:docPartObj></w:sdtPr><w:sdtContent><w:p><w:r><w:t>Article 1 – Nom</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>3</w:t></w:r></w:p></w:sdtContent></w:sdt>';
  const b = word(`${sommaire}<w:p><w:pPr><w:pageBreakBefore/><w:b/></w:pPr><w:bookmarkStart w:id="1" w:name="a"/><w:r><w:t>Article 1 – Nom</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cellule</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p/><w:p><w:r><w:drawing><w:p><w:r><w:t>caché</w:t></w:r></w:p></w:drawing></w:r><w:r><w:t>Image</w:t></w:r></w:p>`);
  assert.deepEqual(textes(b), ['Article 1 – Nom\t3', 'Article 1 – Nom', 'Cellule', '', 'Image']);
  let r = modifierDocx(b, [{ i: 1, action: 'remplacer', texte: 'Article 1 – Dénomination' }, { i: 1, action: 'ajouter', texte: 'A\nB' }, { i: 1, action: 'ajouter', texte: 'C' }, { i: 3, action: 'remplacer', texte: 'Plein' }, { i: 2, action: 'supprimer' }]);
  assert.deepEqual(textes(r), ['Article 1 – Dénomination\t3', 'Article 1 – Dénomination', 'A', 'B', 'C', '', 'Plein', 'Image'], 'le sommaire suit le titre ; la cellule vidée garde son paragraphe');
  assert.equal(xml(r).match(/pageBreakBefore/g).length, 1, 'le saut de page n\'est pas recopié');
  r = modifierDocx(b, [{ i: 1, action: 'supprimer' }]); assert.deepEqual(textes(r), ['Article 1 – Nom\t3', 'Cellule', '', 'Image']); assert.match(xml(r), /bookmarkStart.*bookmarkEnd/);
  for (const [m, e] of [[{ i: 0, action: 'remplacer', texte: 'x' }, /sommaire/], [{ i: 4, action: 'supprimer' }, /image/], [{ i: 1, action: 'remplacer', texte: '  ' }, /vide/i], [{ i: 99, action: 'remplacer', texte: 'x' }, /introuvable/], [{ i: 1, action: 'autre', texte: 'x' }, /inconnue/]]) assert.throws(() => modifierDocx(b, [m]), e);
});

test('comparaison : seuls les mots changés, paragraphes rapprochés, article cité', () => {
  assert.deepEqual(retouches('trois à neuf membres', 'quatre à neuf membres élus'), [[0, 5, 'quatre'], [20, 20, ' élus']]);
  assert.deepEqual(morceaux('un deux trois', 'un six sept trois').apres.map((x) => [x.t, x.m]), [['un ', false], ['six sept', true], [' trois', false]]);
  const A = docx(['ARTICLE 12 – CONSEIL', '12.1 Le conseil compte trois à neuf membres.', 'a) nommés par l\'assemblée ;', 'ARTICLE 13 – BUREAU', 'Le bureau se réunit chaque mois.', 'Un compte rendu est tenu.']);
  const B = docx(['ARTICLE 12 – CONSEIL', '12.1 Le conseil compte quatre à neuf membres.', '12.2 Le mandat est gratuit et bénévole.', 'a) nommés par l\'assemblée ;', 'ARTICLE 13 – BUREAU', 'Le bureau se réunit  chaque mois.']);
  assert.deepEqual(amendements(A, B).map((x) => [x.repere, x.avant, x.apres, x.i]), [['Article 12.1', '12.1 Le conseil compte trois à neuf membres.', '12.1 Le conseil compte quatre à neuf membres.', 1], ['Article 12.2', null, '12.2 Le mandat est gratuit et bénévole.', 2], ['Article 13', 'Un compte rendu est tenu.', null, 5]]);
  assert.deepEqual(amendements(A, A), []);
});

test('documents qu\'une résolution soumet au vote', () => {
  const l = [{ id: 7, numero: 1, point_id: 1 }, { id: 8, numero: 2, point_id: 1 }, { id: 9, numero: 3, point_id: 2 }], f = (texte, x = {}) => documentsDe({ texte, ...x }, 1, l);
  assert.deepEqual(f('adopte les statuts annexés (annexe 2)'), [8]); assert.deepEqual(f('approuve les annexes 1 et 3'), [7, 9]); assert.deepEqual(f('adopte les statuts annexés'), [7, 8]);
  assert.deepEqual(f('donne pouvoir au Président'), []); assert.deepEqual(f('l\'annexe 2', { documents: [] }), []); assert.deepEqual(f('', { documents: [9, 99] }), [9]);
});

test('séance : amendement, compte rendu, projection, vote, verrou, correction, dossier', async () => {
  const x = await demarrer(), c = x.admin;
  try {
    await c.ok('POST', '/api/membres', { nom: 'Exemple', prenom: 'Alix', categorie: 'actif', a_jour: true });
    let a = await c.ok('POST', '/api/assemblees', { type: 'mixte', date: '2031-03-22', points: ['Partie extraordinaire', 'Nouveaux statuts', 'Partie ordinaire', 'Budget'] }); const A = `/api/assemblees/${a.id}`, pt = a.points[0].id;
    a = await c.ok('POST', `${A}/annexes?nom=statuts.docx&point=${pt}`, docx(['ARTICLE 1 – NOM', '1.1 Le nom est Exemple.', 'ARTICLE 2 – SIÈGE', '2.1 Le siège est [à définir].']), { brut: true }); const an = a.annexe_id;
    const texte = () => c.ok('GET', `${A}/annexes/${an}/texte`), modifier = async (modifs, v) => c('POST', `${A}/annexes/${an}/texte`, { version_id: v ?? (await texte()).version_id, modifs });
    const cr = async () => (await c.ok('GET', `${A}/cr`)).noeuds, annexe = (y) => y.annexes[0];

    // Avant la séance : nouvelle version, mais pas un amendement.
    assert.equal((await modifier([{ i: 1, action: 'remplacer', texte: '1.1 Le nom est Exemple 31.' }])).statut, 200);
    assert.ok(!(await cr()).some((n) => n.t === 'amendements'));
    await c.ok('PATCH', `${A}/participants/${a.participants[0].membre_id}`, { presence: 'present' }); await c.ok('POST', `${A}/seance`, { action: 'ouvrir' });

    const v = (await texte()).version_id;
    const deux = await Promise.all([modifier([{ i: 3, action: 'remplacer', texte: '2.1 Le siège est à Exempleville.' }], v), modifier([{ i: 1, action: 'remplacer', texte: 'autre' }], v)]);
    assert.deepEqual(deux.map((r) => r.statut).sort(), [200, 409], 'deux appareils à la fois : le second est prévenu');
    if (deux[0].statut !== 200) { await modifier([{ i: 1, action: 'remplacer', texte: '1.1 Le nom est Exemple 31.' }]); await modifier([{ i: 3, action: 'remplacer', texte: '2.1 Le siège est à Exempleville.' }]); }
    a = await c.ok('GET', A); assert.deepEqual(annexe(a).amendements.map((y) => [y.repere, y.avant]), [['Article 2.1', '2.1 Le siège est [à définir].']]);
    const avant = a.a_completer; let n = await cr();
    const i = n.findIndex((y) => y.t === 'amendements'); assert.equal(n[i + 1].t, 'resolution', 'les amendements précèdent le vote du document');
    assert.equal((await c('GET', `${A}/cr.pdf`)).corps.subarray(0, 5).toString(), '%PDF-');

    // Projection : l'amendement affiché reste le même quand un autre s'insère avant lui.
    await c.ok('PUT', `${A}/projection`, { mode: 'amendement', annexe_id: an, page: 1 });
    await modifier([{ i: 1, action: 'remplacer', texte: '1.1 Le nom est Exemple 32.' }]);
    let e = (await x.client()('GET', `/api/ecran/${a.cle_ecran}`)).json; assert.equal(e.amendement.repere, 'Article 2.1'); assert.equal(e.amendement.rang, 2);
    a = await c.ok('GET', A); assert.equal(a.a_completer, avant, 'les crochets d\'un texte cité ne comptent pas comme mentions à compléter');

    // Vote séparé de l'amendement : majorité de la partie, et l'annexe n'est pas verrouillée.
    a = await c.ok('POST', `${A}/points/${pt}/blocs`, { type: 'resolution', contenu: { intitule: 'Amendement', texte: 'adopte l\'amendement à l\'annexe 1', documents: [] } });
    const am = a.points[0].blocs.at(-1), statuts = a.points[0].blocs.find((y) => y.type === 'resolution'); assert.equal(am.contenu.majorite, 'deux_tiers');
    a = await c.ok('POST', `${A}/points/${a.points[1].id}/blocs`, { type: 'resolution', contenu: { texte: 'x' } }); assert.equal(a.points[1].blocs.at(-1).contenu.majorite, 'simple');
    const voter = (b, pour) => c.ok('POST', `${A}/blocs/${b}/vote`, { action: 'enregistrer', pour, contre: 1 - pour, abstention: 0 });
    a = await voter(am.id, 1); assert.equal(annexe(a).adoptee, null);
    a = await voter(statuts.id, 0); assert.equal(annexe(a).adoptee, null, 'un rejet ne verrouille rien');
    await c.ok('POST', `${A}/blocs/${statuts.id}/vote`, { action: 'annuler' }); a = await voter(statuts.id, 1);
    const ver = annexe(a).version; assert.equal(annexe(a).adoptee.version, ver);
    assert.match((await cr()).find((y) => y.bloc === statuts.id && y.t === 'resolution').resultat, new RegExp(`Document mis aux voix : annexe 1, version ${ver}\\.$`));
    for (const r of [await modifier([{ i: 1, action: 'remplacer', texte: 'z' }]), await c('POST', `${A}/annexes/${an}/version?nom=statuts.docx`, docx(['Autre']), { brut: true }), await c('DELETE', `${A}/annexes/${an}`), await c('PATCH', `${A}/blocs/${statuts.id}`, { contenu: { documents: [] } })]) assert.equal(r.statut, 409, 'document adopté : verrouillé');
    assert.equal(annexe(await c.ok('GET', A)).version, ver);

    // Le dossier exporté garde les documents choisis et le texte amendé.
    const z = await c.ok('GET', `${A}/export`), b = await c.ok('POST', '/api/assemblees/importer', z, { brut: true });
    assert.deepEqual(b.points[0].blocs.filter((y) => y.type === 'resolution').map((y) => y.documents), a.points[0].blocs.filter((y) => y.type === 'resolution').map((y) => y.documents.map(() => b.annexes[0].id)));
    await c.ok('POST', `${A}/blocs/${statuts.id}/vote`, { action: 'annuler' }); assert.equal((await modifier([{ i: 1, action: 'supprimer' }])).statut, 200, 'vote corrigé : de nouveau modifiable');
    e = await c('POST', `${A}/annexes/${an}/texte`, { version_id: 1, modifs: [], non: 1 }); assert.equal(e.statut, 400);
  } finally { await x.fin(); }
});
