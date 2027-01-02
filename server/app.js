// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Hôte autonome : serveur HTTP et HTTPS, comptes, fichiers statiques, flux temps réel, transferts. Le métier est dans server/assemblees.
const http = require('node:http');
const tls = require('node:tls');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pipeline } = require('node:stream');
const { DatabaseSync } = require('node:sqlite');
const { ErreurHttp, jeton, nomFichier } = require('./lib/commun');
const { creerComptes } = require('./comptes');
const { creerAssemblees } = require('./assemblees');
const { creerCertificats } = require('./lib/certificat');
const { creerTransferts } = require('./transferts');

const PUBLIC = path.join(__dirname, '..', 'public');
const VERSION = require('../package.json').version;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.pfb': 'application/octet-stream', '.icc': 'application/vnd.iccprofile', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const ENTETES = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
};
// Page web ou image vectorielle déposée en annexe : elle s'exécute isolée, sans accès à l'application ni à la session.
const ISOLE = "sandbox allow-scripts allow-forms allow-modals allow-popups; default-src 'self' https: data: blob: 'unsafe-inline'; frame-ancestors 'self'";
const MO = 1024 * 1024;
// Seuls éléments servis sans chiffrement aux autres appareils : la page qui les prépare à la connexion chiffrée. Rien de l'association n'y figure.
const EN_CLAIR = /^\/(appareil\.html|js\/appareil\.js|css\/(app|doc|visu)\.css|polices\/[\w.-]+|logo\.png|icone-\d+\.png)$/;
const boucle = (ip) => /^(::1$|127\.|::ffff:127\.)/.test(ip || '');
const ipLocales = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);

