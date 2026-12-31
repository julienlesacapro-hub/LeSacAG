// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Relecture du compte rendu, tel qu'il sera imprimé. Toucher un passage l'ouvre pour correction.
import { api, html, icone, fenetre, pluriel } from '../noyau.js';
import { E, chemin, appliquer, vider, fige, projeter, champ, zone, saisie } from '../espace.js';
import { documentHtml } from '../rendu.js';
import { bloc } from './blocs.js';
import { ouvrirDocument } from './annexes.js';

let cr = null, rev = null, enCours = false;
export async function charger() { cr = await api('GET', chemin('/cr')); rev = E.ag.contenu_empreinte; }
export function rendre() {
  if (rev !== E.ag.contenu_empreinte && !enCours) { enCours = true; charger().then(() => { enCours = false; appliquer(E.ag); }, () => { enCours = false; }); }
  if (!cr) return html`<p class="vide">Chargement…</p>`;
  const a = E.ag, m = cr.a_completer;
  return html`<div class="relecture"><aside><div class="actions"><button class="btn principal" data-a="pdf">${icone('document')}Aperçu PDF</button><button class="btn" data-a="projeter-cr">${icone('ecran')}Projeter</button></div>
    <section class="bloc"><h2>${m.length ? `${pluriel(m.length, 'mention')} à compléter` : 'Aucune mention à compléter'}</h2>${m.length ? html`<p>Touchez une ligne pour y aller.</p><ul class="mentions" data-defil="mentions">${m.map((x) => html`<li><button data-a="aller" data-bloc="${x.bloc || ''}" data-point="${x.point || ''}">${x.mention}</button></li>`)}</ul>` : ''}</section>
    <section class="bloc"><h2>Présentation</h2>${champ('Titre du document', saisie('regles:titre_document', a.regles.titre_document), 'Exemple : « Compte rendu valant procès-verbal »')}${champ('Texte ajouté avant les signatures', zone('convocation:cloture', a.convocation.cloture, { placeholder: 'Facultatif' }))}</section></aside>
    <div class="feuille ${fige() ? '' : 'editable'}">${documentHtml(cr)}</div></div>`;
}
export function apres(z) {
  if (fige()) return;
  z.querySelectorAll('.feuille [data-bloc]').forEach((x) => { x.tabIndex = 0; x.setAttribute('role', 'button'); x.addEventListener('click', () => corriger(+x.dataset.bloc)); x.addEventListener('keydown', (e) => { if (e.key === 'Enter') corriger(+x.dataset.bloc); }); });
}
async function corriger(id) {
  const b = bloc(id), c = b.contenu, votee = c.etat === 'votee';
  if (votee) { await fenetre({ titre: c.intitule, contenu: html`<p>Cette résolution est votée : son texte est figé. Pour le corriger, ouvrez l'onglet Séance et choisissez « Corriger le vote ».</p>`, boutons: [{ nom: 'annuler', libelle: 'Fermer' }] }); return; }
  const v = await fenetre({ titre: b.type === 'texte' ? 'Corriger le paragraphe' : 'Corriger la résolution', large: true, contenu: html`${b.type === 'resolution' ? html`<label class="champ"><span>Intitulé</span><input name="intitule" value="${c.intitule}"></label>` : ''}<label class="champ"><span>Texte</span><textarea name="texte" rows="9" autofocus spellcheck="true">${c.texte}</textarea><small>**gras**, *italique*, « - » en début de ligne pour une puce.</small></label>`,
    boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Enregistrer', genre: 'principal', valide: true }], valider: (x) => api('PATCH', chemin(`/blocs/${id}`), { rev: b.rev, contenu: x }) });
  if (v) appliquer(v);
}
export const actions = {
  pdf: async () => { await vider(); const d = E.ag.statut === 'final' && E.ag.documents.find((x) => x.type === 'cr'); ouvrirDocument(d ? `/api/documents/${d.id}` : chemin('/cr.pdf'), d ? 'Compte rendu définitif' : 'Projet de compte rendu'); },
  'projeter-cr': async () => { await vider(); await projeter({ mode: 'cr', point_id: null }); },
  aller: (b) => { if (b.dataset.bloc) { const x = document.querySelector(`.feuille [data-bloc="${b.dataset.bloc}"]`); x?.scrollIntoView({ block: 'center' }); if (!fige()) corriger(+b.dataset.bloc); } else { const t = [...document.querySelectorAll('.feuille .manque')].find((m) => m.textContent === b.textContent); t?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } },
};
