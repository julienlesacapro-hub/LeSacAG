// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Modification du texte d'une annexe Word, paragraphe par paragraphe, et suivi des amendements de la séance.
import { api, html, icone, brut, confirmer, fenetre, toast, echec, pluriel } from '../noyau.js';
import { E, agir, chemin, appliquer, vider, fige, projeter } from '../espace.js';
import { amendement } from '../rendu.js';

const annexe = (id) => E.ag.annexes.find((x) => x.id === +id);
export const modifiable = (x) => x.ext === 'docx' && !x.adoptee && !fige();
const TITRE = /^(article|annexe|titre|chapitre|section|préambule)(\s|$)/i;

// Les modifications non enregistrées restent sur l'appareil tant que l'onglet est ouvert, même après un rechargement.
const cleDe = (id) => `texte-annexe:${id}`;
const lireBrouillon = (id) => { try { return JSON.parse(sessionStorage.getItem(cleDe(id))) || { modifs: [] }; } catch { return { modifs: [] }; } };
const garder = (id, b) => { try { if (b.modifs.length) sessionStorage.setItem(cleDe(id), JSON.stringify(b)); else sessionStorage.removeItem(cleDe(id)); } catch { /* stockage indisponible : le brouillon vit en mémoire */ } };

export async function modifierTexte(id) {
  await vider();
  let x = annexe(id);
  if (x.adoptee) { await fenetre({ titre: 'Annexe adoptée', contenu: html`<p>La version ${x.adoptee.version} a été adoptée par la résolution « ${x.adoptee.resolution} ». Elle est verrouillée : le compte rendu cite exactement le texte voté.</p><p>Pour la modifier, corrigez d'abord ce vote dans l'onglet Séance.</p>`, boutons: [{ nom: 'annuler', libelle: 'Fermer' }] }); return; }
  let doc = await api('GET', chemin(`/annexes/${id}/texte`)), b = lireBrouillon(id), perdues = [], ouvert = null, envoi = false;
  const reprendre = () => { // brouillon fait sur une version précédente : replacé d'après le texte d'origine de chaque paragraphe
    if (b.version_id && b.version_id !== doc.version_id) {
      const ok = []; for (const m of b.modifs) { const p = doc.paragraphes.filter((y) => y.texte === m.avant).sort((u, v) => Math.abs(u.i - m.i) - Math.abs(v.i - m.i))[0]; if (p) ok.push({ ...m, i: p.i }); else perdues.push(m); }
      b.modifs = ok;
    }
    b.version_id = doc.version_id; garder(id, b);
  };
  reprendre();

  const d = document.createElement('dialog'); d.className = 'texte-annexe';
  const de = (i, action) => b.modifs.find((m) => m.i === i && m.action === action), ajouts = (i) => b.modifs.filter((m) => m.i === i && m.action === 'ajouter');
  const formulaire = (cle, valeur, p, ajout) => html`<div class="saisie"><textarea aria-label="${ajout ? 'Nouveau paragraphe' : 'Texte du paragraphe'}" spellcheck="true">${valeur}</textarea><div class="actions"><button class="btn principal" data-t="valider" data-k="${cle}">Valider</button><button class="btn" data-t="annuler">Annuler</button>${ajout ? '' : html`<button class="lien" data-t="ajouter" data-i="${p.i}">Ajouter un paragraphe après</button>${p.objet ? '' : html`<button class="lien danger" data-t="supprimer" data-i="${p.i}">Supprimer</button>`}`}</div></div>`;
  const ligne = (p) => {
    const r = de(p.i, 'remplacer'), s = de(p.i, 'supprimer'), titre = TITRE.test(p.texte.trim()) && p.texte.length < 160;
    return html`<li data-i="${p.i}" class="${titre ? 'titre' : ''} ${p.liste ? 'puce' : ''} ${r ? 'modifie' : ''} ${s ? 'supprime' : ''}">
      ${ouvert === `p${p.i}` ? formulaire(`p${p.i}`, r?.texte ?? p.texte, p) : html`<button class="para" data-t="ouvrir" data-k="p${p.i}" ${s ? brut('disabled') : ''}>${r?.texte ?? p.texte}</button>`}
      ${(r || s) && ouvert !== `p${p.i}` ? html`<div class="marque-texte"><span>${s ? 'À supprimer' : 'Modifié'}</span><button class="lien" data-t="retablir" data-m="${b.modifs.indexOf(r || s)}">Rétablir</button></div>` : ''}
      ${ajouts(p.i).map((m) => { const k = `a${b.modifs.indexOf(m)}`; return html`<div class="ajoute">${ouvert === k ? formulaire(k, m.texte, p, true) : html`<button class="para" data-t="ouvrir" data-k="${k}">${m.texte}</button><div class="marque-texte"><span>Ajouté</span><button class="lien" data-t="retablir" data-m="${b.modifs.indexOf(m)}">Retirer</button></div>`}</div>`; })}
      ${ouvert === `n${p.i}` ? html`<div class="ajoute">${formulaire(`n${p.i}`, '', p, true)}</div>` : ''}</li>`;
  };
  const visibles = () => doc.paragraphes.filter((p) => p.texte.trim() && !p.sommaire);
  const pied = () => { const n = b.modifs.length; d.querySelector('footer').innerHTML = html`<span>${n ? pluriel(n, 'modification à enregistrer', 'modifications à enregistrer') : ouvert ? 'Modification en cours.' : 'Touchez un paragraphe pour le modifier.'}</span><button class="btn principal" data-t="enregistrer" ${(n || ouvert) && !envoi ? '' : brut('disabled')} ${envoi ? brut('aria-busy="true"') : ''}>${envoi ? 'Enregistrement…' : `Enregistrer la version ${doc.version + 1}`}</button>`.s; };
  const hauteur = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
  const redessiner = (i, foyer = false) => {
    const p = doc.paragraphes.find((y) => y.i === i), l = d.querySelector(`li[data-i="${i}"]`); if (l) l.outerHTML = ligne(p).s;
    const t = d.querySelector(`li[data-i="${i}"] textarea`); if (t) { hauteur(t); if (foyer) { t.focus({ preventScroll: true }); t.closest('li').scrollIntoView({ block: 'nearest' }); } }
    pied();
  };
  const filtrer = () => { const q = d.querySelector('[type=search]').value.trim().toLocaleLowerCase('fr'); let n = 0; for (const l of d.querySelectorAll('li[data-i]')) { l.hidden = !!q && !l.textContent.toLocaleLowerCase('fr').includes(q); if (!l.hidden) n++; } d.querySelector('.rien').hidden = n > 0; };
  const dessiner = () => {
    const l = visibles(), titres = l.filter((p) => TITRE.test(p.texte.trim()) && p.texte.length < 160);
    d.innerHTML = html`<header><button class="btn-ic" data-t="fermer" aria-label="Fermer">${icone('fermer', 22)}</button><h2>Annexe ${x.numero} – ${x.titre} <small>version ${doc.version}</small></h2><div class="outils-texte">${titres.length > 2 ? html`<select data-t="aller" aria-label="Aller à"><option value="">Aller à…</option>${titres.map((p) => html`<option value="${p.i}">${p.texte.trim().slice(0, 70)}</option>`)}</select>` : ''}<input type="search" placeholder="Chercher un mot" aria-label="Chercher dans le texte"></div></header>
      <div class="lignes-texte">${perdues.length ? html`<div class="perdues"><b>${pluriel(perdues.length, 'modification à reprendre', 'modifications à reprendre')}</b><p>Le document a changé sur un autre appareil. Ces textes n'ont pas pu être replacés :</p>${perdues.map((m) => html`<blockquote>${m.action === 'supprimer' ? `Suppression : ${m.avant}` : m.texte}</blockquote>`)}</div>` : ''}<ol>${l.map(ligne)}</ol><p class="rien" hidden>Aucun paragraphe ne contient ce mot.</p></div><footer></footer>`.s;
    pied();
  };
  document.body.append(d); d.showModal(); dessiner();

  const fermer = () => { d.close(); d.remove(); removeEventListener('beforeunload', retenir); };
  const retenir = (e) => { if (b.modifs.length || ouvert) e.preventDefault(); };
  addEventListener('beforeunload', retenir);
  const quitter = async () => {
    if (envoi || !valider(true)) return; // un texte tapé sans être validé n'est jamais perdu
    if (b.modifs.length) {
      const r = await fenetre({ titre: 'Modifications non enregistrées', contenu: html`<p>${pluriel(b.modifs.length, 'modification n\'est pas enregistrée', 'modifications ne sont pas enregistrées')} dans le document.</p>`, boutons: [{ nom: 'jeter', libelle: 'Abandonner', genre: 'danger' }, { nom: 'plus-tard', libelle: 'Garder pour plus tard' }, { nom: 'enregistrer', libelle: 'Enregistrer', genre: 'principal' }] });
      if (!r) return; if (r === 'enregistrer') { await enregistrer(); return; } if (r === 'jeter') { b.modifs = []; garder(id, b); }
    }
    fermer();
  };
  async function enregistrer() {
    if (envoi || !valider(true)) return;
    if (!b.modifs.length) { toast('Le texte est identique : rien à enregistrer'); return; }
    envoi = true; pied();
    try {
      const a = await api('POST', chemin(`/annexes/${id}/texte`), { version_id: doc.version_id, modifs: b.modifs.map(({ i, action, texte }) => ({ i, action, texte })) }); delete a.annexe_id;
      b.modifs = []; garder(id, b); fermer(); appliquer(a);
      const y = annexe(id); toast(`Version ${y.version} enregistrée${y.amendements.length ? `, ${pluriel(y.amendements.length, 'amendement')} au compte rendu` : ''}`);
    } catch (e) {
      envoi = false;
      if (e.statut === 409 && e.details?.version_id) { doc = await api('GET', chemin(`/annexes/${id}/texte`)); ouvert = null; reprendre(); dessiner(); toast('Le document avait changé sur un autre appareil. Vérifiez vos modifications, puis enregistrez.', 'erreur'); } else { pied(); echec(e); }
    }
  }
  const poser = (m) => { b.modifs = b.modifs.filter((y) => !(y.i === m.i && y.action === m.action && m.action !== 'ajouter')); b.modifs.push(m); garder(id, b); };
  const rang = (k) => (k[0] === 'a' ? b.modifs[+k.slice(1)].i : +k.slice(1)), origine = (i) => doc.paragraphes.find((p) => p.i === i).texte;
  const GESTES = {
    fermer: quitter, enregistrer,
    ouvrir: (t) => { const k = t.dataset.k; if (!valider(true)) return; ouvert = k; redessiner(rang(ouvert), true); },
    annuler: () => { const i = rang(ouvert); ouvert = null; redessiner(i); },
    ajouter: (t) => { const i = +t.dataset.i; if (!valider(true)) return; ouvert = `n${i}`; redessiner(i, true); },
    supprimer: (t) => { const i = +t.dataset.i; b.modifs = b.modifs.filter((m) => !(m.i === i && m.action === 'remplacer')); poser({ i, action: 'supprimer', avant: origine(i) }); ouvert = null; redessiner(i); },
    retablir: (t) => { const m = b.modifs[+t.dataset.m]; if (ouvert?.[0] === 'a') ouvert = null; b.modifs.splice(+t.dataset.m, 1); garder(id, b); for (const i of new Set([m.i, ...b.modifs.map((y) => y.i)])) redessiner(i); },
    valider: () => valider(),
  };
  function valider(silence = false) {
    if (!ouvert) return true;
    const i = rang(ouvert), z = d.querySelector(`li[data-i="${i}"] textarea`), s = z.value;
    if (!s.trim()) { if (ouvert[0] === 'n' && silence) { ouvert = null; redessiner(i); return true; } toast(ouvert[0] === 'p' ? 'Texte vide : utilisez « Supprimer » pour retirer le paragraphe' : 'Saisissez le texte du nouveau paragraphe', 'erreur'); return false; }
    if (ouvert[0] === 'p') { b.modifs = b.modifs.filter((m) => !(m.i === i && m.action === 'remplacer')); if (s !== origine(i)) poser({ i, action: 'remplacer', texte: s, avant: origine(i) }); else garder(id, b); } else if (ouvert[0] === 'a') { b.modifs[+ouvert.slice(1)].texte = s; garder(id, b); } else poser({ i, action: 'ajouter', texte: s, avant: origine(i) });
    ouvert = null; redessiner(i); return true;
  }
  d.addEventListener('click', (e) => { const t = e.target.closest('button[data-t]'); if (t && !t.disabled) Promise.resolve(GESTES[t.dataset.t]?.(t)).catch(echec); });
  d.addEventListener('input', (e) => { if (e.target.matches('textarea')) hauteur(e.target); if (e.target.matches('[type=search]')) filtrer(); });
  d.addEventListener('change', (e) => { if (e.target.dataset.t !== 'aller' || !e.target.value) return; const q = d.querySelector('[type=search]'); if (q.value) { q.value = ''; filtrer(); } d.querySelector(`li[data-i="${e.target.value}"]`)?.scrollIntoView({ block: 'start' }); e.target.value = ''; });
  d.addEventListener('keydown', (e) => { if (e.target.matches('textarea') && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); valider(); } if (e.key === 'Escape' && ouvert) { e.preventDefault(); e.stopPropagation(); GESTES.annuler(); } });
  // Échap ou changement de page : le brouillon est déjà gardé sur l'appareil.
  d.addEventListener('cancel', (e) => { e.preventDefault(); if (e.isTrusted) quitter().catch(echec); else { valider(true); fermer(); if (b.modifs.length) toast('Vos modifications non enregistrées sont gardées sur cet appareil'); } });
}

