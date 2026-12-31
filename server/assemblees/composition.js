// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Compose le compte rendu et la convocation sous forme d'une suite d'éléments (titres, paragraphes, tableaux, votes).
// La même suite sert à l'aperçu à l'écran et au PDF : ce que l'on relit est ce que l'on signe.
const { dateLongue, dateSimple, heureFr, heureTexte, dateHeureFr, pluriel } = require('../lib/commun');
const { effectifs, phraseResultat, enteteEnVigueur, bureauSeance, FRACTIONS } = require('./votes');

const { groupes } = require('./parties');
const TYPES = { age: 'assemblée générale extraordinaire', ago: 'assemblée générale ordinaire', mixte: 'assemblée générale mixte', autre: 'assemblée générale' };
const PRESENCES = { present: 'Présent', represente: 'Représenté', excuse: 'Excusé', absent: 'Absent', attendu: 'Non pointé' };
const CATEGORIES = { actif: 'Membre actif', bienfaiteur: 'Membre bienfaiteur', honneur: 'Membre d\'honneur', invite: 'Invité' };
const RE_ACOMPLETER = /\[[^\][\n]{1,300}\]/g;

const reference = (ag, n) => `${ag.type === 'autre' ? 'AG' : ag.type.toUpperCase()}-${ag.date || 'sans-date'}-A${String(n).padStart(2, '0')}`;

function contexte(ag) {
  // Effectif actuel (votes en cours) ; constat figé à l'ouverture (compte rendu) ; effectif sans tenir compte des départs (listes).
  const actuel = effectifs(ag.participants, ag.regles), eff = ag.seance.constat || actuel, liste = effectifs(ag.participants.map((p) => ({ ...p, depart: null })), ag.regles);
  const bureau = bureauSeance(ag.points, ag.seance);
  const nom = (id) => ag.participants.find((p) => p.membre_id === id)?.nom || null;
  const f = FRACTIONS[ag.regles.quorum] || FRACTIONS.moitie;
  const constat = ag.regles.quorum === 'aucun' ? 'aucun quorum n\'étant requis, l\'assemblée peut valablement délibérer'
    : ag.type === 'mixte' ? `le quorum requis pour la partie extraordinaire (${f.texte} des membres disposant du droit de vote, soit ${eff.requis}) ${eff.quorum ? 'est atteint et celle-ci peut valablement délibérer' : 'n\'est pas atteint'}`
    : `le quorum requis (${f.texte} des membres disposant du droit de vote, soit ${eff.requis}) ${eff.quorum ? 'est atteint et l\'assemblée peut valablement délibérer' : 'n\'est pas atteint'}`;
  return { eff, actuel, liste, bureau, president: nom(bureau.president_id), secretaire: nom(bureau.secretaire_id), entete: enteteEnVigueur(ag.entete, ag.points), constat };
}

function variables(ag, cx) {
  const e = cx.eff, pointe = ag.participants.some((p) => p.presence !== 'attendu');
  return {
    date: dateSimple(ag.date), lieu: ag.lieu, heure_ouverture: heureFr(ag.seance.debut), heure_cloture: heureFr(ag.seance.fin),
    president_seance: cx.president, secretaire_seance: cx.secretaire, association: cx.entete.nom,
    presents: pointe ? String(e.presents) : null, representes: pointe ? String(e.representes) : null, voix: pointe ? String(e.voix) : null,
    inscrits: e.inscrits ? String(e.inscrits) : null, quorum: e.inscrits ? String(e.requis) : null, constat_quorum: pointe ? cx.constat : null,
  };
}
const LIBELLES = { heure_ouverture: 'heure d\'ouverture', heure_cloture: 'heure de clôture', president_seance: 'président de séance', secretaire_seance: 'secrétaire de séance',
  voix: 'nombre de voix', inscrits: 'nombre d\'inscrits', constat_quorum: 'constat du quorum' };
const remplacer = (s, v) => String(s || '').replace(/\{(\w+)\}/g, (tout, k) => (k in v ? (v[k] || `[${LIBELLES[k] || k}]`) : tout));

