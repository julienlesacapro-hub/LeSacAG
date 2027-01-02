// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Ouverture de l'écran de projection (second moniteur ou autre appareil), et QR codes.
import { api, html, brut, icone, fenetre, toast, copier } from './noyau.js';
import { E } from './espace.js';

export async function qr(texte) { const { default: q } = await import('/vendor/qrcode.mjs'); const c = q(0, 'M'); c.addData(texte); c.make(); return brut(c.createSvgTag({ cellSize: 5, margin: 10, scalable: true })); }

export async function ouvrirEcran() {
  const chemin = `/ecran.html#${E.ag.cle_ecran}`, { adresses: [adresse] } = await api('GET', '/api/adresses'), url = `${adresse || location.origin}${chemin}`, code = await qr(url);
  const r = await fenetre({ titre: 'Écran de projection', large: true, contenu: html`<div class="deux"><section><h3>Un écran branché à cet ordinateur</h3><p>Une fenêtre s'ouvre pour l'assistance. Réglez l'ordinateur sur <b>Étendre</b> l'affichage (Windows : touche Windows + P), pas sur Dupliquer : vos notes restent ainsi sur votre écran.</p><button type="button" class="btn principal" data-ouvrir>Ouvrir l'écran de projection</button><p class="note">Si la fenêtre s'ouvre sur votre écran, glissez-la vers l'autre, puis cliquez sur « Plein écran ».</p></section>
    <section><h3>Un autre appareil du même réseau</h3><p>Ordinateur du vidéoprojecteur, tablette, télévision avec navigateur : scannez ce code ou ouvrez l'adresse. Aucun mot de passe : l'adresse ne montre que ce que vous projetez.</p><div class="qr">${code}</div><p class="adresse">${url}</p><button type="button" class="btn" data-copier>Copier l'adresse</button></section></div>`,
    boutons: [{ nom: 'annuler', libelle: 'Fermer' }],
    auMontage: (d, fermer) => {
      d.querySelector('[data-ouvrir]').onclick = () => { ouvrirFenetre(chemin); fermer('ouvert'); };
      d.querySelector('[data-copier]').onclick = async () => toast((await copier(url)) ? 'Adresse copiée' : 'Copie impossible : sélectionnez l\'adresse');
    } });
  return r;
}
async function ouvrirFenetre(chemin) {
  // La gestion des fenêtres multi-écrans n'existe que dans Chrome et Edge, sur une adresse sûre (localhost ou https).
  let place = 'popup,width=1280,height=720';
  try { if (window.getScreenDetails) { const s = await window.getScreenDetails(), x = s.screens.find((y) => !y.isPrimary) || s.screens.find((y) => y !== s.currentScreen); if (x) place = `popup,left=${x.availLeft},top=${x.availTop},width=${x.availWidth},height=${x.availHeight}`; } } catch { /* permission refusée : fenêtre ordinaire */ }
  const f = window.open(chemin, 'lesacag-ecran', place);
  if (!f) toast('Le navigateur a bloqué la fenêtre : autorisez les fenêtres pour cette adresse', 'erreur');
}
export async function autreAppareil() {
  const { adresses, ici, secours, reglable, certificat } = await api('GET', '/api/adresses'), l = adresses.slice(0, 3);
  if (!l.length) { toast('Cet ordinateur n\'est relié à aucun réseau', 'erreur'); return; }
  const codes = await Promise.all(l.map(qr));
  const r = await fenetre({ titre: 'Relier une tablette ou un téléphone', contenu: html`${secours ? html`<p class="avis">${icone('alerte')}<span>Mode de secours : les échanges avec la tablette ne sont pas chiffrés, mot de passe compris. Les transferts sont désactivés.</span></p>` : ''}
    <ol class="marche-a-suivre"><li>Reliez l'appareil au même réseau Wi-Fi que cet ordinateur.</li><li>Scannez ce code avec l'appareil photo${l.length > 1 ? ' (si rien ne s\'ouvre, essayez le suivant)' : ''}.</li><li>La première fois, suivez les indications affichées. Puis saisissez votre identifiant et votre mot de passe.</li></ol>
    ${l.map((u, i) => html`<div class="qr">${codes[i]}</div><p class="adresse">${u}</p>`)}
    ${certificat && !secours ? html`<details class="repli"><summary>Vérifier le certificat</summary><p>Avant de toucher « Installer », la tablette peut afficher le détail du certificat <b>${certificat.nom}</b>. Son empreinte SHA-256 doit être exactement :</p><p class="adresse">${certificat.empreinte}</p></details>` : ''}
    ${ici && reglable ? html`<details class="repli"><summary>${secours ? 'Revenir à la connexion chiffrée' : 'La tablette refuse la connexion ?'}</summary><p>${secours ? 'Les appareils reliés sans chiffrement devront se reconnecter.' : 'En dernier recours, acceptez une connexion non chiffrée jusqu\'à l\'arrêt de l\'application. Sur un réseau partagé, votre mot de passe pourrait être lu : ne le faites que sur votre propre Wi-Fi ou partage de connexion.'}</p><button type="button" class="btn ${secours ? 'principal' : 'danger'}" data-bouton="secours">${secours ? 'Rétablir le chiffrement' : 'Accepter sans chiffrement'}</button></details>` : ''}`, boutons: [{ nom: 'annuler', libelle: 'Fermer' }] });
  if (r === 'secours') { await api('POST', '/api/secours', { actif: !secours }); toast(secours ? 'Connexion chiffrée rétablie' : 'Mode de secours actif jusqu\'à l\'arrêt de l\'application'); await autreAppareil(); }
}