// ------------------------------------------------------------------ amendements de la séance
export function amendementsDuPoint(p) {
  const l = E.ag.annexes.filter((x) => x.point_id === p.id && x.amendements?.length);
  return l.map((x) => html`<details class="amendements" data-cle="am${x.id}" open><summary>Annexe ${x.numero} : ${pluriel(x.amendements.length, 'amendement')} <em>inscrit${x.amendements.length > 1 ? 's' : ''} au compte rendu</em></summary>${x.amendements.map((a, k) => html`<div class="un-amendement">${amendement(a)}<div class="actions">
    <button class="btn fin" data-a="projeter-amendement" data-id="${x.id}" data-k="${k}">${icone('ecran')}Projeter</button>${modifiable(x) ? html`<button class="btn fin" data-a="voter-amendement" data-id="${x.id}" data-k="${k}">${icone('vote')}Mettre aux voix</button><button class="lien" data-a="retablir-amendement" data-id="${x.id}" data-k="${k}">Rétablir le texte initial</button>` : ''}</div></div>`)}</details>`);
}
const texteAVoter = (x, a) => (a.apres === null ? `L'assemblée générale adopte la suppression du passage suivant de l'annexe ${x.numero} (${a.repere}) : « ${a.avant.trim()} »`
  : a.avant === null ? `L'assemblée générale adopte l'ajout du passage suivant à l'annexe ${x.numero} (${a.repere}) : « ${a.apres.trim()} »` : `L'assemblée générale adopte l'amendement suivant à l'annexe ${x.numero} (${a.repere}) : « ${a.apres.trim()} »`);

