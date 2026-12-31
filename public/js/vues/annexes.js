// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Annexes : dépôt, versions, rattachement aux points, lecture en plein écran et projection synchronisée.
import { api, html, icone, choisirFichier, confirmer, fenetre, taille, dateHeure, toast, echec } from '../noyau.js';
import { E, agir, chemin, appliquer, vider, fige, saisie, liste, case_, projeter, suivreProjection } from '../espace.js';
import { Visionneuse, versPng } from '../visionneuse.js';
import { modifiable, modifierTexte, actions as texte } from './texte-annexe.js';

const ACCEPTES = '.pdf,.docx,.doc,.odt,.pptx,.ppt,.odp,.xlsx,.xls,.ods,.png,.jpg,.jpeg,.webp,.gif,.svg,.mp4,.m4v,.webm,.html,.htm,.txt';
const ICONES = { pdf: 'document', word: 'document', bureau: 'document', image: 'image', video: 'video', page: 'page', texte: 'document' };
export function rendre() {
  const a = E.ag;
  return html`${fige() ? '' : html`<button class="depot large" data-a="deposer">${icone('deposer', 24)}<b>Déposer des documents</b><span>PDF, Word, PowerPoint, Excel, images, vidéos, pages web. Glissez-les ici ou touchez pour choisir.</span></button>`}<div id="progression" hidden><i></i><span></span></div>
  ${a.annexes.length ? html`<ul class="annexes">${a.annexes.map((x, i) => html`<li><button class="vignette ${x.genre}" data-a="ouvrir" data-id="${x.id}" aria-label="Ouvrir ${x.titre} en plein écran">${x.genre === 'image' ? html`<img src="/api/fichiers/${x.version_id}" alt="" loading="lazy">` : html`${icone(ICONES[x.genre], 26)}<i>${x.ext}</i>`}</button>
    <div class="infos"><p class="ref"><b>Annexe ${x.numero}</b> ${x.reference} · version ${x.version} · ${taille(x.taille)}</p>${fige() ? html`<h3>${x.titre}</h3>` : saisie(`annexe:${x.id}:titre`, x.titre, { 'aria-label': 'Titre de l\'annexe', class: 'intitule' })}
      <div class="rattache">${liste(`annexe:${x.id}:point_id`, x.point_id || '', [['', 'Aucun point'], ...a.points.map((p, k) => [p.id, `${k + 1}. ${p.titre.slice(0, 60)}`])], { 'aria-label': 'Point de l\'ordre du jour' })}${case_(`annexe:${x.id}:au_cr`, x.au_cr, 'Citée au compte rendu')}${case_(`annexe:${x.id}:joindre`, x.joindre, 'Jointe à la convocation')}</div>
      ${x.genre === 'bureau' && x.rendu_ext !== 'pdf' ? html`<p class="attention">Ce fichier demande une version PDF pour être affiché et projeté. Dans PowerPoint, Excel ou Word : Fichier › Exporter › PDF. <button class="lien" data-a="rendu" data-id="${x.id}">Ajouter la version PDF</button></p>` : ''}${x.adoptee ? html`<p class="adoptee">${icone('ok', 16)}Adoptée en version ${x.adoptee.version}. Le document est verrouillé.</p>` : ''}</div>
    <div class="outils"><button class="btn" data-a="ouvrir" data-id="${x.id}">${icone('plein')}Ouvrir</button><button class="btn" data-a="projeter" data-id="${x.id}">${icone('ecran')}Projeter</button>${modifiable(x) ? html`<button class="btn" data-a="modifier-texte" data-id="${x.id}">${icone('crayon')}Modifier</button>` : ''}<details class="menu" data-cle="an${x.id}"><summary class="btn-ic" aria-label="Autres actions">⋯</summary><div>
      <a href="/api/fichiers/${x.version_id}?dl=1">Télécharger l'original</a>${fige() ? '' : html`${x.adoptee ? '' : html`<button data-a="version" data-id="${x.id}">Déposer une nouvelle version</button>`}${['word', 'bureau'].includes(x.genre) ? html`<button data-a="rendu" data-id="${x.id}">${x.rendu_ext ? 'Remplacer' : 'Ajouter'} la version PDF</button>` : ''}`}<button data-a="historique" data-id="${x.id}">Versions et empreintes</button>${fige() ? '' : html`${i ? html`<button data-a="monter" data-id="${x.id}">Monter</button>` : ''}${i < a.annexes.length - 1 ? html`<button data-a="descendre" data-id="${x.id}">Descendre</button>` : ''}${x.adoptee ? '' : html`<button class="danger" data-a="retirer" data-id="${x.id}">Retirer</button>`}`}</div></details></div></li>`)}</ul>` : html`<p class="vide">Aucune annexe. Déposez les documents soumis au vote : statuts, règlement intérieur, logo, budget…</p>`}`;
}
const annexe = (id) => E.ag.annexes.find((x) => x.id === +id);
const avance = (t, p) => { const z = document.getElementById('progression'); if (!z) return; z.hidden = p === null; if (p !== null) { z.querySelector('i').style.width = `${Math.round(p * 100)}%`; z.querySelector('span').textContent = p >= 1 ? `${t} : traitement…` : `${t} : ${Math.round(p * 100)} %`; } };

