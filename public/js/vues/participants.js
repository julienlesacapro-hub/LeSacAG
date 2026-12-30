// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Feuille de présence : pointage, pouvoirs, quorum, fonctions.
import { html, icone, fenetre, heure, pluriel, brut } from '../noyau.js';
import { E, agir, fige } from '../espace.js';
import { fiche, CATEGORIES } from './membres.js';

const PRESENCES = [['present', 'Présent'], ['represente', 'Représenté'], ['excuse', 'Excusé'], ['absent', 'Absent']];
let filtre = '';
const plat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function jauge() {
  const e = E.ag.effectifs, q = E.ag.regles.quorum === 'aucun', p = e.inscrits ? Math.min(100, (e.voix / e.inscrits) * 100) : 0, s = e.inscrits ? (e.requis / e.inscrits) * 100 : 0;
  return html`<div class="jauge ${e.quorum || q ? 'oui' : ''}"><p><b>${e.voix}</b> voix sur ${e.inscrits} <span>${q ? 'aucun quorum requis' : e.quorum ? 'quorum atteint' : `quorum : ${e.requis}, il manque ${pluriel(Math.max(0, e.requis - e.voix), 'voix', 'voix')}`}</span></p><div class="piste" role="img" aria-label="${e.voix} voix sur ${e.inscrits}"><i style="width:${p}%"></i>${q ? '' : html`<u style="left:${s}%"></u>`}</div><p class="note">${pluriel(e.presents, 'votant présent', 'votants présents')}, ${pluriel(e.representes, 'pouvoir valable', 'pouvoirs valables')}${e.autres_presents ? `, ${pluriel(e.autres_presents, 'présent sans droit de vote', 'présents sans droit de vote')}` : ''}</p></div>`;
}
export function rendre() {
  const a = E.ag, mandats = a.effectifs.mandats, vus = a.participants.filter((p) => plat(`${p.nom} ${p.fonction}`).includes(plat(filtre))), c = a.seance.constat;
  return html`<div class="barre-onglet">${jauge()}<div class="actions">${fige() ? '' : html`<button class="btn" data-a="feuille">${icone('ok')}Tous présents</button><button class="btn principal" data-a="nouveau">${icone('plus')}Ajouter un participant</button>`}</div></div>
  ${a.effectifs.anomalies.map((x) => html`<p class="avis">${icone('alerte')}<span>${x.message}</span></p>`)}
  ${c ? html`<p class="avis neutre">${icone('info')}<span>Constat inscrit au compte rendu : ${c.voix} voix sur ${c.inscrits} à l'ouverture de la séance. ${c.voix !== a.effectifs.voix && !fige() ? html`<button class="lien" data-a="recompter">Remplacer par l'effectif actuel (${a.effectifs.voix} voix)</button>` : ''}</span></p>` : ''}
  ${a.participants.length ? html`${a.participants.length > 12 ? html`<label class="recherche">${icone('membres')}<input type="search" id="filtre-part" value="${filtre}" placeholder="Rechercher" data-i="filtrer" aria-label="Rechercher un participant"></label>` : ''}
  <ul class="participants" id="liste-part">${lignes(vus, mandats)}</ul>` : html`<p class="vide">Aucun participant. Ajoutez les membres ici, ou importez votre liste dans <a href="#/membres">Membres</a> : elle est reprise automatiquement.</p>`}`;
}
const lignes = (l, mandats) => l.map((p) => html`<li class="${p.presence}"><div class="qui"><b>${p.nom}</b><span>${[p.fonction, CATEGORIES[p.categorie] === 'Membre actif' ? null : CATEGORIES[p.categorie]].filter(Boolean).join(' · ')}${p.votant ? '' : html` <em>sans droit de vote</em>`}${mandats[p.membre_id] ? html` <em class="porte">porte ${pluriel(mandats[p.membre_id].length, 'pouvoir')}</em>` : ''}${p.depart ? html` <em>parti à ${heure(p.depart)}</em>` : ''}</span></div>
  <div class="segments" role="group" aria-label="Présence de ${p.nom}">${PRESENCES.filter(([k]) => k !== 'represente' || p.votant).map(([k, t]) => html`<button data-a="pointer" data-id="${p.membre_id}" data-v="${k}" aria-pressed="${p.presence === k}" ${fige() ? brut('disabled') : ''}>${t}</button>`)}</div>
  <div class="plus">${p.presence === 'represente' ? html`<select data-ch="mandataire" data-id="${p.membre_id}" aria-label="Mandataire de ${p.nom}" ${fige() ? brut('disabled') : ''}><option value="">Mandataire…</option>${E.ag.participants.filter((x) => x.votant && x.membre_id !== p.membre_id && x.presence !== 'represente').map((x) => html`<option value="${x.membre_id}" ${x.membre_id === p.mandataire_id ? brut('selected') : ''}>${x.nom}</option>`)}</select>` : ''}${p.presence === 'present' && E.ag.seance.debut && !fige() ? html`<button class="lien" data-a="depart" data-id="${p.membre_id}">${p.depart ? 'Annuler le départ' : 'Départ'}</button>` : ''}${fige() ? '' : html`<button class="btn-ic" data-a="details" data-id="${p.membre_id}" aria-label="Fonction et droit de vote de ${p.nom}">${icone('crayon', 16)}</button>`}</div></li>`);

export const actions = {
  pointer: (b) => { const p = E.ag.participants.find((x) => x.membre_id === +b.dataset.id); return agir('PATCH', `/participants/${b.dataset.id}`, { presence: p.presence === b.dataset.v ? 'attendu' : b.dataset.v }); },
  mandataire: (t) => agir('PATCH', `/participants/${t.dataset.id}`, { mandataire_id: t.value || null }),
  depart: (b) => agir('PATCH', `/participants/${b.dataset.id}`, { parti: !E.ag.participants.find((x) => x.membre_id === +b.dataset.id).depart }),
  recompter: () => agir('POST', '/quorum', {}),
  feuille: async () => { for (const p of E.ag.participants.filter((x) => x.presence === 'attendu')) await agir('PATCH', `/participants/${p.membre_id}`, { presence: 'present' }); },
  nouveau: async () => { const m = await fiche(); if (m?.id) await agir('POST', '/participants', { membre_id: m.id }); },
  details: async (b) => { const p = E.ag.participants.find((x) => x.membre_id === +b.dataset.id), v = await fenetre({ titre: p.nom, contenu: html`<label class="champ"><span>Fonction inscrite au compte rendu</span><input name="fonction" value="${p.fonction || ''}"></label><label class="case"><input type="checkbox" name="votant" ${p.votant ? brut('checked') : ''}><span>Dispose du droit de vote à cette assemblée</span></label><p class="note">${E.ag.statut === 'preparation' ? 'Avant l\'ouverture, ces informations suivent la fiche du membre (page Membres).' : 'La modification est inscrite au journal.'}</p>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Enregistrer', genre: 'principal', valide: true }] }); if (v) await agir('PATCH', `/participants/${p.membre_id}`, v); },
  filtrer: (t) => { filtre = t.value; document.getElementById('liste-part').innerHTML = html`${lignes(E.ag.participants.filter((p) => plat(`${p.nom} ${p.fonction}`).includes(plat(filtre))), E.ag.effectifs.mandats)}`.s; },
};