export const actions = {
  'modifier-texte': (b) => modifierTexte(+b.dataset.id),
  'projeter-amendement': async (b) => { await vider(); await projeter({ mode: 'amendement', annexe_id: +b.dataset.id, page: +b.dataset.k + 1 }); },
  // Un vote séparé sur l'amendement, placé avant le vote du document. Il ne verrouille pas l'annexe.
  'voter-amendement': async (b) => {
    const x = annexe(b.dataset.id), a = x.amendements[+b.dataset.k], avant = new Set(E.ag.points.flatMap((p) => p.blocs).map((y) => y.id));
    if (!await agir('POST', `/points/${x.point_id}/blocs`, { type: 'resolution', contenu: { intitule: `Amendement – ${a.repere}`, texte: texteAVoter(x, a), documents: [] } })) return;
    const p = E.ag.points.find((y) => y.id === x.point_id), n = p.blocs.find((y) => !avant.has(y.id)), ids = p.blocs.map((y) => y.id).filter((y) => y !== n.id), i = p.blocs.filter((y) => y !== n).findIndex((y) => y.type === 'resolution' && y.contenu.etat === 'a_voter' && y.documents.includes(x.id));
    if (i >= 0) { ids.splice(i, 0, n.id); await agir('PUT', '/blocs/ordre', { ids }); }
    document.getElementById(`bloc-${n.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  },
  'retablir-amendement': async (b) => {
    const x = annexe(b.dataset.id), a = x.amendements[+b.dataset.k];
    if (a.i === null && a.avant !== null && a.apres === null) throw new Error('Ce paragraphe ouvrait le document : rétablissez-le dans Word');
    if (!await confirmer('Rétablir le texte initial ?', `${a.repere} : l'amendement est retiré de l'annexe ${x.numero} et du compte rendu. Une nouvelle version est enregistrée.`, { action: 'Rétablir' })) return;
    const m = a.avant === null ? { i: a.i, action: 'supprimer' } : a.apres === null ? { i: a.i, action: 'ajouter', texte: a.avant } : { i: a.i, action: 'remplacer', texte: a.avant };
    if (await agir('POST', `/annexes/${x.id}/texte`, { version_id: x.version_id, modifs: [m] })) toast('Texte initial rétabli');
  },
};
