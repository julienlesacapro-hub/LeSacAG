// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Fichier des membres : identité, fonction, droit de vote, adresse de courriel (jamais reprise dans le compte rendu).
import { api, html, icone, fenetre, confirmer, choisirFichier, toast, pluriel, brut } from '../noyau.js';
import { CASSES } from '../casse.js';

export const CATEGORIES = { actif: 'Membre actif', bienfaiteur: 'Membre bienfaiteur', honneur: 'Membre d\'honneur', invite: 'Invité' };
let liste = [], filtre = '';
export async function charger() { liste = await api('GET', '/api/membres'); }
const plat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function rendre() {
  const vus = liste.filter((m) => plat(`${m.nom} ${m.prenom} ${m.fonction}`).includes(plat(filtre))), actifs = liste.filter((m) => m.actif), votants = actifs.filter((m) => m.categorie === 'actif' && m.a_jour).length, sans = actifs.filter((m) => !m.courriel).length;
  return html`<header class="tete"><div><h1>Membres</h1><p>${pluriel(actifs.length, 'membre')} dont ${votants} avec droit de vote${sans ? html` · <b class="attention">${sans} sans adresse de courriel</b>` : ''}</p></div><div class="actions"><button class="btn" data-a="importer">${icone('deposer')}Importer une liste</button><button class="btn principal" data-a="ajouter">${icone('plus')}Ajouter un membre</button></div></header>
  <p class="avis neutre">${icone('cadenas')}<span>Les adresses de courriel servent uniquement à l'envoi. Elles n'apparaissent ni dans le compte rendu, ni sur l'écran de projection, ni dans l'export du dossier.</span></p>
  ${liste.length ? html`<label class="recherche">${icone('membres')}<input type="search" id="filtre-membres" placeholder="Rechercher un nom ou une fonction" value="${filtre}" data-i="filtrer" aria-label="Rechercher"></label>
  <div class="tableau"><table><thead><tr><th>Nom</th><th>Fonction</th><th>Qualité</th><th>Droit de vote</th><th>Courriel</th><th><span class="cache">Actions</span></th></tr></thead><tbody id="lignes-membres">${lignes(vus)}</tbody></table></div>` : html`<p class="vide">Ajoutez les membres un par un, ou importez un fichier CSV (colonnes : civilité, nom, prénom, courriel, fonction, catégorie, à jour).</p>`}`;
}
const lignes = (l) => l.map((m) => html`<tr class="${m.actif ? '' : 'inactif'}"><td><b>${m.nom}</b> ${m.prenom}</td><td>${m.fonction || '—'}</td><td>${CATEGORIES[m.categorie]}</td><td>${m.categorie === 'actif' && m.a_jour && m.actif ? html`<span class="etat final">Oui</span>` : html`<span class="etat">Non</span>`}</td><td>${m.courriel || html`<span class="attention">à compléter</span>`}</td><td class="fin"><button class="btn-ic" data-a="modifier" data-id="${m.id}" aria-label="Modifier ${m.nom}">${icone('crayon')}</button></td></tr>`);

export async function fiche(m = null) {
  const r = await fenetre({ titre: m ? `${m.prenom || ''} ${m.nom}`.trim() : 'Ajouter un membre', contenu: html`<div class="grille"><label class="champ petit"><span>Civilité</span><select name="civilite">${['', 'Mme', 'M.', 'Dr', 'Pr'].map((c) => html`<option ${c === (m?.civilite || '') ? brut('selected') : ''}>${c}</option>`)}</select></label><label class="champ"><span>Prénom</span><input name="prenom" value="${m?.prenom || ''}" data-casse="prenom" autocapitalize="words" autocomplete="off"></label><label class="champ"><span>Nom</span><input name="nom" value="${m?.nom || ''}" data-casse="nom" autocapitalize="words" required autocomplete="off"></label></div>
    <label class="champ"><span>Courriel</span><input type="email" name="courriel" value="${m?.courriel || ''}" data-casse="courriel" autocomplete="off"></label><label class="champ"><span>Fonction dans l'association</span><input name="fonction" value="${m?.fonction || ''}" placeholder="Président, trésorier, membre…"></label>
    <label class="champ"><span>Qualité</span><select name="categorie">${Object.entries(CATEGORIES).map(([k, t]) => html`<option value="${k}" ${k === (m?.categorie || 'actif') ? brut('selected') : ''}>${t}</option>`)}</select></label>
    <label class="case"><input type="checkbox" name="a_jour" ${!m || m.a_jour ? brut('checked') : ''}><span>À jour de cotisation (un membre actif à jour dispose du droit de vote)</span></label>`,
    boutons: [...(m ? [{ nom: 'retirer', libelle: 'Retirer', genre: 'danger' }] : []), { nom: 'annuler', libelle: 'Annuler' }, { nom: 'ok', libelle: 'Enregistrer', genre: 'principal', valide: true }], valider: (v) => api(m ? 'PUT' : 'POST', m ? `/api/membres/${m.id}` : '/api/membres', v) });
  if (r === 'retirer') { if (await confirmer('Retirer ce membre ?', 'S\'il figure dans une assemblée tenue, sa fiche est désactivée et son adresse effacée ; le compte rendu ne change pas.', { action: 'Retirer', genre: 'danger' })) { await api('DELETE', `/api/membres/${m.id}`); return true; } return null; }
  return r;
}

