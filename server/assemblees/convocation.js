// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Lecture d'une convocation (Word, ou texte extrait d'un PDF par le navigateur) : association, date, heure, lieu,
// ordre du jour, limite des pouvoirs, signataire. Ce qui n'est pas trouvé reste vide et se complète à l'écran.
const { texte } = require('../lib/commun');
const { PARTIES, lirePartie } = require('./parties');

const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const sansAccent = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, '\'');
const NOMBRES = { un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, dix: 10 };

function trouverDate(s) {
  const t = sansAccent(s);
  const m = t.match(new RegExp(`(\\d{1,2})(?:er)?\\s+(${MOIS.join('|')})\\s+(\\d{4})`));
  if (m) return `${m[3]}-${String(MOIS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const n = t.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  return n ? `${n[3]}-${n[2].padStart(2, '0')}-${n[1].padStart(2, '0')}` : null;
}
const trouverHeure = (s) => { const m = s.match(/\b([01]?\d|2[0-3])\s*(?:h|:|heures?)\s*([0-5]\d)?\b/i); return m ? `${m[1].padStart(2, '0')}:${m[2] || '00'}` : null; };

const estTitre = (s) => s.length > 8 && s === s.toUpperCase() && /[A-Z]{4}/.test(s);

function analyserConvocation(lignes) {
  const L = lignes.map((l) => (typeof l === 'string' ? { texte: l } : l)).map((l) => ({ ...l, texte: texte(l.texte, 2000).replace(/\s+/g, ' ') })).filter((l) => l.texte);
  const tout = L.map((l) => l.texte).join('\n'), plat = sansAccent(tout);
  const r = { type: 'age', points: [], avertissements: [] };
  const titre = L.findIndex((l) => /convocation/.test(sansAccent(l.texte)) && /assemblee/.test(sansAccent(l.texte)));
  const ref = titre >= 0 ? sansAccent(L[titre].texte) : plat;
  r.type = /mixte/.test(ref) ? 'mixte' : /extraordinaire/.test(ref) ? 'age' : /ordinaire/.test(ref) ? 'ago' : 'autre';

  // En-tête : lignes placées avant la date d'envoi, le destinataire ou le titre.
  const enTete = [];
  for (const l of L.slice(0, titre >= 0 ? titre : 0)) {
    const t = sansAccent(l.texte), envoi = l.texte.match(/^([A-ZÀ-Ý][^,\d]{1,40}), le (.+)$/);
    if (envoi) { r.ville = envoi[1].trim(); r.date_envoi = trouverDate(envoi[2]); break; }
    if (/^a l'attention/.test(t)) break;
    enTete.push(l.texte);
  }
  if (enTete.length) {
    r.nom = enTete[0];
    const adr = enTete.findIndex((x, i) => i > 0 && /\b\d{5}\b|\bBP\b|^\d+[ ,]|\b(rue|avenue|boulevard|place|chemin|quai)\b/i.test(x));
    let debut = adr;
    // La ligne qui précède l'adresse (organisme d'accueil) en fait partie si elle ne prolonge pas le titre.
    if (adr > 2 && /^(institut|hopital|mairie|maison|centre|chez|c\/o|universite|faculte|ecole|batiment)/.test(sansAccent(enTete[adr - 1]))) debut = adr - 1;
    r.titre = enTete.slice(1, debut > 0 ? debut : undefined).join(' ');
    r.adresse = debut > 0 ? enTete.slice(debut).join('\n') : '';
  }

  const champ = (re) => { const l = L.find((x) => re.test(sansAccent(x.texte))); return l ? l.texte.replace(/^[^:]*:\s*/, '') : null; };
  const dateTexte = champ(/^date\s*:/) || (L.find((l, i) => i > titre && trouverDate(l.texte)) || {}).texte || '';
  r.date = trouverDate(dateTexte); r.heure = trouverHeure(dateTexte.replace(/.*\d{4}/, '')) || trouverHeure(champ(/^heure\s*:/) || '');
  r.lieu = champ(/^lieu\s*:/) || '';
  r.distanciel = champ(/^(acces dematerialise|visioconference|a distance|lien)\s*:/) || '';

  const debut = L.findIndex((l) => /^ordre du jour/.test(sansAccent(l.texte)));
  if (debut >= 0) {
    for (const l of L.slice(debut + 1)) {
      const partie = lirePartie(l.texte);
      if (partie) { r.points.push(PARTIES[partie]); continue; }
      if (!l.liste && !r.points.length && /^ouverture( de la seance)?\s*:?$/.test(sansAccent(l.texte))) continue; // intertitre
      const num = l.texte.match(/^(\d{1,2})\s*[.)°-]\s*(.+)$/);
      // Un intertitre peut lui aussi être mis en liste dans Word : il se reconnaît à son texte ou à ses majuscules.
      if (/^(informations pratiques|conformement a|comptant sur|comptant vivement|bon de pouvoir|vote par procuration)/.test(sansAccent(l.texte))) break;
      if (!num && estTitre(l.texte) && !(r.points.length && estTitre(r.points[0])) && (r.points.length || !l.liste)) break;
      if (l.liste || num) r.points.push(num ? num[2] : l.texte);
      else if (r.points.length && !lirePartie(r.points.at(-1))) r.points[r.points.length - 1] += ` ${l.texte}`;
      else r.points.push(l.texte);
    }
    r.points = r.points.map((p) => p.replace(/\s+/g, ' ').trim().slice(0, 600));
  }
  const pv = plat.match(/(?:limite de|au plus|maximum de|maximum)\s+(\d+|un|deux|trois|quatre|cinq|dix)\s+(?:pouvoirs?|procurations?|mandats?)/) || plat.match(/(\d+|un|deux|trois|quatre|cinq|dix)\s+(?:pouvoirs?|procurations?)\s+(?:au plus|maximum|par mandataire)/);
  if (pv) r.pouvoirs_max = NOMBRES[pv[1]] || +pv[1];
  const infos = L.findIndex((l) => /^informations pratiques/.test(sansAccent(l.texte)));
  if (infos >= 0) {
    const suite = [];
    for (const l of L.slice(infos + 1)) { if (/^(comptant|le president|la presidente|dans l'attente|bien cordialement)/.test(sansAccent(l.texte)) || /bon de pouvoir/.test(sansAccent(l.texte))) break; suite.push(l.texte); }
    r.informations = suite.join(' ');
  }
  const sig = L.findIndex((l, i) => i > titre && /^(le president|la presidente)\b/.test(sansAccent(l.texte)) && l.texte.length < 80);
  if (sig >= 0 && L[sig + 1] && !/pouvoir/i.test(L[sig + 1].texte)) r.signataire = L[sig + 1].texte;

  if (!r.date) r.avertissements.push('Date de l\'assemblée non reconnue');
  if (!r.heure) r.avertissements.push('Heure de l\'assemblée non reconnue');
  if (!r.lieu) r.avertissements.push('Lieu non reconnu');
  if (!r.points.length) r.avertissements.push('Ordre du jour non reconnu : saisissez les points à la main');
  return r;
}

module.exports = { analyserConvocation, sansAccent };
