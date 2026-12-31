// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Espace de travail d'une assemblée : en-tête commun, onglets, écran projeté.
import { html, icone, dateFr, heureSec, duree } from '../noyau.js';
import { E, ouvrir } from '../espace.js';
import { NOMS, STATUTS } from './assemblees.js';
import * as preparation from './preparation.js';
import * as participants from './participants.js';
import * as annexes from './annexes.js';
import * as seance from './seance.js';
import * as cr from './cr.js';
import * as cloture from './cloture.js';

const ONGLETS = [['preparation', 'Préparation', preparation], ['participants', 'Participants', participants], ['annexes', 'Annexes', annexes], ['seance', 'Séance', seance], ['cr', 'Compte rendu', cr], ['cloture', 'Clôture et envoi', cloture]];
const vue = () => ONGLETS.find(([k]) => k === E.onglet)[2];

export async function charger({ reste }) {
  await ouvrir(+reste[0]);
  const defaut = { preparation: 'preparation', en_seance: 'seance', suspendue: 'seance', levee: 'cr', final: 'cloture' }[E.ag.statut] || 'preparation';
  E.onglet = ONGLETS.some(([k]) => k === reste[1]) ? reste[1] : defaut;
  await vue().charger?.();
}
const PROJETE = { accueil: 'Accueil', point: 'Point', annexe: 'Annexe', amendement: 'Amendement', vote: 'Résolution', cr: 'Compte rendu', noir: 'Écran noir' };
export function rendre() {
  const a = E.ag, p = a.projection, pi = a.points.findIndex((x) => x.id === p.point_id) + 1;
  return html`<header class="tete ag"><div><p class="fil"><a href="#/">Assemblées</a></p><h1>${a.titre || NOMS[a.type]}</h1><p>${a.date ? dateFr(a.date) : 'Date à fixer'}${a.lieu ? ` · ${a.lieu}` : ''}</p></div>
    <div class="actions"><span id="indicateur" class="indicateur"></span><span class="etat ${a.statut}">${STATUTS[a.statut]}</span><button class="btn" data-a="ecran">${icone('ecran')}<span>Écran<small> ${p.mode ? PROJETE[p.mode] : ''}${p.mode === 'point' && pi ? ` ${pi}` : ''}</small></span></button></div></header>
  <nav class="onglets" aria-label="Étapes de l'assemblée" data-defil="onglets">${ONGLETS.map(([k, t]) => html`<a href="#/ag/${a.id}/${k}" ${k === E.onglet ? html`aria-current="page"` : ''}>${t}${pastille(k)}</a>`)}</nav>
  <div class="onglet ${E.onglet}">${vue().rendre()}</div>`;
}
function pastille(k) {
  const a = E.ag;
  if (k === 'cr' && a.a_completer) return html`<i title="Mentions à compléter">${a.a_completer}</i>`;
  if (k === 'participants' && a.participants.length) return html`<i class="neutre">${a.participants.filter((p) => ['present', 'represente'].includes(p.presence)).length}/${a.participants.length}</i>`;
  if (k === 'annexes' && a.annexes.length) return html`<i class="neutre">${a.annexes.length}</i>`;
  return '';
}
export function apres(z) { z.querySelector('.onglets [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); vue().apres?.(z); horloge(); }
export const actions = new Proxy({}, { get: (_, k) => vue().actions?.[k] });
export const deposer = (f, e) => vue().deposer?.(f, e);
export const touche = (e) => vue().touche?.(e);

function horloge() {
  const h = document.getElementById('horloge-seance'); if (!h || !E.ag) return;
  const s = E.ag.seance; h.textContent = heureSec();
  const d = document.getElementById('duree-seance'); if (d && s.debut) d.textContent = duree((s.fin ? new Date(s.fin) : new Date()) - new Date(s.debut));
}
setInterval(horloge, 1000);
