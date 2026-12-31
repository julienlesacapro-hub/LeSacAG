// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Paragraphes et résolutions d'un point : édition, vote, effets sur l'en-tête. Partagé par Préparation, Séance et Compte rendu.
import { api, html, icone, fenetre, confirmer, brut, pluriel, heure } from '../noyau.js';
import { E, agir, chemin, appliquer, vider, fige, saisie, zone, liste, projeter, mixte } from '../espace.js';

export const MAJORITES = [['simple', 'Majorité simple'], ['deux_tiers', 'Deux tiers des suffrages'], ['trois_quarts', 'Trois quarts des suffrages'], ['absolue_voix', 'Majorité absolue des voix présentes'], ['unanimite', 'Unanimité']];
const ETATS = { a_voter: 'À voter', votee: 'Votée', ajournee: 'Ajournée', retiree: 'Retirée' };
export const point = (id) => E.ag.points.find((p) => p.id === +id);
export const bloc = (id) => E.ag.points.flatMap((p) => p.blocs).find((b) => b.id === +id);
const nomMembre = (id) => E.ag.participants.find((p) => p.membre_id === id)?.nom;

export function editeurPoint(p, { vote = false } = {}) {
  return html`<div class="blocs">${p.blocs.map((b, i) => (b.type === 'texte' ? texte(b, i, p) : resolution(b, i, p, vote)))}</div>
    ${fige() ? '' : html`<div class="ajouts"><button class="btn fin" data-a="ajouter-texte" data-id="${p.id}">${icone('plus')}Paragraphe</button><button class="btn fin" data-a="ajouter-resolution" data-id="${p.id}">${icone('vote')}Résolution à voter</button></div>`}`;
}
const outils = (b, i, p) => (fige() ? '' : html`<span class="outils">${i ? html`<button class="btn-ic" data-a="monter-bloc" data-id="${b.id}" aria-label="Monter">${icone('haut', 16)}</button>` : ''}${i < p.blocs.length - 1 ? html`<button class="btn-ic" data-a="descendre-bloc" data-id="${b.id}" aria-label="Descendre">${icone('bas', 16)}</button>` : ''}${b.contenu.etat === 'votee' ? '' : html`<button class="btn-ic" data-a="supprimer-bloc" data-id="${b.id}" aria-label="Supprimer">${icone('corbeille', 16)}</button>`}</span>`);
const manques = (s) => (String(s || '').match(/\[[^\][\n]{1,300}\]/g) || []).length;
const texte = (b, i, p) => html`<div class="paragraphe ${manques(b.contenu.texte) ? 'incomplet' : ''}" id="bloc-${b.id}">${zone(`bloc:${b.id}:texte`, b.contenu.texte, { 'aria-label': `Paragraphe ${i + 1}`, placeholder: 'Texte du compte rendu…', spellcheck: 'true' })}${outils(b, i, p)}</div>`;

function effetTexte(e) {
  if (e.type === 'bureau') return `${e.role === 'secretaire' ? 'Secrétaire' : 'Président'} de séance : ${nomMembre(e.membre_id) || 'à choisir'}`;
  if (e.type === 'siege') return `Nouveau siège : ${e.adresse ? e.adresse.replace(/\n/g, ', ') : 'à renseigner'}`;
  if (e.type === 'denomination') return `Nouveau nom : ${[e.nom, e.titre].filter(Boolean).join(' – ') || 'à renseigner'}`;
  const a = E.ag.annexes.find((x) => x.id === e.annexe_id); return `Nouveau logo : ${a ? `annexe ${a.numero} – ${a.titre}` : 'à choisir'}`;
}
const effetVide = (e) => (e.type === 'bureau' && !e.membre_id) || (e.type === 'siege' && !e.adresse) || (e.type === 'logo' && !e.annexe_id) || (e.type === 'denomination' && !e.nom && !e.titre);

