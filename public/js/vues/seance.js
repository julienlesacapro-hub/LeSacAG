// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Conduite de la séance : horodatage, point en cours, votes, écran projeté.
import { api, html, icone, confirmer, fenetre, heure, hhmm, toast, brut, pluriel } from '../noyau.js';
import { E, agir, chemin, appliquer, vider, fige, zone, projeter, mixte, PARTIES, debutDePartie } from '../espace.js';
import { editeurPoint, actions as blocs } from './blocs.js';
import { modifiable, amendementsDuPoint, actions as texte } from './texte-annexe.js';
import { ouvrirAnnexe } from './annexes.js';
import { jauge } from './participants.js';

const PUCES = { a_venir: '', en_cours: 'en cours', traite: 'traité', reporte: 'reporté' };
const courant = () => E.ag.points.find((p) => p.id === E.point) || E.ag.points[0];

function bandeau() {
  const a = E.ag, s = a.seance;
  if (a.statut === 'preparation') return html`<section class="bandeau-seance"><div class="horloge"><b id="horloge-seance"></b><span>La séance n'est pas ouverte</span></div>${jauge()}<div class="actions"><button class="btn grand principal" data-a="ouvrir-seance">${icone('lecture')}Ouvrir la séance</button></div></section>`;
  const ouvert = ['en_seance', 'suspendue'].includes(a.statut);
  return html`<section class="bandeau-seance ${a.statut}"><div class="horloge"><b id="horloge-seance"></b><span>Ouverte à ${heure(s.debut)}${fige() ? '' : html` <button class="lien" data-a="corriger-heure" data-c="debut">corriger</button>`}${s.fin ? html`, levée à ${heure(s.fin)}${fige() ? '' : html` <button class="lien" data-a="corriger-heure" data-c="fin">corriger</button>`}` : ''} · <span id="duree-seance"></span></span></div>${jauge()}
    <div class="actions">${ouvert ? html`${a.statut === 'suspendue' ? html`<button class="btn principal" data-a="s-reprendre">${icone('lecture')}Reprendre</button>` : html`<button class="btn" data-a="s-suspendre">${icone('pause')}Suspendre</button><button class="btn principal" data-a="s-lever">${icone('drapeau')}Lever la séance</button>`}` : a.statut === 'levee' ? html`<button class="btn" data-a="s-rouvrir">Reprendre la séance</button><a class="btn principal" href="#/ag/${a.id}/cr">Relire le compte rendu</a>` : ''}</div></section>`;
}
const document_ = (x) => { const pr = E.ag.projection; return html`<li class="${pr.mode === 'annexe' && pr.annexe_id === x.id ? 'projete' : ''}"><button data-a="lire" data-id="${x.id}"><b>${x.numero}</b><span>${x.titre}</span></button><button class="btn-ic" data-a="projeter-annexe" data-id="${x.id}" aria-label="Projeter ${x.titre}">${icone('ecran', 18)}</button>${modifiable(x) ? html`<button class="btn-ic" data-a="modifier-texte" data-id="${x.id}" aria-label="Modifier le texte : ${x.titre}">${icone('crayon', 18)}</button>` : ''}</li>`; };
export function rendre() {
  const a = E.ag, p = courant(); if (!p) return html`<p class="vide">L'ordre du jour est vide. Ajoutez les points dans l'onglet Préparation.</p>`;
  const i = a.points.indexOf(p), docs = a.annexes.filter((x) => x.point_id === p.id), pr = a.projection, seance = a.statut === 'en_seance';
  return html`${bandeau()}<div class="conduite">
    <nav class="odj" aria-label="Ordre du jour" data-defil="odj"><select data-ch="aller-point" class="odj-mobile" aria-label="Point affiché">${a.points.map((x, k) => html`<option value="${x.id}" ${x === p ? brut('selected') : ''}>${k + 1}. ${x.titre}${PUCES[x.statut] ? ` (${PUCES[x.statut]})` : ''}</option>`)}</select>
      <ol>${a.points.map((x, k) => html`${debutDePartie(k) ? html`<li class="partie">${debutDePartie(k)}</li>` : ''}<li><button data-a="voir-point" data-id="${x.id}" class="${x.statut}" ${x === p ? html`aria-current="true"` : ''}><i>${x.statut === 'traite' ? icone('ok', 14) : k + 1}</i><span>${x.titre}</span></button></li>`)}</ol></nav>
    <article class="point-courant"><header><p>${mixte() && p.partie ? `${PARTIES.find(([k]) => k === p.partie)[1]} · ` : ''}Point ${i + 1} sur ${a.points.length}${p.debut ? ` · commencé à ${heure(p.debut)}` : ''}${p.fin && p.statut !== 'en_cours' ? `, ${PUCES[p.statut]} à ${heure(p.fin)}` : ''}</p><h2>${p.titre}</h2>${p.detail ? html`<p class="detail">${p.detail}</p>` : ''}
      ${seance ? html`<div class="actions">${p.statut === 'en_cours' ? html`<button class="btn principal" data-a="suivant" data-id="${p.id}">${i < a.points.length - 1 ? 'Terminer et passer au suivant' : 'Terminer ce point'}${icone('droite')}</button>` : html`<button class="btn principal" data-a="demarrer" data-id="${p.id}">${icone('lecture')}${p.statut === 'a_venir' ? 'Aborder ce point' : 'Reprendre ce point'}</button>`}${p.statut === 'reporte' ? html`<button class="btn" data-a="remettre-point" data-id="${p.id}">Annuler le report</button>` : html`<button class="btn" data-a="reporter" data-id="${p.id}">Reporter</button>`}</div>` : ''}</header>
      ${p.notes || !fige() ? html`<details class="notes" data-cle="notes${p.id}" ${p.notes ? brut('open') : ''}><summary>Notes de préparation <em>visibles de vous seuls</em></summary>${zone(`point:${p.id}:notes`, p.notes, { 'aria-label': 'Notes de préparation', placeholder: 'Rappels pour la conduite de la séance' })}</details>` : ''}
      ${amendementsDuPoint(p)}${editeurPoint(p, { vote: true })}</article>
    <aside class="projection"><h3>${icone('ecran')}Écran de l'assistance</h3><div class="modes">${[['accueil', 'Ordre du jour'], ['point', 'Ce point'], ['cr', 'Texte du point'], ['noir', 'Écran noir']].map(([m, t]) => html`<button data-a="mode" data-m="${m}" aria-pressed="${pr.mode === m && (!['point', 'cr'].includes(m) || pr.point_id === p.id)}">${t}</button>`)}</div>
      ${docs.length ? html`<h4>Documents de ce point</h4><ul>${docs.map(document_)}</ul>` : ''}${docs.length < a.annexes.length ? html`<details data-cle="autres${docs.length ? '' : '-tous'}" ${!docs.length && innerWidth > 1240 ? brut('open') : ''}><summary>${docs.length ? 'Autres documents' : 'Documents'} (${a.annexes.length - docs.length})</summary><ul>${a.annexes.filter((x) => x.point_id !== p.id).map(document_)}</ul></details>` : ''}<button class="btn" data-a="ecran">Ouvrir l'écran de projection</button></aside></div>`;
}
// Sur tablette et téléphone, les commandes de projection sont au-dessus du point : on revient jusqu'à elles.
const enHaut = () => document.querySelector(innerWidth > 1240 ? '.point-courant' : '.conduite')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
const montrer = async (id) => { await vider(); E.point = +id; appliquer(E.ag); enHaut(); };
const seance = (action, corps = {}) => agir('POST', '/seance', { action, ...corps });