// Un paragraphe saisi peut contenir plusieurs lignes ; « - » en début de ligne fait une puce.
function paragraphes(s, extra = {}) {
  const out = []; let puces = null;
  for (const l of String(s || '').split('\n')) {
    const m = l.match(/^\s*[-•]\s+(.*)$/);
    if (m) { if (!puces) out.push(puces = { t: 'puces', items: [], ...extra }); puces.items.push(m[1]); continue; }
    puces = null;
    if (l.trim()) out.push({ t: 'p', texte: l.trim(), ...extra });
  }
  return out;
}

function composerCr(ag) {
  const cx = contexte(ag), v = variables(ag, cx), e = cx.eff, n = [];
  const titreDoc = ag.regles.titre_document || 'Compte rendu';
  n.push({ t: 'titre', texte: `${titreDoc} de l'${TYPES[ag.type]}`, sous: ag.date ? `du ${dateLongue(ag.date)}` : '[date]' });
  if (ag.titre && !new RegExp(TYPES[ag.type], 'i').test(ag.titre)) n.push({ t: 'p', texte: ag.titre, centre: true });

  n.push({ t: 'encadre', lignes: [
    ['Lieu', ag.lieu || '[lieu]'], ...(ag.distanciel && !/^(aucun|non|néant)$/i.test(ag.distanciel) ? [['Accès à distance', ag.distanciel]] : []),
    ['Convocation', ag.convocation.date_envoi ? `datée du ${dateSimple(ag.convocation.date_envoi)}` : '[date d\'envoi]'],
    ['Ouverture de la séance', ag.seance.debut ? dateHeureFr(ag.seance.debut) : '[heure d\'ouverture]'],
    ...(ag.seance.suspensions || []).filter((s) => s.fin).map((s) => ['Suspension', `de ${heureFr(s.debut)} à ${heureFr(s.fin)}`]),
    ['Clôture de la séance', ag.seance.fin ? dateHeureFr(ag.seance.fin) : '[heure de clôture]'],
    ['Président de séance', cx.president || '[président de séance]'], ['Secrétaire de séance', cx.secretaire || '[secrétaire de séance]'],
  ] });

  n.push({ t: 'h1', texte: 'Participation et quorum' });
  const lignes = (f) => ag.participants.filter(f);
  const presents = lignes((p) => p.presence === 'present'), representes = lignes((p) => p.presence === 'represente'), autres = lignes((p) => ['excuse', 'absent'].includes(p.presence));
  const nomDe = (id) => ag.participants.find((p) => p.membre_id === id)?.nom || '[mandataire]';
  const horaires = (p) => [p.arrivee && ag.seance.debut && p.arrivee > ag.seance.debut ? `arrivée à ${heureFr(p.arrivee)}` : null, p.depart ? `départ à ${heureFr(p.depart)}` : null].filter(Boolean).join(', ');
  if (presents.length) n.push({ t: 'table', titre: `Membres présents (${presents.length})`, colonnes: ['Nom', 'Fonction', 'Qualité', 'Voix'], largeurs: [32, 32, 24, 12],
    lignes: presents.map((p) => [p.nom + (horaires(p) ? ` (${horaires(p)})` : ''), p.fonction || '—', CATEGORIES[p.categorie], p.votant ? String(1 + (cx.liste.mandats[p.membre_id]?.length || 0)) : 'consultative']) });
  else n.push({ t: 'p', texte: '[Liste des membres présents : à pointer dans l\'onglet Participants]' });
  if (representes.length) n.push({ t: 'table', titre: `Membres représentés (${representes.length})`, colonnes: ['Nom', 'Fonction', 'Mandataire'], largeurs: [34, 32, 34],
    lignes: representes.map((p) => [p.nom, p.fonction || '—', nomDe(p.mandataire_id) + (cx.liste.representes_ids.includes(p.membre_id) ? '' : ' (pouvoir non retenu)')]) });
  if (autres.length) n.push({ t: 'p', texte: `**Absents ou excusés :** ${autres.map((p) => `${p.nom}${p.presence === 'excuse' ? ' (excusé)' : ''}`).join(', ')}.` });
  if (v.voix) n.push({ t: 'p', texte: `${ag.seance.constat ? 'À l\'ouverture de la séance : ' : ''}${pluriel(e.presents, 'membre votant présent', 'membres votants présents')} et ${e.representes ? pluriel(e.representes, 'membre représenté', 'membres représentés') : 'aucun membre représenté'}, soit ${pluriel(e.voix, 'voix', 'voix')} sur ${pluriel(e.inscrits, 'membre disposant du droit de vote', 'membres disposant du droit de vote')}. ${cx.constat.charAt(0).toUpperCase()}${cx.constat.slice(1)}.` });

  n.push({ t: 'h1', texte: 'Ordre du jour' });
  n.push(...ordreDuJour(ag, (p) => p.titre));

  n.push({ t: 'h1', texte: 'Délibérations' });
  const annexes = ag.annexes.filter((a) => a.au_cr);
  let numero = 0;
  const titres = new Map(groupes(ag).filter((g) => g.titre).map((g) => [g.debut - 1, g.titre]));
  ag.points.forEach((p, i) => {
    if (titres.has(i)) n.push({ t: 'h1', texte: titres.get(i), point: p.id });
    n.push({ t: 'h2', texte: `${i + 1}. ${p.titre}`, point: p.id });
    if (p.statut === 'reporte') n.push({ t: 'p', texte: 'Ce point est reporté à une séance ultérieure.', italique: true, point: p.id });
    // Amendements : juste avant le vote qui engage le document, sinon à la fin du point.
    const amendees = annexes.filter((a) => a.amendements?.length && a.point_id === p.id), ecrits = new Set();
    const amender = (a) => { if (!ecrits.has(a.id)) n.push({ t: 'amendements', point: p.id, titre: `Annexe ${a.numero} – ${a.titre} : ${pluriel(a.amendements.length, 'modification apportée', 'modifications apportées')} en séance`, versions: `De la version ${a.amende.de} à la version ${a.amende.a}. Les mots modifiés sont en gras.`, lignes: a.amendements }); ecrits.add(a.id); };
    for (const b of p.blocs) {
      if (b.type === 'resolution') amendees.filter((a) => b.documents?.includes(a.id)).forEach(amender);
      if (b.type === 'texte') { n.push(...paragraphes(remplacer(b.contenu.texte, v), { point: p.id, bloc: b.id })); continue; }
      const r = b.contenu;
      if (r.etat === 'a_voter' && p.statut === 'reporte') continue;
      numero++;
      n.push({ t: 'resolution', numero, intitule: r.intitule, texte: remplacer(r.texte, v), etat: r.etat, adopte: !!r.resultat?.adopte,
        resultat: (phraseResultat(r) || '[Résultat du vote]') + versionsVotees(r, ag), heure: r.resultat?.ts ? heureFr(r.resultat.ts) : null, voix: r.resultat?.voix_presentes ?? null, point: p.id, bloc: b.id });
    }
    amendees.forEach(amender);
    const liees = annexes.filter((a) => a.point_id === p.id);
    if (liees.length) n.push({ t: 'p', petit: true, texte: `**Documents présentés :** ${liees.map((a) => `Annexe ${a.numero} – ${a.titre}`).join(' ; ')}.`, point: p.id });
  });

  n.push({ t: 'h1', texte: 'Clôture', reserve: 300 }); // la clôture et les signatures restent sur la même page
  n.push({ t: 'p', texte: `L'ordre du jour étant épuisé et plus personne ne demandant la parole, la séance est levée à ${v.heure_cloture || '[heure de clôture]'}.` });
  if (ag.convocation.cloture) n.push(...paragraphes(remplacer(ag.convocation.cloture, v)));
  if (cx.entete.changements.length) n.push({ t: 'p', petit: true, italique: true, texte: `L'en-tête du présent document tient compte des décisions prises en séance : ${cx.entete.changements.map((c) => `${c.quoi} (point ${c.point})`).join(', ')}.` });
  n.push({ t: 'signatures', president: cx.president || '[président de séance]', secretaire: cx.secretaire || '[secrétaire de séance]' });
  if (annexes.length) {
    n.push({ t: 'h1', texte: 'Liste des annexes' });
    n.push({ t: 'table', colonnes: ['N°', 'Intitulé', 'Référence', 'Fichier et empreinte SHA-256'], largeurs: [6, 32, 21, 41], petit: true,
      lignes: annexes.map((a) => [String(a.numero), a.titre, `${reference(ag, a.numero)} v${a.version}`, `${a.nom}\n${a.empreinte.slice(0, 32)}…`]) });
  }
  return { noeuds: n, entete: cx.entete, contexte: cx };
}

