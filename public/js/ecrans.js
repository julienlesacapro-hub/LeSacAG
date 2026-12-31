// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Ouverture de l'écran de projection (second moniteur ou autre appareil), et QR codes.
import { api, html, brut, fenetre, toast, copier } from './noyau.js';
import { E } from './espace.js';

export async function qr(texte) { const { default: q } = await import('/vendor/qrcode.mjs'); const c = q(0, 'M'); c.addData(texte); c.make(); return brut(c.createSvgTag({ cellSize: 5, margin: 10, scalable: true })); }

export async function ouvrirEcran() {
  const chemin = `/ecran.html#${E.ag.cle_ecran}`, [adresse] = await api('GET', '/api/adresses'), url = `${adresse || location.origin}${chemin}`, code = await qr(url);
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
  const l = await api('GET', '/api/adresses');
  if (!l.length) { toast('Cet ordinateur n\'est relié à aucun réseau', 'erreur'); return; }
  const codes = await Promise.all(l.slice(0, 3).map(qr));
  await fenetre({ titre: 'Ouvrir sur une tablette ou un téléphone', contenu: html`<p>L'appareil doit être sur le même réseau Wi-Fi que cet ordinateur. Il demandera votre identifiant et votre mot de passe.</p>${l.slice(0, 3).map((u, i) => html`<div class="qr">${codes[i]}</div><p class="adresse">${u}</p>`)}`, boutons: [{ nom: 'annuler', libelle: 'Fermer' }] });
}
