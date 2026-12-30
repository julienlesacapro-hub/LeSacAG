'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { effectifs, depouiller, phraseResultat, enteteEnVigueur, bureauSeance } = require('../server/assemblees/votes');
const { analyserConvocation } = require('../server/assemblees/convocation');
const { modelePoint } = require('../server/assemblees/modeles');
const { instantLocal, dateHeureFr, estDate } = require('../server/lib/commun');
const { controler } = require('../server/assemblees/annexes');
const { CONVOCATION } = require('./helpers/app');

const p = (membre_id, presence = 'present', o = {}) => ({ membre_id, nom: `M${membre_id}`, votant: 1, presence, mandataire_id: null, depart: null, ...o });
const eff = (voix) => ({ voix });

test('quorum : pouvoirs limités, mandataire présent et votant, départs déduits', () => {
  const l = [p(1), p(2), p(3, 'represente', { mandataire_id: 1 }), p(4, 'represente', { mandataire_id: 1 }), p(5, 'represente', { mandataire_id: 1 }), p(6, 'absent'), p(7, 'present', { votant: 0 }), p(8, 'represente', { mandataire_id: 7 }), p(9, 'represente', { mandataire_id: 6 })];
  const e = effectifs(l, { quorum: 'moitie', pouvoirs_max: 2 });
  assert.deepEqual([e.inscrits, e.presents, e.representes, e.voix, e.requis, e.quorum], [8, 2, 2, 4, 4, true]);
  assert.equal(e.anomalies.length, 3);
  assert.equal(e.autres_presents, 1);
  const apres = effectifs(l.map((x) => (x.membre_id === 1 ? { ...x, depart: 'x' } : x)), { quorum: 'moitie', pouvoirs_max: 2 });
  assert.equal(apres.voix, 1, 'le départ du mandataire retire aussi ses pouvoirs');
});
test('quorum : la moitié d\'un nombre impair est arrondie au membre supérieur', () => {
  const l = [p(1), p(2), p(3, 'absent'), p(4, 'absent'), p(5, 'absent')];
  assert.equal(effectifs(l, { quorum: 'moitie' }).quorum, false);
  assert.equal(effectifs(l, { quorum: 'moitie' }).requis, 3);
  assert.equal(effectifs(l, { quorum: 'tiers' }).quorum, true);
  assert.equal(effectifs([], { quorum: 'moitie' }).quorum, false);
});
test('majorités : seuils exacts', () => {
  const v = (majorite, pour, contre, abstention = 0, n = 30) => depouiller({ mode: 'vote', majorite }, { pour, contre, abstention }, eff(n)).adopte;
  assert.equal(v('simple', 5, 5), false); assert.equal(v('simple', 6, 5), true); assert.equal(v('simple', 1, 0, 20), true);
  assert.equal(v('deux_tiers', 6, 3), true); assert.equal(v('deux_tiers', 7, 4), false);
  assert.equal(v('trois_quarts', 9, 3), true); assert.equal(v('trois_quarts', 8, 3), false);
  assert.equal(v('absolue_voix', 15, 0, 0, 30), false); assert.equal(v('absolue_voix', 16, 0, 0, 30), true);
  assert.equal(v('unanimite', 9, 0, 3), true); assert.equal(v('unanimite', 9, 1), false);
  assert.equal(v('simple', 0, 0, 5), false, 'que des abstentions : rejet');
});
test('décompte : refuse plus de voix que de présents, les nombres négatifs et la saisie vide', () => {
  const r = { mode: 'vote', majorite: 'simple' };
  assert.throws(() => depouiller(r, { pour: 11 }, eff(10)), /11 voix saisies pour 10/);
  assert.throws(() => depouiller(r, { pour: -1 }, eff(10)), /invalide/);
  assert.throws(() => depouiller(r, { pour: 1.5 }, eff(10)), /invalide/);
  assert.throws(() => depouiller(r, {}, eff(10)), /Saisissez/);
});
test('choix entre options : retenu, égalité, plusieurs sièges', () => {
  const r = { mode: 'choix', majorite: 'relative', scrutin: 'secret', etat: 'votee', sieges: 1, options: [{ id: 'a', libelle: 'A' }, { id: 'b', libelle: 'B' }, { id: 'c', libelle: 'C' }] };
  r.resultat = depouiller(r, { voix: { a: 4, b: 3, c: 1 } }, eff(10));
  assert.deepEqual(r.resultat.retenus, ['a']); assert.match(phraseResultat(r), /Est retenu : A\./);
  const e = depouiller(r, { voix: { a: 4, b: 4 } }, eff(10)); assert.equal(e.egalite, true); assert.equal(e.adopte, false);
  assert.equal(depouiller({ ...r, majorite: 'simple' }, { voix: { a: 4, b: 3, c: 1 } }, eff(10)).adopte, false, '4 sur 8 n\'est pas la majorité');
  assert.deepEqual(depouiller({ ...r, sieges: 2 }, { voix: { a: 9, b: 8, c: 2 } }, eff(10)).retenus, ['a', 'b']);
});
test('phrase du résultat : unanimité seulement si toutes les voix sont pour', () => {
  const r = { mode: 'vote', majorite: 'deux_tiers', scrutin: 'main_levee', etat: 'votee' };
  r.resultat = depouiller(r, { pour: 10 }, eff(10)); assert.match(phraseResultat(r), /adoptée à l'unanimité/);
  r.resultat = depouiller(r, { pour: 9, abstention: 1 }, eff(10)); assert.doesNotMatch(phraseResultat(r), /unanimité/);
  r.resultat = depouiller(r, { pour: 8 }, eff(10)); assert.match(phraseResultat(r), /2 n'ont pas pris part/); assert.doesNotMatch(phraseResultat(r), /unanimité/);
});
test('en-tête et bureau : seuls les votes adoptés ont un effet', () => {
  const b = (effets, adopte, etat = 'votee') => ({ id: 1, type: 'resolution', contenu: { mode: 'vote', effets, etat, resultat: etat === 'votee' ? { adopte } : null } });
  const base = { nom: 'N', titre: 'T', adresse: 'ancienne' }, siege = [{ type: 'siege', adresse: 'nouvelle', ville: 'V' }];
  assert.equal(enteteEnVigueur(base, [{ blocs: [b(siege, true)] }]).adresse, 'nouvelle');
  assert.equal(enteteEnVigueur(base, [{ blocs: [b(siege, false)] }]).adresse, 'ancienne');
  assert.equal(enteteEnVigueur(base, [{ blocs: [b(siege, true, 'ajournee')] }]).adresse, 'ancienne');
  assert.deepEqual(bureauSeance([{ blocs: [b([{ type: 'bureau', role: 'secretaire', membre_id: 4 }], true)] }]), { president_id: null, secretaire_id: 4 });
});
test('lecture d\'une convocation', () => {
  const r = analyserConvocation(CONVOCATION.map((l) => ({ texte: l.replace(/^#/, ''), liste: l.startsWith('#') })));
  assert.deepEqual([r.type, r.nom, r.date, r.heure, r.date_envoi, r.ville, r.pouvoirs_max, r.signataire], ['age', 'Les Amis du Port', '2031-03-22', '14:30', '2031-03-02', 'Exempleville', 2, 'Alix EXEMPLE']);
  assert.equal(r.adresse, '12 quai des Exemples\n29000 Exempleville');
  assert.equal(r.points.length, 5, 'l\'intertitre mis en liste n\'est pas un point');
  assert.deepEqual(r.avertissements, []);
  assert.equal(analyserConvocation(['Bonjour']).avertissements.length, 4);
});
test('modèles : sous-thèmes entre parenthèses, thèmes reconnus, point inconnu', () => {
  const f = modelePoint('Finances (changement de banque, budget prévisionnel, truc inédit)');
  assert.equal(f.titre, 'Finances'); assert.equal(f.blocs.filter((b) => b.type === 'resolution').length, 2); assert.ok(f.blocs.some((b) => /Truc inédit/.test(b.contenu.texte)));
  assert.equal(modelePoint('Vote des nouveaux statuts', { type: 'age' }).blocs.find((b) => b.type === 'resolution').contenu.majorite, 'deux_tiers');
  assert.equal(modelePoint('Sujet imprévu').blocs.length, 2);
});
test('dates : heure d\'été et heure d\'hiver', () => {
  assert.equal(instantLocal('2031-01-14', '18:00'), '2031-01-14T17:00:00.000Z');
  assert.equal(instantLocal('2031-07-14', '18:00'), '2031-07-14T16:00:00.000Z');
  assert.equal(dateHeureFr('2031-01-14T17:05:00.000Z'), '14 janvier 2031 à 18 h 05');
  assert.equal(estDate('2031-02-30'), false);
});

test('annexes : contrôle du contenu selon l\'extension', () => {
  assert.equal(controler('page.htm', Buffer.from('<!doctype html><html></html>')), 'html');
  assert.equal(controler('fragment.html', Buffer.from('<title>Formulaire</title><p>Texte</p>')), 'html');
  assert.throws(() => controler('page.html', Buffer.from('%PDF-1.7 ceci est un PDF')), /ne correspond pas/);
  assert.throws(() => controler('statuts.pdf', Buffer.from('PK\x03\x04 ceci est un zip')), /ne correspond pas/);
  assert.throws(() => controler('outil.exe', Buffer.alloc(40)), /non pris en charge/);
});
