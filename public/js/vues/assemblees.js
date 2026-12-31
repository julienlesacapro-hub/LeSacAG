// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Liste des assemblées et création : depuis une convocation, un dossier de séance, une assemblée précédente ou à blanc.
import { api, html, icone, fenetre, choisirFichier, dateFr, toast, pluriel, brut } from '../noyau.js';

export const TYPES = [['ago', 'Ordinaire'], ['age', 'Extraordinaire'], ['mixte', 'Mixte'], ['autre', 'Autre']];
export const STATUTS = { preparation: 'En préparation', en_seance: 'En séance', suspendue: 'Suspendue', levee: 'À signer', final: 'Compte rendu définitif', archivee: 'Retirée' };
export const NOMS = { ago: 'Assemblée générale ordinaire', age: 'Assemblée générale extraordinaire', mixte: 'Assemblée générale mixte', autre: 'Assemblée générale' };
let liste = [];
export async function charger() { liste = await api('GET', '/api/assemblees'); }

export function rendre() {
  const depart = !liste.length;
  return html`<header class="tete"><div><h1>Assemblées générales</h1></div><div class="actions">${depart ? '' : html`<button class="btn" data-a="importer">${icone('dossier')}Ouvrir un dossier de séance</button><button class="btn principal" data-a="nouvelle">${icone('plus')}Nouvelle assemblée</button>`}</div></header>
  ${depart ? html`<section class="depart"><h2>Préparez votre première assemblée</h2><div class="choix">
      <button class="depot" data-a="convocation">${icone('document', 28)}<b>Partir de la convocation</b><span>Word ou PDF. La date, le lieu et l'ordre du jour sont lus, et chaque point reçoit des paragraphes à compléter.</span></button>
      <button data-a="importer">${icone('dossier', 28)}<b>Ouvrir un dossier de séance</b><span>Fichier .zip préparé avec LeSacAG : textes, résolutions et annexes.</span></button>
      <button data-a="blanc">${icone('plus', 28)}<b>Commencer à blanc</b><span>Vous saisissez la date et les points vous-même.</span></button></div></section>`
    : html`<ul class="assemblees">${liste.map((a) => html`<li><a href="#/ag/${a.id}"><time>${a.date ? html`<b>${a.date.slice(8)}</b><span>${new Date(`${a.date}T00:00Z`).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</span>` : html`<span>Date à fixer</span>`}</time>
      <div><h2>${a.titre || NOMS[a.type]}</h2><p>${[a.lieu, pluriel(a.points, 'point'), pluriel(a.annexes, 'annexe')].filter(Boolean).join(' · ')}</p></div><span class="etat ${a.statut}">${STATUTS[a.statut]}</span>${icone('droite')}</a>${a.document_id ? html`<a class="btn" href="/api/documents/${a.document_id}?dl=1">${icone('telecharger')}PDF signé</a>` : ''}</li>`)}</ul>`}`;
}

async function depuisFichier(f) {
  if (!f) return;
  const ext = f.name.split('.').pop().toLowerCase();
  if (ext === 'zip') { await importer(f); return; }
  let a;
  if (ext === 'pdf') { const { lignesPdf } = await import('../visionneuse.js'); a = await api('POST', '/api/assemblees/analyser-texte', { lignes: await lignesPdf(f) }); } else a = await api('POST', `/api/assemblees/analyser?nom=${encodeURIComponent(f.name)}`, f, { fichier: true });
  await creer(a);
}
async function creer(a = null) {
  const lignes = (a?.points || []).join('\n');
  const id = await fenetre({ titre: a ? 'Vérifiez ce qui a été lu' : 'Nouvelle assemblée', large: true, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Créer l\'assemblée', genre: 'principal', valide: true }],
    contenu: html`${a?.avertissements?.length ? html`<p class="avis">${icone('alerte')}<span>${a.avertissements.join('. ')}.</span></p>` : ''}
      <div class="grille"><label class="champ"><span>Type</span><select name="type">${TYPES.map(([k, t]) => html`<option value="${k}" ${k === (a?.type || 'ago') ? brut('selected') : ''}>${t}</option>`)}</select></label>
      <label class="champ"><span>Date</span><input type="date" name="date" value="${a?.date || ''}"></label><label class="champ"><span>Heure</span><input type="time" name="heure" value="${a?.heure || ''}"></label></div>
      <label class="champ"><span>Lieu</span><input name="lieu" value="${a?.lieu || ''}"></label>
      <label class="champ"><span>Ordre du jour, un point par ligne</span><textarea name="points" rows="${Math.min(18, Math.max(6, (a?.points || []).length + 1))}">${lignes}</textarea><small>Les sous-thèmes entre parenthèses, séparés par des virgules, deviennent des paragraphes distincts.</small></label>`,
    valider: async (v) => { const points = v.points.split('\n').map((x) => x.trim()).filter(Boolean), c = { type: v.type, date: v.date || null, heure: v.heure || null, lieu: v.lieu }; return (await api('POST', '/api/assemblees', a ? { ...c, analyse: { ...a, ...c, points } } : { ...c, points })).id; } });
  if (id) location.hash = `#/ag/${id}`;
}
async function importer(f) {
  if (!f) return;
  toast('Ouverture du dossier…');
  const a = await api('POST', '/api/assemblees/importer', f, { fichier: true });
  location.hash = `#/ag/${a.id}`;
}
export const actions = {
  convocation: async () => depuisFichier((await choisirFichier('.docx,.pdf'))[0]),
  importer: async () => importer((await choisirFichier('.zip'))[0]),
  blanc: () => creer(),
  nouvelle: async () => {
    const r = await fenetre({ titre: 'Nouvelle assemblée', contenu: html`<p>Comment voulez-vous commencer ?</p>`, boutons: [{ nom: 'blanc', libelle: 'À blanc' }, { nom: 'copie', libelle: 'Reprendre une assemblée' }, { nom: 'convocation', libelle: 'Depuis une convocation', genre: 'principal' }] });
    if (r === 'convocation') await actions.convocation(); if (r === 'blanc') await creer();
    if (r === 'copie') {
      const id = await fenetre({ titre: 'Reprendre une assemblée', contenu: html`<label class="champ"><span>Assemblée de départ</span><select name="modele_id">${liste.map((a) => html`<option value="${a.id}">${a.titre || NOMS[a.type]}${a.date ? ` – ${dateFr(a.date, true)}` : ''}</option>`)}</select><small>L'ordre du jour, les règles de vote et le texte de la convocation sont repris. Les votes et les textes de séance ne le sont pas.</small></label><div class="grille"><label class="champ"><span>Type</span><select name="type">${TYPES.map(([k, t]) => html`<option value="${k}">${t}</option>`)}</select></label><label class="champ"><span>Date</span><input type="date" name="date"></label><label class="champ"><span>Heure</span><input type="time" name="heure"></label></div>`,
        boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Créer', genre: 'principal', valide: true }], valider: async (v) => (await api('POST', '/api/assemblees', { ...v, date: v.date || null, heure: v.heure || null })).id });
      if (id) location.hash = `#/ag/${id}`;
    }
  },
};
export const deposer = (fichiers) => depuisFichier(fichiers[0]);