function creerApp({ dossier, cookiesSurs = false, proxys = 0, cout, tlsOptions, codeInstallation, adresses = ipLocales, estLocal = boucle, transferts: optTransferts } = {}) {
  fs.mkdirSync(dossier, { recursive: true });
  const db = new DatabaseSync(path.join(dossier, 'lesacag.sqlite'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const comptes = creerComptes(db, { cout }), ag = creerAssemblees({ db, dossier, tlsOptions });
  const certificats = creerCertificats(dossier), transferts = creerTransferts({ dossier, comptes: () => comptes.lister().filter((x) => x.actif).length, ...optTransferts });
  const amontSur = cookiesSurs || proxys > 0; // chiffrement assuré par un proxy inverse
  let secours = false; // connexions non chiffrées acceptées jusqu'à l'arrêt, sur décision prise à l'ordinateur
  let code = comptes.vide() ? (codeInstallation || jeton(6).replace(/[^A-Za-z0-9]/g, 'x').toUpperCase()) : null;

  const routes = [...ag.routes, ...transferts.routes].map(([methode, chemin, f, o = {}]) => ({ methode, f, o, ...motif(chemin) }));
  function motif(chemin) { const cles = []; return { re: new RegExp(`^${chemin.replace(/[.]/g, '\\.').replace(/:(\w+)/g, (_, k) => { cles.push(k); return '([^/]+)'; })}$`), cles }; }
  const route = (methode, chemin, f, o = {}) => routes.push({ methode, f, o, ...motif(chemin) });

  route('GET', '/api/etat', () => ({ version: VERSION, installe: !comptes.vide() }), { libre: true });
  route('POST', '/api/installation', async (c, b) => {
    if (!comptes.vide()) throw new ErreurHttp(409, 'L\'application est déjà installée');
    if (String(b.code || '').trim().toUpperCase() !== String(code).toUpperCase()) throw new ErreurHttp(403, 'Code d\'installation incorrect : il est affiché dans la fenêtre du serveur');
    await comptes.creer({ ...b, role: 'admin' });
    code = null;
    return ouvrirSession(c, b.identifiant, b.mot_de_passe);
  }, { libre: true });
  const ouvrirSession = async (c, id, mdp) => { const s = await comptes.connecter(id, mdp, c.ip); c.cookie = `${s.jeton}; Max-Age=${s.secondes}`; return { compte: s.compte }; };
  route('POST', '/api/connexion', (c, b) => ouvrirSession(c, b.identifiant, b.mot_de_passe), { libre: true });
  route('POST', '/api/deconnexion', (c) => { comptes.deconnecter(c.jeton); c.cookie = '; Max-Age=0'; return { ok: true }; }, { libre: true });
  route('GET', '/api/moi', (c) => ({ compte: comptes.vue(c.compte), version: VERSION }), { avantChangement: true });
  route('POST', '/api/moi/mot-de-passe', async (c, b) => { await comptes.changerMotDePasse(c.compte.id, b.ancien, b.nouveau); return { ok: true }; }, { avantChangement: true });
  route('GET', '/api/comptes', () => comptes.lister(), { admin: true });
  route('POST', '/api/comptes', async (c, b) => { const x = await comptes.creer(b, true); ag.journal.inscrire(c.auteur, null, 'compte.cree', { identifiant: x.identifiant, role: x.role }); return x; }, { admin: true });
  route('PUT', '/api/comptes/:id', async (c, b, p) => { const x = await comptes.modifier(+p.id, b, c.compte.id); ag.journal.inscrire(c.auteur, null, 'compte.modifie', { identifiant: x.identifiant, role: x.role, actif: x.actif }); return x; }, { admin: true });
  // Adresses à ouvrir depuis une tablette ou un téléphone du même réseau (affichées en QR code). En http, la page de préparation mène à la connexion chiffrée.
  route('GET', '/api/adresses', (c) => {
    const hote = String(c.req.headers.host || ''), port = hote.split(':')[1], ici = /^(localhost|127\.|\[::1\])/.test(hote), certificat = { nom: certificats.nom, empreinte: certificats.empreinte };
    if (!ici) return { adresses: [amontSur ? `${c.https ? 'https' : 'http'}://${hote}` : `http://${hote}`], ici, secours, certificat: amontSur ? null : certificat };
    actualiser();
    return { adresses: adresses().map((ip) => `http://${ip}${port ? `:${port}` : ''}`), ici, secours, reglable: c.local && c.compte.role === 'admin', certificat };
  });
  // Certificat à approuver sur la tablette : il est public, il ne contient aucune clé secrète.
  route('GET', '/api/certificat', () => ({ $tampon: certificats.racine, $type: 'application/x-x509-ca-cert', $nom: 'LeSacAG.crt' }), { libre: true });
  route('POST', '/api/secours', (c, b) => {
    if (!c.local) throw new ErreurHttp(403, 'Ce réglage se fait sur l\'ordinateur qui exécute LeSacAG');
    secours = b.actif === true;
    if (!secours) for (const f of flux) if (f.enClair) f.destroy();
    ag.journal.inscrire(c.auteur, null, secours ? 'connexion.sans_chiffrement' : 'connexion.chiffree', {});
    return { secours };
  }, { admin: true });

  function lireCorps(req, limite) {
    return new Promise((ok, ko) => {
      const trop = () => ko(new ErreurHttp(413, `Fichier trop volumineux (${Math.round(limite / MO)} Mo au plus)`));
      if (+req.headers['content-length'] > limite) { req.resume(); return trop(); }
      const l = []; let t = 0;
      req.on('data', (d) => { t += d.length; if (t > limite) { trop(); req.destroy(); } else l.push(d); });
      req.on('end', () => ok(Buffer.concat(l)));
      req.on('error', ko);
      return undefined;
    });
  }
  const repondre = (res, statut, corps, entetes = {}) => { res.writeHead(statut, { ...ENTETES, 'Cache-Control': 'no-store', ...entetes }); res.end(corps); };

  // Fichier avec lecture partielle (Range, RFC 9110 § 14) : indispensable aux vidéos sur iPad et iPhone.
  function servirFichier(req, res, r, entetes) {
    const taille = r.$tampon ? r.$tampon.length : fs.statSync(r.$chemin).size;
    const h = { ...ENTETES, 'Cache-Control': 'private, max-age=3600', ...entetes, 'Content-Type': r.$type, 'Accept-Ranges': 'bytes',
      'Content-Disposition': `${r.$telecharger ? 'attachment' : 'inline'}; filename="${nomFichier(r.$nom, 120)}"; filename*=UTF-8''${encodeURIComponent(r.$nom)}` };
    if (r.$tampon) h['Cache-Control'] = 'no-store';
    if (r.$isole) h['Content-Security-Policy'] = ISOLE;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let d = 0, f = taille - 1, statut = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { d = +m[1]; if (m[2]) f = Math.min(+m[2], f); } else d = Math.max(0, taille - +m[2]);
      if (d > f) { res.writeHead(416, { ...ENTETES, 'Content-Range': `bytes */${taille}` }); return res.end(); }
      statut = 206; h['Content-Range'] = `bytes ${d}-${f}/${taille}`;
    }
    h['Content-Length'] = f - d + 1;
    res.writeHead(statut, h);
    if (req.method === 'HEAD') return res.end();
    if (r.$tampon) return res.end(r.$tampon.subarray(d, f + 1));
    return fs.createReadStream(r.$chemin, { start: d, end: f }).on('error', () => res.destroy()).pipe(res);
  }

  // Fichier transmis au fil de sa lecture : toujours téléchargé, jamais affiché dans l'application.
  function servirFlux(req, res, r, entetes) {
    res.writeHead(200, { ...ENTETES, 'Content-Security-Policy': 'sandbox', 'Cache-Control': 'no-store', ...entetes, 'Content-Type': 'application/octet-stream', 'Content-Length': r.$taille,
      'Content-Disposition': `attachment; filename="${nomFichier(r.$nom, 120)}"; filename*=UTF-8''${encodeURIComponent(r.$nom)}` });
    if (req.method === 'HEAD') return res.end();
    return pipeline(r.$flux(), res, (e) => { if (!e) r.$fini?.(); else if (e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(e.message); });
  }

  // Flux temps réel (Server-Sent Events) : chaque écran ouvert est prévenu d'un changement, puis relit ce qu'il a le droit de voir.
  const flux = new Set();
  function ouvrirFlux(req, res, abonner) {
    res.writeHead(200, { ...ENTETES, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    res.write('retry: 2000\n\ndata: {"bonjour":true}\n\n');
    const fin = abonner((m) => res.write(`data: ${JSON.stringify(m)}\n\n`));
    const battement = setInterval(() => res.write(': \n\n'), 20000);
    res.enClair = !req.socket.encrypted && !estLocal(req.socket.remoteAddress);
    flux.add(res);
    req.on('close', () => { clearInterval(battement); fin(); flux.delete(res); });
  }

  function statique(req, res, chemin) {
    let c;
    try { c = decodeURIComponent(chemin); } catch { return repondre(res, 400, 'Adresse invalide'); }
    const f = path.normalize(path.join(PUBLIC, c === '/' ? 'index.html' : c));
    if (!f.startsWith(PUBLIC + path.sep)) return repondre(res, 403, 'Interdit');
    return fs.readFile(f, (e, b) => (e ? repondre(res, 404, 'Introuvable', { 'Content-Type': 'text/plain; charset=utf-8' })
      : repondre(res, 200, b, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', ...(c === '/appareil.html' ? { 'Content-Security-Policy': `${ENTETES['Content-Security-Policy']}; connect-src 'self' https:` } : {}), 'Cache-Control': /[\\/](vendor|polices)[\\/]/.test(f) ? 'public, max-age=604800' : 'no-cache' })));
  }

  async function traiter(req, res) {
    const url = new URL(req.url, 'http://x'), chemin = url.pathname, local = estLocal(req.socket.remoteAddress);
    // Témoin interrogé par la page de préparation : y répondre en HTTPS prouve que l'appareil accepte le certificat.
    if (chemin === '/joignable') return repondre(res, 204, undefined, { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    if (!req.socket.encrypted && !local && !amontSur && !secours && !EN_CLAIR.test(chemin) && chemin !== '/api/certificat') {
      if (chemin.startsWith('/api/')) { req.resume(); return repondre(res, 403, JSON.stringify({ erreur: 'Connexion non chiffrée refusée : rouvrez l\'adresse depuis « Autre appareil »' }), { 'Content-Type': 'application/json; charset=utf-8' }); }
      return repondre(res, 307, '', { Location: `/appareil.html${chemin === '/ecran.html' ? '?vers=ecran' : ''}` });
    }
    if (!chemin.startsWith('/api/')) return statique(req, res, chemin);
    const c = { req, local };
    try {
      const amont = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
      c.ip = (proxys && amont[amont.length - proxys]) || req.socket.remoteAddress || '';
      c.https = !!req.socket.encrypted || cookiesSurs || (proxys > 0 && String(req.headers['x-forwarded-proto'] || '').split(',').pop().trim() === 'https');
      const cookies = Object.fromEntries(String(req.headers.cookie || '').split(';').map((x) => x.trim().split('=')).filter((x) => x.length === 2));
      const nomCookie = c.https ? '__Host-ag' : 'ag';
      c.jeton = cookies[nomCookie]; c.compte = comptes.session(c.jeton); c.auteur = c.compte?.identifiant || null; c.client = String(req.headers['x-client'] || '').slice(0, 40) || null;
      // Un site tiers ne peut pas envoyer cet en-tête : protection contre les requêtes forgées, en plus de SameSite.
      if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-requested-with'] !== 'lesacag') throw new ErreurHttp(403, 'Requête refusée');

      const fe = chemin.match(/^\/api\/ecran\/([\w-]+)\/flux$/);
      if (fe && req.method === 'GET') { const id = ag.parCle(fe[1]); return ouvrirFlux(req, res, (f) => ag.abonner(id, f)); }

      const methode = req.method === 'HEAD' ? 'GET' : req.method;
      const r = routes.find((x) => x.methode === methode && x.re.test(chemin)), fa = methode === 'GET' && chemin.match(/^\/api\/assemblees\/(\d+)\/flux$/), fd = methode === 'GET' && chemin.match(/^\/api\/appareils\/([\w-]+)\/flux$/);
      if (!r && !fa && !fd) throw new ErreurHttp(404, 'Adresse inconnue');
      const o = r?.o || {};
      if (!o.libre && !o.ecran) {
        if (!c.compte) throw new ErreurHttp(401, 'Connexion requise');
        if (c.compte.a_changer && !o.avantChangement) throw new ErreurHttp(428, 'Choisissez votre mot de passe');
        if (o.admin && c.compte.role !== 'admin') throw new ErreurHttp(403, 'Réservé à l\'administrateur');
      }
      if (fa) { ag.existe(+fa[1]); return ouvrirFlux(req, res, (f) => ag.abonner(+fa[1], f)); }
      if (fd) return ouvrirFlux(req, res, (f) => transferts.abonner(c, fd[1], url.searchParams.get('nom'), f));
      if (o.chiffre && !c.https && !local) throw new ErreurHttp(403, 'Les transferts demandent une connexion chiffrée');
      const params = Object.fromEntries(r.cles.map((k, i) => [k, decodeURIComponent(chemin.match(r.re)[i + 1])]));
      let corps = {};
      if (o.flux) corps = req; else if (methode !== 'GET') {
        const b = await lireCorps(req, o.brut || (c.compte ? 8 * MO : 64 * 1024));
        if (o.brut) corps = b; else if (b.length) { try { corps = JSON.parse(b.toString('utf8')); } catch { throw new ErreurHttp(400, 'Requête illisible'); } if (corps === null || typeof corps !== 'object') corps = {}; }
      }
      const sortie = await r.f(c, corps, params, Object.fromEntries(url.searchParams));
      const h = c.cookie !== undefined ? { 'Set-Cookie': `${nomCookie}=${c.cookie}; Path=/; HttpOnly; SameSite=Strict${c.https ? '; Secure' : ''}` } : {};
      if (sortie?.$flux) return servirFlux(req, res, sortie, h);
      if (sortie && (sortie.$tampon || sortie.$chemin)) return servirFichier(req, res, sortie, h);
      return repondre(res, 200, JSON.stringify(sortie ?? null), { ...h, 'Content-Type': 'application/json; charset=utf-8' });
    } catch (e) {
      const connue = e instanceof ErreurHttp;
      if (!connue) console.error(e);
      if (res.headersSent) return res.destroy();
      if (!req.readableEnded) req.resume();
      return repondre(res, connue ? e.statut : 500, JSON.stringify({ erreur: connue ? e.message : 'Erreur interne du serveur', details: e.details }), { 'Content-Type': 'application/json; charset=utf-8' });
    }
  }

  const serveur = http.createServer((q, s) => { traiter(q, s).catch((e) => { console.error(e); s.destroy(); }); });
  serveur.requestTimeout = 10 * 60e3;

  // Un seul port pour http et https : le premier octet reçu les distingue (22 : ouverture d'une connexion TLS).
  const accueillir = serveur.listeners('connection'), ouvertes = new Set();
  const securise = tls.createServer({ ...certificats.pour(adresses()), minVersion: 'TLSv1.2', ALPNProtocols: ['http/1.1'] });
  serveur.removeAllListeners('connection');
  const brancher = (s) => { for (const f of accueillir) f.call(serveur, s); };
  securise.on('secureConnection', brancher);
  // Appareil qui refuse le certificat : fermer aussi la connexion qui porte l'échange TLS, sinon elle resterait ouverte.
  securise.on('tlsClientError', (e, s) => { const porteuse = s._parent; s.destroy(); porteuse?.destroy(); });
  serveur.on('connection', (s) => {
    const rompre = () => s.destroy();
    ouvertes.add(s); s.once('close', () => ouvertes.delete(s)); s.on('error', rompre); s.setTimeout(60e3, rompre);
    s.once('data', (b) => {
      s.pause(); s.off('timeout', rompre); s.setTimeout(0); s.unshift(b);
      // Comme un serveur https ordinaire : la connexion se ferme en entier dès que l'appareil la ferme (le serveur http la garderait à demi ouverte).
      if (b[0] === 22) { s.allowHalfOpen = false; s.setTimeout(15 * 60e3, rompre); securise.emit('connection', s); } else { s.off('error', rompre); brancher(s); }
      process.nextTick(() => s.resume());
    });
  });
  // Le réseau peut changer pendant que l'application tourne (domicile, partage de connexion…) : le certificat suit.
  function actualiser() { try { const c = certificats.pour(adresses()); if (c.change) securise.setSecureContext({ cert: c.cert, key: c.key, minVersion: 'TLSv1.2' }); } catch (e) { console.error('Certificat :', e.message); } }
  const suivi = setInterval(actualiser, 15e3); suivi.unref();

  // Copie de la base à chaque démarrage puis chaque jour ; les 30 dernières sont conservées.
  function sauvegarder() {
    const d = path.join(dossier, 'sauvegardes'); fs.mkdirSync(d, { recursive: true });
    const f = path.join(d, `lesacag-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
    db.exec(`VACUUM INTO '${f.replace(/'/g, '\'\'')}'`);
    for (const x of fs.readdirSync(d).filter((y) => y.endsWith('.sqlite')).sort().slice(0, -30)) fs.unlinkSync(path.join(d, x));
    return f;
  }
  const fermer = async () => { clearInterval(suivi); for (const f of flux) f.end(); await ag.attendreEnvois(); await new Promise((r) => { serveur.close(r); serveur.closeAllConnections(); for (const s of ouvertes) s.destroy(); }); transferts.fermer(); db.close(); };
  return { serveur, db, ag, comptes, certificats, sauvegarder, fermer, get code() { return code; } };
}

module.exports = { creerApp };