// Ordre du jour numéroté ; une assemblée mixte y distingue ses parties, la numérotation continue de l'une à l'autre.
const ordreDuJour = (ag, libelle, gras = false) => groupes(ag).flatMap((g) => [...(g.titre ? [{ t: 'p', texte: `**${g.titre}**`, reserve: 60 }] : []), { t: 'numeros', gras, debut: g.debut, items: g.points.map(libelle) }]);

// « Document mis aux voix : annexe 4, version 2 » : la version qu'engage le vote, même si le fichier change ensuite.
function versionsVotees(r, ag) {
  const l = r.resultat?.documents || [];
  if (!l.length) return '';
  const nom = (d) => { const a = ag.annexes.find((x) => x.id === d.annexe_id); return `${a ? `annexe ${a.numero}` : `« ${d.titre} »`}, version ${d.version}`; };
  return ` ${l.length > 1 ? 'Documents mis' : 'Document mis'} aux voix : ${l.map(nom).join(' ; ')}.`;
}

// Mentions restant à compléter dans le document composé.
function aCompleter(noeuds) {
  const out = [];
  for (const x of noeuds) {
    const textes = [x.texte, x.resultat, x.sous, x.president, x.secretaire, ...(x.items || []), ...(x.lignes || []).flat()].filter((s) => typeof s === 'string');
    for (const s of textes) for (const m of s.match(RE_ACOMPLETER) || []) out.push({ mention: m, point: x.point || null, bloc: x.bloc || null });
  }
  return out;
}

