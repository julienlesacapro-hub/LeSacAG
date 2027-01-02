// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Transferts : envoyer un fichier à un autre appareil relié, récupérer ceux qui ont été envoyés ici.
import { api, html, icone, fenetre, confirmer, choisirFichier, toast, echec, taille, heure, brut } from '../noyau.js';
import { appareil, T, chiffre, relire, renommer } from '../appareils.js';

let pour = 'moi', envoi = null;
export async function charger() { if (chiffre()) await relire(); }

const qui = (a) => `${a.nom}${a.compte ? ` (${a.compte})` : ''}`;
const option = (v, t) => html`<option value="${v}" ${v === pour ? brut('selected') : ''}>${t}</option>`;
const ligne = (t) => html`<li class="${t.pour_ici && !t.recu_ici ? 'nouveau' : ''}"><span class="type">${icone('document', 24)}</span><div><b>${t.nom}</b><span>${taille(t.taille)} · ${t.envoye_ici ? `pour ${t.pour}` : `de ${t.de}${t.de_compte ? ` (${t.de_compte})` : ''}${t.pour_ici ? '' : `, pour ${t.pour}`}`} · ${heure(t.cree)}</span>${t.recus.length ? html`<span class="recu">${icone('ok', 15)}Récupéré par ${t.recus.map((r) => `${r.nom} à ${heure(r.heure)}`).join(', ')}</span>` : ''}</div>
  <div class="outils"><a class="btn ${t.pour_ici && !t.recu_ici ? 'principal' : ''}" href="/api/transferts/${t.id}/fichier?appareil=${appareil.id}" download="${t.nom}">${icone('telecharger')}Télécharger</a>${t.effacable ? html`<button type="button" class="btn-ic" data-a="effacer" data-id="${t.id}" aria-label="Effacer ${t.nom}">${icone('corbeille')}</button>` : ''}</div></li>`;

export function rendre() {
  const tete = html`<header class="tete"><div><h1>Transferts</h1><p>Cet appareil s'appelle <b>${appareil.nom}</b>. ${chiffre() ? html`<button type="button" class="lien" data-a="renommer">Renommer</button>` : ''}</p></div></header>`;
  if (!chiffre()) return html`${tete}<p class="avis">${icone('alerte')}<span>Cette connexion n'est pas chiffrée : les transferts sont désactivés. Rouvrez l'application depuis « Autre appareil », sur l'ordinateur.</span></p>`;
  const recus = T.transferts.filter((t) => t.pour_ici), autres = T.transferts.filter((t) => !t.pour_ici), relies = T.appareils.filter((a) => a.relie);
  if (pour !== 'moi' && pour !== 'tous' && !T.appareils.some((a) => a.cle === pour)) pour = 'moi';
  return html`${tete}
  <section class="bloc"><h2>Envoyer</h2>
    ${relies.length ? html`<p>Appareils reliés : ${relies.map(qui).join(', ')}.</p>` : html`<p class="avis neutre">${icone('info')}<span>Aucun autre appareil n'est relié pour l'instant. Un fichier envoyé l'attendra. <button type="button" class="lien" data-a="qr">Relier un appareil</button></span></p>`}
    <label class="champ"><span>Destinataire</span><select id="destinataire" data-ch="destinataire">${option('moi', 'Mes autres appareils')}${T.appareils.map((a) => option(a.cle, `${qui(a)}${a.relie ? '' : ' – non relié'}`))}${T.plusieurs_comptes ? option('tous', 'Tout le conseil exécutif') : ''}</select></label>
    <button type="button" class="depot large" data-a="choisir" ${envoi ? brut('disabled') : ''}>${icone('deposer', 24)}<b>Choisir des fichiers</b><span>Tous types, ${Math.round(T.limite / 1048576)} Mo au plus par fichier. Vous pouvez aussi les glisser ici.</span></button>
    <div id="progression" role="status" ${envoi ? '' : brut('hidden')}><i style="width:${envoi?.part || 0}%"></i><span>${envoi?.texte || ''}</span></div>
    <p class="note">${icone('cadenas', 15)} Chiffré pendant le trajet et sur l'ordinateur qui exécute LeSacAG. Effacé après ${T.heures} heures, ou dès que l'application s'arrête.</p></section>
  <section class="bloc"><h2>Reçus sur cet appareil</h2>${recus.length ? html`<ul class="transferts">${recus.map(ligne)}</ul>` : html`<p>Aucun fichier reçu.</p>`}</section>
  ${autres.length ? html`<section class="bloc"><h2>Envoyés</h2><ul class="transferts">${autres.map(ligne)}</ul></section>` : ''}`;
}

function avancer(texte, part) {
  envoi = { texte, part: Math.round(part * 100) };
  const z = document.getElementById('progression'); if (!z || !z.closest('#vue')) return;
  z.hidden = false; z.querySelector('i').style.width = `${envoi.part}%`; z.querySelector('span').textContent = texte;
}
export async function deposer(fichiers) {
  if (!fichiers.length || !chiffre()) return;
  if (envoi) { toast('Un envoi est déjà en cours', 'erreur'); return; }
  let n = 0;
  try {
    for (const [i, f] of fichiers.entries()) {
      const rang = fichiers.length > 1 ? ` (${i + 1} sur ${fichiers.length})` : '';
      if (f.size > T.limite) { toast(`${f.name} dépasse ${Math.round(T.limite / 1048576)} Mo`, 'erreur'); continue; }
      avancer(`${f.name}${rang} : 0 %`, 0);
      try {
        await api('POST', `/api/transferts?${new URLSearchParams({ nom: f.name, appareil: appareil.id, de: appareil.nom, pour })}`, f, { fichier: true, progression: (p) => avancer(`${f.name}${rang} : ${Math.round(p * 100)} %`, p) }); n++;
      } catch (e) { echec(e); if (e.statut === 0 || e.statut === 401) break; }
    }
  } finally { envoi = null; const z = document.getElementById('progression'); if (z?.closest('#vue')) z.hidden = true; }
  if (n) toast(n > 1 ? `${n} fichiers envoyés` : 'Fichier envoyé');
  await relire();
}
export const actions = {
  choisir: async () => deposer(await choisirFichier('', true)),
  destinataire: (s) => { pour = s.value; },
  effacer: async (b) => { const t = T.transferts.find((x) => x.id === b.dataset.id); if (t && await confirmer('Effacer ce fichier ?', `${t.nom} ne pourra plus être récupéré ici. Les copies déjà téléchargées restent.`, { action: 'Effacer', genre: 'danger' })) { await api('DELETE', `/api/transferts/${t.id}`); await relire(); } },
  renommer: async () => { const r = await fenetre({ titre: 'Nom de cet appareil', contenu: html`<label class="champ"><span>Nom affiché aux autres appareils</span><input name="nom" value="${appareil.nom}" maxlength="40" required autocomplete="off" autofocus></label>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Enregistrer', genre: 'principal', valide: true }], valider: (v) => v.nom.trim() }); if (r) { renommer(r); await relire(); } },
};
