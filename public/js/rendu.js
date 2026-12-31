// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Transforme les éléments composés par le serveur (les mêmes que ceux du PDF) en page à l'écran.
import { html, riche, brut } from './noyau.js';

const lien = (n) => (n.bloc ? brut(` data-bloc="${+n.bloc}"`) : n.point ? brut(` data-point="${+n.point}"`) : '');

// Texte initial et texte amendé, cités tels quels, mots modifiés mis en évidence.
const cite = (l, balise) => l.map((x) => (x.m ? html`${brut(`<${balise}>`)}${x.t}${brut(`</${balise}>`)}` : x.t));
export const amendement = (a) => html`<div class="amendement"><b>${a.repere}</b>${a.avant !== null ? html`<p class="avant"><i>${a.apres === null ? 'Supprimé' : 'Texte initial'}</i>${cite(a.morceaux?.avant || [{ t: a.avant }], 'del')}</p>` : ''}${a.apres !== null ? html`<p class="apres"><i>${a.avant === null ? 'Ajouté' : 'Texte amendé'}</i>${cite(a.morceaux?.apres || [{ t: a.apres }], 'ins')}</p>` : ''}</div>`;

export function noeud(n) {
  switch (n.t) {
    case 'titre': return html`<h1 class="d-titre">${riche(n.texte)}${n.sous ? html`<small>${riche(n.sous)}</small>` : ''}</h1>`;
    case 'h1': return html`<h2 class="d-h1">${n.texte}</h2>`;
    case 'h2': return html`<h3 class="d-h2"${lien(n)}>${n.texte}</h3>`;
    case 'p': return html`<p class="${n.petit ? 'd-petit' : ''} ${n.italique ? 'd-it' : ''} ${n.centre ? 'd-c' : ''}"${lien(n)}>${riche(n.texte)}</p>`;
    case 'puces': return html`<ul${lien(n)}>${n.items.map((x) => html`<li>${riche(x)}</li>`)}</ul>`;
    case 'numeros': return html`<ol class="${n.gras ? 'd-gras' : ''}" start="${n.debut || 1}">${n.items.map((x) => html`<li>${riche(x)}</li>`)}</ol>`;
    case 'encadre': return html`<dl class="d-encadre">${n.lignes.map(([k, v]) => html`<div><dt>${k}</dt><dd>${riche(v)}</dd></div>`)}</dl>`;
    case 'table': return html`${n.titre ? html`<p class="d-tt">${n.titre}</p>` : ''}<div class="d-table"><table class="${n.petit ? 'd-petit' : ''}"><thead><tr>${n.colonnes.map((c) => html`<th>${c}</th>`)}</tr></thead><tbody>${n.lignes.map((l) => html`<tr>${l.map((c) => html`<td>${riche(c)}</td>`)}</tr>`)}</tbody></table></div>`;
    case 'amendements': return html`<section class="d-amend"${lien(n)}><h4>${n.titre}</h4><p class="d-petit">${n.versions}</p>${n.lignes.map(amendement)}</section>`;
    case 'resolution': return html`<section class="d-res ${n.etat === 'votee' ? (n.adopte ? 'oui' : 'non') : ''}"${lien(n)}><h4>Résolution n° ${n.numero} – ${n.intitule}</h4>${String(n.texte || '').split('\n').filter((x) => x.trim()).map((x) => html`<p>${riche(x)}</p>`)}<p class="d-resultat">${n.heure ? `${n.heure} – ` : ''}${riche(n.resultat)}</p></section>`;
    case 'droite': return html`<div class="d-droite">${n.lignes.map((l) => html`<p>${riche(l)}</p>`)}</div>`;
    case 'signatures': return html`<div class="d-sign">${[['Le président de séance', n.president, 'president'], ['Le secrétaire de séance', n.secretaire, 'secretaire']].map(([t, x, r]) => html`<div data-signature="${r}"><b>${t}</b><span>${riche(x)}</span></div>`)}</div>`;
    default: return html`<p class="d-petit d-it">Bon de pouvoir (imprimé dans le PDF)</p>`;
  }
}

export const enTete = (e) => html`<header class="d-entete">${e.logo_actuel ? html`<img src="/api/logo/${e.logo_actuel.empreinte}.${e.logo_actuel.ext}" alt="Logo">` : ''}<div><b>${e.nom || '[association]'}</b><span>${e.titre}</span><address>${String(e.adresse || '').split('\n').map((l) => html`<span>${l}</span>`)}</address></div></header>`;
export const documentHtml = (cr) => html`<article class="doc">${enTete(cr.entete)}${cr.noeuds.map(noeud)}</article>`;
