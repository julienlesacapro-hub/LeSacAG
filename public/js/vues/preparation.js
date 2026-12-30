// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Préparation : informations, règles de vote, ordre du jour et textes, convocation.
import { api, html, icone, fenetre, confirmer, choisirFichier, dateFr, pluriel, toast } from '../noyau.js';
import { E, agir, chemin, appliquer, vider, fige, saisie, zone, liste, case_, champ } from '../espace.js';
import { TYPES } from './assemblees.js';
import { editeurPoint, actions as blocs, MAJORITES, majoriteGenerale } from './blocs.js';
import { envoyer } from './cloture.js';
import { versPng } from '../visionneuse.js';
import { ouvrirDocument } from './annexes.js';
import { saisirSignature } from './signature.js';

const ouverts = new Set();
function delai() {
  const a = E.ag, d = a.convocation.date_envoi || (a.statut === 'preparation' ? new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }) : null); if (!a.date || !d) return '';
  const j = Math.round((Date.parse(a.date) - Date.parse(d)) / 864e5), min = a.regles.delai_convocation, limite = new Date(Date.parse(a.date) - min * 864e5).toISOString().slice(0, 10);
  const t = a.convocation.date_envoi ? `Convocation datée du ${dateFr(d, true)} : ${pluriel(j, 'jour')} avant l'assemblée, pour ${min} demandés.` : `Envoyée aujourd'hui, la convocation partirait ${pluriel(j, 'jour')} avant l'assemblée, pour ${min} demandés.`;
  return html`<p class="avis ${j < min ? '' : 'neutre'}">${icone(j < min ? 'alerte' : 'horloge')}<span>${t} Dernier jour d'envoi : ${dateFr(limite)}.</span></p>`;
}
export function rendre() {
  const a = E.ag, c = a.convocation;
  return html`<div class="colonnes"><div>
    <section class="bloc"><header><h2>Ordre du jour et textes</h2><p>${pluriel(a.points.length, 'point')}. Ouvrez un point pour modifier les paragraphes et les résolutions préparés.</p></header>
      <ol class="points">${a.points.map((p, i) => { const o = ouverts.has(p.id), r = p.blocs.filter((b) => b.type === 'resolution').length; return html`<li class="${o ? 'ouvert' : ''}"><div class="ligne-point"><button class="deplier" data-a="deplier" data-id="${p.id}" aria-expanded="${o}">${icone(o ? 'bas' : 'droite', 16)}<b>${i + 1}.</b><span>${p.titre}<small>${[r ? pluriel(r, 'résolution') : 'sans vote', a.annexes.filter((x) => x.point_id === p.id).map((x) => `annexe ${x.numero}`).join(', '), p.notes ? 'note' : ''].filter(Boolean).join(' · ')}</small></span></button>
        ${fige() ? '' : html`<span class="outils"><button class="btn-ic" data-a="monter" data-id="${p.id}" aria-label="Monter" ${i ? '' : html`disabled`}>${icone('haut', 16)}</button><button class="btn-ic" data-a="descendre" data-id="${p.id}" aria-label="Descendre" ${i < a.points.length - 1 ? '' : html`disabled`}>${icone('bas', 16)}</button><button class="btn-ic" data-a="supprimer-point" data-id="${p.id}" aria-label="Supprimer le point">${icone('corbeille', 16)}</button></span>`}</div>
        ${o ? html`<div class="contenu-point">${champ('Intitulé', saisie(`point:${p.id}:titre`, p.titre))}${champ('Précision affichée dans la convocation', saisie(`point:${p.id}:detail`, p.detail))}<div class="notes">${champ('Note de préparation (jamais imprimée ni projetée)', zone(`point:${p.id}:notes`, p.notes))}</div>${editeurPoint(p)}</div>` : ''}</li>`; })}</ol>
      ${fige() ? '' : html`<button class="btn" data-a="ajouter-point">${icone('plus')}Ajouter un point</button>`}<p class="aide">Mise en forme : **gras**, *italique*, « - » en début de ligne pour une puce, [entre crochets] pour ce qui reste à compléter.</p></section></div>
  <div><section class="bloc"><h2>Date et lieu</h2>${champ('Titre affiché (facultatif)', saisie('ag:titre', a.titre))}<div class="grille">${champ('Type', liste('ag:type', a.type, TYPES))}${champ('Date', saisie('ag:date', a.date, { type: 'date' }))}${champ('Heure', saisie('ag:heure', a.heure, { type: 'time' }))}</div>${champ('Lieu', zone('ag:lieu', a.lieu))}${champ('Accès à distance', saisie('ag:distanciel', a.distanciel, { placeholder: 'Aucun' }))}</section>
    <section class="bloc ${a.regles.verifiees ? '' : 'a-verifier'}"><h2>Règles de vote</h2><p>Ce sont les statuts <b>en vigueur le jour de l'assemblée</b> qui s'appliquent, pas le projet soumis au vote.</p>
      <div class="grille">${champ('Quorum', liste('regles:quorum', a.regles.quorum, [['aucun', 'Aucun'], ['quart', 'Un quart'], ['tiers', 'Un tiers'], ['moitie', 'La moitié'], ['deux_tiers', 'Deux tiers']]))}${champ('Majorité par défaut', liste('regles:majorite', a.regles.majorite, MAJORITES))}</div><div class="grille">${champ('Pouvoirs par mandataire', saisie('regles:pouvoirs_max', a.regles.pouvoirs_max, { type: 'number', min: 0, inputmode: 'numeric' }))}${champ('Délai de convocation (jours)', saisie('regles:delai_convocation', a.regles.delai_convocation, { type: 'number', min: 0, inputmode: 'numeric' }))}</div>${fige() ? '' : html`<p><button class="lien" data-a="majorite-generale">Appliquer cette majorité à toutes les résolutions à voter</button></p>`}${case_('regles:verifiees', a.regles.verifiees, 'Vérifié dans les statuts en vigueur')}</section>
    <section class="bloc"><h2>Convocation</h2>${delai()}${champ('Date de la convocation', saisie('convocation:date_envoi', c.date_envoi, { type: 'date' }))}${champ('Informations pratiques', zone('convocation:informations', c.informations))}${champ('Signataire', saisie('convocation:signataire', c.signataire))}
      <p>${c.signee ? 'Signature enregistrée pour la convocation.' : 'Convocation non signée.'} ${fige() ? '' : html`<button class="lien" data-a="signer-convocation">${c.signee ? 'Refaire' : 'Signer'}</button>${c.signee ? html` · <button class="lien" data-a="effacer-convocation">Effacer</button>` : ''}`}</p>
      <div class="actions"><button class="btn" data-a="voir-convocation">${icone('document')}Aperçu PDF</button>${a.statut === 'preparation' ? html`<button class="btn principal" data-a="envoyer-convocation">${icone('envoyer')}Envoyer aux membres</button>` : ''}</div></section>
    <section class="bloc"><h2>En-tête du document</h2><p>En-tête de départ. Les votes sur le logo, le siège ou le nom le modifient ensuite d'eux-mêmes.</p>${a.entete.logo ? html`<img class="logo-entete" src="/api/logo/${a.entete.logo.empreinte}.${a.entete.logo.ext}" alt="Logo de départ">` : ''}${champ('Nom', saisie('entete:nom', a.entete.nom))}${champ('Titre complet', zone('entete:titre', a.entete.titre))}${champ('Adresse', zone('entete:adresse', a.entete.adresse))}${champ('Ville', saisie('entete:ville', a.entete.ville))}<button class="btn" data-a="logo-depart">${icone('image')}${a.entete.logo ? 'Changer le logo de départ' : 'Ajouter un logo de départ'}</button></section>
    <section class="bloc discret"><button class="btn" data-a="exporter">${icone('telecharger')}Exporter le dossier</button><button class="btn danger" data-a="archiver">${icone('corbeille')}Retirer l'assemblée</button></section></div></div>`;
}
const ordre = (id, d) => { const ids = E.ag.points.map((p) => p.id), i = ids.indexOf(id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; return agir('PUT', '/points/ordre', { ids }); };
export const actions = {
  ...blocs,
  deplier: async (b) => { const id = +b.dataset.id; if (ouverts.has(id)) ouverts.delete(id); else ouverts.add(id); await vider(); appliquer(E.ag); },
  monter: (b) => ordre(+b.dataset.id, -1), descendre: (b) => ordre(+b.dataset.id, 1),
  'ajouter-point': async () => { const v = await fenetre({ titre: 'Ajouter un point', contenu: html`<label class="champ"><span>Intitulé</span><input name="titre" required></label><p class="note">Seules les questions inscrites à l'ordre du jour de la convocation peuvent être mises en délibération. Un point ajouté après l'envoi impose une nouvelle convocation.</p>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Ajouter', genre: 'principal', valide: true }] }); if (v && await agir('POST', '/points', v)) { ouverts.add(E.ag.points.at(-1).id); appliquer(E.ag); } },
  'supprimer-point': async (b) => { const p = E.ag.points.find((x) => x.id === +b.dataset.id); if (await confirmer('Supprimer ce point ?', `« ${p.titre} » et ses paragraphes seront retirés.`, { action: 'Supprimer', genre: 'danger' })) await agir('DELETE', `/points/${p.id}`); },
  'majorite-generale': async () => { await vider(); await majoriteGenerale(E.ag.regles.majorite); toast('Majorité appliquée aux résolutions qui ne sont pas encore votées'); },
  'voir-convocation': async () => { await vider(); ouvrirDocument(chemin('/convocation.pdf'), 'Convocation'); },
  'signer-convocation': async () => { const s = await saisirSignature('Signature de la convocation', E.ag.convocation.signataire); if (s) await agir('PATCH', '', { convocation: { signature: s } }); },
  'effacer-convocation': () => agir('PATCH', '', { convocation: { signature: null } }),
  'envoyer-convocation': async () => { await vider(); await envoyer('convocation'); },
  'logo-depart': async () => { const [f] = await choisirFichier('image/png,image/jpeg,image/svg+xml,image/webp'); if (!f) return; await api('POST', '/api/association/logo', await versPng(f), { fichier: true }); await agir('PATCH', '', { entete: { reprendre_logo: true } }); toast('Logo de départ enregistré'); },
  exporter: async () => { await vider(); location.href = chemin('/export'); },
  archiver: async () => { const v = await fenetre({ titre: 'Retirer cette assemblée ?', contenu: html`<p>Elle disparaît de la liste. Ses données restent dans la base et le journal.</p><label class="champ"><span>Motif</span><input name="motif" required minlength="3"></label>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Retirer', genre: 'danger', valide: true }], valider: async (x) => { await vider(); await api('POST', chemin('/archiver'), x); return true; } }); if (v) location.hash = '#/'; },
};
