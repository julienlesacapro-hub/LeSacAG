// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Démarrage, connexion, navigation et mise à jour de l'écran.
import { api, html, icone, echec, toast, fenetre, evenements, valeurs, brut } from './noyau.js';
import * as espace from './espace.js';
import { ouvrirEcran } from './ecrans.js';
import * as assemblees from './vues/assemblees.js';
import * as membres from './vues/membres.js';
import * as reglages from './vues/reglages.js';
import * as atelier from './vues/atelier.js';
import * as transferts from './vues/transferts.js';
import * as appareils from './appareils.js';

const racine = document.getElementById('app');
export const S = { compte: null, version: '' };
const { E } = espace;
let vue = null, params = {};

const PAGES = { '': assemblees, membres, transferts, reglages, ag: atelier };
const LIENS = [['', 'assemblee', 'Assemblées'], ['membres', 'membres', 'Membres'], ['transferts', 'transfert', 'Transferts'], ['reglages', 'reglages', 'Réglages']];

function coquille() {
  racine.innerHTML = html`<a class="evitement" href="#vue">Aller au contenu</a><div class="cadre"><nav class="cote" aria-label="Navigation principale"><a class="marque" href="#/"><img src="/logo.png" alt="" width="44" height="44"><b>LeSacAG</b></a>
    ${LIENS.map(([k, i, t]) => html`<a href="#/${k}" data-lien="${k}">${icone(i, 20)}<span>${t}</span></a>`)}
    <div class="bas"><button type="button" data-a="qr">${icone('qr', 20)}<span>Autre appareil</span></button><button type="button" data-a="theme">${icone('soleil', 20)}<span>Clair / sombre</span></button><button type="button" data-a="moi">${icone('comptes', 20)}<span>${S.compte.nom}</span></button></div></nav>
    <main id="vue" tabindex="-1"></main></div>`.s;
}

// ------------------------------------------------------------------ dessin : jamais pendant une saisie, pour ne pas gêner le clavier
let voulu = false, appui = false;
const enSaisie = () => { const a = document.activeElement; return a && a.closest('#vue') && a.matches('textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=file])'); };
export function dessiner(force = false) {
  if (!vue || !document.getElementById('vue')) return;
  if (!force && (appui || enSaisie())) { voulu = true; return; }
  voulu = false;
  const z = document.getElementById('vue'), actif = document.activeElement?.closest?.('#vue') ? document.activeElement.dataset.champ || document.activeElement.id : null;
  const defils = [...z.querySelectorAll('[data-defil]')].map((x) => [x.dataset.defil, x.scrollTop, x.scrollLeft]), ouverts = [...z.querySelectorAll('details[data-cle]')].map((d) => [d.dataset.cle, d.open]);
  z.innerHTML = vue.rendre(params).s ?? '';
  for (const [k, t, l] of defils) { const x = z.querySelector(`[data-defil="${k}"]`); if (x) { x.scrollTop = t; x.scrollLeft = l; } }
  for (const [k, o] of ouverts) { const d = z.querySelector(`details[data-cle="${k}"]`); if (d) d.open = o; }
  z.querySelectorAll('textarea').forEach(hauteur);
  if (actif) (z.querySelector(`[data-champ="${actif}"]`) || document.getElementById(actif))?.focus?.({ preventScroll: true });
  vue.apres?.(z); espace.indicateur();
}
const hauteur = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
const rattraper = () => setTimeout(() => { if (voulu) dessiner(); }, 60);
addEventListener('pointerdown', () => { appui = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { appui = false; if (voulu) dessiner(); }, 40), true);
addEventListener('focusout', rattraper);
// Les menus « ⋯ » se referment après un choix, un appui ailleurs ou la touche Échap.
const fermerMenus = (garder) => { for (const m of document.querySelectorAll('details.menu[open]')) if (m !== garder) m.open = false; };
addEventListener('click', (e) => fermerMenus(e.target.closest?.('details.menu > summary')?.parentElement), true);
addEventListener('keydown', (e) => { const m = e.key === 'Escape' && document.querySelector('details.menu[open]'); if (m) { fermerMenus(); m.querySelector('summary').focus(); } });
espace.surDessin(() => dessiner());

