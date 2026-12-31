// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Fin de parcours : contrôles, signatures, version définitive, envoi aux membres, journal.
import { api, html, icone, fenetre, confirmer, choisirFichier, copier, dateFr, dateHeure, heure, taille, toast, pluriel, brut } from '../noyau.js';
import { E, agir, chemin, appliquer, vider } from '../espace.js';
import { NOMS } from './assemblees.js';
import { ouvrirDocument } from './annexes.js';
import { saisirSignature } from './signature.js';

let journal = null;
export async function charger() { journal = await api('GET', chemin('/journal')); }
const ROLES = [['president', 'Président de séance'], ['secretaire', 'Secrétaire de séance']];
const nom = (id) => E.ag.participants.find((p) => p.membre_id === id)?.nom;

export function rendre() {
  const a = E.ag, bloquants = a.controles.filter((c) => c.niveau === 'bloquant'), alertes = a.controles.filter((c) => c.niveau !== 'bloquant'), final = a.statut === 'final', signes = ROLES.every(([r]) => a.signatures[r]?.valide), doc = a.documents.find((d) => d.type === 'cr');
  return html`<div class="etapes">
  <section class="bloc etape ${final || !bloquants.length ? 'faite' : ''}"><h2>1. Contrôles</h2>${final ? html`<p>Compte rendu définitif.</p>` : html`${bloquants.length ? html`<p>À régler avant signature :</p>${controles(bloquants, 'bloquant')}` : html`<p>Rien n'empêche la signature.</p>`}${alertes.length ? html`<p>À vérifier :</p>${controles(alertes)}` : ''}`}</section>
  <section class="bloc etape ${final || signes ? 'faite' : ''}"><h2>2. Signatures</h2>${final && doc?.origine === 'papier' ? html`<p>Document signé à la main, numérisé puis déposé.</p>` : html`<p>Faites relire le compte rendu à l'écran, puis signez au doigt ou au stylet. Toute modification du texte annule les signatures.</p>
    <div class="signataires">${ROLES.map(([r, t]) => { const s = a.signatures[r], n = nom(a.bureau[`${r}_id`]); return html`<div class="${s?.valide ? 'signe' : ''}"><b>${t}</b><span>${n || 'non désigné'}</span>${s ? html`<em>${s.valide ? `Signé le ${dateHeure(s.signe_le)}` : 'Texte modifié depuis : à signer de nouveau'}</em>` : ''}${final ? '' : html`<button class="btn ${s?.valide ? '' : 'principal'}" data-a="signer" data-r="${r}" ${bloquants.length || a.statut !== 'levee' ? brut('disabled') : ''}>${icone('signer')}${s ? 'Signer de nouveau' : 'Signer'}</button>`}</div>`; })}</div>
    <p class="note">Il s'agit d'une signature électronique simple : elle est recevable, mais en cas de contestation c'est à l'association d'en établir la fiabilité (règlement eIDAS, art. 25 ; Code civil, art. 1367). Pour une banque ou une administration qui exige un original, imprimez le PDF, signez à la main et déposez le document numérisé.</p>`}</section>
  <section class="bloc etape ${final ? 'faite' : ''}"><h2>3. Version définitive</h2>${final ? html`<p><b>${doc.nom}</b><br>Version ${doc.version}, ${taille(doc.taille)}, enregistrée le ${dateHeure(doc.cree_le)}.</p><div class="actions"><button class="btn principal" data-a="voir" data-id="${doc.id}">${icone('document')}Ouvrir</button><a class="btn" href="/api/documents/${doc.id}?dl=1">${icone('telecharger')}Télécharger</a><button class="btn" data-a="rouvrir">Corriger le compte rendu</button></div>`
    : html`<p>Le PDF est figé et ne contient aucune adresse de courriel.</p><div class="actions"><button class="btn principal" data-a="finaliser" ${signes && !bloquants.length ? '' : brut('disabled')}>${icone('cadenas')}Produire le PDF définitif</button><button class="btn" data-a="imprimer">${icone('document')}PDF à imprimer</button><button class="btn" data-a="papier" ${bloquants.length || a.statut !== 'levee' ? brut('disabled') : ''}>${icone('deposer')}Déposer le document signé à la main</button></div>`}</section>
  <section class="bloc etape ${final && a.envois.some((e) => e.document_id === doc?.id && e.statut === 'envoye') ? 'faite' : ''}"><h2>4. Envoi aux membres</h2>${final ? html`<p>Chaque membre reçoit son propre message : les adresses ne sont visibles de personne.</p><div class="actions"><button class="btn principal" data-a="envoyer">${icone('envoyer')}Envoyer par courriel</button><button class="btn" data-a="adresses">${icone('copier')}Copier les adresses (Cci)</button></div>${suivi(a.envois.filter((e) => e.document_id === doc?.id))}` : html`<p>Disponible quand la version définitive est produite.</p>`}</section>
  </div>
  <div class="colonnes"><section class="bloc"><h2>Documents enregistrés</h2>${a.documents.length ? html`<ul class="documents">${a.documents.map((d) => html`<li><button class="lien" data-a="voir" data-id="${d.id}">${d.nom}</button><span>${dateHeure(d.cree_le)} · SHA-256 ${d.empreinte.slice(0, 16)}…</span></li>`)}</ul>` : html`<p>Aucun document enregistré.</p>`}<div class="actions"><button class="btn" data-a="exporter">${icone('telecharger')}Exporter le dossier</button></div></section>
  <section class="bloc"><h2>Journal</h2><p>${journal?.controle.ok ? `Chaîne vérifiée : ${pluriel(journal.controle.lignes, 'ligne')}, aucune altération.` : html`<b class="attention">La chaîne du journal est rompue à la ligne ${journal?.controle.rupture}.</b>`}</p><ol class="journal" data-defil="journal">${(journal?.lignes || []).map((l) => html`<li><time>${dateHeure(l.ts)}</time><span><b>${LIBELLES[l.action] || l.action}</b> ${resume(l)}</span><em>${l.auteur || ''}</em></li>`)}</ol></section></div>`;
}
const controles = (l, k = '') => html`<ul class="controles ${k}">${l.map((c) => html`<li>${icone('alerte')}<span>${c.message}</span><a href="#/ag/${E.ag.id}/${c.onglet}">Voir</a></li>`)}</ul>`;
const suivi = (l) => { const d = new Map(); for (const e of l) d.set(e.membre_id, e); const x = [...d.values()]; if (!x.length) return ''; const n = (s) => x.filter((e) => e.statut === s).length; return html`<p><b>${pluriel(n('envoye'), 'message envoyé', 'messages envoyés')}</b>${n('attente') ? `, ${n('attente')} en cours` : ''}${n('echec') ? html`, <b class="attention">${n('echec')} en échec</b>` : ''}</p><ul class="suivi">${x.map((e) => html`<li class="${e.statut}">${nom(e.membre_id) || 'Membre retiré'} <span>${{ envoye: `envoyé à ${heure(e.ts)}`, attente: 'en cours', echec: e.erreur }[e.statut]}</span></li>`)}</ul>`; };
const LIBELLES = { 'assemblee.creee': 'Assemblée créée', 'dossier.importe': 'Dossier importé', 'dossier.exporte': 'Dossier exporté', 'regles.modifiees': 'Règles de vote modifiées', 'ordre_du_jour.ajout': 'Point ajouté', 'ordre_du_jour.retrait': 'Point retiré', 'participant.modifie': 'Présence', 'quorum.recompte': 'Quorum recompté', 'seance.ouvrir': 'Séance ouverte', 'seance.suspendre': 'Séance suspendue', 'seance.reprendre': 'Séance reprise', 'seance.lever': 'Séance levée', 'seance.rouvrir': 'Séance rouverte', 'seance.corriger_heure': 'Heure corrigée', 'seance.annuler_ouverture': 'Ouverture annulée', 'point.demarrer': 'Point abordé', 'point.terminer': 'Point terminé', 'point.reporter': 'Point reporté', 'point.reprendre': 'Report annulé', 'vote.enregistrer': 'Vote enregistré', 'vote.annuler': 'Vote annulé', 'vote.ajourner': 'Résolution ajournée', 'vote.retirer': 'Résolution retirée', 'annexe.deposee': 'Annexe déposée', 'annexe.nouvelle_version': 'Nouvelle version d\'annexe', 'annexe.texte_modifie': 'Texte d\'annexe modifié', 'annexe.version_affichage': 'Version d\'affichage ajoutée', 'annexe.retiree': 'Annexe retirée', 'cr.signature': 'Signature', 'cr.signature_effacee': 'Signature effacée', 'cr.definitif': 'Version définitive', 'cr.rouvert': 'Compte rendu rouvert', 'envoi.cr': 'Envoi du compte rendu', 'envoi.convocation': 'Envoi de la convocation', 'assemblee.archivee': 'Assemblée retirée' };
function resume({ action, details: d }) {
  if (!d) return '';
  if (action === 'vote.enregistrer') { const r = d.resultat; return `${d.resolution} : ${r.pour !== undefined ? `${r.pour} pour, ${r.contre} contre, ${pluriel(r.abstention, 'abstention')}` : r.adopte ? 'choix arrêté' : 'aucun choix arrêté'}`; }
  if (action === 'participant.modifie') return `${d.nom} : ${{ present: d.depart ? 'parti' : 'présent', represente: 'représenté', excuse: 'excusé', absent: 'absent', attendu: 'non pointé' }[d.presence]}`;
  if (action === 'seance.corriger_heure') return `${heure(d.avant)} devient ${heure(d.apres)} (${d.motif})`;
  if (action.startsWith('envoi.')) return pluriel(d.destinataires, 'destinataire');
  return d.titre || d.resolution || d.fichier || d.nom || d.motif || '';
}

// Fenêtre d'envoi, commune à la convocation et au compte rendu.
export async function envoyer(type) {
  const a = E.ag, l = await api('GET', chemin('/destinataires')), avec = l.filter((d) => d.courriel), sans = l.filter((d) => !d.courriel), cr = type === 'cr', de = `${NOMS[a.type].toLowerCase()} du ${dateFr(a.date)}`, pieces = a.annexes.filter((x) => (cr ? x.au_cr : x.joindre)), assoc = a.entete_courant.nom || a.entete.nom;
  if (!avec.length) { toast('Aucun membre n\'a d\'adresse de courriel : complétez la page Membres', 'erreur'); return; }
  const corps = cr ? `Madame, Monsieur, chers adhérents,\n\nVeuillez trouver ci-joint le compte rendu signé de l'${de}.\n\nCordialement,\n${assoc}` : `Madame, Monsieur, chers adhérents,\n\nVeuillez trouver ci-joint la convocation à l'${de}${a.heure ? ` à ${a.heure.replace(':', ' h ')}` : ''}, ${a.lieu}.\n\nEn cas d'absence, le bon de pouvoir figure à la fin de la convocation.\n\nCordialement,\n${a.convocation.signataire || assoc}`;
  const r = await fenetre({ titre: cr ? 'Envoyer le compte rendu' : 'Envoyer la convocation', large: true, contenu: html`${sans.length ? html`<p class="avis">${icone('alerte')}<span>Sans adresse, à prévenir autrement : ${sans.map((d) => d.nom).join(', ')}.</span></p>` : ''}${cr ? '' : html`<p class="avis neutre">${icone('info')}<span>La convocation sera datée d'aujourd'hui.</span></p>`}
    <fieldset class="destinataires"><legend>${pluriel(avec.length, 'destinataire')}</legend>${avec.map((d) => html`<label class="case"><input type="checkbox" name="m${d.membre_id}" checked><span>${d.nom} <small>${d.courriel}</small></span></label>`)}</fieldset>
    <label class="champ"><span>Objet</span><input name="objet" required value="${cr ? `${assoc} – ${a.regles.titre_document} de l'${de}` : `${assoc} – Convocation à l'${de}`}"></label><label class="champ"><span>Message</span><textarea name="message" rows="8" required>${corps}</textarea></label>
    ${pieces.length ? html`<fieldset class="destinataires"><legend>Joindre aussi les annexes (20 Mo au plus)</legend>${pieces.map((x) => html`<label class="case"><input type="checkbox" name="a${x.id}" ${cr || x.taille > 8e6 ? '' : brut('checked')}><span>Annexe ${x.numero} – ${x.titre} <small>${taille(x.taille)}</small></span></label>`)}</fieldset>` : ''}`,
    boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Envoyer', genre: 'principal', valide: true }],
    valider: (v) => api('POST', chemin('/envois'), { type, objet: v.objet, message: v.message, membres: avec.filter((d) => v[`m${d.membre_id}`]).map((d) => d.membre_id), annexes: pieces.filter((x) => v[`a${x.id}`]).map((x) => x.id) }) });
  if (r) { appliquer(r); toast('Envoi en cours : le suivi s\'affiche dans Clôture et envoi'); }
}
export const actions = {
  signer: async (b) => {
    await vider(); const r = b.dataset.r, n = nom(E.ag.bureau[`${r}_id`]), h = E.ag.contenu_empreinte, reste = E.ag.a_completer;
    const image = await saisirSignature(ROLES.find(([k]) => k === r)[1], n, reste ? `Attention : ${pluriel(reste, 'mention')} entre crochets restent dans le texte. Si vous les complétez après, il faudra signer de nouveau.` : 'En signant, vous attestez avoir relu le compte rendu affiché dans l\'onglet précédent.');
    if (image) await agir('POST', '/signatures', { role: r, image, empreinte: h });
  },
  finaliser: async () => {
    await vider(); const reste = E.ag.a_completer;
    if (!await confirmer('Produire la version définitive ?', `${reste ? `${pluriel(reste, 'mention')} entre crochets resteront surlignées dans le PDF. ` : ''}Le compte rendu ne sera plus modifiable, sauf à le rouvrir et à le faire signer de nouveau.`, { action: reste ? 'Produire malgré tout' : 'Produire le PDF' })) return;
    if (await agir('POST', '/finaliser', { malgre_mentions: !!reste })) { toast('Version définitive enregistrée'); await charger(); appliquer(E.ag); }
  },
  imprimer: async () => { await vider(); ouvrirDocument(chemin('/cr.pdf?original=1'), 'Compte rendu à imprimer'); },
  papier: async () => { const [f] = await choisirFichier('.pdf'); if (!f) return; const reste = E.ag.a_completer; if (!await confirmer('Déposer ce document comme version définitive ?', `« ${f.name} » sera la version envoyée aux membres. Vérifiez qu'il porte les deux signatures.`, { action: 'Déposer' })) return; appliquer(await api('POST', chemin(`/finaliser-papier${reste ? '?malgre_mentions=1' : ''}`), f, { fichier: true })); toast('Version définitive enregistrée'); },
  rouvrir: async () => { const v = await fenetre({ titre: 'Corriger le compte rendu', contenu: html`<p>La version définitive actuelle est conservée. Le texte redevient modifiable et devra être signé de nouveau.</p><label class="champ"><span>Motif de la correction</span><input name="motif" required minlength="5"></label>`, boutons: [{ nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Rouvrir', genre: 'principal', valide: true }], valider: (x) => api('POST', chemin('/rouvrir'), x) }); if (v) appliquer(v); },
  voir: (b) => ouvrirDocument(`/api/documents/${b.dataset.id}`, E.ag.documents.find((d) => d.id === +b.dataset.id).nom),
  envoyer: () => envoyer('cr'),
  adresses: async () => { const l = (await api('GET', chemin('/destinataires'))).map((d) => d.courriel).filter(Boolean); if (!l.length) { toast('Aucune adresse enregistrée', 'erreur'); return; } toast((await copier(l.join('; '))) ? `${pluriel(l.length, 'adresse copiée', 'adresses copiées')} : collez-les dans le champ Cci, jamais dans À` : 'Copie impossible sur cet appareil', 'ok', 8000); },
  exporter: async () => { await vider(); location.href = chemin('/export'); },
};