// Documents que ce vote engage : adoptés, ils sont verrouillés dans la version votée.
const soumis = (b, p) => E.ag.annexes.filter((x) => x.point_id === p.id || b.documents?.includes(x.id));
function phraseDocuments(b) {
  const v = b.contenu.resultat?.documents, l = v ? v.map((d) => ({ n: E.ag.annexes.find((x) => x.id === d.annexe_id)?.numero, t: d.titre, version: d.version })) : E.ag.annexes.filter((x) => b.documents?.includes(x.id)).map((x) => ({ n: x.numero, t: x.titre, version: x.version }));
  return l.length ? html`<p class="soumis">${icone('document', 16)}${v ? 'Mis aux voix' : 'Soumis au vote'} : ${l.map((x) => `${x.n ? `annexe ${x.n}` : x.t}, version ${x.version}`).join(' ; ')}</p>` : '';
}

function resolution(b, i, p, vote) {
  const c = b.contenu, ouvert = c.etat === 'a_voter' && !fige(), bureau = c.mode === 'vote' && c.effets.find((e) => e.type === 'bureau');
  return html`<section class="resolution ${c.etat} ${c.resultat?.adopte ? 'oui' : 'non'}" id="bloc-${b.id}"><header><span class="etat ${c.etat}">${c.etat === 'votee' ? (c.resultat.adopte ? 'Adoptée' : c.resultat.egalite ? 'Égalité' : 'Rejetée') : ETATS[c.etat]}</span>${outils(b, i, p)}</header>
    ${ouvert ? html`${saisie(`bloc:${b.id}:intitule`, c.intitule, { class: 'intitule', 'aria-label': 'Intitulé de la résolution', placeholder: 'Intitulé de la résolution' })}${zone(`bloc:${b.id}:texte`, c.texte, { 'aria-label': 'Texte de la résolution', placeholder: 'Texte soumis au vote', spellcheck: 'true' })}` : html`<h4>${c.intitule}</h4>${c.texte.split('\n').map((x) => html`<p>${x}</p>`)}`}
    ${bureau && ouvert ? html`<label class="champ ligne"><span>Personne proposée</span><select data-ch="choisir-bureau" data-id="${b.id}"><option value="">Choisir parmi les participants…</option>${E.ag.participants.map((x) => html`<option value="${x.membre_id}" ${x.membre_id === bureau.membre_id ? brut('selected') : ''}>${x.nom}</option>`)}</select></label>` : ''}
    ${ouvert ? html`<details class="reglages-vote" data-cle="rv${b.id}"><summary>${[c.mode === 'choix' ? `Choix entre ${pluriel(c.options.length, 'option')}` : 'Pour / contre', c.majorite === 'relative' ? 'majorité relative' : MAJORITES.find(([k]) => k === c.majorite)[1].toLowerCase(), c.scrutin === 'secret' ? 'bulletin secret' : 'main levée'].join(' · ')}</summary><div class="grille">
      <label class="champ"><span>Forme du vote</span>${liste(`bloc:${b.id}:mode`, c.mode, [['vote', 'Pour / contre / abstention'], ['choix', 'Choix entre options ou candidats']])}</label><label class="champ"><span>Majorité</span>${liste(`bloc:${b.id}:majorite`, c.majorite, c.mode === 'choix' ? [...MAJORITES, ['relative', 'Majorité relative']] : MAJORITES)}</label><label class="champ"><span>Scrutin</span>${liste(`bloc:${b.id}:scrutin`, c.scrutin, [['main_levee', 'À main levée'], ['secret', 'À bulletin secret']])}</label>${c.mode === 'choix' ? html`<label class="champ petit"><span>Sièges</span>${saisie(`bloc:${b.id}:sieges`, c.sieges, { type: 'number', min: 1, inputmode: 'numeric' })}</label>` : ''}</div>
      ${c.mode === 'choix' ? html`<ul class="options">${c.options.map((o) => html`<li><input value="${o.libelle}" data-ch="libelle-option" data-id="${b.id}" data-o="${o.id}" aria-label="Libellé de l'option"><button class="btn fin" data-a="effets" data-id="${b.id}" data-o="${o.id}">${o.effets?.length ? 'Effet ✓' : 'Effet'}</button><button class="btn-ic" data-a="retirer-option" data-id="${b.id}" data-o="${o.id}" aria-label="Retirer l'option">${icone('fermer', 16)}</button></li>`)}</ul><button class="btn fin" data-a="ajouter-option" data-id="${b.id}">${icone('plus')}Option</button>` : ''}
      ${soumis(b, p).length ? html`<fieldset class="documents-vote"><legend>Documents soumis à ce vote</legend>${soumis(b, p).map((x) => html`<label class="case"><input type="checkbox" data-ch="document-vote" data-id="${b.id}" data-x="${x.id}" ${b.documents.includes(x.id) ? brut('checked') : ''}><span>Annexe ${x.numero} – ${x.titre}</span></label>`)}<small>Si la résolution est adoptée, ces documents sont verrouillés dans la version votée.</small></fieldset>` : ''}</details>` : ''}
    ${phraseDocuments(b)}
    ${c.mode === 'vote' ? html`<div class="effets">${c.effets.filter((e) => !(e.type === 'bureau' && ouvert)).map((e) => html`<span class="${effetVide(e) ? 'attention' : ''}">Si adoptée – ${effetTexte(e)}</span>`)}${ouvert && !bureau ? html`<button class="lien" data-a="effets" data-id="${b.id}">${c.effets.length ? 'Modifier les effets' : 'Ajouter un effet sur l\'en-tête'}</button>` : ''}</div>` : ''}
    ${vote ? panneauVote(b) : ''}</section>`;
}