export const actions = {
  ...blocs, ...texte,
  'ouvrir-seance': async () => {
    const e = E.ag.effectifs, alertes = [!E.ag.regles.verifiees && 'les règles de vote n\'ont pas été confirmées d\'après les statuts en vigueur', !e.voix && 'aucun votant n\'est pointé présent', e.voix && !e.quorum && E.ag.regles.quorum !== 'aucun' && `le quorum n'est pas atteint (${e.voix} voix pour ${e.requis} requises)`].filter(Boolean);
    if (alertes.length && !await confirmer('Ouvrir la séance ?', `Attention : ${alertes.join(' ; ')}.`, { action: 'Ouvrir quand même' })) return;
    if (await seance('ouvrir')) { const p = E.ag.points[0]; E.point = p.id; await agir('POST', `/points/${p.id}/conduite`, { action: 'demarrer' }); toast(`Séance ouverte à ${heure(E.ag.seance.debut)}`); }
  },
  's-suspendre': () => seance('suspendre'), 's-reprendre': () => seance('reprendre'), 's-rouvrir': () => seance('rouvrir'),
  's-lever': async () => {
    const r = E.ag.points.filter((p) => p.statut !== 'reporte').flatMap((p) => p.blocs).filter((b) => b.contenu.etat === 'a_voter').length, p = E.ag.points.filter((x) => x.statut === 'a_venir').length;
    if (await confirmer('Lever la séance ?', `L'heure de clôture est enregistrée maintenant.${r ? ` ${pluriel(r, 'résolution')} sans résultat.` : ''}${p ? ` ${pluriel(p, 'point')} non abordé${p > 1 ? 's' : ''}.` : ''} Les textes restent modifiables jusqu'à la signature.`, { action: 'Lever la séance' })) { if (await seance('lever')) toast(`Séance levée à ${heure(E.ag.seance.fin)}`); }
  },
  'corriger-heure': async (b) => { const c = b.dataset.c, v = await fenetre({ titre: c === 'fin' ? 'Corriger l\'heure de clôture' : 'Corriger l\'heure d\'ouverture', contenu: html`<p>L'heure enregistrée automatiquement (${heure(E.ag.seance[c])}) reste au journal, avec le motif.</p><div class="grille"><label class="champ"><span>Heure exacte</span><input type="time" name="heure" value="${hhmm(E.ag.seance[c])}" required></label></div><label class="champ"><span>Motif</span><input name="motif" required minlength="3"></label>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Corriger', genre: 'principal', valide: true }], valider: async (x) => { await vider(); return api('POST', chemin('/seance'), { action: 'corriger_heure', champ: c, ...x }); } }); if (v) appliquer(v); },
  'voir-point': (b) => montrer(b.dataset.id), 'aller-point': (t) => montrer(t.value),
  demarrer: (b) => agir('POST', `/points/${b.dataset.id}/conduite`, { action: 'demarrer' }),
  suivant: async (b) => { const i = E.ag.points.findIndex((p) => p.id === +b.dataset.id), n = E.ag.points.slice(i + 1).find((p) => p.statut === 'a_venir'); if (!await agir('POST', `/points/${b.dataset.id}/conduite`, { action: 'terminer' })) return; if (n) { E.point = n.id; await agir('POST', `/points/${n.id}/conduite`, { action: 'demarrer' }); enHaut(); } },
  reporter: (b) => agir('POST', `/points/${b.dataset.id}/conduite`, { action: 'reporter' }), 'remettre-point': (b) => agir('POST', `/points/${b.dataset.id}/conduite`, { action: 'reprendre' }),
  mode: async (b) => { await vider(); await projeter({ mode: b.dataset.m, ...(['point', 'cr'].includes(b.dataset.m) ? { point_id: courant().id } : {}) }); },
  lire: (b) => ouvrirAnnexe(+b.dataset.id), 'projeter-annexe': (b) => ouvrirAnnexe(+b.dataset.id, true),
};
