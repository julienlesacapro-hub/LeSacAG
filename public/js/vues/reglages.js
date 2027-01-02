// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Réglages : identité de l'association, envoi des courriels, comptes d'accès.
import { api, html, icone, fenetre, choisirFichier, toast, valeurs, brut } from '../noyau.js';
import { S, dessiner } from '../app.js';
import { versPng } from '../visionneuse.js';

let a = {}, envoi = null, comptes = [];
export async function charger() { a = await api('GET', '/api/association'); if (S.compte.role === 'admin') { envoi = await api('GET', '/api/envoi'); comptes = await api('GET', '/api/comptes'); } }
const champ = (nom, libelle, v, o = {}) => html`<label class="champ"><span>${libelle}</span>${o.lignes ? html`<textarea name="${nom}" rows="${o.lignes}">${v || ''}</textarea>` : html`<input type="${o.type || 'text'}" name="${nom}" value="${v ?? ''}" placeholder="${o.ex || ''}" autocomplete="${o.auto || 'off'}" ${o.casse ? html`data-casse="${o.casse}"` : ''}>`}${o.aide ? html`<small>${o.aide}</small>` : ''}</label>`;

export function rendre() {
  return html`<header class="tete"><h1>Réglages</h1></header>
  <form class="bloc" data-form="association"><h2>Association</h2><p>En-tête de départ des nouvelles assemblées. Quand un compte rendu devient définitif, le logo, le siège ou le nom votés le mettent à jour.</p>
    <div class="logo-reglage">${a.logo ? html`<img src="/api/logo/${a.logo.empreinte}.${a.logo.ext}" alt="Logo actuel">` : html`<span class="sans-logo">Pas de logo</span>`}<button type="button" class="btn" data-a="logo">${icone('image')}${a.logo ? 'Changer le logo' : 'Ajouter un logo'}</button></div>
    ${champ('nom', 'Nom', a.nom)}${champ('titre', 'Titre complet', a.titre, { lignes: 2 })}${champ('adresse', 'Adresse du siège', a.adresse, { lignes: 3 })}${champ('ville', 'Ville (pour « Toulon, le… »)', a.ville)}<button type="submit" class="btn principal">Enregistrer</button></form>
  ${envoi ? html`<form class="bloc" data-form="envoi"><h2>Envoi des courriels</h2><p>Réglages « SMTP » donnés par votre fournisseur. Chaque membre reçoit un message séparé : personne ne voit les adresses des autres. Avec Gmail, créez un « mot de passe d'application » : le mot de passe habituel est refusé.</p>
    <div class="grille">${champ('hote', 'Serveur d\'envoi', envoi.hote, { ex: 'smtp.exemple.fr' })}<label class="champ petit"><span>Port</span><input type="number" name="port" value="${envoi.port || 587}"></label><label class="champ"><span>Sécurité</span><select name="mode">${[['starttls', 'STARTTLS (587)'], ['tls', 'TLS (465)'], ['aucun', 'Aucune (serveur local)']].map(([k, t]) => html`<option value="${k}" ${k === (envoi.mode || 'starttls') ? brut('selected') : ''}>${t}</option>`)}</select></label></div>
    <div class="grille">${champ('identifiant', 'Identifiant', envoi.identifiant)}<label class="champ"><span>Mot de passe</span><input type="password" name="mot_de_passe" autocomplete="new-password" placeholder="${envoi.mot_de_passe_enregistre ? 'Enregistré – laisser vide pour le garder' : ''}"></label></div>
    <div class="grille">${champ('de', 'Adresse d\'expédition', envoi.de, { type: 'email', casse: 'courriel' })}${champ('de_nom', 'Nom affiché', envoi.de_nom)}${champ('repondre_a', 'Répondre à (facultatif)', envoi.repondre_a, { type: 'email', casse: 'courriel' })}</div>
    <div class="actions"><button type="submit" class="btn principal">Enregistrer</button><button type="button" class="btn" data-a="essai">${icone('envoyer')}Envoyer un message d'essai</button></div></form>
  <section class="bloc"><h2>Comptes d'accès</h2><p>Réservés aux membres du conseil exécutif. L'administrateur règle en plus l'envoi des courriels et les comptes.</p><ul class="comptes">${comptes.map((c) => html`<li class="${c.actif ? '' : 'inactif'}"><div><b>${c.nom}</b><span>${c.identifiant} · ${c.role_nom}${c.actif ? '' : ' · désactivé'}</span></div><button class="btn" data-a="compte" data-id="${c.id}">Modifier</button></li>`)}</ul><button class="btn" data-a="compte">${icone('plus')}Ajouter un compte</button></section>` : ''}
  <section class="bloc"><h2>Affichage des annexes</h2><p>${a.conversion ? 'LibreOffice est installé sur le serveur : les fichiers Word, PowerPoint et Excel déposés sont convertis en PDF pour la projection.' : 'LibreOffice n\'est pas installé sur le serveur : les PowerPoint et Excel demandent une version PDF pour être projetés. Les fichiers Word s\'affichent avec une mise en page approchée.'}</p></section>`;
}
export function apres(z) {
  z.querySelectorAll('[data-form]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = f.querySelector('[type=submit]'); b.disabled = true;
    try { if (f.dataset.form === 'association') a = { ...a, ...await api('PUT', '/api/association', valeurs(f)) }; else envoi = await api('PUT', '/api/envoi', valeurs(f)); toast('Réglages enregistrés'); dessiner(true); } catch (x) { toast(x.message, 'erreur'); } finally { b.disabled = false; }
  }));
}
export const actions = {
  logo: async () => { const [f] = await choisirFichier('image/png,image/jpeg,image/svg+xml,image/webp'); if (!f) return; a = { ...a, ...await api('POST', '/api/association/logo', await versPng(f), { fichier: true }) }; toast('Logo enregistré'); dessiner(true); },
  essai: async () => { const r = await fenetre({ titre: 'Message d\'essai', contenu: html`<label class="champ"><span>Envoyer à</span><input type="email" name="a" data-casse="courriel" required></label>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Envoyer', genre: 'principal', valide: true }], valider: (v) => api('POST', '/api/envoi/essai', v) }); if (r) toast('Message accepté par le serveur d\'envoi'); },
  compte: async (b) => {
    const c = comptes.find((x) => x.id === +b.dataset.id);
    const r = await fenetre({ titre: c ? c.nom : 'Ajouter un compte', contenu: html`${c ? '' : html`<label class="champ"><span>Identifiant</span><input name="identifiant" required autocapitalize="none" autocomplete="off"></label>`}<div class="grille"><label class="champ"><span>Prénom</span><input name="prenom" value="${c?.prenom || ''}" data-casse="prenom" autocapitalize="words" autocomplete="off"></label><label class="champ"><span>Nom</span><input name="nom" value="${c ? c.nom.slice(c.prenom ? c.prenom.length + 1 : 0) : ''}" data-casse="nom" autocapitalize="words" required autocomplete="off"></label></div><label class="champ"><span>Rôle</span><select name="role"><option value="conseil" ${c?.role === 'conseil' ? brut('selected') : ''}>Conseil exécutif</option><option value="admin" ${c?.role === 'admin' ? brut('selected') : ''}>Administrateur</option></select></label>
      <label class="champ"><span>${c ? 'Nouveau mot de passe provisoire (facultatif)' : 'Mot de passe provisoire (12 caractères au moins)'}</span><input name="mot_de_passe" minlength="12" ${c ? '' : brut('required')} autocomplete="off"><small>La personne devra le changer à sa première connexion.</small></label>${c ? html`<label class="case"><input type="checkbox" name="actif" ${c.actif ? brut('checked') : ''}><span>Compte actif</span></label>` : ''}`,
      boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Enregistrer', genre: 'principal', valide: true }], valider: (v) => api(c ? 'PUT' : 'POST', c ? `/api/comptes/${c.id}` : '/api/comptes', v) });
    if (r) { comptes = await api('GET', '/api/comptes'); dessiner(true); }
  },
};
