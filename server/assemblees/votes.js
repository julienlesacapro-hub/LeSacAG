// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Décompte des voix : présents, pouvoirs, quorum, majorités. Aucun accès à la base : règles pures, testées à part.
// Les seuils viennent des réglages de l'assemblée (statuts en vigueur) ; le module n'en présume aucun.
const { ErreurHttp, pluriel } = require('../lib/commun');

const FRACTIONS = { aucun: { n: 0, d: 1, texte: 'aucun quorum' }, quart: { n: 1, d: 4, texte: 'un quart' }, tiers: { n: 1, d: 3, texte: 'un tiers' }, moitie: { n: 1, d: 2, texte: 'la moitié' }, deux_tiers: { n: 2, d: 3, texte: 'les deux tiers' } };
const MAJORITES = {
  simple: { texte: 'majorité simple des suffrages exprimés', ok: (p, e) => e > 0 && 2 * p > e },
  deux_tiers: { texte: 'majorité des deux tiers des suffrages exprimés', ok: (p, e) => e > 0 && 3 * p >= 2 * e },
  trois_quarts: { texte: 'majorité des trois quarts des suffrages exprimés', ok: (p, e) => e > 0 && 4 * p >= 3 * e },
  absolue_voix: { texte: 'majorité absolue des voix présentes ou représentées', ok: (p, e, v) => v > 0 && 2 * p > v },
  unanimite: { texte: 'unanimité des suffrages exprimés', ok: (p, e) => e > 0 && p === e },
};

function effectifs(participants, regles = {}) {
  const parId = new Map(participants.map((p) => [p.membre_id, p]));
  const max = regles.pouvoirs_max ?? 3;
  const ici = (p) => p.presence === 'present' && !p.depart;
  const inscrits = participants.filter((p) => p.votant);
  const presents = inscrits.filter(ici);
  const mandats = new Map(), anomalies = [];
  const representes = [];
  for (const p of participants.filter((x) => x.presence === 'represente')) {
    const m = parId.get(p.mandataire_id);
    let motif = null;
    if (!p.votant) motif = 'n\'a pas le droit de vote : son pouvoir ne compte pas';
    else if (!m) motif = 'pouvoir sans mandataire désigné';
    else if (!m.votant) motif = `son mandataire ${m.nom} n'a pas le droit de vote`;
    else if (!ici(m)) motif = `son mandataire ${m.nom} n'est pas présent`;
    else if ((mandats.get(m.membre_id) || []).length >= max) motif = `${m.nom} détient déjà ${pluriel(max, 'pouvoir')} (limite)`;
    if (motif) { anomalies.push({ membre_id: p.membre_id, message: `${p.nom} : ${motif}` }); continue; }
    mandats.set(m.membre_id, [...(mandats.get(m.membre_id) || []), p.membre_id]);
    representes.push(p);
  }
  const f = FRACTIONS[regles.quorum] || FRACTIONS.moitie, voix = presents.length + representes.length;
  return {
    inscrits: inscrits.length, presents: presents.length, representes: representes.length, voix,
    autres_presents: participants.filter((p) => !p.votant && ici(p)).length,
    requis: Math.ceil((inscrits.length * f.n) / f.d), quorum: inscrits.length > 0 && voix * f.d >= inscrits.length * f.n && voix > 0,
    mandats: Object.fromEntries(mandats), representes_ids: representes.map((p) => p.membre_id), anomalies,
  };
}

const nb = (v, nom) => {
  const n = v === '' || v === null || v === undefined ? 0 : Number(v);
  if (!Number.isInteger(n) || n < 0) throw new ErreurHttp(400, `Nombre de voix invalide : ${nom}`);
  return n;
};