// ------------------------------------------------------------------ vote
export function panneauVote(b) {
  const c = b.contenu, voix = E.ag.effectifs.voix, enSeance = ['en_seance', 'levee'].includes(E.ag.statut);
  if (c.etat === 'votee') return html`<div class="resultat-vote">${chiffres(c)}<p>${heure(c.resultat.ts)}, ${pluriel(c.resultat.voix_presentes, 'voix présente ou représentée', 'voix présentes ou représentées')}</p>${fige() ? '' : html`<div class="actions"><button class="btn" data-a="projeter-vote" data-id="${b.id}">${icone('ecran')}Projeter le résultat</button><button class="btn" data-a="annuler-vote" data-id="${b.id}">Corriger le vote</button></div>`}</div>`;
  if (fige()) return '';
  if (c.etat !== 'a_voter') return html`<div class="actions"><button class="btn" data-a="remettre" data-id="${b.id}">Remettre au vote</button></div>`;
  const s = E.votes.get(b.id) || {}, n = (k, libelle, v) => html`<label class="compte"><span>${libelle}</span><span class="pas"><button type="button" data-a="moins" data-id="${b.id}" data-k="${k}" aria-label="Retirer une voix : ${libelle}">−</button><input type="number" inputmode="numeric" min="0" max="${voix}" value="${v ?? ''}" placeholder="0" data-i="compter" data-id="${b.id}" data-k="${k}" id="v-${b.id}-${k}"><button type="button" data-a="plus" data-id="${b.id}" data-k="${k}" aria-label="Ajouter une voix : ${libelle}">+</button></span></label>`;
  const cles = c.mode === 'choix' ? c.options.map((o) => [`o:${o.id}`, o.libelle]) : [['pour', 'Pour'], ['contre', 'Contre']];
  return html`<div class="vote"><div class="comptes-vote">${[...cles, ['abstention', 'Abstention'], ['nuls', 'Blancs et nuls']].map(([k, t]) => n(k, t, s[k]))}</div>
    <p class="reste" id="reste-${b.id}">${reste(b)}</p>
    <div class="actions">${c.mode === 'vote' ? html`<button class="btn" data-a="tous-pour" data-id="${b.id}" ${enSeance ? '' : brut('disabled')}>Le reste est pour</button>` : ''}<button class="btn principal" data-a="voter" data-id="${b.id}" ${enSeance ? '' : brut('disabled')}>${icone('ok')}Enregistrer le vote</button><button class="btn" data-a="projeter-vote" data-id="${b.id}">${icone('ecran')}Projeter</button><button class="lien" data-a="ajourner" data-id="${b.id}">Ajourner</button><button class="lien" data-a="retirer" data-id="${b.id}">Retirer</button></div>${enSeance ? '' : html`<p class="note">Le vote s'ouvre avec la séance.</p>`}</div>`;
}
const somme = (b) => { const s = E.votes.get(b.id) || {}; return Object.values(s).reduce((t, x) => t + (+x || 0), 0); };
const reste = (b) => { const v = E.ag.effectifs.voix, t = somme(b); if (!v) return 'Aucune voix : pointez les présents dans l\'onglet Participants.'; if (b.contenu.mode === 'choix' && b.contenu.sieges > 1) return `${v} voix présentes ou représentées, jusqu'à ${v} par candidat`; return t > v ? `${t} voix saisies pour ${v} présentes ou représentées : corrigez le décompte` : `${pluriel(v, 'voix', 'voix')} présentes ou représentées, ${v - t} non comptée${v - t > 1 ? 's' : ''}`; };
const majReste = (b) => { const p = document.getElementById(`reste-${b.id}`); if (p) { p.textContent = reste(b); p.classList.toggle('erreur', somme(b) > E.ag.effectifs.voix && !(b.contenu.sieges > 1)); } };
const poser = (id, k, v) => { const s = { ...(E.votes.get(id) || {}) }; s[k] = v === '' ? '' : Math.max(0, +v || 0); E.votes.set(id, s); const i = document.getElementById(`v-${id}-${k}`); if (i && document.activeElement !== i) i.value = s[k] || ''; majReste(bloc(id)); };
const chiffres = (c) => { const r = c.resultat; const l = c.mode === 'choix' ? c.options.map((o) => [o.libelle, r.voix[o.id] || 0, r.retenus.includes(o.id) ? 'oui' : '']) : [['Pour', r.pour, 'oui'], ['Contre', r.contre, 'non'], ['Abstention', r.abstention, '']]; if (r.nuls) l.push(['Blancs et nuls', r.nuls, '']); return html`<dl>${l.map(([t, n, k]) => html`<div class="${k}"><dt>${t}</dt><dd>${n}</dd></div>`)}</dl>`; };

