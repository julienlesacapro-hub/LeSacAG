// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Écran de projection : affiche ce que la personne qui pilote la séance a choisi, rien d'autre.
import { html, riche, heure, dateFr, pluriel } from './noyau.js';
import { noeud, amendement } from './rendu.js';
import { Visionneuse } from './visionneuse.js';

const cle = location.hash.slice(1), scene = document.getElementById('scene'), plein = document.getElementById('plein'), lien = document.getElementById('etat-lien');
let visu = null, visuId = null, dernier = '';

const bandeau = (e) => html`<header class="bandeau">${e.logo ? html`<img src="/api/logo/${e.logo}" alt="">` : ''}<div><b>${e.association.nom}</b><span>${e.type}${e.date ? ` · ${dateFr(e.date)}` : ''}</span></div><time id="horloge"></time></header>`;
const pied = (e) => html`<footer class="pied">${e.statut === 'preparation' ? html`<span>La séance n'est pas encore ouverte</span>` : e.suspendue ? html`<span class="pause">Séance suspendue</span>` : html`<span>Séance ouverte à ${heure(e.debut)}${e.fin ? `, levée à ${heure(e.fin)}` : ''}</span>`}
  ${e.effectifs.pointe ? html`<span>${pluriel(e.effectifs.voix, 'voix', 'voix')} présentes ou représentées sur ${e.effectifs.inscrits}</span>` : ''}</footer>`;

const VUES = {
  accueil: (e) => html`<section class="accueil"><div class="titre">${e.logo ? html`<img src="/api/logo/${e.logo}" alt="">` : ''}<h1>${e.type.replace(/^./, (x) => x.toUpperCase())}</h1><p class="assoc">${e.association.nom}</p><p>${e.date ? dateFr(e.date) : ''}</p><p class="lieu">${e.lieu}</p></div>
    <ol class="odj ${e.total > 9 ? 'deux' : ''}">${e.ordre_du_jour.map((p, i) => html`${p.partie ? html`<li class="partie">${p.partie}</li>` : ''}<li class="${p.statut}"><i>${i + 1}</i><span>${p.titre}</span></li>`)}</ol></section>`,
  point: (e) => (e.point ? html`<section class="point"><p class="rang">Point ${e.point.numero} sur ${e.total}</p><h1>${e.point.titre}</h1>${e.point.detail ? html`<p class="detail">${e.point.detail}</p>` : ''}
    ${e.point.resolutions.length ? html`<ul class="resolutions">${e.point.resolutions.map((r) => html`<li class="${r.etat} ${r.adopte ? 'oui' : 'non'}"><span>${r.intitule}</span><b>${{ votee: r.adopte ? 'Adoptée' : 'Rejetée', ajournee: 'Ajournée', retiree: 'Retirée', a_voter: 'À voter' }[r.etat]}</b></li>`)}</ul>` : ''}
    ${e.point.annexes.length ? html`<p class="docs">Documents : ${e.point.annexes.map((a) => `annexe ${a.numero} – ${a.titre}`).join(' ; ')}</p>` : ''}</section>` : VUES.accueil(e)),
  vote: (e) => { const r = e.resolution; if (!r) return VUES.accueil({ ...e, ordre_du_jour: [] }); return html`<section class="vote"><p class="rang">Résolution n° ${r.numero}</p><h1>${r.intitule}</h1><div class="texte">${String(r.texte || '').split('\n').map((x) => html`<p>${riche(x)}</p>`)}</div>${r.resultat ? resultat(r) : html`<p class="consigne">${r.mode === 'choix' ? html`${r.options.map((o) => html`<span class="option">${o.libelle}</span>`)}` : ''}<em>Vote ${r.scrutin === 'secret' ? 'à bulletin secret' : 'à main levée'} – ${r.majorite}</em></p>`}</section>`; },
  amendement: (e) => { const a = e.amendement; if (!a) return VUES.accueil({ ...e, ordre_du_jour: [] }); return html`<section class="projet-amendement"><p class="rang">Annexe ${a.numero} – ${a.titre}${a.nombre > 1 ? ` · modification ${a.rang} sur ${a.nombre}` : ''}</p>${amendement(a)}</section>`; },
  cr: (e) => html`<section class="cr"><article class="doc">${e.cr.map(noeud)}</article></section>`,
  noir: () => html`<section class="noir"></section>`,
};
function resultat(r) {
  const v = r.resultat, barre = (nom, n, total, classe = '') => html`<div class="barre ${classe}"><span>${nom}</span><i style="--p:${total ? Math.round((n / total) * 1000) / 10 : 0}%"></i><b>${n}</b></div>`;
  if (r.mode === 'choix') { const max = Math.max(1, ...Object.values(v.voix)); return html`<div class="resultat">${r.options.map((o) => barre(o.libelle, v.voix[o.id] || 0, max, v.retenus.includes(o.id) ? 'oui' : ''))}</div><p class="issue ${v.adopte ? 'oui' : 'non'}">${v.egalite ? 'Égalité des voix' : v.adopte ? `Retenu : ${r.options.filter((o) => v.retenus.includes(o.id)).map((o) => o.libelle).join(', ')}` : 'Majorité non atteinte'}</p>`; }
  const t = v.voix_presentes || 1;
  return html`<div class="resultat">${barre('Pour', v.pour, t, 'oui')}${barre('Contre', v.contre, t, 'non')}${barre('Abstention', v.abstention, t)}${v.nuls ? barre('Blancs, nuls', v.nuls, t) : ''}</div><p class="issue ${v.adopte ? 'oui' : 'non'}">${v.adopte ? 'Résolution adoptée' : 'Résolution rejetée'}</p>`;
}

function fermerVisu() { visu?.fermer(); visu = null; visuId = null; }
async function lire() {
  let e;
  try { const r = await fetch(`/api/ecran/${cle}`, { cache: 'no-store' }); if (r.status === 404) { scene.innerHTML = '<div class="attente"><img src="/logo.png" alt="LeSacAG" width="256" height="256">Cet écran n\'est plus valide. Rouvrez-le depuis l\'application (bouton « Écran »).</div>'; return; } e = await r.json(); } catch { return; }
  const p = e.projection;
  document.body.dataset.mode = p.mode;
  if (p.mode === 'annexe' && e.annexe) {
    if (visuId !== e.annexe.version_id) {
      fermerVisu(); dernier = '';
      scene.innerHTML = html`<div class="annexe"><div id="visu"></div><p class="legende">Annexe ${e.annexe.numero} – ${e.annexe.titre}</p></div>`.s;
      visuId = e.annexe.version_id;
      visu = new Visionneuse(document.getElementById('visu'), { url: `/api/ecran/${cle}/fichier/${e.annexe.version_id}`, genre: e.annexe.genre, ext: e.annexe.ext, nom: e.annexe.titre, interactif: false });
      Object.assign(visu, { page: p.page || 1, vue: p.vue || 'page', defil: p.defil || 0 });
    }
    await visu.suivre(p); return;
  }
  fermerVisu();
  const mode = VUES[p.mode] ? p.mode : 'accueil', corps = (mode === 'noir' ? VUES.noir() : html`${bandeau(e)}${VUES[mode](e)}${pied(e)}`).s;
  if (corps === dernier) return; // rien de visible n'a changé : pas de clignotement
  const garder = mode === 'cr' && document.querySelector('.cr')?.scrollTop;
  dernier = corps; scene.innerHTML = corps; ajuster(); horloge();
  if (garder) document.querySelector('.cr').scrollTop = garder;
}
// Le texte se réduit jusqu'à tenir dans l'écran, sans défilement.
function ajuster() {
  const s = scene.querySelector('section'); if (!s || s.matches('.cr, .noir')) return;
  let k = 1; s.style.setProperty('--k', k);
  while (k > 0.45 && (s.scrollHeight > s.clientHeight + 2 || s.scrollWidth > s.clientWidth + 2)) { k -= 0.05; s.style.setProperty('--k', k.toFixed(2)); }
}
function horloge() { const h = document.getElementById('horloge'); if (h) h.textContent = heure(new Date().toISOString()); }
setInterval(horloge, 5000); addEventListener('resize', ajuster);
document.fonts?.ready.then(ajuster);

let enCours = null, encore = false;
function rafraichir() { if (enCours) { encore = true; return; } enCours = lire().catch(console.error).finally(() => { enCours = null; if (encore) { encore = false; rafraichir(); } }); }
function ecouter() {
  const f = new EventSource(`/api/ecran/${cle}/flux`);
  f.onmessage = () => rafraichir();
  f.onopen = () => { lien.hidden = true; };
  f.onerror = () => { lien.hidden = false; if (f.readyState === 2) { f.close(); setTimeout(ecouter, 3000); } };
}
if (cle) { rafraichir(); ecouter(); } else scene.innerHTML = '<div class="attente"><img src="/logo.png" alt="LeSacAG" width="256" height="256">Adresse incomplète : ouvrez cet écran depuis l\'application.</div>';

plein.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}));
if (!document.documentElement.requestFullscreen) plein.hidden = true;
document.addEventListener('fullscreenchange', () => { plein.textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran'; });
let repos; const bouger = () => { document.body.classList.remove('repos'); clearTimeout(repos); repos = setTimeout(() => document.body.classList.add('repos'), 3000); };
for (const e of ['mousemove', 'touchstart', 'keydown']) addEventListener(e, bouger, { passive: true }); bouger();
const veille = () => navigator.wakeLock?.request('screen').catch(() => {}); veille(); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && veille());