// ------------------------------------------------------------------ navigation
let lieuAvant = null;
async function naviguer() {
  if (!S.compte) return;
  const [nom = '', ...reste] = location.hash.replace(/^#\/?/, '').split('/'), page = PAGES[nom] || assemblees;
  if (E.brouillons.size) await espace.vider();
  if (page !== atelier) espace.fermer();
  document.querySelectorAll('dialog[open]').forEach((d) => d.dispatchEvent(new Event('cancel', { cancelable: true })));
  const avant = vue, lieu = reste.join('/'); params = { reste };
  try { await page.charger?.(params); vue = page; dessiner(true); if (avant !== page || lieu !== lieuAvant) scrollTo(0, 0); lieuAvant = lieu; } catch (e) { echec(e); if (page === atelier) location.hash = '#/'; }
  document.querySelectorAll('[data-lien]').forEach((a) => a.toggleAttribute('aria-current', a.dataset.lien === (nom === 'ag' ? '' : nom)));
  document.title = page === atelier && E.ag ? `${E.ag.entete.nom || 'Assemblée'} – LeSacAG` : 'LeSacAG';
}
addEventListener('hashchange', naviguer);

// ------------------------------------------------------------------ événements
const COMMUNES = {
  ecran: () => ouvrirEcran(),
  theme: () => { const d = document.documentElement, sombre = d.dataset.theme ? d.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; d.dataset.theme = sombre ? 'light' : 'dark'; try { localStorage.setItem('theme', d.dataset.theme); } catch { /* sans mémoire */ } },
  moi: async () => {
    const r = await fenetre({ titre: S.compte.nom, contenu: html`<p>Connecté en tant que <b>${S.compte.identifiant}</b> (${S.compte.role_nom}). Version ${S.version}.</p>`, boutons: [{ nom: 'theme', libelle: 'Clair / sombre' }, { nom: 'mdp', libelle: 'Changer de mot de passe' }, { nom: 'sortir', libelle: 'Se déconnecter', genre: 'principal' }] });
    if (r === 'sortir') { await espace.vider(); await api('POST', '/api/deconnexion', {}); location.hash = '#/'; location.reload(); }
    if (r === 'theme') COMMUNES.theme();
    if (r === 'mdp') motDePasse(false);
  },
  qr: async () => { const { autreAppareil } = await import('./ecrans.js'); autreAppareil().catch(echec); },
};
racine.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const f = vue?.actions?.[b.dataset.a] || COMMUNES[b.dataset.a]; if (!f) return;
  e.preventDefault();
  try { const p = f(b, e); if (p?.then && b.matches('button')) { b.setAttribute('aria-busy', 'true'); await p; } } catch (x) { echec(x); } finally { b.removeAttribute('aria-busy'); }
});
racine.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches('textarea')) hauteur(t);
  if (t.dataset.champ && !t.matches('select, [type=checkbox]')) espace.saisir(t.dataset.champ, t.value); else if (t.dataset.i) vue?.actions?.[t.dataset.i]?.(t, e);
});
racine.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.champ) { espace.saisir(t.dataset.champ, t.type === 'checkbox' ? t.checked : t.value, true); if (t.matches('select')) t.blur(); } else if (t.dataset.ch) { Promise.resolve(vue?.actions?.[t.dataset.ch]?.(t, e)).catch(echec); if (t.matches('select')) t.blur(); }
});
racine.addEventListener('focusout', (e) => { if (e.target.dataset?.champ && E.brouillons.has(e.target.dataset.champ)) espace.vider(); });
racine.addEventListener('dragover', (e) => { if (vue?.deposer && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.target.closest('.depot')?.classList.add('survol'); } });
racine.addEventListener('dragleave', (e) => e.target.closest?.('.depot')?.classList.remove('survol'));
racine.addEventListener('drop', (e) => { if (vue?.deposer && e.dataTransfer?.files.length) { e.preventDefault(); Promise.resolve(vue.deposer([...e.dataTransfer.files], e)).catch(echec); } });
addEventListener('keydown', (e) => { if (vue?.touche && !e.target.closest('input, textarea, select, dialog')) vue.touche(e); });