function composerConvocation(ag) {
  const c = ag.convocation, entete = { ...ag.entete, changements: [] }, n = [];
  const nomAg = TYPES[ag.type].replace(/^./, (x) => x.toUpperCase());
  n.push({ t: 'droite', lignes: ['À l\'attention des membres', `de l'association ${entete.nom || ''}`.trim()] });
  n.push({ t: 'titre', texte: `Convocation à l'${TYPES[ag.type]}` });
  n.push({ t: 'p', texte: c.formule || 'Madame, Monsieur, chers adhérents,' });
  n.push({ t: 'p', texte: `J'ai le plaisir de vous convoquer à l'${nomAg.toLowerCase()} de notre association${entete.nom ? ` ${entete.nom}` : ''}, qui se tiendra :` });
  n.push({ t: 'encadre', lignes: [['Date', ag.date ? `${dateLongue(ag.date)}${ag.heure ? ` à ${heureTexte(ag.heure)}` : ''}` : '[date]'], ['Lieu', ag.lieu || '[lieu]'], ['Accès à distance', ag.distanciel || 'aucun']] });
  n.push({ t: 'h1', texte: 'Ordre du jour' });
  n.push(...ordreDuJour(ag, (p) => (p.detail ? `${p.titre} (${p.detail})` : p.titre), true));
  if (c.informations) { n.push({ t: 'h1', texte: 'Informations pratiques et pouvoir' }); n.push(...paragraphes(c.informations)); }
  const docs = ag.annexes.filter((a) => a.joindre);
  if (docs.length) n.push({ t: 'p', petit: true, texte: `**Documents joints :** ${docs.map((a) => `Annexe ${a.numero} – ${a.titre}`).join(' ; ')}.` });
  n.push({ t: 'p', reserve: 70, texte: c.conclusion || 'Comptant vivement sur votre présence et votre engagement,' });
  n.push({ t: 'droite', lignes: [`Le Président${entete.nom ? ` de ${entete.nom}` : ''}`, c.signataire || '[signataire]'], image: c.signature || null });
  n.push({ t: 'pouvoir', association: entete.nom || '', assemblee: `l'${TYPES[ag.type]} du ${dateSimple(ag.date) || '[date]'}`, max: ag.regles.pouvoirs_max });
  return { noeuds: n, entete };
}

module.exports = { composerCr, composerConvocation, contexte, aCompleter, reference, TYPES, PRESENCES, CATEGORIES };