async function ordreBloc(id, d) { const p = E.ag.points.find((x) => x.blocs.some((b) => b.id === id)), ids = p.blocs.map((b) => b.id), i = ids.indexOf(id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; await agir('PUT', '/blocs/ordre', { ids }); }
async function modifierBloc(id, contenu) { await vider(); return appliquer(await api('PATCH', chemin(`/blocs/${id}`), { rev: bloc(id).rev, contenu })); }

export const actions = {
  'ajouter-texte': async (b) => { const p = +b.dataset.id, a = await agir('POST', `/points/${p}/blocs`, { type: 'texte', contenu: { texte: '' } }); if (a) document.querySelector(`[data-champ="bloc:${point(p).blocs.at(-1).id}:texte"]`)?.focus(); },
  'ajouter-resolution': async (b) => { const p = +b.dataset.id, a = await agir('POST', `/points/${p}/blocs`, { type: 'resolution', contenu: { intitule: '', texte: 'L\'assemblée générale ' } }); if (a) document.querySelector(`[data-champ="bloc:${point(p).blocs.at(-1).id}:intitule"]`)?.focus(); },
  'monter-bloc': (b) => ordreBloc(+b.dataset.id, -1), 'descendre-bloc': (b) => ordreBloc(+b.dataset.id, 1),
  'supprimer-bloc': async (b) => { const x = bloc(b.dataset.id), vide = !(x.contenu.texte || x.contenu.intitule); if (vide || await confirmer('Supprimer ce passage ?', (x.contenu.intitule || x.contenu.texte).slice(0, 160), { action: 'Supprimer', genre: 'danger' })) { for (const k of [...E.brouillons.keys()]) if (k.startsWith(`bloc:${x.id}:`)) E.brouillons.delete(k); await agir('DELETE', `/blocs/${x.id}`); } },
  // Choisir la personne met à jour l'effet et remplace « [Prénom NOM] » dans les textes du point.
  'choisir-bureau': async (t) => {
    const id = +t.dataset.id, b = bloc(id), membre = t.value ? +t.value : null, avant = nomMembre(b.contenu.effets.find((e) => e.type === 'bureau').membre_id) || '[Prénom NOM]', apres = nomMembre(membre) || '[Prénom NOM]', p = E.ag.points.find((x) => x.blocs.includes(b));
    for (const x of p.blocs.filter((y) => y.type === 'texte' && y.contenu.texte.includes(avant))) await modifierBloc(x.id, { texte: x.contenu.texte.replaceAll(avant, apres) });
    await modifierBloc(id, { texte: bloc(id).contenu.texte.replaceAll(avant, apres), effets: bloc(id).contenu.effets.map((e) => (e.type === 'bureau' ? { ...e, membre_id: membre } : e)) });
  },
  'ajouter-option': async (b) => { const c = bloc(b.dataset.id).contenu; await modifierBloc(+b.dataset.id, { options: [...c.options, { libelle: '', effets: [] }] }); [...document.querySelectorAll(`[data-ch=libelle-option][data-id="${b.dataset.id}"]`)].at(-1)?.focus(); },
  'retirer-option': (b) => modifierBloc(+b.dataset.id, { options: bloc(b.dataset.id).contenu.options.filter((o) => o.id !== b.dataset.o) }),
  'libelle-option': (t) => modifierBloc(+t.dataset.id, { options: bloc(t.dataset.id).contenu.options.map((o) => (o.id === t.dataset.o ? { ...o, libelle: t.value } : o)) }),
  'document-vote': (t) => { const x = +t.dataset.x, l = bloc(t.dataset.id).documents.filter((y) => y !== x); return modifierBloc(+t.dataset.id, { documents: t.checked ? [...l, x] : l }); },
  effets: (b) => fenetreEffet(+b.dataset.id, b.dataset.o),
  compter: (t) => poser(+t.dataset.id, t.dataset.k, t.value),
  plus: (b) => { const s = E.votes.get(+b.dataset.id) || {}; poser(+b.dataset.id, b.dataset.k, (+s[b.dataset.k] || 0) + 1); },
  moins: (b) => { const s = E.votes.get(+b.dataset.id) || {}; poser(+b.dataset.id, b.dataset.k, Math.max(0, (+s[b.dataset.k] || 0) - 1)); },
  'tous-pour': (b) => { const id = +b.dataset.id, s = E.votes.get(id) || {}; poser(id, 'pour', Math.max(0, E.ag.effectifs.voix - (+s.contre || 0) - (+s.abstention || 0) - (+s.nuls || 0))); },
  voter: async (b) => {
    const id = +b.dataset.id, s = E.votes.get(id) || {}, c = bloc(id).contenu;
    const corps = c.mode === 'choix' ? { voix: Object.fromEntries(c.options.map((o) => [o.id, +s[`o:${o.id}`] || 0])), abstention: +s.abstention || 0, nuls: +s.nuls || 0 } : { pour: +s.pour || 0, contre: +s.contre || 0, abstention: +s.abstention || 0, nuls: +s.nuls || 0 };
    if (await agir('POST', `/blocs/${id}/vote`, { action: 'enregistrer', ...corps })) E.votes.delete(id);
  },
  'annuler-vote': async (b) => { const id = +b.dataset.id, r = bloc(id).contenu; if (!await confirmer('Corriger ce vote ?', 'Le résultat est effacé et la résolution redevient modifiable. L\'ancien décompte reste au journal.', { action: 'Corriger' })) return; const v = r.resultat, s = r.mode === 'choix' ? { ...Object.fromEntries(Object.entries(v.voix).map(([k, n]) => [`o:${k}`, n])), abstention: v.abstention, nuls: v.nuls } : { pour: v.pour, contre: v.contre, abstention: v.abstention, nuls: v.nuls }; E.votes.set(id, s); await agir('POST', `/blocs/${id}/vote`, { action: 'annuler' }); },
  remettre: (b) => agir('POST', `/blocs/${b.dataset.id}/vote`, { action: 'annuler' }),
  ajourner: (b) => agir('POST', `/blocs/${b.dataset.id}/vote`, { action: 'ajourner' }), retirer: (b) => agir('POST', `/blocs/${b.dataset.id}/vote`, { action: 'retirer' }),
  'projeter-vote': async (b) => { await vider(); const id = +b.dataset.id; await projeter({ mode: 'vote', bloc_id: id, point_id: E.ag.points.find((p) => p.blocs.some((x) => x.id === id)).id }); },
};

async function fenetreEffet(id, option) {
  const c = bloc(id).contenu, source = option ? c.options.find((o) => o.id === option).effets || [] : c.effets, e = (t) => source.find((x) => x.type === t) || {};
  const images = E.ag.annexes.filter((a) => a.genre === 'image'), s = e('siege'), l = e('logo'), n = e('denomination'), b = e('bureau');
  const partie = (type, libelle, contenu) => html`<div class="effet"><label class="case"><input type="checkbox" name="on_${type}" ${source.some((x) => x.type === type) ? brut('checked') : ''}><span>${libelle}</span></label><div data-pour="${type}">${contenu}</div></div>`;
  const r = await fenetre({ titre: 'Effet sur le document', contenu: html`<p>Si ${option ? 'cette option est retenue' : 'la résolution est adoptée'}, le compte rendu change aussitôt. Corriger le vote rétablit l'état antérieur.</p>
    ${partie('siege', 'Changer l\'adresse du siège', html`<label class="champ"><span>Nouvelle adresse</span><textarea name="adresse" rows="3">${s.adresse || ''}</textarea></label><label class="champ"><span>Ville (pour « Toulon, le… »)</span><input name="ville" value="${s.ville || E.ag.entete.ville || ''}"></label>`)}
    ${partie('logo', 'Changer le logo', images.length ? html`<label class="champ"><span>Annexe portant le logo</span><select name="annexe_id">${images.map((a) => html`<option value="${a.id}" ${a.id === l.annexe_id ? brut('selected') : ''}>Annexe ${a.numero} – ${a.titre}</option>`)}</select></label>` : html`<p class="attention">Déposez d'abord le logo (image) dans l'onglet Annexes.</p>`)}
    ${partie('denomination', 'Changer le nom ou le titre de l\'association', html`<label class="champ"><span>Nom</span><input name="nom" value="${n.nom || ''}" placeholder="Laisser vide s'il ne change pas"></label><label class="champ"><span>Titre complet</span><textarea name="titre" rows="2" placeholder="Laisser vide s'il ne change pas">${n.titre || ''}</textarea></label>`)}
    ${partie('bureau', 'Désigner le bureau de séance', html`<label class="champ"><span>Rôle</span><select name="role"><option value="president">Président de séance</option><option value="secretaire" ${b.role === 'secretaire' ? brut('selected') : ''}>Secrétaire de séance</option></select></label><label class="champ"><span>Personne</span><select name="membre_id">${E.ag.participants.map((p) => html`<option value="${p.membre_id}" ${p.membre_id === b.membre_id ? brut('selected') : ''}>${p.nom}</option>`)}</select></label>`)}`,
    boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Enregistrer', genre: 'principal', valide: true }],
    auMontage: (d) => d.querySelectorAll('.effet').forEach((x) => { const k = x.querySelector('[type=checkbox]'), m = () => { x.querySelector('[data-pour]').hidden = !k.checked; }; k.onchange = m; m(); }) });
  if (!r) return;
  const effets = [r.on_siege && { type: 'siege', adresse: r.adresse, ville: r.ville }, r.on_logo && r.annexe_id && { type: 'logo', annexe_id: r.annexe_id }, r.on_denomination && { type: 'denomination', nom: r.nom, titre: r.titre }, r.on_bureau && r.membre_id && { type: 'bureau', role: r.role, membre_id: r.membre_id }].filter(Boolean);
  await modifierBloc(id, option ? { options: c.options.map((o) => (o.id === option ? { ...o, effets } : o)) } : { effets, ...(r.on_siege && r.adresse && c.texte.includes('[adresse]') ? { texte: c.texte.replaceAll('[adresse]', r.adresse.replace(/\s*\n\s*/g, ', ')) } : {}) });
}
export async function majoriteGenerale(majorite) {
  for (const p of E.ag.points) {
    const m = mixte() && p.partie !== 'extraordinaire' ? 'simple' : majorite;
    for (const b of p.blocs.filter((x) => x.type === 'resolution' && x.contenu.etat === 'a_voter' && x.contenu.mode === 'vote' && x.contenu.majorite !== m)) await modifierBloc(b.id, { majorite: m });
  }
}