// ------------------------------------------------------------------ connexion
function accueil(contenu) { racine.innerHTML = html`<main class="porte"><div class="porte-carte"><img class="logo" src="/icone-192.png" alt="" width="96" height="96"><h1>LeSacAG</h1>${contenu}</div></main>`.s; racine.querySelector('[autofocus]')?.focus(); }
function formulaire(chemin, suite) {
  const f = racine.querySelector('form'), err = f.querySelector('.erreur-form');
  f.addEventListener('submit', async (e) => { e.preventDefault(); err.hidden = true; const b = f.querySelector('[type=submit]'); b.disabled = true; try { suite(await api('POST', chemin, valeurs(f))); } catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; } });
}
const mdpChamp = (nom, libelle, auto, extra = '') => html`<label class="champ"><span>${libelle}</span><input type="password" name="${nom}" autocomplete="${auto}" required ${brut(extra)}></label>`;
async function demarrer() {
  try {
    const etat = await api('GET', '/api/etat');
    if (!etat.installe) {
      const code = (location.hash.match(/installation=([\w-]+)/) || [])[1] || '';
      accueil(html`<p>Première utilisation : créez le compte administrateur.</p><form><label class="champ"><span>Code d'installation</span><input name="code" value="${code}" required autocomplete="off"><small>Il est affiché dans la fenêtre du serveur.</small></label>
        <label class="champ"><span>Votre prénom</span><input name="prenom" data-casse="prenom" autocapitalize="words" autofocus autocomplete="given-name"></label><label class="champ"><span>Votre nom</span><input name="nom" data-casse="nom" autocapitalize="words" required autocomplete="family-name"></label><label class="champ"><span>Identifiant</span><input name="identifiant" required autocapitalize="none" autocomplete="username"></label>${mdpChamp('mot_de_passe', 'Mot de passe (12 caractères au moins)', 'new-password', 'minlength="12"')}<p class="erreur-form" role="alert" hidden></p><button type="submit" class="btn principal">Créer le compte</button></form>`);
      formulaire('/api/installation', () => { location.hash = '#/'; demarrer(); }); return;
    }
    const m = await api('GET', '/api/moi'); S.compte = m.compte; S.version = m.version;
    if (S.compte.a_changer) { accueil(html`<p>Bonjour ${S.compte.nom}. Choisissez votre mot de passe personnel.</p><form>${mdpChamp('ancien', 'Mot de passe reçu', 'current-password', 'autofocus')}${mdpChamp('nouveau', 'Nouveau mot de passe (12 caractères au moins)', 'new-password', 'minlength="12"')}<p class="erreur-form" role="alert" hidden></p><button type="submit" class="btn principal">Enregistrer</button></form>`); formulaire('/api/moi/mot-de-passe', demarrer); return; }
    coquille(); naviguer(); appareils.demarrer(() => { if (vue === transferts) dessiner(); });
  } catch (e) {
    if (e.statut !== 401) { accueil(html`<p>${e.message}</p><button class="btn principal" id="reessayer">Réessayer</button>`); document.getElementById('reessayer').onclick = demarrer; return; }
    accueil(html`<p>Assemblées générales</p><form><label class="champ"><span>Identifiant</span><input name="identifiant" required autofocus autocapitalize="none" autocomplete="username"></label>${mdpChamp('mot_de_passe', 'Mot de passe', 'current-password')}<p class="erreur-form" role="alert" hidden></p><button type="submit" class="btn principal">Se connecter</button></form>`);
    formulaire('/api/connexion', demarrer);
  }
}
async function motDePasse() {
  const ok = await fenetre({ titre: 'Changer de mot de passe', contenu: html`${mdpChamp('ancien', 'Mot de passe actuel', 'current-password')}${mdpChamp('nouveau', 'Nouveau mot de passe (12 caractères au moins)', 'new-password', 'minlength="12"')}`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Enregistrer', genre: 'principal', valide: true }], valider: (v) => api('POST', '/api/moi/mot-de-passe', v) });
  if (ok) toast('Mot de passe modifié');
}
evenements.addEventListener('session', () => { if (S.compte) { S.compte = null; toast('Session expirée : reconnectez-vous', 'erreur'); demarrer(); } });
demarrer();