async function envoyerFichiers(fichiers, versionDe = null) {
  await vider();
  for (const f of fichiers) {
    try {
      const url = versionDe ? chemin(`/annexes/${versionDe}/version?nom=${encodeURIComponent(f.name)}`) : chemin(`/annexes?nom=${encodeURIComponent(f.name)}`);
      let a = await api('POST', url, f, { fichier: true, progression: (p) => avance(f.name, p) }); const id = a.annexe_id; delete a.annexe_id;
      // Image vectorielle, WebP, GIF ou PNG inhabituel : une copie PNG est préparée pour pouvoir servir de logo dans le PDF.
      if (/\.(svg|webp|gif|png)$/i.test(f.name) && await pngNecessaire(f)) { try { a = await api('POST', chemin(`/annexes/${id}/affichage`), await versPng(f, 1600), { fichier: true }); } catch (e) { echec(e); } }
      appliquer(a); toast(versionDe ? 'Nouvelle version déposée' : `${f.name} déposé`);
    } catch (e) { echec(new Error(`${f.name} : ${e.message}`)); }
  }
  avance('', null);
}
async function pngNecessaire(f) { if (!/\.png$/i.test(f.name)) return true; const b = new Uint8Array(await f.slice(0, 32).arrayBuffer()); return b[24] !== 8 || b[28] !== 0; }
const ordre = (id, d) => { const ids = E.ag.annexes.map((x) => x.id), i = ids.indexOf(id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; return agir('PUT', '/annexes/ordre', { ids }); };

export const actions = {
  ...texte,
  deposer: async () => envoyerFichiers(await choisirFichier(ACCEPTES, true)),
  version: async (b) => { const [f] = await choisirFichier(ACCEPTES); if (f) await envoyerFichiers([f], b.dataset.id); },
  rendu: async (b) => { const [f] = await choisirFichier('.pdf'); if (f) { appliquer(await api('POST', chemin(`/annexes/${b.dataset.id}/affichage`), f, { fichier: true })); toast('Version PDF ajoutée'); } },
  ouvrir: (b) => ouvrirAnnexe(+b.dataset.id),
  projeter: (b) => ouvrirAnnexe(+b.dataset.id, true),
  retirer: async (b) => { const x = annexe(b.dataset.id); if (await confirmer('Retirer cette annexe ?', `« ${x.titre} » ne sera plus citée. Les annexes suivantes changent de numéro.`, { action: 'Retirer', genre: 'danger' })) await agir('DELETE', `/annexes/${x.id}`); },
  monter: (b) => ordre(+b.dataset.id, -1), descendre: (b) => ordre(+b.dataset.id, 1),
  historique: (b) => { const x = annexe(b.dataset.id); return fenetre({ titre: x.titre, large: true, contenu: html`<p>L'empreinte SHA-256 identifie le fichier : le compte rendu la cite, ce qui permet de prouver quel texte a été soumis au vote.</p><div class="tableau"><table><thead><tr><th>Version</th><th>Fichier</th><th>Déposé</th><th>Empreinte SHA-256</th></tr></thead><tbody>${x.versions.map((v) => html`<tr><td>${v.version}</td><td><a href="/api/fichiers/${v.id}?dl=1">${v.nom}</a><br><small>${taille(v.taille)}</small></td><td>${dateHeure(v.depose_le)}<br><small>${v.depose_par || ''}</small></td><td class="empreinte">${v.empreinte}</td></tr>`)}</tbody></table></div>`, boutons: [{ nom: 'annuler', libelle: 'Fermer' }] }); },
};
export const deposer = (f) => (fige() ? null : envoyerFichiers(f));

// ------------------------------------------------------------------ lecture en plein écran
export function ouvrirAnnexe(id, projete = false) {
  const x = annexe(id);
  return ouvrirLecteur({ titre: `Annexe ${x.numero} – ${x.titre}`, url: `/api/fichiers/${x.version_id}?affichage=1`, genre: x.rendu_ext === 'pdf' ? 'pdf' : x.genre, ext: x.ext, annexe: x, projete });
}
export const ouvrirDocument = (url, titre) => ouvrirLecteur({ titre, url, genre: 'pdf', telecharger: `${url}${url.includes('?') ? '&' : '?'}dl=1` });

function ouvrirLecteur({ titre, url, genre, ext, annexe: x = null, projete = false, telecharger = null }) {
  const d = document.createElement('dialog'); d.className = 'lecteur';
  d.innerHTML = html`<header><button class="btn-ic" data-l="fermer" aria-label="Fermer">${icone('fermer', 22)}</button><h2>${titre}</h2><div class="commandes">${genre === 'pdf' ? html`<button class="btn-ic" data-l="prec" aria-label="Page précédente">${icone('gauche', 22)}</button><button class="page" data-l="aller"><b id="l-page">1</b> / <span id="l-pages">…</span></button><button class="btn-ic" data-l="suiv" aria-label="Page suivante">${icone('droite', 22)}</button><select data-l="vue" aria-label="Affichage"><option value="page">Page entière</option><option value="largeur">Largeur, défilement</option><option value="double">Deux pages</option></select>` : ''}
    ${x ? html`<button class="btn bascule" data-l="projeter" aria-pressed="${projete}">${icone('ecran')}<span>${projete ? 'Projeté' : 'Projeter'}</span></button>` : ''}${x && modifiable(x) ? html`<button class="btn" data-l="modifier">${icone('crayon')}<span>Modifier</span></button>` : ''}${telecharger ? html`<a class="btn" href="${telecharger}">${icone('telecharger')}<span>Télécharger</span></a>` : ''}<button class="btn-ic" data-l="plein" aria-label="Plein écran">${icone('plein', 22)}</button></div></header><div class="zone"></div>`.s;
  document.body.append(d); d.showModal();
  let actif = projete; const zone = d.querySelector('.zone');
  if (actif) projeter({ mode: 'annexe', annexe_id: x.id, page: 1, vue: 'page', defil: 0, lecture: false });
  const v = new Visionneuse(zone, { url, genre, ext, nom: titre, surEtat: (e) => {
    if (e.page && d.querySelector('#l-page')) { d.querySelector('#l-page').textContent = e.page; d.querySelector('#l-pages').textContent = e.pages; }
    if (actif) suivreProjection({ ...(e.page ? { page: e.page } : {}), ...(e.vue ? { vue: e.vue } : {}), ...(e.defil !== undefined ? { defil: e.defil } : {}), ...(e.lecture !== undefined ? { lecture: e.lecture } : {}) });
  } });
  const fermer = () => { v.fermer(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); d.close(); d.remove(); removeEventListener('hashchange', fermer); };
  addEventListener('hashchange', fermer);
  d.addEventListener('cancel', (e) => { e.preventDefault(); fermer(); });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-l]'); if (!b) return;
    const k = b.dataset.l;
    if (k === 'modifier') { fermer(); modifierTexte(x.id).catch(echec); return; }
    if (k === 'fermer') fermer(); else if (k === 'prec') v.allerPage(v.page - (v.vue === 'double' ? 2 : 1)); else if (k === 'suiv') v.allerPage(v.page + (v.vue === 'double' ? 2 : 1));
    else if (k === 'plein') { if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen().catch(() => {}); else toast('Sur iPhone, le document occupe déjà tout l\'écran disponible'); } else if (k === 'aller') { const n = prompt(`Aller à la page (1 à ${v.pages})`); if (+n) v.allerPage(+n); } else if (k === 'projeter') {
      actif = !actif; b.setAttribute('aria-pressed', actif); b.querySelector('span').textContent = actif ? 'Projeté' : 'Projeter';
      if (actif) await projeter({ mode: 'annexe', annexe_id: x.id, page: v.page, vue: v.vue, defil: v.defil, lecture: v.video ? !v.video.paused : false }); else await projeter(E.ag.point_courant ? { mode: 'point', point_id: E.ag.point_courant } : { mode: 'accueil' });
    }
  });
  d.querySelector('[data-l=vue]')?.addEventListener('change', (e) => { v.changerVue(e.target.value); e.target.blur(); });
  d.addEventListener('keydown', (e) => { if (genre !== 'pdf' || e.target.matches('select')) return; const pas = v.vue === 'double' ? 2 : 1; if (['ArrowRight', 'PageDown', ' '].includes(e.key) && v.vue !== 'largeur') { e.preventDefault(); v.allerPage(v.page + pas); } if (['ArrowLeft', 'PageUp'].includes(e.key) && v.vue !== 'largeur') { e.preventDefault(); v.allerPage(v.page - pas); } });
  // Balayage d'une page à l'autre sur tablette et téléphone.
  let x0 = null; zone.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  zone.addEventListener('touchend', (e) => { if (x0 === null || genre !== 'pdf' || v.vue === 'largeur') return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) v.allerPage(v.page + (dx < 0 ? 1 : -1)); x0 = null; }, { passive: true });
}