// Fichier CSV ou collage depuis un tableur : séparateur et accents détectés.
async function lireCsv(f) {
  const b = await f.arrayBuffer(); let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1252').decode(b); }
  return analyserCsv(t);
}
export function analyserCsv(t) {
  t = t.replace(/^\ufeff/, ''); const l1 = t.split('\n')[0], sep = ['\t', ';', ','].sort((a, b) => l1.split(b).length - l1.split(a).length)[0];
  const lignesCsv = []; let l = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === sep) { l.push(c); c = ''; } else if (x === '\n') { l.push(c); lignesCsv.push(l); l = []; c = ''; } else if (x !== '\r') c += x; }
  if (c || l.length) { l.push(c); lignesCsv.push(l); }
  const NOMS = [['courriel', /mail|courriel/], ['prenom', /prenom/], ['civilite', /civilite|titre/], ['fonction', /fonction|role/], ['categorie', /categorie|qualite|statut/], ['a_jour', /jour|cotis/], ['nom', /^nom/]];
  const cols = (lignesCsv.shift() || []).map((x) => (NOMS.find(([, re]) => re.test(plat(x).trim())) || [])[0]);
  if (!cols.includes('nom')) throw new Error('La première ligne doit contenir les noms de colonnes, dont « nom »');
  return lignesCsv.filter((x) => x.some((y) => y.trim())).map((x) => { const o = {}; cols.forEach((k, i) => { if (k) o[k] = (x[i] || '').trim(); }); if (o.categorie) { const p = plat(o.categorie); o.categorie = /bienf/.test(p) ? 'bienfaiteur' : /honn/.test(p) ? 'honneur' : /invit/.test(p) ? 'invite' : 'actif'; } if ('a_jour' in o) o.a_jour = /^(oui|o|1|x|vrai|true|yes)/i.test(o.a_jour); return o; });
}
export const actions = {
  ajouter: async () => { if (await fiche()) { await charger(); rafraichir(); } },
  modifier: async (b) => { if (await fiche(liste.find((m) => m.id === +b.dataset.id))) { await charger(); rafraichir(); } },
  filtrer: (t) => { filtre = t.value; document.getElementById('lignes-membres').innerHTML = html`${lignes(liste.filter((m) => plat(`${m.nom} ${m.prenom} ${m.fonction}`).includes(plat(filtre))))}`.s; },
  importer: async () => {
    const [f] = await choisirFichier('.csv,.txt,text/csv'); if (!f) return;
    const l = await lireCsv(f);
    if (await confirmer('Importer cette liste ?', `${pluriel(l.length, 'ligne')} : ${l.slice(0, 4).map((x) => `${CASSES.prenom(x.prenom)} ${CASSES.nom(x.nom)}`.trim()).join(', ')}${l.length > 4 ? '…' : ''}. Un membre déjà présent (même nom et prénom) est mis à jour.${l.some((x) => 'a_jour' in x) ? '' : ' Votre fichier n\'a pas de colonne « à jour » : le droit de vote restera à cocher.'}`, { action: 'Importer' })) { const r = await api('POST', '/api/membres/import', { lignes: l }); toast(`${pluriel(r.crees, 'membre ajouté', 'membres ajoutés')}, ${r.modifies} mis à jour`); await charger(); rafraichir(); }
  },
};
const rafraichir = async () => (await import('../app.js')).dessiner(true);
