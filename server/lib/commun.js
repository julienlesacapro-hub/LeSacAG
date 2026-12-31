// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
const crypto = require('node:crypto');

class ErreurHttp extends Error {
  constructor(statut, message, details) {
    super(message);
    this.statut = statut;
    this.details = details;
  }
}

const maintenant = () => new Date().toISOString();
const empreinte = (donnees) => crypto.createHash('sha256').update(donnees).digest('hex');
const jeton = (octets = 24) => crypto.randomBytes(octets).toString('base64url');

// Écriture JSON à clés triées : deux contenus identiques donnent toujours la même empreinte.
function stable(v) {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
}

function estDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const estHeure = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const estCourriel = (s) => typeof s === 'string' && s.length <= 254
  && /^[^\s@<>"(),;:\\]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(s);

const texte = (v, max = 500) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const entier = (v, min = 0, max = 1e6) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new ErreurHttp(400, `Nombre invalide : ${v}`);
  return n;
};

const nomFichier = (s, max = 80) => String(s || 'document').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, max) || 'document';

// Dates et heures affichées dans le fuseau de l'association (et non celui du serveur).
const FUSEAU = process.env.FUSEAU || 'Europe/Paris';
const fmtDateLongue = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtDateSimple = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const premier = (s) => s.replace(/\b1 (?=janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)/, '1er ');
const dateLongue = (d) => (estDate(d) ? premier(fmtDateLongue.format(new Date(`${d}T00:00:00Z`))) : '');
const dateSimple = (d) => (estDate(d) ? premier(fmtDateSimple.format(new Date(`${d}T00:00:00Z`))) : '');
const partiesLocales = (iso) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, h: p.hour, m: p.minute, s: p.second };
};
const heureFr = (iso) => { if (!iso) return ''; const p = partiesLocales(iso); return `${+p.h} h ${p.m}`; };
const heureTexte = (hhmm) => (estHeure(hhmm) ? `${+hhmm.slice(0, 2)} h ${hhmm.slice(3)}` : '');
const dateHeureFr = (iso) => (iso ? `${dateSimple(partiesLocales(iso).date)} à ${heureFr(iso)}` : '');
const dateLocale = (iso) => partiesLocales(iso).date;

// Instant UTC correspondant à une date et une heure locales (gère l'heure d'été).
function instantLocal(date, hhmm) {
  const naif = Date.parse(`${date}T${hhmm}:00Z`);
  let t = naif;
  for (let i = 0; i < 2; i++) {
    const p = partiesLocales(new Date(t).toISOString());
    t += naif - Date.parse(`${p.date}T${p.h}:${p.m}:${p.s}Z`);
  }
  return new Date(t).toISOString();
}

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? (plusieurs || `${un}s`) : un}`;

module.exports = { ErreurHttp, maintenant, empreinte, jeton, stable, estDate, estHeure, estCourriel, texte, entier, nomFichier,
  dateLongue, dateSimple, heureFr, heureTexte, dateHeureFr, dateLocale, instantLocal, pluriel, FUSEAU };
