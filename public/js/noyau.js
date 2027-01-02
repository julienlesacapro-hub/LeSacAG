// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Socle de l'interface : gabarits HTML, appels au serveur, messages, fenêtres, formats.
import { mettreEnForme } from './casse.js';

export const CLIENT = `c${Math.random().toString(36).slice(2, 10)}`;

// ---------------------------------------------------------------- gabarits (toute valeur est échappée, sauf brut())
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const ECHAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };
export const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ECHAP[c]);
export const brut = (s) => new Html(s);
const rendre = (v) => (v instanceof Html ? v.s : Array.isArray(v) ? v.map(rendre).join('') : v === false || v === null || v === undefined || v === true ? '' : echapper(v));
// Un booléen n'affiche rien dans le texte, mais vaut « true » ou « false » dans un attribut aria.
export const html = (s, ...v) => new Html(s.reduce((a, x, i) => a + x + (i < v.length ? (typeof v[i] === 'boolean' && /aria-[a-z]+="$/.test(x) ? String(v[i]) : rendre(v[i])) : ''), ''));

const TRACES = {
  assemblee: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8.5 15l2.5 2.5 4.5-4.5', membres: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  reglages: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 7m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 17m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0', comptes: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4',
  plus: 'M12 5v14M5 12h14', ecran: 'M3 4h18v12H3zM8 20h8M12 16v4', plein: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', fermer: 'M6 6l12 12M18 6L6 18', gauche: 'M15 5l-7 7 7 7', droite: 'M9 5l7 7-7 7', haut: 'M6 15l6-6 6 6', bas: 'M6 9l6 6 6-6',
  corbeille: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', crayon: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', ok: 'M5 12.5l4.5 4.5L19 7', alerte: 'M12 4l9 16H3zM12 10v4M12 17.2v.1', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v5M12 8v.1',
  document: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5v.1', video: 'M4 6h11v12H4zM15 11l5-3v8l-5-3', page: 'M4 5h16v14H4zM4 9h16', envoyer: 'M3 12l18-8-7 17-3-7z', telecharger: 'M12 4v11M7 11l5 5 5-5M5 20h14', deposer: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  lecture: 'M7 4l13 8-13 8z', pause: 'M7 5h3v14H7zM14 5h3v14h-3z', horloge: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3.5 2', vote: 'M4 11h16v9H4zM8 11l3-7 5 2-2 5M8 15.5h8', signer: 'M3 19c4 0 4-10 7-10s0 8 3 8 2-4 4-4 1 3 4 3', cadenas: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', soleil: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5', sortir: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  transfert: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2', copier: 'M8 8h12v12H8zM4 16V4h12', liste: 'M9 6h11M9 12h11M9 18h11M4.5 6v.1M4.5 12v.1M4.5 18v.1', journal: 'M5 4h14v16H5zM9 4v16M12 9h4M12 13h4', dossier: 'M3 6h6l2 2h10v11H3z', drapeau: 'M5 21V4h12l-2 4 2 4H5',
};
export const icone = (n, t = 18) => brut(`<svg class="ic" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${TRACES[n] || ''}"/></svg>`);

// ---------------------------------------------------------------- serveur
export class ErreurApi extends Error { constructor(statut, message, details) { super(message); this.statut = statut; this.details = details; } }
export const evenements = new EventTarget();

export async function api(methode, chemin, corps, { fichier = false, progression } = {}) {
  const entetes = { 'X-Requested-With': 'lesacag', 'X-Client': CLIENT };
  if (corps !== undefined && !fichier) { entetes['Content-Type'] = 'application/json'; corps = JSON.stringify(corps); }
  if (progression) return envoyerAvecProgression(methode, chemin, corps, entetes, progression);
  let r;
  try { r = await fetch(chemin, { method: methode, headers: entetes, body: corps, credentials: 'same-origin', cache: 'no-store' }); } catch { throw new ErreurApi(0, 'Serveur injoignable : vérifiez que l\'application est toujours ouverte et que le Wi-Fi est actif'); }
  return lireReponse(r.status, await r.text());
}
function lireReponse(statut, t) {
  let j = null;
  try { j = t ? JSON.parse(t) : null; } catch { /* réponse non JSON */ }
  if (statut >= 200 && statut < 300) return j;
  if (statut === 401 || statut === 428) evenements.dispatchEvent(new CustomEvent('session', { detail: statut }));
  throw new ErreurApi(statut, j?.erreur || `Erreur ${statut}`, j?.details);
}
function envoyerAvecProgression(methode, chemin, corps, entetes, progression) {
  return new Promise((ok, ko) => {
    const x = new XMLHttpRequest();
    x.open(methode, chemin);
    for (const [k, v] of Object.entries(entetes)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && progression(e.loaded / e.total);
    x.onload = () => { try { ok(lireReponse(x.status, x.responseText)); } catch (e) { ko(e); } };
    x.onerror = () => ko(new ErreurApi(0, 'Envoi interrompu : serveur injoignable'));
    x.send(corps);
  });
}

// ---------------------------------------------------------------- messages et fenêtres
export function toast(message, genre = 'ok', duree = 4200) {
  let zone = document.getElementById('toasts');
  if (!zone) { zone = document.createElement('div'); zone.id = 'toasts'; zone.setAttribute('role', 'status'); zone.setAttribute('aria-live', 'polite'); document.body.append(zone); }
  const t = document.createElement('div');
  t.className = `toast ${genre}`; t.innerHTML = html`${icone(genre === 'ok' ? 'ok' : 'alerte')}<span>${message}</span>`.s;
  zone.append(t); setTimeout(() => t.remove(), genre === 'ok' ? duree : duree * 2);
}
export const echec = (e) => { if (e?.statut !== 401 && e?.statut !== 428) toast(e?.message || String(e), 'erreur'); if (!(e instanceof ErreurApi)) console.error(e); };

// Fenêtre modale : « contenu » peut contenir un formulaire ; « valider » reçoit ses valeurs et peut lever une erreur affichée sur place.
export function fenetre({ titre, contenu, large = false, boutons = [], valider, auMontage, classe = '' }) {
  const d = document.createElement('dialog');
  d.className = `fenetre ${large ? 'large' : ''} ${classe}`;
  d.innerHTML = html`<form method="dialog" novalidate><header><h2>${titre}</h2><button type="button" class="btn-ic" data-fermer aria-label="Fermer">${icone('fermer')}</button></header>
    <div class="corps">${contenu}</div><p class="erreur-form" role="alert" hidden></p>
    <footer>${boutons.map((b) => html`<button type="${b.valide ? 'submit' : 'button'}" class="btn ${b.genre || ''}" data-bouton="${b.nom}" ${b.valide ? '' : 'formnovalidate'}>${b.libelle}</button>`)}</footer></form>`.s;
  document.body.append(d);
  const form = d.querySelector('form'), err = d.querySelector('.erreur-form');
  return new Promise((ok) => {
    const fermer = (v) => { if (d.open) d.close(); d.remove(); ok(v); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); fermer(null); });
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-fermer]')) return fermer(null);
      const b = e.target.closest('[data-bouton]');
      if (b && b.type === 'button') fermer(b.dataset.bouton === 'annuler' ? null : b.dataset.bouton);
      return undefined;
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const mauvais = [...form.elements].find((x) => x.willValidate && !x.checkValidity());
      if (mauvais) { err.textContent = `${mauvais.labels?.[0]?.firstChild?.textContent?.trim() || 'Champ'} : ${mauvais.validationMessage}`; err.hidden = false; mauvais.focus(); return; }
      const b = d.querySelector('button[type=submit]'); if (b) b.disabled = true;
      try { const v = valeurs(form); fermer(valider ? (await valider(v, d)) ?? true : v); } catch (x) { err.textContent = x.message; err.hidden = false; if (!(x instanceof ErreurApi)) console.error(x); } finally { if (b) b.disabled = false; }
    });
    d.showModal();
    auMontage?.(d, fermer);
    if (!d.contains(document.activeElement) || document.activeElement.matches('[data-fermer]')) (d.querySelector('[autofocus]') || d.querySelector('.corps input:not([type=hidden]), .corps textarea, .corps select') || d.querySelector('footer .btn'))?.focus();
  });
}
// Prénom, NOM et courriel prennent leur forme en quittant le champ (data-casse), et au plus tard à l'enregistrement.
document.addEventListener('change', (e) => { if (e.target.dataset?.casse) mettreEnForme(e.target); }, true);
export const valeurs = (form) => { const v = {}; for (const x of form.elements) if (x.name) { if (x.dataset.casse) { mettreEnForme(x); v.mis_en_forme = true; } if (x.type === 'radio') { if (x.checked) v[x.name] = x.value; } else v[x.name] = x.type === 'checkbox' ? x.checked : x.value; } return v; };
export const confirmer = (titre, texte, { action = 'Confirmer', genre = 'principal' } = {}) => fenetre({ titre, contenu: html`<p>${texte}</p>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: action, genre, valide: true }], valider: () => true });

// ---------------------------------------------------------------- formats
const FUSEAU = 'Europe/Paris';
const f = (o) => new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, ...o });
export const dateFr = (d, court = false) => (d ? f({ timeZone: 'UTC', weekday: court ? undefined : 'long', day: 'numeric', month: court ? 'short' : 'long', year: 'numeric' }).format(new Date(`${d}T00:00:00Z`)) : '');
export const heure = (iso) => (iso ? f({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(':', ' h ') : '');
export const heureSec = (d = new Date()) => f({ hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);
export const dateHeure = (iso) => (iso ? f({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '');
export const hhmm = (iso) => (iso ? f({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '');
export const duree = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min ${String(s % 60).padStart(2, '0')}`; };
export const taille = (o) => (o > 1048576 ? `${(o / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);
export const pluriel = (n, un, plus) => `${n} ${n > 1 ? plus || `${un}s` : un}`;

// Texte enrichi des paragraphes : **gras**, *italique*, [mention à compléter].
export const riche = (s) => brut(echapper(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/\[([^\][\n]{1,300})\]/g, '<mark class="manque">[$1]</mark>'));

export async function copier(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* adresse http : méthode de secours */ }
  const z = document.createElement('textarea'); z.value = t; z.style.cssText = 'position:fixed;opacity:0'; (document.querySelector('dialog[open]') || document.body).append(z); z.select();
  const ok = document.execCommand('copy'); z.remove(); return ok;
}
export const choisirFichier = (accept, multiple = false) => new Promise((ok) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.style.display = 'none'; document.body.append(i); i.onchange = () => { ok([...i.files]); i.remove(); }; i.oncancel = () => { ok([]); i.remove(); }; i.click(); });
