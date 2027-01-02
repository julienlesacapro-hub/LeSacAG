// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Transferts de fichiers entre les appareils reliés à l'application.
// Trajet : connexion chiffrée exigée (voir server/app.js). Sur le disque : AES-256-GCM, une clé par fichier, gardée en mémoire seulement.
// Arrêter l'application, même brutalement, rend donc illisible ce qui resterait dans le dossier.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { ErreurHttp, jeton, maintenant, texte } = require('./lib/commun');

const MO = 1024 * 1024, TRANCHE = MO, SCEAU = 16;
// Chaque tranche est scellée avec son rang et un repère de fin : ni ordre changé, ni fichier tronqué sans erreur.
const parametres = (rang, fin) => { const iv = Buffer.alloc(12); iv.writeUInt32BE(rang, 8); return [iv, Buffer.from([fin ? 1 : 0])]; };
function chiffreur(cle, limite) {
  let tampon = Buffer.allocUnsafe(TRANCHE), plein = 0, rang = 0;
  const sceller = (fin) => { const [iv, repere] = parametres(rang++, fin), c = crypto.createCipheriv('aes-256-gcm', cle, iv); c.setAAD(repere); return Buffer.concat([c.update(tampon.subarray(0, plein)), c.final(), c.getAuthTag()]); };
  const t = new Transform({
    transform(d, _, suite) {
      t.taille += d.length;
      if (t.taille > limite) return suite(new ErreurHttp(413, `Fichier trop volumineux (${Math.round(limite / MO)} Mo au plus)`));
      for (let i = 0; i < d.length;) { if (plein === TRANCHE) { this.push(sceller(false)); plein = 0; } const n = d.copy(tampon, plein, i); plein += n; i += n; }
      return suite();
    },
    flush(suite) { this.push(sceller(true)); tampon = null; suite(); },
  });
  t.taille = 0;
  return t;
}
async function* dechiffrer(chemin, cle, taille) {
  const f = await fs.promises.open(chemin, 'r'), n = Math.max(1, Math.ceil(taille / TRANCHE));
  try {
    for (let i = 0; i < n; i++) {
      const fin = i === n - 1, b = Buffer.alloc((fin ? taille - i * TRANCHE : TRANCHE) + SCEAU), { bytesRead } = await f.read(b, 0, b.length, i * (TRANCHE + SCEAU));
      if (bytesRead !== b.length) throw new Error('Fichier de transfert incomplet');
      const [iv, repere] = parametres(i, fin), d = crypto.createDecipheriv('aes-256-gcm', cle, iv, { authTagLength: SCEAU });
      d.setAAD(repere); d.setAuthTag(b.subarray(-SCEAU));
      yield Buffer.concat([d.update(b.subarray(0, -SCEAU)), d.final()]);
    }
  } finally { await f.close(); }
}