// Vote « pour / contre / abstention » : le résultat est calculé, jamais saisi.
function depouiller(resolution, saisie, eff) {
  const maj = MAJORITES[resolution.majorite] || MAJORITES.simple;
  if (resolution.mode === 'choix') {
    const voix = {}, sieges = Math.max(1, resolution.sieges || 1);
    let total = 0;
    for (const o of resolution.options) { voix[o.id] = nb(saisie.voix?.[o.id], o.libelle); total += voix[o.id]; }
    const abstention = nb(saisie.abstention, 'abstentions'), nuls = nb(saisie.nuls, 'blancs et nuls');
    if (!resolution.options.length) throw new ErreurHttp(400, 'Ajoutez au moins une option');
    if (sieges === 1 && total + abstention + nuls > eff.voix) throw new ErreurHttp(400, `${total + abstention + nuls} voix saisies pour ${eff.voix} présentes ou représentées`);
    if (sieges > 1 && resolution.options.some((o) => voix[o.id] + abstention + nuls > eff.voix)) throw new ErreurHttp(400, `Un candidat ne peut pas recevoir plus de ${eff.voix} voix`);
    if (!total) throw new ErreurHttp(400, 'Saisissez les voix obtenues');
    const classes = resolution.options.map((o) => ({ id: o.id, v: voix[o.id] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
    const suffrages = sieges === 1 ? total : eff.voix - abstention - nuls;
    const admis = classes.filter((x) => (resolution.majorite === 'relative' ? true : maj.ok(x.v, suffrages, eff.voix)));
    const retenus = admis.slice(0, sieges);
    const egalite = admis.length > sieges && admis[sieges].v === admis[sieges - 1].v;
    return { voix, abstention, nuls, exprimes: suffrages, retenus: egalite ? [] : retenus.map((x) => x.id), egalite, adopte: !egalite && retenus.length > 0 };
  }
  const pour = nb(saisie.pour, 'pour'), contre = nb(saisie.contre, 'contre'), abstention = nb(saisie.abstention, 'abstentions'), nuls = nb(saisie.nuls, 'blancs et nuls');
  const total = pour + contre + abstention + nuls;
  if (total > eff.voix) throw new ErreurHttp(400, `${total} voix saisies pour ${eff.voix} présentes ou représentées`);
  if (!total) throw new ErreurHttp(400, 'Saisissez le décompte des voix');
  return { pour, contre, abstention, nuls, non_votants: eff.voix - total, exprimes: pour + contre, adopte: maj.ok(pour, pour + contre, eff.voix) };
}

function phraseResultat(r) {
  const v = r.resultat, maj = r.majorite === 'relative' ? 'majorité relative' : (MAJORITES[r.majorite] || MAJORITES.simple).texte;
  if (r.etat === 'ajournee') return 'Résolution ajournée : elle n\'est pas mise aux voix.';
  if (r.etat === 'retiree') return 'Résolution retirée : elle n\'est pas mise aux voix.';
  if (!v) return null;
  const scrutin = r.scrutin === 'secret' ? 'à bulletin secret' : 'à main levée';
  if (r.mode === 'choix') {
    const detail = r.options.map((o) => `${o.libelle} : ${pluriel(v.voix[o.id] || 0, 'voix', 'voix')}`).join(' ; ');
    const reste = [v.abstention && pluriel(v.abstention, 'abstention'), v.nuls && `${v.nuls} blanc${v.nuls > 1 ? 's' : ''} ou nul${v.nuls > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    const noms = r.options.filter((o) => v.retenus.includes(o.id)).map((o) => o.libelle);
    const issue = v.egalite ? 'Égalité des voix : aucun choix n\'est arrêté.' : noms.length ? `Est retenu${noms.length > 1 ? 's' : ''} : ${noms.join(', ')}.` : 'Aucune option n\'obtient la majorité requise.';
    return `Vote ${scrutin} (${maj}). ${detail}${reste ? ` ; ${reste}` : ''}. ${issue}`;
  }
  const unanime = v.adopte && v.pour > 0 && !v.contre && !v.abstention && !v.nuls && !v.non_votants;
  const compte = [`${v.pour} pour`, `${v.contre} contre`, pluriel(v.abstention, 'abstention'), v.nuls ? `${v.nuls} blanc${v.nuls > 1 ? 's' : ''} ou nul${v.nuls > 1 ? 's' : ''}` : null, v.non_votants ? `${v.non_votants} n'${v.non_votants > 1 ? 'ont' : 'a'} pas pris part au vote` : null].filter(Boolean).join(', ');
  return `Vote ${scrutin} (${maj}) : ${compte}. La résolution est ${v.adopte ? `adoptée${unanime ? ' à l\'unanimité des membres présents ou représentés' : ''}` : 'rejetée'}.`;
}

// En-tête du document : en-tête de départ, puis effets des résolutions adoptées, dans l'ordre du jour.
// L'état est recalculé à chaque lecture : corriger ou annuler un vote remet l'en-tête en accord avec lui.
function effetsActifs(points) {
  const actifs = [];
  points.forEach((p, i) => p.blocs.filter((b) => b.type === 'resolution' && b.contenu.etat === 'votee' && b.contenu.resultat?.adopte).forEach((b) => {
    const r = b.contenu;
    const liste = r.mode === 'choix' ? r.options.filter((o) => r.resultat.retenus.includes(o.id)).flatMap((o) => o.effets || []) : r.effets || [];
    for (const e of liste) actifs.push({ ...e, point: i + 1, bloc_id: b.id });
  }));
  return actifs;
}
function enteteEnVigueur(entete, points) {
  const e = { ...entete }, changements = [];
  for (const x of effetsActifs(points)) {
    if (x.type === 'siege' && x.adresse) { e.adresse = x.adresse; if (x.ville) e.ville = x.ville; changements.push({ quoi: 'siège social', point: x.point }); }
    if (x.type === 'denomination') { if (x.titre) e.titre = x.titre; if (x.nom) e.nom = x.nom; changements.push({ quoi: 'dénomination', point: x.point }); }
    if (x.type === 'logo' && x.annexe_id) { e.logo_annexe = x.annexe_id; changements.push({ quoi: 'logo', point: x.point }); }
  }
  return { ...e, changements };
}
function bureauSeance(points, seance = {}) {
  const b = { president_id: seance.president_id || null, secretaire_id: seance.secretaire_id || null };
  for (const x of effetsActifs(points)) if (x.type === 'bureau' && x.membre_id) b[x.role === 'secretaire' ? 'secretaire_id' : 'president_id'] = x.membre_id;
  return b;
}

module.exports = { FRACTIONS, MAJORITES, effectifs, depouiller, phraseResultat, effetsActifs, enteteEnVigueur, bureauSeance };
