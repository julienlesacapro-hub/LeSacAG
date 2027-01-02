// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Comptes de l'application autonome. Une fois le module intégré à un logiciel hôte, ce sont les comptes de l'hôte qui servent.
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { ErreurHttp, maintenant, empreinte, jeton, texte } = require('./lib/commun');
const { CASSES, ecrire } = require('./lib/casse');
const scrypt = promisify(crypto.scrypt);

const HEURES = 12;
const ROLES = { admin: 'Administrateur', conseil: 'Conseil exécutif' };

function creerComptes(db, { cout = 2 ** 17 } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS comptes (id INTEGER PRIMARY KEY, identifiant TEXT NOT NULL UNIQUE, nom TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('admin','conseil')), mdp TEXT NOT NULL, a_changer INTEGER NOT NULL DEFAULT 0, actif INTEGER NOT NULL DEFAULT 1, cree_le TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (jeton TEXT PRIMARY KEY, compte_id INTEGER NOT NULL REFERENCES comptes(id) ON DELETE CASCADE, expire INTEGER NOT NULL);`);
  if (!db.prepare('PRAGMA table_info(comptes)').all().some((c) => c.name === 'prenom')) {
    db.exec('ALTER TABLE comptes ADD COLUMN prenom TEXT');
    // Comptes antérieurs : un seul champ. Deux mots se séparent sans ambiguïté ; au-delà, le nom reste tel quel jusqu'à sa modification.
    for (const c of db.prepare('SELECT id, nom FROM comptes').all()) {
      let [p, n, ...reste] = c.nom.trim().split(/\s+/);
      if (!n || reste.length) continue;
      if (p.length > 1 && p === CASSES.nom(p) && n !== CASSES.nom(n)) [p, n] = [n, p];
      db.prepare('UPDATE comptes SET prenom = ?, nom = ? WHERE id = ?').run(CASSES.prenom(p), `${CASSES.prenom(p)} ${CASSES.nom(n)}`, c.id);
    }
  }
  // « nom » garde le nom complet affiché. Sans prénom, il est repris tel quel.
  const identite = (b) => { const p = texte(b.prenom, 60), n = texte(b.nom, 100); return p && n ? [ecrire(b, 'prenom', p), `${ecrire(b, 'prenom', p)} ${ecrire(b, 'nom', n)}`] : [null, n]; };
  const options = (n) => ({ N: n, r: 8, p: 1, maxmem: 256 * n * 8 });
  async function hacher(mdp) { const sel = crypto.randomBytes(16); return `${cout}.${sel.toString('base64url')}.${(await scrypt(mdp.normalize('NFKC'), sel, 32, options(cout))).toString('base64url')}`; }
  async function correspond(mdp, stocke) {
    const [n, sel, h] = stocke.split('.');
    const attendu = Buffer.from(h, 'base64url');
    return crypto.timingSafeEqual(attendu, await scrypt(String(mdp).normalize('NFKC'), Buffer.from(sel, 'base64url'), attendu.length, options(+n)));
  }
  let leurre = null; // un identifiant inconnu demande le même calcul qu'un identifiant connu
  const solide = (m) => { if (typeof m !== 'string' || m.length < 12 || m.length > 200) throw new ErreurHttp(400, 'Mot de passe : 12 caractères au moins'); return m; };
  const vue = (c) => ({ id: c.id, identifiant: c.identifiant, nom: c.nom, prenom: c.prenom || '', role: c.role, role_nom: ROLES[c.role], actif: !!c.actif, a_changer: !!c.a_changer });

  const echecs = new Map();
  const cleEchec = (ip, id) => `${ip}|${id}`;
  function verrou(ip, id) {
    const t = Date.now();
    for (const [k, l] of echecs) if (t - l[l.length - 1] > 15 * 60e3) echecs.delete(k);
    if ((echecs.get(cleEchec(ip, id)) || []).length >= 6 || [...echecs].filter(([k]) => k.startsWith(`${ip}|`)).reduce((s, [, l]) => s + l.length, 0) >= 30) throw new ErreurHttp(429, 'Trop d\'essais : patientez 15 minutes');
  }

  return {
    vide: () => db.prepare('SELECT count(*) n FROM comptes').get().n === 0,
    vue,
    lister: () => db.prepare('SELECT * FROM comptes ORDER BY nom').all().map(vue),
    async creer(b, aChanger = false) {
      const { role, mot_de_passe } = b, [prenom, nom] = identite(b), id = texte(b.identifiant, 60).toLowerCase();
      if (!/^[a-z0-9._-]{3,60}$/.test(id)) throw new ErreurHttp(400, 'Identifiant : 3 caractères au moins (lettres sans accent, chiffres, point, tiret)');
      if (!nom) throw new ErreurHttp(400, 'Nom obligatoire');
      if (!ROLES[role]) throw new ErreurHttp(400, 'Rôle inconnu');
      const h = await hacher(solide(mot_de_passe));
      if (db.prepare('SELECT 1 FROM comptes WHERE identifiant = ?').get(id)) throw new ErreurHttp(409, 'Cet identifiant existe déjà');
      return vue(db.prepare('SELECT * FROM comptes WHERE id = ?').get(db.prepare('INSERT INTO comptes (identifiant,prenom,nom,role,mdp,a_changer,cree_le) VALUES (?,?,?,?,?,?,?)').run(id, prenom, nom, role, h, aChanger ? 1 : 0, maintenant()).lastInsertRowid));
    },
    async modifier(id, b, soi) {
      const c = db.prepare('SELECT * FROM comptes WHERE id = ?').get(id);
      if (!c) throw new ErreurHttp(404, 'Compte introuvable');
      const role = b.role === undefined ? c.role : b.role, actif = b.actif === undefined ? c.actif : b.actif ? 1 : 0;
      if (!ROLES[role]) throw new ErreurHttp(400, 'Rôle inconnu');
      if (id === soi && (!actif || role !== 'admin')) throw new ErreurHttp(400, 'Vous ne pouvez pas retirer vos propres droits d\'administrateur');
      const h = b.mot_de_passe ? await hacher(solide(b.mot_de_passe)) : null;
      db.prepare('UPDATE comptes SET prenom=?, nom=?, role=?, actif=? WHERE id=?').run(...(texte(b.nom, 100) ? identite(b) : [c.prenom, c.nom]), role, actif, id);
      if (h) db.prepare('UPDATE comptes SET mdp=?, a_changer=? WHERE id=?').run(h, id === soi ? 0 : 1, id);
      if (h || !actif) db.prepare('DELETE FROM sessions WHERE compte_id = ?').run(id);
      return vue(db.prepare('SELECT * FROM comptes WHERE id = ?').get(id));
    },
    async changerMotDePasse(id, ancien, nouveau) {
      const c = db.prepare('SELECT * FROM comptes WHERE id = ?').get(id);
      if (!await correspond(ancien || '', c.mdp)) throw new ErreurHttp(403, 'Mot de passe actuel incorrect');
      if (ancien === nouveau) throw new ErreurHttp(400, 'Choisissez un mot de passe différent');
      const h = await hacher(solide(nouveau));
      db.prepare('UPDATE comptes SET mdp=?, a_changer=0 WHERE id=?').run(h, id);
    },
    async connecter(identifiant, mdp, ip) {
      const id = texte(identifiant, 60).toLowerCase();
      verrou(ip, id);
      const c = db.prepare('SELECT * FROM comptes WHERE identifiant = ? AND actif = 1').get(id);
      leurre = leurre || await hacher(jeton(12));
      if (!await correspond(mdp || '', c ? c.mdp : leurre) || !c) {
        echecs.set(cleEchec(ip, id), [...(echecs.get(cleEchec(ip, id)) || []), Date.now()]);
        throw new ErreurHttp(401, 'Identifiant ou mot de passe incorrect');
      }
      echecs.delete(cleEchec(ip, id));
      const j = jeton(32);
      db.prepare('DELETE FROM sessions WHERE expire < ?').run(Date.now());
      db.prepare('INSERT INTO sessions (jeton, compte_id, expire) VALUES (?,?,?)').run(empreinte(j), c.id, Date.now() + HEURES * 3600e3);
      return { jeton: j, compte: vue(c), secondes: HEURES * 3600 };
    },
    session: (j) => (j ? db.prepare('SELECT c.* FROM sessions s JOIN comptes c ON c.id = s.compte_id WHERE s.jeton = ? AND s.expire > ? AND c.actif = 1').get(empreinte(j), Date.now()) || null : null),
    deconnecter: (j) => { if (j) db.prepare('DELETE FROM sessions WHERE jeton = ?').run(empreinte(j)); },
  };
}

module.exports = { creerComptes };