function creerTransferts({ dossier, limite = 500 * MO, total = 2048 * MO, duree = 24 * 3600e3, comptes }) {
  const d = path.join(dossier, 'transferts');
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const appareils = new Map(), liste = new Map();
  let enCours = 0;

  // Un appareil est désigné par son compte et un numéro tiré au hasard dans son navigateur : il ne peut pas être repris par un autre compte.
  const cleAppareil = (c, id) => { if (!/^[\w-]{12,40}$/.test(String(id || ''))) throw new ErreurHttp(400, 'Appareil inconnu : rechargez la page'); return `${c.compte.id}.${id}`; };
  function declarer(c, id, nom) {
    const k = cleAppareil(c, id), a = appareils.get(k) || { cle: k, compte_id: c.compte.id, flux: new Set() };
    a.nom = texte(nom, 40).replace(/\s+/g, ' ') || a.nom || 'Appareil'; a.compte = c.compte.nom; a.vu = Date.now(); appareils.set(k, a);
    return a;
  }
  const prevenir = () => { for (const a of appareils.values()) for (const f of a.flux) f({ transferts: true }); };
  function effacer(t) { liste.delete(t.id); t.cle.fill(0); fs.rm(t.chemin, { force: true }, () => {}); }
  const menage = setInterval(() => {
    const t = Date.now(); let n = 0;
    for (const x of liste.values()) if (x.expire < t) { effacer(x); n++; }
    for (const [k, a] of appareils) if (!a.flux.size && t - a.vu > duree) appareils.delete(k);
    if (n) prevenir();
  }, Math.min(duree, 5 * 60e3)); menage.unref();

  // Les droits se vérifient sur le compte ; l'appareil ne sert qu'à l'affichage et aux avis.
  const visible = (c, t) => t.de.compte_id === c.compte.id || t.pour.genre === 'tous' || t.pour.compte_id === c.compte.id;
  const effacable = (c, t) => t.de.compte_id === c.compte.id || c.compte.role === 'admin';
  const trouver = (c, id) => { const t = liste.get(id); if (!t || !visible(c, t)) throw new ErreurHttp(404, 'Ce fichier n\'est plus disponible'); return t; };
  const vue = (c, t, k) => ({ id: t.id, nom: t.nom, taille: t.taille, cree: t.cree, expire: new Date(t.expire).toISOString(), de: t.de.nom, de_compte: t.de.compte_id === c.compte.id ? null : t.de.compte, pour: t.pour.nom, envoye_ici: t.de.cle === k,
    pour_ici: t.de.cle !== k && (t.pour.cle ? t.pour.cle === k : visible(c, t) && (t.pour.genre === 'tous' || t.pour.compte_id === c.compte.id)), recu_ici: t.recus.has(k), recus: [...t.recus.values()], effacable: effacable(c, t) });
  function destinataire(c, pour) {
    if (pour === 'tous') return { genre: 'tous', nom: 'Tout le conseil exécutif' };
    if (!pour || pour === 'moi') return { genre: 'moi', compte_id: c.compte.id, nom: 'Mes appareils' };
    const a = appareils.get(pour);
    if (!a) throw new ErreurHttp(409, 'Cet appareil n\'est plus relié : choisissez-en un autre');
    return { genre: 'appareil', cle: a.cle, compte_id: a.compte_id, nom: a.nom };
  }

  const routes = [
    ['GET', '/api/transferts', (c, b, p, q) => {
      const k = cleAppareil(c, q.appareil);
      return { limite, heures: Math.round(duree / 3600e3), plusieurs_comptes: comptes() > 1,
        appareils: [...appareils.values()].filter((a) => a.cle !== k).map((a) => ({ cle: a.cle, nom: a.nom, compte: a.compte_id === c.compte.id ? null : a.compte, relie: a.flux.size > 0 })).sort((x, y) => y.relie - x.relie || x.nom.localeCompare(y.nom, 'fr')),
        transferts: [...liste.values()].filter((t) => visible(c, t)).map((t) => vue(c, t, k)).reverse() };
    }, { chiffre: true }],
    ['POST', '/api/transferts', async (c, req, p, q) => {
      const a = declarer(c, q.appareil, q.de), pour = destinataire(c, q.pour), nom = texte(q.nom, 200).replace(/[\\/]/g, '-') || 'fichier', annonce = +req.headers['content-length'] || 0;
      if (annonce > limite) throw new ErreurHttp(413, `Fichier trop volumineux (${Math.round(limite / MO)} Mo au plus)`);
      if ([...liste.values()].reduce((s, t) => s + t.taille, enCours) + annonce > total) throw new ErreurHttp(413, 'Trop de fichiers en attente : effacez ceux qui ont été reçus');
      const s = await fs.promises.statfs(d).catch(() => null);
      if (s && s.bavail * s.bsize < annonce + 200 * MO) throw new ErreurHttp(507, 'Espace disque insuffisant sur l\'ordinateur qui exécute LeSacAG');
      const id = jeton(12), t = { id, nom, chemin: path.join(d, id), cle: crypto.randomBytes(32), de: { cle: a.cle, nom: a.nom, compte_id: a.compte_id, compte: a.compte }, pour, recus: new Map() }, ch = chiffreur(t.cle, limite);
      enCours += annonce;
      try { await pipeline(req, ch, fs.createWriteStream(t.chemin, { mode: 0o600 })); } catch (e) {
        fs.rm(t.chemin, { force: true }, () => {});
        throw e instanceof ErreurHttp ? e : new ErreurHttp(e.code === 'ENOSPC' ? 507 : 400, e.code === 'ENOSPC' ? 'Espace disque insuffisant sur l\'ordinateur qui exécute LeSacAG' : 'Envoi interrompu');
      } finally { enCours -= annonce; }
      Object.assign(t, { taille: ch.taille, cree: maintenant(), expire: Date.now() + duree });
      liste.set(id, t); prevenir();
      return vue(c, t, a.cle);
    }, { chiffre: true, flux: true }],
    ['GET', '/api/transferts/:id/fichier', (c, b, p, q) => {
      const t = trouver(c, p.id), a = appareils.get(cleAppareil(c, q.appareil));
      return { $flux: () => Readable.from(dechiffrer(t.chemin, t.cle, t.taille), { objectMode: false }), $taille: t.taille, $nom: t.nom,
        $fini: () => { if (a && a.cle !== t.de.cle && liste.has(t.id)) { t.recus.set(a.cle, { nom: a.nom, heure: maintenant() }); prevenir(); } } };
    }, { chiffre: true }],
    ['DELETE', '/api/transferts/:id', (c, b, p) => {
      const t = trouver(c, p.id);
      if (!effacable(c, t)) throw new ErreurHttp(403, 'Seule la personne qui a envoyé ce fichier peut l\'effacer');
      effacer(t); prevenir(); return { ok: true };
    }, { chiffre: true }],
  ];
  return {
    routes,
    abonner(c, id, nom, f) { const a = declarer(c, id, nom); a.flux.add(f); prevenir(); return () => { a.flux.delete(f); a.vu = Date.now(); prevenir(); }; },
    fermer() { clearInterval(menage); for (const t of liste.values()) t.cle.fill(0); liste.clear(); fs.rmSync(d, { recursive: true, force: true }); },
  };
}

module.exports = { creerTransferts, chiffreur, dechiffrer, TRANCHE };
