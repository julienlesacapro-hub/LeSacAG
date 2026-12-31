// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// État de l'assemblée ouverte : lecture, enregistrement automatique des champs, synchronisation entre appareils.
import { api, html, echec, toast, fenetre, brut, echapper, CLIENT, ErreurApi } from './noyau.js';
import { requeteDe } from './cles.js';

export const E = { ag: null, onglet: 'preparation', point: null, votes: new Map(), brouillons: new Map(), etat: 'ok' };
// Assemblée mixte : intertitre à afficher avant un point, s'il ouvre une nouvelle partie.
export const PARTIES = [['', 'Ouverture de la séance'], ['extraordinaire', 'Partie extraordinaire'], ['ordinaire', 'Partie ordinaire']];
export const mixte = () => E.ag.type === 'mixte';
export const debutDePartie = (i) => { const l = E.ag.points, x = l[i].partie || ''; return mixte() && l.some((p) => p.partie) && (!i || (l[i - 1].partie || '') !== x) ? (x || !i ? PARTIES.find(([k]) => k === x)[1] : 'Autres points') : null; };
export const chemin = (suite = '') => `/api/assemblees/${E.ag.id}${suite}`;
export const fige = () => ['final', 'archivee'].includes(E.ag.statut);

let redessiner = () => {}, source = null, attente = null, minuteurs = new Map(), file = Promise.resolve();
export const surDessin = (f) => { redessiner = f; };

export async function ouvrir(id) {
  if (E.ag?.id === id) return;
  fermer();
  E.ag = await api('GET', `/api/assemblees/${id}`);
  E.point = E.ag.point_courant || E.ag.points[0]?.id || null;
  source = new EventSource(`/api/assemblees/${id}/flux`);
  source.onmessage = (m) => { const d = JSON.parse(m.data); if (d.bonjour) { if (E.perdu) { E.perdu = false; relire(); } return; } if (d.par === CLIENT) return; if (d.etat && E.ag) { E.ag.projection = d.etat; redessiner(); return; } clearTimeout(attente); attente = setTimeout(relire, 120); };
  source.onerror = () => { E.perdu = true; indicateur(); };
}
export function fermer() { source?.close(); source = null; E.ag = null; E.point = null; E.votes.clear(); E.brouillons.clear(); }
export async function relire() { if (!E.ag) return; const id = E.ag.id; try { const a = await api('GET', `/api/assemblees/${id}`); if (E.ag?.id === id) appliquer(a); } catch (e) { echec(e); } }
export function appliquer(a) { if (a?.id && a.points) { E.ag = a; if (!a.points.some((p) => p.id === E.point)) E.point = a.points[0]?.id || null; } indicateur(); redessiner(); return a; }

// Action ponctuelle (vote, pointage…) : les textes en cours de saisie sont d'abord enregistrés.
export async function agir(methode, suite, corps) {
  await vider();
  try { return appliquer(await api(methode, chemin(suite), corps)); } catch (e) { echec(e); if (e.statut === 409) relire(); return null; }
}
export async function agirOuErreur(methode, suite, corps) { await vider(); return appliquer(await api(methode, chemin(suite), corps)); }

// ------------------------------------------------------------------ champs enregistrés automatiquement
// Clé : « objet:identifiant:propriété ». Le brouillon garde ce qui est tapé tant que le serveur ne l'a pas confirmé.
export const val = (cle, v) => (E.brouillons.has(cle) ? E.brouillons.get(cle).v : v ?? '');
const attr = (cle, o = {}) => brut(` data-champ="${cle}" ${Object.entries(o).filter(([, v]) => v !== false && v !== undefined && v !== null).map(([k, v]) => (v === true ? k : `${k}="${echapper(v)}"`)).join(' ')} ${fige() ? 'disabled' : ''}`);
export const saisie = (cle, v, o = {}) => html`<input type="${o.type || 'text'}"${attr(cle, { ...o, type: undefined })} value="${val(cle, v)}">`;
export const zone = (cle, v, o = {}) => html`<textarea rows="${o.rows || 1}"${attr(cle, { ...o, rows: undefined })}>${val(cle, v)}</textarea>`;
export const liste = (cle, v, options, o = {}) => html`<select${attr(cle, o)}>${options.map(([k, t]) => html`<option value="${k}" ${String(val(cle, v)) === String(k) ? brut('selected') : ''}>${t}</option>`)}</select>`;
export const case_ = (cle, v, libelle) => html`<label class="case"><input type="checkbox"${attr(cle)} ${val(cle, v) ? brut('checked') : ''}><span>${libelle}</span></label>`;
export const champ = (libelle, contenu, aide = '') => html`<label class="champ"><span>${libelle}</span>${contenu}${aide ? html`<small>${aide}</small>` : ''}</label>`;

const blocDe = (id) => E.ag.points.flatMap((p) => p.blocs).find((b) => b.id === +id);
function requete(cle, v) { const [m, suite, corps] = requeteDe(cle, v, E.brouillons.get(cle)?.rev); return [m, chemin(suite), corps]; }
export function saisir(cle, v, tout_de_suite = false) {
  const b = E.brouillons.get(cle);
  E.brouillons.set(cle, { v, rev: b?.rev ?? (cle.startsWith('bloc:') ? blocDe(cle.split(':')[1])?.rev : undefined) });
  E.etat = 'attente'; indicateur();
  clearTimeout(minuteurs.get(cle));
  minuteurs.set(cle, setTimeout(() => enregistrer(cle), tout_de_suite ? 0 : 800));
}
function enregistrer(cle) {
  clearTimeout(minuteurs.get(cle)); minuteurs.delete(cle);
  file = file.then(async () => {
    const b = E.brouillons.get(cle); if (!b || !E.ag) return;
    const envoye = b.v; E.etat = 'envoi'; indicateur();
    try {
      const a = await api(...requete(cle, envoye)), b2 = E.brouillons.get(cle);
      if (b2 && b2.v === envoye) E.brouillons.delete(cle);
      if (cle.startsWith('bloc:')) { const id = cle.split(':')[1]; E.ag = a; for (const [c, x] of E.brouillons) if (c.startsWith(`bloc:${id}:`)) x.rev = blocDe(id)?.rev; }
      E.etat = E.brouillons.size ? 'attente' : 'ok'; appliquer(a);
    } catch (e) {
      if (e.statut === 409 && e.details?.actuel) { await conflit(cle, e.details); return; }
      if (e.statut === 0) { E.etat = 'perdu'; indicateur(); minuteurs.set(cle, setTimeout(() => enregistrer(cle), 4000)); return; } // réseau coupé : le texte reste à l'écran et repart seul
      E.brouillons.delete(cle); E.etat = 'ok'; echec(e); relire();
    }
  });
  return file;
}
async function conflit(cle, d) {
  const [, id, k] = cle.split(':'), mien = E.brouillons.get(cle).v;
  const r = await fenetre({ titre: 'Ce paragraphe a été modifié sur un autre appareil', large: true, contenu: html`<div class="deux"><div><h3>Votre texte</h3><pre class="extrait">${mien}</pre></div><div><h3>Texte de l'autre appareil</h3><pre class="extrait">${d.actuel[k]}</pre></div></div>`,
    boutons: [{ nom: 'autre', libelle: 'Garder l\'autre texte' }, { nom: 'mien', libelle: 'Garder le mien', genre: 'principal' }] });
  if (r === 'mien') { E.brouillons.set(cle, { v: mien, rev: d.rev }); setTimeout(() => enregistrer(cle)); } else { for (const c of [...E.brouillons.keys()]) if (c.startsWith(`bloc:${id}:`)) E.brouillons.delete(c); E.etat = 'ok'; await relire(); }
}
export async function vider() { for (const c of [...E.brouillons.keys()]) enregistrer(c); await file; }

export function indicateur() {
  const i = document.getElementById('indicateur'); if (!i) return;
  const e = E.perdu ? 'perdu' : E.etat;
  i.dataset.etat = e; i.textContent = { ok: 'Enregistré', attente: 'Modification…', envoi: 'Enregistrement…', perdu: 'Hors connexion' }[e];
}
addEventListener('beforeunload', (e) => { if (E.brouillons.size) e.preventDefault(); });

// ------------------------------------------------------------------ projection
export const projeter = async (p) => { try { E.ag.projection = await api('PUT', chemin('/projection'), p); redessiner(); } catch (e) { echec(e); } };
let debit = null;
export const suivreProjection = (p) => { clearTimeout(debit); debit = setTimeout(() => projeter(p), 60); };
export { toast, ErreurApi };
