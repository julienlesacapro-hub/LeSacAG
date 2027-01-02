// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Module « Assemblées » : prépare, conduit et consigne une assemblée générale.
// Il ne connaît ni HTTP ni les comptes : l'hôte lui fournit la base et le dossier de données, publie ses routes et
// passe à chaque appel l'auteur identifié (ctx.auteur). Contrat complet : docs/INTEGRATION.md.
const { ErreurHttp, maintenant, empreinte, jeton, stable, estDate, estHeure, estCourriel, texte, entier, nomFichier, dateSimple, dateLocale, dateHeureFr, instantLocal, heureFr } = require('../lib/commun');
const { CASSES, ecrire, bas } = require('../lib/casse');
const { creerJournal } = require('../lib/journal');
const { creerCoffre } = require('../lib/coffre');
const { lignesDocx, paragraphesDocx, modifierDocx } = require('../lib/docx');
const { typeImage, lireImage } = require('../lib/image');
const { lireZip, ecrireZip } = require('../lib/zip');
const smtp = require('../lib/smtp');
const { SCHEMA, migrer, transaction } = require('./schema');
const { PARTIES, lirePartie, groupes } = require('./parties');
const { amendements, documentsDe } = require('./amendements');
const { analyserConvocation } = require('./convocation');
const { modelePoint } = require('./modeles');
const { FRACTIONS, MAJORITES, effectifs, depouiller, bureauSeance } = require('./votes');
const { composerCr, composerConvocation, aCompleter, contexte, reference, TYPES } = require('./composition');
const { produirePdf } = require('./mise-en-page');
const { FORMATS, controler, extension, creerStockage, enPdf, libreOffice } = require('./annexes');

const PRESENCES = ['attendu', 'present', 'represente', 'excuse', 'absent'];
const CATEGORIES = ['actif', 'bienfaiteur', 'honneur', 'invite'];
const MO = 1024 * 1024;
const REGLES = { quorum: 'moitie', majorite: 'simple', pouvoirs_max: 3, delai_convocation: 15, verifiees: false, titre_document: 'Compte rendu' };

function creerAssemblees({ db, dossier, tlsOptions }) {
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA); migrer(db);
  const journal = creerJournal(db), coffre = creerCoffre(dossier), stock = creerStockage(dossier);
  const abonnes = new Map(); // assemblée → fonctions prévenues à chaque changement (écrans et postes ouverts)
  const prevenir = (id, message) => { for (const f of abonnes.get(id) || []) f(message); };
  const abonner = (id, f) => { if (!abonnes.has(id)) abonnes.set(id, new Set()); abonnes.get(id).add(f); return () => abonnes.get(id)?.delete(f); };

  // ------------------------------------------------------------------ réglages
  const lireReglage = (k, defaut = null) => { const r = db.prepare('SELECT valeur FROM ag_reglages WHERE cle = ?').get(k); return r ? JSON.parse(r.valeur) : defaut; };
  const ecrireReglage = (k, v) => db.prepare('INSERT INTO ag_reglages (cle, valeur) VALUES (?,?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(k, JSON.stringify(v));
  const association = () => lireReglage('association', { nom: '', titre: '', adresse: '', ville: '', courriel: '', logo: null });

  function enregistrerAssociation(ctx, b) {
    const a = { ...association(), nom: texte(b.nom, 120), titre: texte(b.titre, 400), adresse: texte(b.adresse, 400), ville: texte(b.ville, 80) };
    ecrireReglage('association', a);
    journal.inscrire(ctx.auteur, null, 'association.modifiee', { nom: a.nom, adresse: a.adresse });
    return a;
  }
  function enregistrerLogo(ctx, tampon) {
    const ext = typeImage(tampon);
    if (!ext) throw new ErreurHttp(400, 'Logo : image PNG ou JPEG attendue');
    if (tampon.length > 5 * MO) throw new ErreurHttp(413, 'Logo trop lourd (5 Mo au plus)');
    lireImage(tampon); // refuse une image qui ne pourrait pas être mise dans le PDF
    const a = { ...association(), logo: { empreinte: stock.deposer(tampon, ext), ext } };
    ecrireReglage('association', a);
    journal.inscrire(ctx.auteur, null, 'association.logo', { empreinte: a.logo.empreinte });
    return a;
  }
  const envoiPublic = () => { const s = lireReglage('envoi', {}); return { ...s, mot_de_passe: undefined, mot_de_passe_enregistre: !!s.mot_de_passe }; };
  function enregistrerEnvoi(ctx, b) {
    const avant = lireReglage('envoi', {});
    const s = { hote: texte(b.hote, 200), port: b.port ? entier(+b.port, 1, 65535) : 587, mode: ['tls', 'starttls', 'aucun'].includes(b.mode) ? b.mode : 'starttls',
      identifiant: texte(b.identifiant, 200), de: ecrire(b, 'courriel', texte(b.de, 254)), de_nom: texte(b.de_nom, 120), repondre_a: ecrire(b, 'courriel', texte(b.repondre_a, 254)), mot_de_passe: avant.mot_de_passe || null };
    for (const x of [s.de, s.repondre_a].filter(Boolean)) if (!estCourriel(x)) throw new ErreurHttp(400, `Adresse invalide : ${x}`);
    if (b.mot_de_passe) s.mot_de_passe = coffre.fermer(b.mot_de_passe);
    if (s.hote !== avant.hote && avant.mot_de_passe && !b.mot_de_passe) s.mot_de_passe = null; // le mot de passe n'est jamais envoyé à un autre serveur
    ecrireReglage('envoi', s);
    journal.inscrire(ctx.auteur, null, 'envoi.parametres', { hote: s.hote, port: s.port, mode: s.mode });
    return envoiPublic();
  }
  function serveurEnvoi() {
    const s = lireReglage('envoi', {});
    if (!s.hote || !s.de) throw new ErreurHttp(400, 'Serveur d\'envoi non configuré (Réglages › Envoi des courriels)');
    return { serveur: { hote: s.hote, port: s.port, mode: s.mode, identifiant: s.identifiant, motDePasse: coffre.ouvrir(s.mot_de_passe), tlsOptions }, de: s.de, deNom: s.de_nom || association().nom, repondreA: s.repondre_a || null };
  }

  // ------------------------------------------------------------------ membres
  const nomComplet = (m) => [m.civilite, m.prenom, m.nom].filter(Boolean).join(' ');
  const lireMembre = (id) => { const m = db.prepare('SELECT * FROM ag_membres WHERE id = ?').get(id); if (!m) throw new ErreurHttp(404, 'Membre introuvable'); return m; };
  function champsMembre(b) {
    const m = { civilite: texte(b.civilite, 12) || null, nom: ecrire(b, 'nom', texte(b.nom, 80)), prenom: ecrire(b, 'prenom', texte(b.prenom, 80)) || null, courriel: ecrire(b, 'courriel', texte(b.courriel, 254)) || null, fonction: texte(b.fonction, 120) || null,
      categorie: CATEGORIES.includes(b.categorie) ? b.categorie : 'actif', a_jour: b.a_jour ? 1 : 0, actif: b.actif === false || b.actif === 0 ? 0 : 1 };
    if (!m.nom) throw new ErreurHttp(400, 'Nom obligatoire');
    if (m.courriel && !estCourriel(m.courriel)) throw new ErreurHttp(400, `Adresse de courriel invalide : ${m.courriel}`);
    return m;
  }
  // Une même personne se reconnaît à son nom et à son prénom, sans tenir compte de la casse, accents compris.
  const clePersonne = (m) => `${bas(m.nom)}\n${bas(m.prenom)}`;
  const repertoire = () => { const r = new Map(); for (const m of db.prepare('SELECT * FROM ag_membres ORDER BY id').all()) if (!r.has(clePersonne(m))) r.set(clePersonne(m), m); return r; };
  const vote = (m) => (m.categorie === 'actif' && m.a_jour && m.actif ? 1 : 0);
  function enregistrerMembre(ctx, id, b) {
    const m = champsMembre(b), t = maintenant();
    return transaction(db, () => {
      if (id) {
        lireMembre(id);
        db.prepare('UPDATE ag_membres SET civilite=?, nom=?, prenom=?, courriel=?, fonction=?, categorie=?, a_jour=?, actif=?, modifie_le=? WHERE id=?').run(m.civilite, m.nom, m.prenom, m.courriel, m.fonction, m.categorie, m.a_jour, m.actif, t, id);
      } else id = Number(db.prepare('INSERT INTO ag_membres (civilite,nom,prenom,courriel,fonction,categorie,a_jour,actif,cree_le,modifie_le) VALUES (?,?,?,?,?,?,?,?,?,?)').run(m.civilite, m.nom, m.prenom, m.courriel, m.fonction, m.categorie, m.a_jour, m.actif, t, t).lastInsertRowid);
      // Le journal retient qui a été modifié, pas ses coordonnées.
      journal.inscrire(ctx.auteur, null, 'membre.enregistre', { membre: id, nom: nomComplet(m) });
      for (const a of db.prepare('SELECT id FROM ag_assemblees WHERE statut = \'preparation\'').all()) { synchroniser(a.id); prevenir(a.id, { maj: true }); }
      return lireMembre(id);
    });
  }
  function importerMembres(ctx, lignes) {
    if (!Array.isArray(lignes) || !lignes.length) throw new ErreurHttp(400, 'Aucune ligne à importer');
    if (lignes.length > 2000) throw new ErreurHttp(400, '2 000 lignes au plus');
    return transaction(db, () => {
      let crees = 0, modifies = 0; const connues = repertoire();
      lignes.forEach((l, i) => {
        try {
          const m = champsMembre(l);
          const e = connues.get(clePersonne(m)), donnees = Object.fromEntries(Object.entries(l).filter(([, v]) => v !== '' && v !== null && v !== undefined));
          // Personne déjà connue : l'écriture de sa fiche, retouches comprises, l'emporte sur celle du fichier.
          const courriel = e?.courriel && (!m.courriel || bas(m.courriel) === bas(e.courriel)) ? e.courriel : m.courriel;
          connues.set(clePersonne(m), enregistrerMembre(ctx, e?.id, { ...(e || {}), ...donnees, nom: (e || m).nom, prenom: (e || m).prenom, courriel, mis_en_forme: true }));
          if (e) modifies++; else crees++;
        } catch (err) { throw new ErreurHttp(400, `Ligne ${i + 1} : ${err.message}`); }
      });
      return { crees, modifies };
    });
  }
  function supprimerMembre(ctx, id) {
    const m = lireMembre(id);
    if (db.prepare('SELECT 1 FROM ag_participants p JOIN ag_assemblees a ON a.id = p.assemblee_id WHERE p.membre_id = ? AND a.statut <> \'preparation\'').get(id)) {
      // Il figure dans une assemblée tenue : la fiche est désactivée et son adresse effacée, le compte rendu ne change pas.
      db.prepare('UPDATE ag_membres SET actif = 0, courriel = NULL, modifie_le = ? WHERE id = ?').run(maintenant(), id);
    } else transaction(db, () => { db.prepare('DELETE FROM ag_participants WHERE membre_id = ?').run(id); db.prepare('DELETE FROM ag_membres WHERE id = ?').run(id); });
    journal.inscrire(ctx.auteur, null, 'membre.retire', { membre: id, nom: nomComplet(m) });
    return { ok: true };
  }

  // ------------------------------------------------------------------ lecture d'une assemblée
  function ligne(id) {
    const a = db.prepare('SELECT * FROM ag_assemblees WHERE id = ?').get(id);
    if (!a) throw new ErreurHttp(404, 'Assemblée introuvable');
    for (const k of ['entete', 'regles', 'convocation', 'seance', 'projection']) a[k] = JSON.parse(a[k]);
    a.regles = { ...REGLES, ...a.regles };
    return a;
  }
  // Amendements d'une annexe Word : de la version en vigueur à l'ouverture jusqu'à la dernière déposée avant la levée.
  const comparaisons = new Map();
  function amendementsDe(a, x) {
    const { debut, fin } = a.seance;
    if (!debut || x.versions.length < 2) return [];
    const initiale = x.versions.find((v) => v.depose_le <= debut) || x.versions.at(-1), finale = fin ? x.versions.find((v) => v.depose_le <= fin) || initiale : x.versions[0];
    if (finale.version <= initiale.version || initiale.ext !== 'docx' || finale.ext !== 'docx') return [];
    const cle = `${initiale.empreinte}:${finale.empreinte}`;
    if (!comparaisons.has(cle)) {
      let l = []; try { l = amendements(stock.lire(initiale.empreinte, 'docx'), stock.lire(finale.empreinte, 'docx')); } catch { /* fichier illisible : aucune comparaison */ }
      if (comparaisons.size >= 200) comparaisons.delete(comparaisons.keys().next().value);
      comparaisons.set(cle, l);
    }
    x.amende = { de: initiale.version, a: finale.version };
    return comparaisons.get(cle);
  }
  function charger(id) {
    const a = ligne(id);
    a.points = db.prepare('SELECT * FROM ag_points WHERE assemblee_id = ? ORDER BY ordre, id').all(id);
    const blocs = db.prepare('SELECT b.* FROM ag_blocs b JOIN ag_points p ON p.id = b.point_id WHERE p.assemblee_id = ? ORDER BY b.ordre, b.id').all(id);
    for (const p of a.points) p.blocs = blocs.filter((b) => b.point_id === p.id).map((b) => ({ id: b.id, type: b.type, rev: b.rev, contenu: JSON.parse(b.contenu) }));
    a.participants = db.prepare('SELECT p.* FROM ag_participants p LEFT JOIN ag_membres m ON m.id = p.membre_id WHERE p.assemblee_id = ? ORDER BY coalesce(m.nom, p.nom) COLLATE NOCASE, m.prenom COLLATE NOCASE, p.membre_id').all(id);
    a.annexes = db.prepare('SELECT * FROM ag_annexes WHERE assemblee_id = ? AND retiree = 0 ORDER BY ordre, id').all(id).map((x, i) => {
      const versions = db.prepare('SELECT * FROM ag_annexe_versions WHERE annexe_id = ? ORDER BY version DESC').all(x.id), v = versions[0];
      return { ...x, numero: i + 1, version: v.version, version_id: v.id, nom: v.nom, ext: v.ext, taille: v.taille, empreinte: v.empreinte, rendu_ext: v.rendu_ext, rendu_origine: v.rendu_origine, rendu_empreinte: v.rendu_empreinte,
        versions: versions.map((y) => ({ id: y.id, version: y.version, nom: y.nom, ext: y.ext, taille: y.taille, empreinte: y.empreinte, depose_le: y.depose_le, depose_par: y.depose_par })) };
    });
    a.annexes.forEach((x) => { x.reference = reference(a, x.numero); x.genre = FORMATS[x.ext].genre; x.adoptee = null; x.amendements = amendementsDe(a, x); });
    for (const p of a.points) for (const b of p.blocs) {
      if (b.type !== 'resolution') continue;
      b.documents = documentsDe(b.contenu, p.id, a.annexes);
      // Un document adopté est verrouillé : la version votée reste celle que cite le compte rendu.
      if (b.contenu.etat === 'votee' && b.contenu.resultat?.adopte) for (const x of a.annexes) if (b.documents.includes(x.id)) x.adoptee = { bloc_id: b.id, resolution: b.contenu.intitule, version: b.contenu.resultat.documents?.find((d) => d.annexe_id === x.id)?.version ?? x.version };
    }
    a.signatures = Object.fromEntries(db.prepare('SELECT * FROM ag_signatures WHERE assemblee_id = ?').all(id).map((s) => [s.role, s]));
    a.documents = db.prepare('SELECT * FROM ag_documents WHERE assemblee_id = ? ORDER BY id DESC').all(id);
    return a;
  }

  // Ce qui est signé : tout le document composé, sauf les signatures elles-mêmes.
  const empreinteCr = (cr) => empreinte(stable({ noeuds: cr.noeuds, entete: cr.entete }));

  const imagesLues = new Map(); // empreinte → incorporable dans le PDF ou non
  function lisible(h, ext) {
    if (!imagesLues.has(h)) { let ok = true; try { lireImage(stock.lire(h, ext)); } catch { ok = false; } imagesLues.set(h, ok); }
    return imagesLues.get(h);
  }
  function logoDe(ag, entete) {
    if (entete.logo_annexe) {
      const a = ag.annexes.find((x) => x.id === entete.logo_annexe);
      if (a && a.rendu_ext === 'png' && lisible(a.rendu_empreinte, 'png')) return { empreinte: a.rendu_empreinte, ext: 'png' };
      if (a && ['png', 'jpg'].includes(a.ext) && lisible(a.empreinte, a.ext)) return { empreinte: a.empreinte, ext: a.ext };
    }
    return entete.logo || null;
  }

  function controles(ag, cr) {
    const c = [], dire = (niveau, message, onglet) => c.push({ niveau, message, onglet }), cx = cr.contexte;
    if (!ag.regles.verifiees) dire('alerte', 'Quorum, majorités et délais n\'ont pas été confirmés d\'après les statuts en vigueur', 'preparation');
    if (!ag.seance.debut) dire('bloquant', 'La séance n\'a pas été ouverte', 'seance');
    if (!ag.seance.fin) dire('bloquant', 'La séance n\'a pas été levée', 'seance');
    if (!cx.president) dire('bloquant', 'Président de séance non désigné', 'seance');
    if (!cx.secretaire) dire('bloquant', 'Secrétaire de séance non désigné', 'seance');
    if (!ag.participants.some((p) => p.presence === 'present')) dire('bloquant', 'Aucun membre pointé présent', 'participants');
    if (ag.seance.debut && !cx.eff.quorum) dire('alerte', 'Le quorum réglé pour cette assemblée n\'était pas atteint à l\'ouverture', 'participants');
    for (const a of cx.liste.anomalies) dire('alerte', a.message, 'participants');
    if (cx.entete.logo_annexe && !logoDe(ag, { logo_annexe: cx.entete.logo_annexe })) dire('alerte', 'Le logo adopté n\'a pas de version PNG : l\'en-tête garde l\'ancien logo', 'annexes');
    ag.points.forEach((p, i) => {
      const nv = p.blocs.filter((b) => b.type === 'resolution' && b.contenu.etat === 'a_voter');
      if (p.statut !== 'reporte' && nv.length) dire('bloquant', `Point ${i + 1} : ${nv.length} résolution${nv.length > 1 ? 's' : ''} sans résultat (voter, ajourner ou retirer)`, 'seance');
      if (p.statut !== 'reporte' && p.statut !== 'traite') dire('alerte', `Point ${i + 1} : non marqué comme traité`, 'seance');
      for (const b of p.blocs) for (const o of [...(b.contenu.effets || []), ...(b.contenu.options || []).flatMap((x) => x.effets || [])]) {
        if ((o.type === 'siege' && !o.adresse) || (o.type === 'logo' && !o.annexe_id) || (o.type === 'bureau' && !o.membre_id)) dire('alerte', `Point ${i + 1} : l'effet de la résolution « ${b.contenu.intitule} » est incomplet`, 'seance');
      }
    });
    const reste = aCompleter(cr.noeuds);
    if (reste.length) dire('alerte', `${reste.length} mention${reste.length > 1 ? 's' : ''} entre crochets à compléter ou à supprimer`, 'cr');
    return c;
  }

  // Vue complète destinée aux membres du conseil exécutif. Les adresses de courriel n'y figurent pas.
  function vue(id) {
    const a = charger(id), cr = composerCr(a), empreinteActuelle = empreinteCr(cr);
    const actifs = db.prepare('SELECT membre_id, statut, erreur, ts, document_id FROM ag_envois WHERE assemblee_id = ? ORDER BY id').all(id);
    return { ...a, entete_courant: { ...cr.entete, logo_actuel: logoDe(a, cr.entete) }, effectifs: cr.contexte.actuel, bureau: cr.contexte.bureau, controles: controles(a, cr), a_completer: aCompleter(cr.noeuds).length,
      signatures: Object.fromEntries(Object.entries(a.signatures).map(([k, s]) => [k, { nom: s.nom, signe_le: s.signe_le, valide: s.contenu_empreinte === empreinteActuelle }])),
      convocation: { ...a.convocation, signature: undefined, signee: !!a.convocation.signature }, envois: actifs, contenu_empreinte: empreinteActuelle };
  }

  const FIGE = 'Le compte rendu est définitif : rouvrez-le pour le corriger';
  function modifiable(id) { const a = ligne(id); if (['final', 'archivee'].includes(a.statut)) throw new ErreurHttp(409, FIGE); return a; }
  function touche(id, ctx, message = { maj: true }) {
    db.prepare('UPDATE ag_assemblees SET rev = rev + 1, modifie_le = ? WHERE id = ?').run(maintenant(), id);
    prevenir(id, { ...message, par: ctx?.client || null });
    return vue(id);
  }
  const ecrireJson = (id, colonne, v) => db.prepare(`UPDATE ag_assemblees SET ${colonne} = ? WHERE id = ?`).run(JSON.stringify(v), id);

  // Avant l'ouverture, la liste des participants suit la fiche des membres ; ensuite, elle est figée (sauf ajout manuel).
  function synchroniser(id) {
    for (const m of db.prepare('SELECT * FROM ag_membres').all()) {
      const p = db.prepare('SELECT * FROM ag_participants WHERE assemblee_id = ? AND membre_id = ?').get(id, m.id);
      if (!m.actif) { if (p && p.presence === 'attendu') db.prepare('DELETE FROM ag_participants WHERE assemblee_id = ? AND membre_id = ?').run(id, m.id); continue; }
      if (p && p.nom !== nomComplet(m)) suivreNom(id, m.id, p.nom, nomComplet(m));
      if (p) db.prepare('UPDATE ag_participants SET nom=?, fonction=?, categorie=?, votant=? WHERE assemblee_id=? AND membre_id=?').run(nomComplet(m), m.fonction, m.categorie, vote(m), id, m.id);
      else db.prepare('INSERT INTO ag_participants (assemblee_id,membre_id,nom,fonction,categorie,votant) VALUES (?,?,?,?,?,?)').run(id, m.id, nomComplet(m), m.fonction, m.categorie, vote(m));
    }
  }

  // Le nom proposé au bureau figure aussi dans le texte de ce point de l'ordre du jour : il suit la fiche.
  function suivreNom(id, membre, avant, apres) {
    const blocs = db.prepare('SELECT b.id, b.point_id, b.contenu FROM ag_blocs b JOIN ag_points p ON p.id = b.point_id WHERE p.assemblee_id = ?').all(id).map((b) => ({ ...b, contenu: JSON.parse(b.contenu) }));
    const points = new Set(blocs.filter((b) => b.contenu.effets?.some((e) => e.type === 'bureau' && e.membre_id === membre)).map((b) => b.point_id));
    for (const b of blocs) if (points.has(b.point_id) && b.contenu.texte?.includes(avant)) db.prepare('UPDATE ag_blocs SET contenu = ?, rev = rev + 1, modifie_le = ? WHERE id = ?').run(JSON.stringify({ ...b.contenu, texte: b.contenu.texte.replaceAll(avant, apres) }), maintenant(), b.id);
  }
  // Une seule fois : fiches créées avant la mise en forme automatique. Une majuscule au milieu d'un prénom est tenue pour voulue.
  function reprendreFiches() {
    if (lireReglage('mise_en_forme')) return;
    transaction(db, () => {
      let fiches = 0;
      for (const m of db.prepare('SELECT * FROM ag_membres').all()) {
        const nom = CASSES.nom(m.nom), prenom = /\p{Ll}\p{Lu}/u.test(m.prenom || '') ? m.prenom : CASSES.prenom(m.prenom) || null;
        if (nom !== m.nom || prenom !== m.prenom) fiches += db.prepare('UPDATE ag_membres SET nom = ?, prenom = ? WHERE id = ?').run(nom, prenom, m.id).changes;
      }
      const envoi = lireReglage('envoi');
      if (envoi) ecrireReglage('envoi', { ...envoi, de: CASSES.courriel(envoi.de), repondre_a: CASSES.courriel(envoi.repondre_a) });
      if (fiches) { for (const a of db.prepare('SELECT id FROM ag_assemblees WHERE statut = \'preparation\'').all()) synchroniser(a.id); journal.inscrire('LeSacAG', null, 'membres.mise_en_forme', { fiches: Number(fiches) }); }
      ecrireReglage('mise_en_forme', 1);
    });
  }

  // ------------------------------------------------------------------ création
  // Un champ inconnu est refusé : répondre « enregistré » sans rien enregistrer ferait perdre une saisie.
  function connus(b, champs) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new ErreurHttp(400, 'Champs attendus');
    const k = Object.keys(b).find((x) => !champs.includes(x));
    if (k !== undefined) throw new ErreurHttp(400, `Champ inconnu : ${String(k).slice(0, 40)}`);
  }
  function infos(b, base = {}) {
    const r = { ...base };
    if (b.type !== undefined) { if (!TYPES[b.type]) throw new ErreurHttp(400, 'Type d\'assemblée inconnu'); r.type = b.type; }
    if (b.titre !== undefined) r.titre = texte(b.titre, 200);
    if (b.date !== undefined) { if (b.date && !estDate(b.date)) throw new ErreurHttp(400, 'Date invalide'); r.date = b.date || null; }
    if (b.heure !== undefined) { if (b.heure && !estHeure(b.heure)) throw new ErreurHttp(400, 'Heure invalide'); r.heure = b.heure || null; }
    if (b.lieu !== undefined) r.lieu = texte(b.lieu, 300);
    if (b.distanciel !== undefined) r.distanciel = texte(b.distanciel, 500);
    return r;
  }
  function normaliserRegles(b, avant) {
    const r = { ...REGLES, ...avant };
    if (b.quorum !== undefined) { if (!FRACTIONS[b.quorum]) throw new ErreurHttp(400, 'Quorum inconnu'); r.quorum = b.quorum; }
    if (b.majorite !== undefined) { if (!MAJORITES[b.majorite]) throw new ErreurHttp(400, 'Majorité inconnue'); r.majorite = b.majorite; }
    if (b.pouvoirs_max !== undefined) r.pouvoirs_max = entier(+b.pouvoirs_max, 0, 50);
    if (b.delai_convocation !== undefined) r.delai_convocation = entier(+b.delai_convocation, 0, 90);
    if (b.verifiees !== undefined) r.verifiees = !!b.verifiees;
    if (b.titre_document !== undefined) r.titre_document = texte(b.titre_document, 80) || 'Compte rendu';
    return r;
  }
  function normaliserConvocation(b, avant = {}) {
    const c = { ...avant };
    for (const [k, max] of [['formule', 200], ['informations', 3000], ['conclusion', 400], ['signataire', 120], ['cloture', 2000]]) if (b[k] !== undefined) c[k] = texte(b[k], max);
    if (b.date_envoi !== undefined) { if (b.date_envoi && !estDate(b.date_envoi)) throw new ErreurHttp(400, 'Date d\'envoi invalide'); c.date_envoi = b.date_envoi || null; }
    if (b.signature !== undefined) c.signature = b.signature ? imageSignature(b.signature) : null;
    return c;
  }
  function imageSignature(b64) {
    const b = Buffer.from(String(b64 || '').replace(/^data:image\/png;base64,/, ''), 'base64');
    if (typeImage(b) !== 'png' || b.length > 2 * MO) throw new ErreurHttp(400, 'Signature illisible');
    lireImage(b); // refuse une image qui ne pourrait pas être mise dans le PDF
    return b.toString('base64');
  }

  function insererAssemblee({ i, entete, regles, convocation }) {
    const t = maintenant();
    return Number(db.prepare('INSERT INTO ag_assemblees (type,titre,date,heure,lieu,distanciel,entete,regles,convocation,cle_ecran,cree_le,modifie_le) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(i.type || 'ago', i.titre || '', i.date || null, i.heure || null, i.lieu || '', i.distanciel || '', JSON.stringify(entete), JSON.stringify(regles), JSON.stringify(convocation), jeton(18), t, t).lastInsertRowid);
  }
  // Majorité proposée par défaut : celle de l'assemblée dont relève le point.
  const typeDuPoint = (type, partie) => (type === 'mixte' ? (partie === 'extraordinaire' ? 'age' : 'ago') : type);
  const ajouterPoint = (id, ordre, p) => {
    const pid = Number(db.prepare('INSERT INTO ag_points (assemblee_id,ordre,titre,detail,notes,partie) VALUES (?,?,?,?,?,?)').run(id, ordre, texte(p.titre, 600), texte(p.detail, 1000) || null, texte(p.notes, 4000) || null, PARTIES[p.partie] ? p.partie : null).lastInsertRowid);
    (p.blocs || []).forEach((b, k) => ajouterBloc(pid, k + 1, b));
    return pid;
  };
  const ajouterBloc = (pid, ordre, b) => Number(db.prepare('INSERT INTO ag_blocs (point_id,ordre,type,contenu,modifie_le) VALUES (?,?,?,?,?)')
    .run(pid, ordre, b.type, JSON.stringify(b.type === 'texte' ? { texte: texte(b.contenu?.texte, 20000) } : normaliserResolution(b.contenu || {})), maintenant()).lastInsertRowid);

  // Création : à partir d'une convocation analysée, d'une assemblée précédente (modele_id) ou à blanc.
  function creer(ctx, b) {
    const a = b.analyse || {}, assoc = association();
    const entete = { nom: texte(a.nom, 120) || assoc.nom, titre: texte(a.titre, 400) || assoc.titre, adresse: texte(a.adresse, 400) || assoc.adresse, ville: texte(a.ville, 80) || assoc.ville, logo: assoc.logo };
    const i = infos({ type: 'ago', ...Object.fromEntries(['type', 'date', 'heure', 'lieu', 'distanciel'].map((k) => [k, b[k] ?? a[k]]).filter(([, v]) => v !== undefined && v !== null)), titre: b.titre || '' });
    return transaction(db, () => {
      const source = b.modele_id ? charger(entier(+b.modele_id, 1, 1e9)) : null;
      const regles = normaliserRegles({ ...(a.pouvoirs_max ? { pouvoirs_max: a.pouvoirs_max } : {}), ...(b.regles || {}), verifiees: false }, source?.regles || { majorite: i.type === 'ago' ? 'simple' : 'deux_tiers' });
      const convocation = normaliserConvocation({ informations: a.informations || source?.convocation.informations || '', signataire: a.signataire || source?.convocation.signataire || '', date_envoi: a.date_envoi || null });
      const id = insererAssemblee({ i, entete, regles, convocation });
      const lignes = (Array.isArray(a.points) && a.points.length ? a.points : source ? groupes(source).flatMap((g) => [...(g.partie ? [g.titre] : []), ...g.points.map((p) => (p.detail ? `${p.titre} (${p.detail})` : p.titre))]) : Array.isArray(b.points) ? b.points : String(b.points || '').split('\n').map((x) => x.trim()).filter(Boolean)).slice(0, 100);
      // Une ligne « Partie ordinaire » ou « Partie extraordinaire » classe les points qui la suivent.
      const points = []; let partie = null;
      for (const l of lignes) { const x = lirePartie(l); if (x) partie = x; else points.push({ titre: String(l), partie }); }
      points.forEach((p, k) => ajouterPoint(id, k + 1, { ...modelePoint(p.titre, { type: typeDuPoint(i.type, p.partie) }), partie: p.partie }));
      synchroniser(id);
      // Première utilisation : l'identité lue dans la convocation devient celle de l'association.
      if (!assoc.nom && entete.nom) ecrireReglage('association', { ...assoc, nom: entete.nom, titre: entete.titre, adresse: entete.adresse, ville: entete.ville });
      journal.inscrire(ctx.auteur, id, 'assemblee.creee', { type: i.type, date: i.date, points: points.length, origine: a.points ? 'convocation' : source ? `assemblée ${source.id}` : 'saisie' });
      return vue(id);
    });
  }
  function analyser(ctx, tampon, q) {
    if (extension(q.nom) !== 'docx') throw new ErreurHttp(400, 'Déposez la convocation en Word (.docx) ou en PDF');
    controler(q.nom, tampon);
    return analyserConvocation(lignesDocx(tampon));
  }
  const analyserTexte = (ctx, b) => { if (!Array.isArray(b.lignes) || b.lignes.length > 5000) throw new ErreurHttp(400, 'Texte de la convocation attendu'); return analyserConvocation(b.lignes); };

  function modifier(ctx, id, b) {
    connus(b, ['type', 'titre', 'date', 'heure', 'lieu', 'distanciel', 'regles', 'convocation', 'entete']);
    if (b.regles) connus(b.regles, ['quorum', 'majorite', 'pouvoirs_max', 'delai_convocation', 'verifiees', 'titre_document']);
    if (b.convocation) connus(b.convocation, ['formule', 'informations', 'conclusion', 'signataire', 'cloture', 'date_envoi', 'signature']);
    if (b.entete) connus(b.entete, ['nom', 'titre', 'adresse', 'ville', 'reprendre_logo']);
    const a = modifiable(id), i = infos(b, a);
    transaction(db, () => {
      db.prepare('UPDATE ag_assemblees SET type=?, titre=?, date=?, heure=?, lieu=?, distanciel=? WHERE id=?').run(i.type, i.titre, i.date, i.heure, i.lieu, i.distanciel, id);
      if (b.regles) {
        const r = normaliserRegles(b.regles, a.regles);
        if (stable(r) !== stable(a.regles)) journal.inscrire(ctx.auteur, id, 'regles.modifiees', { avant: a.regles, apres: r });
        ecrireJson(id, 'regles', r);
      }
      if (b.convocation) ecrireJson(id, 'convocation', normaliserConvocation(b.convocation, a.convocation));
      if (b.entete) ecrireJson(id, 'entete', { ...a.entete, nom: texte(b.entete.nom ?? a.entete.nom, 120), titre: texte(b.entete.titre ?? a.entete.titre, 400), adresse: texte(b.entete.adresse ?? a.entete.adresse, 400), ville: texte(b.entete.ville ?? a.entete.ville, 80), ...(b.entete.reprendre_logo ? { logo: association().logo } : {}) });
    });
    return touche(id, ctx);
  }
  function archiver(ctx, id, b) {
    const a = ligne(id);
    if (texte(b.motif, 300).length < 3) throw new ErreurHttp(400, 'Motif obligatoire');
    if (a.statut === 'final') throw new ErreurHttp(409, 'Une assemblée dont le compte rendu est définitif ne peut pas être retirée');
    db.prepare('UPDATE ag_assemblees SET statut = \'archivee\', modifie_le = ? WHERE id = ?').run(maintenant(), id);
    journal.inscrire(ctx.auteur, id, 'assemblee.archivee', { motif: texte(b.motif, 300) });
    prevenir(id, { maj: true });
    return { ok: true };
  }

  // ------------------------------------------------------------------ ordre du jour et contenu
  const lirePoint = (id, pid) => { const p = db.prepare('SELECT * FROM ag_points WHERE id = ? AND assemblee_id = ?').get(pid, id); if (!p) throw new ErreurHttp(404, 'Point introuvable'); return p; };
  const lireBloc = (id, bid) => {
    const b = db.prepare('SELECT b.* FROM ag_blocs b JOIN ag_points p ON p.id = b.point_id WHERE b.id = ? AND p.assemblee_id = ?').get(bid, id);
    if (!b) throw new ErreurHttp(404, 'Paragraphe introuvable'); b.contenu = JSON.parse(b.contenu); return b;
  };
  function normaliserEffets(l) {
    return (Array.isArray(l) ? l : []).slice(0, 5).map((e) => {
      if (e.type === 'siege') return { type: 'siege', adresse: texte(e.adresse, 400), ville: texte(e.ville, 80) };
      if (e.type === 'denomination') return { type: 'denomination', nom: texte(e.nom, 120), titre: texte(e.titre, 400) };
      if (e.type === 'logo') return { type: 'logo', annexe_id: e.annexe_id ? entier(+e.annexe_id, 1, 1e12) : null };
      if (e.type === 'bureau') return { type: 'bureau', role: e.role === 'secretaire' ? 'secretaire' : 'president', membre_id: e.membre_id ? entier(+e.membre_id, 1, 1e12) : null };
      return null;
    }).filter(Boolean);
  }
  function normaliserResolution(c, avant = {}) {
    const r = { intitule: '', texte: '', mode: 'vote', majorite: 'simple', scrutin: 'main_levee', options: [], sieges: 1, effets: [], etat: 'a_voter', resultat: null, ...avant };
    if (c.intitule !== undefined) r.intitule = texte(c.intitule, 300);
    if (c.texte !== undefined) r.texte = texte(c.texte, 10000);
    if (c.mode !== undefined) r.mode = c.mode === 'choix' ? 'choix' : 'vote';
    if (c.majorite !== undefined) { if (!MAJORITES[c.majorite] && c.majorite !== 'relative') throw new ErreurHttp(400, 'Majorité inconnue'); r.majorite = c.majorite; }
    if (r.mode === 'vote' && r.majorite === 'relative') r.majorite = 'simple';
    if (c.scrutin !== undefined) r.scrutin = c.scrutin === 'secret' ? 'secret' : 'main_levee';
    if (c.sieges !== undefined) r.sieges = entier(+c.sieges, 1, 50);
    if (c.options !== undefined) r.options = (Array.isArray(c.options) ? c.options : []).slice(0, 40).map((o) => ({ id: texte(o.id, 20) || jeton(4), libelle: texte(o.libelle, 200), effets: normaliserEffets(o.effets) }));
    if (c.effets !== undefined) r.effets = normaliserEffets(c.effets);
    // Documents soumis à ce vote. Sans choix explicite (null), ils sont déduits du texte de la résolution.
    if (c.documents !== undefined) { if (Array.isArray(c.documents)) r.documents = [...new Set(c.documents.slice(0, 50).map((x) => entier(+x, 1, 1e12)))]; else delete r.documents; }
    return r;
  }

  function creerPoint(ctx, id, b) {
    modifiable(id);
    const titre = texte(b.titre, 600);
    if (!titre) throw new ErreurHttp(400, 'Intitulé obligatoire');
    transaction(db, () => {
      const max = db.prepare('SELECT coalesce(max(ordre), 0) n FROM ag_points WHERE assemblee_id = ?').get(id).n;
      const partie = db.prepare('SELECT partie FROM ag_points WHERE assemblee_id = ? ORDER BY ordre DESC, id DESC LIMIT 1').get(id)?.partie || null; // celle du point précédent
      ajouterPoint(id, max + 1, { ...(b.vierge ? { titre, blocs: [] } : modelePoint(titre, { type: typeDuPoint(ligne(id).type, partie) })), partie });
      journal.inscrire(ctx.auteur, id, 'ordre_du_jour.ajout', { titre });
    });
    return touche(id, ctx);
  }
  function modifierPoint(ctx, id, pid, b) {
    connus(b, ['titre', 'detail', 'notes', 'partie']); modifiable(id); const p = lirePoint(id, pid);
    if (b.partie && !PARTIES[b.partie]) throw new ErreurHttp(400, 'Partie inconnue');
    db.prepare('UPDATE ag_points SET partie=?, titre=?, detail=?, notes=? WHERE id=?').run(b.partie === undefined ? p.partie : b.partie || null, b.titre === undefined ? p.titre : texte(b.titre, 600) || p.titre, b.detail === undefined ? p.detail : texte(b.detail, 1000) || null, b.notes === undefined ? p.notes : texte(b.notes, 4000) || null, pid);
    return touche(id, ctx);
  }
  function supprimerPoint(ctx, id, pid) {
    modifiable(id); const p = lirePoint(id, pid);
    if (db.prepare('SELECT contenu FROM ag_blocs WHERE point_id = ? AND type = \'resolution\'').all(pid).some((b) => JSON.parse(b.contenu).etat === 'votee')) throw new ErreurHttp(409, 'Ce point contient un vote : annulez-le d\'abord');
    db.prepare('DELETE FROM ag_points WHERE id = ?').run(pid);
    db.prepare('UPDATE ag_assemblees SET point_courant = NULL WHERE id = ? AND point_courant = ?').run(id, pid);
    journal.inscrire(ctx.auteur, id, 'ordre_du_jour.retrait', { titre: p.titre });
    return touche(id, ctx);
  }
  function ordonner(ctx, id, table, ids) {
    modifiable(id);
    if (!Array.isArray(ids)) throw new ErreurHttp(400, 'Ordre invalide');
    transaction(db, () => ids.forEach((x, i) => {
      if (table === 'blocs') lireBloc(id, x); else if (table === 'points') lirePoint(id, x); else lireAnnexe(id, x);
      db.prepare(`UPDATE ag_${table} SET ordre = ? WHERE id = ?`).run(i + 1, x);
    }));
    return touche(id, ctx);
  }
  function creerBloc(ctx, id, pid, b) {
    const a = modifiable(id), point = lirePoint(id, pid);
    if (!['texte', 'resolution'].includes(b.type)) throw new ErreurHttp(400, 'Type inconnu');
    const max = db.prepare('SELECT coalesce(max(ordre), 0) n FROM ag_blocs WHERE point_id = ?').get(pid).n;
    ajouterBloc(pid, max + 1, { type: b.type, contenu: b.type === 'resolution' ? { majorite: a.type === 'mixte' && point.partie !== 'extraordinaire' ? 'simple' : a.regles.majorite, ...(b.contenu || {}), etat: undefined, resultat: undefined } : b.contenu });
    return touche(id, ctx);
  }
  function modifierBloc(ctx, id, bid, b) {
    modifiable(id); const bloc = lireBloc(id, bid);
    // Deux personnes sur le même paragraphe : la seconde est prévenue au lieu d'écraser le travail de la première.
    if (b.rev !== undefined && +b.rev !== bloc.rev) throw new ErreurHttp(409, 'Ce paragraphe vient d\'être modifié sur un autre appareil', { actuel: bloc.contenu, rev: bloc.rev });
    let c;
    if (bloc.type === 'texte') { connus(b.contenu, ['texte']); if (b.contenu.texte === undefined) throw new ErreurHttp(400, 'Texte attendu'); c = { texte: texte(b.contenu.texte, 20000) }; }
    else {
      connus(b.contenu, ['intitule', 'texte', 'mode', 'majorite', 'scrutin', 'sieges', 'options', 'effets', 'documents']);
      c = normaliserResolution(b.contenu, bloc.contenu);
      if (bloc.contenu.etat === 'votee' && ['mode', 'majorite', 'options', 'sieges', 'texte', 'intitule', 'scrutin', 'documents'].some((k) => stable(c[k]) !== stable(bloc.contenu[k]))) throw new ErreurHttp(409, 'Résolution déjà votée : annulez le vote pour la modifier');
    }
    db.prepare('UPDATE ag_blocs SET contenu = ?, rev = rev + 1, modifie_le = ? WHERE id = ?').run(JSON.stringify(c), maintenant(), bid);
    return touche(id, ctx);
  }
  function supprimerBloc(ctx, id, bid) {
    modifiable(id); const b = lireBloc(id, bid);
    if (b.contenu.etat === 'votee') throw new ErreurHttp(409, 'Résolution déjà votée : annulez le vote pour la supprimer');
    db.prepare('DELETE FROM ag_blocs WHERE id = ?').run(bid);
    return touche(id, ctx);
  }

  // ------------------------------------------------------------------ participants
  function modifierParticipant(ctx, id, mid, b) {
    const a = modifiable(id), p = db.prepare('SELECT * FROM ag_participants WHERE assemblee_id = ? AND membre_id = ?').get(id, mid);
    if (!p) throw new ErreurHttp(404, 'Participant introuvable');
    const n = { ...p }, t = maintenant();
    if (b.presence !== undefined) {
      if (!PRESENCES.includes(b.presence)) throw new ErreurHttp(400, 'Présence inconnue');
      n.presence = b.presence; n.depart = null;
      n.arrivee = b.presence === 'present' ? (p.presence === 'present' ? p.arrivee : t) : null;
      if (b.presence !== 'represente') n.mandataire_id = null;
    }
    if (b.mandataire_id !== undefined) {
      n.mandataire_id = b.mandataire_id ? entier(+b.mandataire_id, 1, 1e12) : null;
      if (n.mandataire_id === mid) throw new ErreurHttp(400, 'Un membre ne peut pas se représenter lui-même');
      if (n.mandataire_id) { n.presence = 'represente'; n.arrivee = n.depart = null; }
    }
    if (b.parti !== undefined && n.presence === 'present') n.depart = b.parti ? t : null;
    if (b.fonction !== undefined) n.fonction = texte(b.fonction, 120) || null;
    if (b.votant !== undefined) n.votant = b.votant ? 1 : 0;
    transaction(db, () => {
      db.prepare('UPDATE ag_participants SET presence=?, mandataire_id=?, arrivee=?, depart=?, fonction=?, votant=? WHERE assemblee_id=? AND membre_id=?').run(n.presence, n.mandataire_id, n.arrivee, n.depart, n.fonction, n.votant, id, mid);
      const e = effectifs(db.prepare('SELECT * FROM ag_participants WHERE assemblee_id = ?').all(id), a.regles), refus = e.anomalies.find((x) => x.membre_id === mid);
      if (b.mandataire_id && refus && /limite|droit de vote/.test(refus.message)) throw new ErreurHttp(400, refus.message);
      if (a.statut !== 'preparation' || b.votant !== undefined) journal.inscrire(ctx.auteur, id, 'participant.modifie', { nom: p.nom, presence: n.presence, mandataire: n.mandataire_id, votant: !!n.votant, depart: !!n.depart });
      // Tant qu'aucun vote n'a eu lieu, le constat d'ouverture suit les corrections du pointage.
      if (a.seance.debut && !dejaVote(id)) ecrireJson(id, 'seance', { ...a.seance, constat: constat(id, a.regles) });
    });
    return touche(id, ctx);
  }
  const dejaVote = (id) => db.prepare('SELECT b.contenu FROM ag_blocs b JOIN ag_points p ON p.id = b.point_id WHERE p.assemblee_id = ? AND b.type = \'resolution\'').all(id).some((b) => JSON.parse(b.contenu).etat === 'votee');
  const constat = (id, regles) => { const e = effectifs(db.prepare('SELECT * FROM ag_participants WHERE assemblee_id = ?').all(id), regles); return { inscrits: e.inscrits, presents: e.presents, representes: e.representes, voix: e.voix, requis: e.requis, quorum: e.quorum, ts: maintenant() }; };
  function actualiserConstat(ctx, id) {
    const a = modifiable(id);
    if (!a.seance.debut) throw new ErreurHttp(400, 'La séance n\'est pas ouverte');
    const c = constat(id, a.regles);
    ecrireJson(id, 'seance', { ...a.seance, constat: c });
    journal.inscrire(ctx.auteur, id, 'quorum.recompte', c);
    return touche(id, ctx);
  }
  function ajouterParticipant(ctx, id, b) {
    modifiable(id); const m = lireMembre(entier(+b.membre_id, 1, 1e12));
    db.prepare('INSERT INTO ag_participants (assemblee_id,membre_id,nom,fonction,categorie,votant) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING').run(id, m.id, nomComplet(m), m.fonction, m.categorie, vote(m));
    return touche(id, ctx);
  }

  // ------------------------------------------------------------------ séance
  function seance(ctx, id, b) {
    const a = modifiable(id), s = { ...a.seance, suspensions: [...(a.seance.suspensions || [])] }, t = maintenant();
    const exiger = (...st) => { if (!st.includes(a.statut)) throw new ErreurHttp(409, 'Action impossible dans l\'état actuel de la séance'); };
    let statut = a.statut, detail = {};
    transaction(db, () => {
      if (b.action === 'ouvrir') { exiger('preparation'); s.debut = t; s.constat = constat(id, a.regles); statut = 'en_seance'; detail = s.constat; }
      else if (b.action === 'suspendre') { exiger('en_seance'); s.suspensions.push({ debut: t, fin: null }); statut = 'suspendue'; }
      else if (b.action === 'reprendre') { exiger('suspendue'); s.suspensions[s.suspensions.length - 1].fin = t; statut = 'en_seance'; }
      else if (b.action === 'lever') {
        exiger('en_seance');
        s.fin = t; statut = 'levee';
        db.prepare('UPDATE ag_points SET statut = \'traite\', fin = ? WHERE assemblee_id = ? AND statut = \'en_cours\'').run(t, id);
      } else if (b.action === 'rouvrir') { exiger('levee'); s.fin = null; statut = 'en_seance'; }
      else if (b.action === 'annuler_ouverture') {
        exiger('en_seance');
        if (dejaVote(id)) throw new ErreurHttp(409, 'Des votes sont enregistrés : l\'ouverture ne peut plus être annulée');
        delete s.debut; delete s.constat; s.suspensions = []; statut = 'preparation';
        db.prepare('UPDATE ag_points SET statut = \'a_venir\', debut = NULL, fin = NULL WHERE assemblee_id = ?').run(id);
        db.prepare('UPDATE ag_assemblees SET point_courant = NULL WHERE id = ?').run(id);
      } else if (b.action === 'corriger_heure') {
        // L'heure enregistrée automatiquement reste au journal ; la correction y est inscrite avec son motif.
        const champ = b.champ === 'fin' ? 'fin' : 'debut';
        if (!s[champ]) throw new ErreurHttp(400, 'Aucune heure à corriger');
        if (!estHeure(b.heure)) throw new ErreurHttp(400, 'Heure invalide');
        if (texte(b.motif, 200).length < 3) throw new ErreurHttp(400, 'Motif obligatoire');
        const avant = s[champ], apres = instantLocal(estDate(b.date) ? b.date : dateLocale(avant), b.heure);
        if (apres > t) throw new ErreurHttp(400, 'Cette heure est dans le futur');
        if ((champ === 'fin' && apres < s.debut) || (champ === 'debut' && s.fin && apres > s.fin)) throw new ErreurHttp(400, 'La clôture doit suivre l\'ouverture');
        s[champ] = apres; detail = { champ, avant, apres, motif: texte(b.motif, 200) };
      } else throw new ErreurHttp(400, 'Action inconnue');
      ecrireJson(id, 'seance', s);
      db.prepare('UPDATE ag_assemblees SET statut = ? WHERE id = ?').run(statut, id);
      journal.inscrire(ctx.auteur, id, `seance.${b.action}`, detail);
    });
    return touche(id, ctx);
  }
  function conduirePoint(ctx, id, pid, b) {
    const a = modifiable(id), p = lirePoint(id, pid), t = maintenant();
    transaction(db, () => {
      if (b.action === 'demarrer') {
        if (a.statut === 'preparation') throw new ErreurHttp(409, 'Ouvrez d\'abord la séance');
        db.prepare('UPDATE ag_points SET statut = \'traite\', fin = ? WHERE assemblee_id = ? AND statut = \'en_cours\' AND id <> ?').run(t, id, pid);
        db.prepare('UPDATE ag_points SET statut = \'en_cours\', debut = coalesce(debut, ?), fin = NULL WHERE id = ?').run(t, pid);
        db.prepare('UPDATE ag_assemblees SET point_courant = ? WHERE id = ?').run(pid, id);
        ecrireJson(id, 'projection', { ...a.projection, mode: 'point', point_id: pid, bloc_id: null });
      } else if (b.action === 'terminer') db.prepare('UPDATE ag_points SET statut = \'traite\', debut = coalesce(debut, ?), fin = ? WHERE id = ?').run(t, t, pid);
      else if (b.action === 'reporter') db.prepare('UPDATE ag_points SET statut = \'reporte\', fin = ? WHERE id = ?').run(t, pid);
      else if (b.action === 'reprendre') db.prepare('UPDATE ag_points SET statut = \'a_venir\', fin = NULL WHERE id = ?').run(pid);
      else throw new ErreurHttp(400, 'Action inconnue');
      if (a.statut !== 'preparation') journal.inscrire(ctx.auteur, id, `point.${b.action}`, { titre: p.titre });
    });
    return touche(id, ctx, { maj: true, projection: true });
  }
  function voter(ctx, id, bid, b) {
    const a = modifiable(id), bloc = lireBloc(id, bid);
    if (bloc.type !== 'resolution') throw new ErreurHttp(400, 'Ce paragraphe n\'est pas une résolution');
    const r = bloc.contenu;
    transaction(db, () => {
      if (b.action === 'enregistrer') {
        if (!['en_seance', 'levee'].includes(a.statut)) throw new ErreurHttp(409, a.statut === 'suspendue' ? 'La séance est suspendue' : 'Ouvrez d\'abord la séance');
        const parts = db.prepare('SELECT * FROM ag_participants WHERE assemblee_id = ?').all(id), eff = effectifs(parts, a.regles);
        if (!eff.voix) throw new ErreurHttp(400, 'Aucune voix présente ou représentée : pointez les participants');
        const c = charger(id), soumis = documentsDe({ ...r, etat: 'a_voter' }, bloc.point_id, c.annexes);
        r.resultat = { ...depouiller(r, b, eff), voix_presentes: eff.voix, quorum: eff.quorum, ts: maintenant(),
          documents: c.annexes.filter((x) => soumis.includes(x.id)).map((x) => ({ annexe_id: x.id, titre: x.titre, version: x.version, empreinte: x.empreinte })) };
        r.etat = 'votee';
      } else if (b.action === 'ajourner' || b.action === 'retirer') { r.etat = b.action === 'ajourner' ? 'ajournee' : 'retiree'; r.resultat = null; }
      else if (b.action === 'annuler') { r.etat = 'a_voter'; r.resultat = null; }
      else throw new ErreurHttp(400, 'Action inconnue');
      db.prepare('UPDATE ag_blocs SET contenu = ?, rev = rev + 1, modifie_le = ? WHERE id = ?').run(JSON.stringify(r), maintenant(), bid);
      if (b.action === 'enregistrer' && b.projeter !== false) ecrireJson(id, 'projection', { ...a.projection, mode: 'vote', point_id: bloc.point_id, bloc_id: bid });
      journal.inscrire(ctx.auteur, id, `vote.${b.action}`, { resolution: r.intitule, resultat: r.resultat });
    });
    return touche(id, ctx, { maj: true, projection: true });
  }

  // ------------------------------------------------------------------ annexes
  function lireAnnexe(id, aid) { const x = db.prepare('SELECT * FROM ag_annexes WHERE id = ? AND assemblee_id = ?').get(aid, id); if (!x) throw new ErreurHttp(404, 'Annexe introuvable'); return x; }
  const lireVersion = (vid) => { const v = db.prepare('SELECT v.*, a.assemblee_id FROM ag_annexe_versions v JOIN ag_annexes a ON a.id = v.annexe_id WHERE v.id = ?').get(vid); if (!v) throw new ErreurHttp(404, 'Fichier introuvable'); return v; };
  function verrou(id, aid) {
    const x = charger(id).annexes.find((y) => y.id === aid);
    if (x?.adoptee) throw new ErreurHttp(409, `Cette annexe a été adoptée (« ${x.adoptee.resolution} ») : corrigez d'abord ce vote pour la modifier`);
  }
  // Texte d'une annexe Word, paragraphe par paragraphe.
  function lireTexte(id, aid) {
    lireAnnexe(id, aid); const x = charger(id).annexes.find((y) => y.id === aid);
    if (!x) throw new ErreurHttp(404, 'Annexe introuvable');
    if (x.ext !== 'docx') throw new ErreurHttp(400, 'Seul un document Word (.docx) se modifie ici');
    return { version: x.version, version_id: x.version_id, adoptee: x.adoptee, paragraphes: paragraphesDocx(stock.lire(x.empreinte, x.ext)) };
  }
  async function modifierTexte(ctx, id, aid, b) {
    connus(b, ['version_id', 'modifs']); modifiable(id); lireAnnexe(id, aid);
    const v = db.prepare('SELECT * FROM ag_annexe_versions WHERE annexe_id = ? ORDER BY version DESC LIMIT 1').get(aid);
    if (v.ext !== 'docx') throw new ErreurHttp(400, 'Seul un document Word (.docx) se modifie ici');
    if (+b.version_id !== v.id) throw new ErreurHttp(409, 'Ce document vient d\'être modifié sur un autre appareil', { version_id: v.id });
    if (!Array.isArray(b.modifs) || !b.modifs.length || b.modifs.length > 500) throw new ErreurHttp(400, 'Aucune modification');
    const tampon = modifierDocx(stock.lire(v.empreinte, v.ext), b.modifs);
    if (!tampon) throw new ErreurHttp(400, 'Le texte est identique');
    return deposerAnnexe(ctx, id, tampon, { nom: v.nom }, aid, v.id);
  }
  // base : version à partir de laquelle le fichier a été modifié ici. La conversion en PDF prend quelques secondes :
  // verrou et version de départ sont donc revérifiés au moment d'enregistrer.
  async function deposerAnnexe(ctx, id, tampon, q, aid = null, base = null) {
    modifiable(id);
    const nom = texte(q.nom, 200), ext = controler(nom, tampon);
    if (aid) { lireAnnexe(id, aid); verrou(id, aid); }
    const pid = q.point ? lirePoint(id, entier(+q.point, 1, 1e12)).id : null;
    const pdf = FORMATS[ext].bureau ? await enPdf(tampon, ext) : null, projete = aid ? amendementProjete(id) : null;
    transaction(db, () => {
      if (aid) { modifiable(id); lireAnnexe(id, aid); verrou(id, aid); }
      if (base && db.prepare('SELECT id FROM ag_annexe_versions WHERE annexe_id = ? ORDER BY version DESC LIMIT 1').get(aid).id !== base) throw new ErreurHttp(409, 'Ce document vient d\'être modifié sur un autre appareil');
      const h = stock.deposer(tampon, ext), rendu = pdf ? { h: stock.deposer(pdf, 'pdf'), ext: 'pdf', o: 'libreoffice' } : { h: null, ext: null, o: null };
      if (!aid) {
        const max = db.prepare('SELECT coalesce(max(ordre), 0) n FROM ag_annexes WHERE assemblee_id = ?').get(id).n;
        aid = Number(db.prepare('INSERT INTO ag_annexes (assemblee_id,ordre,titre,point_id) VALUES (?,?,?,?)').run(id, max + 1, texte(q.titre, 200) || nom.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(), pid).lastInsertRowid);
      }
      const v = db.prepare('SELECT coalesce(max(version), 0) n FROM ag_annexe_versions WHERE annexe_id = ?').get(aid).n + 1;
      db.prepare('INSERT INTO ag_annexe_versions (annexe_id,version,nom,ext,taille,empreinte,rendu_ext,rendu_empreinte,rendu_origine,depose_le,depose_par) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(aid, v, nom, ext, tampon.length, h, rendu.ext, rendu.h, rendu.o, maintenant(), ctx.auteur);
      journal.inscrire(ctx.auteur, id, v === 1 ? 'annexe.deposee' : base ? 'annexe.texte_modifie' : 'annexe.nouvelle_version', { annexe: aid, version: v, fichier: nom, empreinte: h });
    });
    suivreAmendement(id, aid, projete);
    return { annexe_id: aid, ...touche(id, ctx) };
  }
  // Un amendement projeté le reste quand un autre, placé avant lui, change son rang.
  const amendementProjete = (id) => { const { projection: p } = ligne(id); return p.mode === 'amendement' ? charger(id).annexes.find((x) => x.id === p.annexe_id)?.amendements[p.page - 1] || null : null; };
  function suivreAmendement(id, aid, avant) {
    const p = ligne(id).projection; if (!avant || p.annexe_id !== aid) return;
    const l = charger(id).annexes.find((x) => x.id === aid)?.amendements || [], k = [l.findIndex((x) => x.avant === avant.avant && x.apres === avant.apres), l.findIndex((x) => x.avant !== null && x.avant === avant.avant)].find((x) => x >= 0);
    ecrireJson(id, 'projection', k === undefined ? { ...p, mode: 'annexe', page: 1, defil: 0 } : { ...p, page: k + 1 });
  }
  // Version d'affichage : PDF d'un document bureautique, ou PNG d'une image vectorielle (pour le logo du PDF).
  function deposerRendu(ctx, id, aid, tampon) {
    modifiable(id); lireAnnexe(id, aid);
    const ext = FORMATS.pdf.ok(tampon) ? 'pdf' : typeImage(tampon) === 'png' ? 'png' : null;
    if (!ext) throw new ErreurHttp(400, 'Version d\'affichage : PDF ou PNG attendu');
    const h = stock.deposer(tampon, ext);
    db.prepare('UPDATE ag_annexe_versions SET rendu_ext = ?, rendu_empreinte = ?, rendu_origine = \'depose\' WHERE id = (SELECT id FROM ag_annexe_versions WHERE annexe_id = ? ORDER BY version DESC LIMIT 1)').run(ext, h, aid);
    journal.inscrire(ctx.auteur, id, 'annexe.version_affichage', { annexe: aid, empreinte: h });
    return touche(id, ctx);
  }
  function modifierAnnexe(ctx, id, aid, b) {
    connus(b, ['titre', 'point_id', 'joindre', 'au_cr']); modifiable(id); const x = lireAnnexe(id, aid);
    db.prepare('UPDATE ag_annexes SET titre=?, point_id=?, joindre=?, au_cr=? WHERE id=?').run(b.titre === undefined ? x.titre : texte(b.titre, 200) || x.titre, b.point_id === undefined ? x.point_id : b.point_id ? lirePoint(id, +b.point_id).id : null,
      b.joindre === undefined ? x.joindre : b.joindre ? 1 : 0, b.au_cr === undefined ? x.au_cr : b.au_cr ? 1 : 0, aid);
    return touche(id, ctx);
  }
  function retirerAnnexe(ctx, id, aid) {
    modifiable(id); const x = lireAnnexe(id, aid); verrou(id, aid);
    db.prepare('UPDATE ag_annexes SET retiree = 1 WHERE id = ?').run(aid);
    journal.inscrire(ctx.auteur, id, 'annexe.retiree', { annexe: aid, titre: x.titre });
    return touche(id, ctx);
  }
  // rendu = version à afficher si elle existe, sinon le fichier d'origine.
  function fichierAnnexe(vid, rendu, assembleeId = null) {
    const v = lireVersion(vid);
    if (assembleeId && v.assemblee_id !== assembleeId) throw new ErreurHttp(404, 'Fichier introuvable');
    const r = rendu && v.rendu_ext, ext = r ? v.rendu_ext : v.ext, h = r ? v.rendu_empreinte : v.empreinte;
    stock.lire(h, ext);
    return { $chemin: stock.chemin(h, ext), $type: FORMATS[ext].mime, $nom: r ? v.nom.replace(/\.[^.]+$/, `.${ext}`) : v.nom, $isole: ['html', 'svg'].includes(ext) };
  }

  // ------------------------------------------------------------------ projection
  function projeter(ctx, id, b) {
    const a = ligne(id), p = { ...a.projection };
    if (b.mode !== undefined) { if (!['accueil', 'point', 'annexe', 'amendement', 'vote', 'cr', 'noir'].includes(b.mode)) throw new ErreurHttp(400, 'Affichage inconnu'); p.mode = b.mode; }
    if (b.point_id !== undefined) p.point_id = b.point_id ? lirePoint(id, +b.point_id).id : null;
    if (b.bloc_id !== undefined) p.bloc_id = b.bloc_id ? lireBloc(id, +b.bloc_id).id : null;
    if (b.annexe_id !== undefined) { const n = b.annexe_id ? lireAnnexe(id, +b.annexe_id).id : null; if (n !== p.annexe_id) Object.assign(p, { page: 1, defil: 0, lecture: false }); p.annexe_id = n; }
    if (b.page !== undefined) { p.page = entier(+b.page, 1, 5000); p.defil = 0; }
    if (b.vue !== undefined) { p.vue = ['page', 'double', 'largeur'].includes(b.vue) ? b.vue : 'page'; p.defil = 0; }
    if (b.defil !== undefined) p.defil = Math.min(1, Math.max(0, Number(b.defil) || 0));
    if (b.lecture !== undefined) p.lecture = !!b.lecture;
    ecrireJson(id, 'projection', p);
    prevenir(id, { projection: true, etat: p, par: ctx.client || null });
    return p;
  }
  const parCle = (cle) => { const a = db.prepare('SELECT id FROM ag_assemblees WHERE cle_ecran = ? AND statut <> \'archivee\'').get(String(cle || '')); if (!a) throw new ErreurHttp(404, 'Écran inconnu : rouvrez-le depuis l\'application'); return a.id; };
  // Ce que voit l'écran public : uniquement l'élément projeté. Ni adresses, ni notes de préparation, ni liste des membres.
  function vueEcran(cle) {
    const id = parCle(cle), a = charger(id), cx = contexte(a), p = { mode: 'accueil', page: 1, vue: 'page', ...a.projection };
    const i = a.points.findIndex((x) => x.id === p.point_id), pt = a.points[i], cr = ['cr', 'vote'].includes(p.mode) ? composerCr(a) : null;
    const an = a.annexes.find((x) => x.id === p.annexe_id), logo = logoDe(a, cx.entete);
    return {
      id, statut: a.statut, type: TYPES[a.type], date: a.date, heure: a.heure, lieu: a.lieu, debut: a.seance.debut || null, fin: a.seance.fin || null, suspendue: a.statut === 'suspendue',
      association: { nom: cx.entete.nom, titre: cx.entete.titre }, logo: logo ? `${logo.empreinte}.${logo.ext}` : null, projection: p, total: a.points.length,
      effectifs: { voix: cx.actuel.voix, inscrits: cx.actuel.inscrits, requis: cx.actuel.requis, quorum: cx.actuel.quorum, pointe: a.participants.some((x) => x.presence !== 'attendu') },
      ordre_du_jour: p.mode === 'accueil' ? groupes(a).flatMap((g) => g.points.map((x, k) => ({ titre: x.titre, statut: x.statut, partie: k ? undefined : g.titre || undefined }))) : undefined,
      point: pt ? { numero: i + 1, titre: pt.titre, detail: pt.detail, annexes: a.annexes.filter((x) => x.point_id === pt.id).map((x) => ({ numero: x.numero, titre: x.titre })),
        resolutions: pt.blocs.filter((b) => b.type === 'resolution').map((b) => ({ intitule: b.contenu.intitule, etat: b.contenu.etat, adopte: !!b.contenu.resultat?.adopte })) } : null,
      annexe: p.mode === 'annexe' && an ? { numero: an.numero, titre: an.titre, reference: an.reference, version_id: an.version_id, ext: an.rendu_ext && !(an.genre === 'image') ? an.rendu_ext : an.ext, genre: an.rendu_ext === 'pdf' ? 'pdf' : an.genre } : null,
      amendement: p.mode === 'amendement' && an?.amendements[p.page - 1] ? { numero: an.numero, titre: an.titre, rang: p.page, nombre: an.amendements.length, ...an.amendements[p.page - 1], i: undefined } : null,
      resolution: p.mode === 'vote' ? resolutionProjetee(a, cr, p.bloc_id) : null,
      cr: p.mode === 'cr' ? cr.noeuds.filter((n) => !p.point_id || n.point === p.point_id) : undefined,
    };
  }
  function resolutionProjetee(a, cr, bid) {
    const n = cr.noeuds.find((x) => x.t === 'resolution' && x.bloc === bid), b = a.points.flatMap((x) => x.blocs).find((x) => x.id === bid);
    if (!n || !b) return null;
    const c = b.contenu;
    return { numero: n.numero, intitule: n.intitule, texte: n.texte, etat: c.etat, mode: c.mode, majorite: c.majorite === 'relative' ? 'majorité relative' : MAJORITES[c.majorite].texte, scrutin: c.scrutin,
      options: c.options.map((o) => ({ id: o.id, libelle: o.libelle })), resultat: c.resultat };
  }

  // ------------------------------------------------------------------ compte rendu, signatures, version définitive
  const lieuDate = (entete, d) => [entete.ville, d ? `le ${dateSimple(d)}` : ''].filter(Boolean).join(', ');
  function pdfCr(a, projet) {
    const cr = composerCr(a), logo = logoDe(a, cr.entete);
    const signatures = Object.fromEntries(Object.entries(a.signatures).filter(([, s]) => s.contenu_empreinte === empreinteCr(cr)).map(([k, s]) => [k, { image: s.image, quand: dateHeureFr(s.signe_le) }]));
    return produirePdf(cr, { logo: logo ? stock.lire(logo.empreinte, logo.ext) : null, projet, signatures, nature: a.regles.titre_document, titre: `${a.regles.titre_document} – ${TYPES[a.type]} du ${dateSimple(a.date)}`,
      reference: { lieuDate: lieuDate(cr.entete, a.seance.fin ? dateLocale(a.seance.fin) : a.date), code: `${reference(a, 1).replace(/-A01$/, '')}-CR` } });
  }
  const nomPdf = (a, quoi) => nomFichier(`${quoi}_${a.type.toUpperCase()}_${a.date || 'projet'}_${a.entete.nom || 'association'}`, 120);
  const servirPdf = (tampon, nom, telecharger) => ({ $tampon: tampon, $type: 'application/pdf', $nom: `${nom}.pdf`, $telecharger: !!telecharger });

  function lireCr(id) { const a = charger(id), cr = composerCr(a); return { noeuds: cr.noeuds, entete: { ...cr.entete, logo_actuel: logoDe(a, cr.entete) }, a_completer: aCompleter(cr.noeuds), empreinte: empreinteCr(cr) }; }

  function signer(ctx, id, b) {
    const a = charger(id);
    if (a.statut !== 'levee') throw new ErreurHttp(409, a.statut === 'final' ? FIGE : 'Le compte rendu se signe une fois la séance levée');
    const role = b.role === 'secretaire' ? 'secretaire' : b.role === 'president' ? 'president' : null;
    if (!role) throw new ErreurHttp(400, 'Signataire inconnu');
    const cr = composerCr(a), nom = cr.contexte[role], h = empreinteCr(cr);
    if (!nom) throw new ErreurHttp(409, 'Désignez d\'abord le président et le secrétaire de séance');
    const bloquants = controles(a, cr).filter((x) => x.niveau === 'bloquant');
    if (bloquants.length) throw new ErreurHttp(409, `À régler avant signature : ${bloquants.map((x) => x.message).join(' ; ')}`);
    // On signe le texte affiché : s'il a changé entre-temps sur un autre appareil, la signature est refusée.
    if (b.empreinte !== h) throw new ErreurHttp(409, 'Le compte rendu a changé depuis son affichage : relisez-le avant de signer');
    db.prepare('INSERT INTO ag_signatures (assemblee_id,role,nom,image,contenu_empreinte,signe_le,compte) VALUES (?,?,?,?,?,?,?) ON CONFLICT(assemblee_id, role) DO UPDATE SET nom=excluded.nom, image=excluded.image, contenu_empreinte=excluded.contenu_empreinte, signe_le=excluded.signe_le, compte=excluded.compte')
      .run(id, role, nom, imageSignature(b.image), h, maintenant(), ctx.auteur);
    journal.inscrire(ctx.auteur, id, 'cr.signature', { role, nom, contenu: h });
    return touche(id, ctx);
  }
  function effacerSignature(ctx, id, role) {
    modifiable(id);
    db.prepare('DELETE FROM ag_signatures WHERE assemblee_id = ? AND role = ?').run(id, role);
    journal.inscrire(ctx.auteur, id, 'cr.signature_effacee', { role });
    return touche(id, ctx);
  }
  function enregistrerDocument(ctx, a, type, tampon, origine, nom) {
    const version = db.prepare('SELECT coalesce(max(version), 0) n FROM ag_documents WHERE assemblee_id = ? AND type = ?').get(a.id, type).n + 1, h = stock.deposer(tampon, 'pdf');
    const n = `${nom}${version > 1 ? `_v${version}` : ''}.pdf`;
    const did = Number(db.prepare('INSERT INTO ag_documents (assemblee_id,type,version,origine,nom,empreinte,taille,cree_le,par) VALUES (?,?,?,?,?,?,?,?,?)').run(a.id, type, version, origine, n, h, tampon.length, maintenant(), ctx.auteur).lastInsertRowid);
    return { id: did, version, empreinte: h };
  }
  // Version définitive : soit les deux signatures à l'écran, soit le document imprimé, signé à la main et numérisé (PDF).
  function finaliser(ctx, id, b, scan = null) {
    const a = charger(id);
    if (a.statut !== 'levee') throw new ErreurHttp(409, a.statut === 'final' ? FIGE : 'Levez d\'abord la séance');
    const cr = composerCr(a), h = empreinteCr(cr), bloquants = controles(a, cr).filter((x) => x.niveau === 'bloquant');
    if (bloquants.length) throw new ErreurHttp(409, `À régler avant la version définitive : ${bloquants.map((x) => x.message).join(' ; ')}`);
    const reste = aCompleter(cr.noeuds).length;
    if (reste && !b.malgre_mentions) throw new ErreurHttp(409, `${reste} mention(s) entre crochets restent à compléter`, { code: 'mentions', reste });
    if (scan) { if (!FORMATS.pdf.ok(scan)) throw new ErreurHttp(400, 'Le document signé doit être un PDF'); }
    else for (const r of ['president', 'secretaire']) {
      if (!a.signatures[r]) throw new ErreurHttp(409, `Signature manquante : ${r === 'president' ? 'président' : 'secrétaire'} de séance`);
      if (a.signatures[r].contenu_empreinte !== h) throw new ErreurHttp(409, 'Le compte rendu a été modifié après signature : faites signer de nouveau');
    }
    transaction(db, () => {
      const d = enregistrerDocument(ctx, a, 'cr', scan || pdfCr(a, false), scan ? 'papier' : 'ecran', nomPdf(a, 'CR'));
      db.prepare('UPDATE ag_assemblees SET statut = \'final\' WHERE id = ?').run(id);
      // Les décisions votées (logo, siège, dénomination) valent pour les prochains documents de l'association.
      if (cr.entete.changements.length) {
        const as = association(), logo = logoDe(a, cr.entete);
        ecrireReglage('association', { ...as, nom: cr.entete.nom || as.nom, titre: cr.entete.titre || as.titre, adresse: cr.entete.adresse || as.adresse, ville: cr.entete.ville || as.ville, logo: logo || as.logo });
      }
      journal.inscrire(ctx.auteur, id, 'cr.definitif', { ...d, origine: scan ? 'papier' : 'ecran', contenu: h });
    });
    return touche(id, ctx);
  }
  function rouvrir(ctx, id, b) {
    const a = ligne(id);
    if (a.statut !== 'final') throw new ErreurHttp(409, 'Le compte rendu n\'est pas définitif');
    if (texte(b.motif, 300).length < 5) throw new ErreurHttp(400, 'Indiquez le motif de la correction');
    transaction(db, () => {
      db.prepare('UPDATE ag_assemblees SET statut = \'levee\' WHERE id = ?').run(id);
      db.prepare('DELETE FROM ag_signatures WHERE assemblee_id = ?').run(id);
      journal.inscrire(ctx.auteur, id, 'cr.rouvert', { motif: texte(b.motif, 300) });
    });
    return touche(id, ctx);
  }
  function lireDocument(did) {
    const d = db.prepare('SELECT * FROM ag_documents WHERE id = ?').get(did);
    if (!d) throw new ErreurHttp(404, 'Document introuvable');
    return { ...d, tampon: stock.lire(d.empreinte, 'pdf') };
  }
  function pdfConvocation(a) {
    const c = composerConvocation(a);
    return produirePdf(c, { logo: a.entete.logo ? stock.lire(a.entete.logo.empreinte, a.entete.logo.ext) : null, nature: 'Convocation', titre: `Convocation – ${TYPES[a.type]} du ${dateSimple(a.date)}`, reference: { lieuDate: lieuDate(a.entete, a.convocation.date_envoi || dateLocale(maintenant())) } });
  }

  // ------------------------------------------------------------------ envoi aux membres
  const destinataires = (id) => db.prepare('SELECT p.membre_id, p.nom, p.presence, m.courriel FROM ag_participants p JOIN ag_membres m ON m.id = p.membre_id WHERE p.assemblee_id = ? ORDER BY p.nom').all(id);
  function preparerEnvoi(ctx, id, b) {
    const a = charger(id), type = b.type === 'convocation' ? 'convocation' : 'cr';
    serveurEnvoi();
    const ids = new Set((Array.isArray(b.membres) ? b.membres : []).map(Number)), cibles = destinataires(id).filter((d) => ids.has(d.membre_id) && d.courriel);
    if (!cibles.length) throw new ErreurHttp(400, 'Aucun destinataire avec une adresse de courriel');
    let doc;
    if (type === 'cr') {
      if (a.statut !== 'final') throw new ErreurHttp(409, 'Seule la version définitive et signée peut être envoyée');
      doc = a.documents.find((d) => d.type === 'cr');
    } else {
      if (a.statut !== 'preparation') throw new ErreurHttp(409, 'La séance a déjà été ouverte');
      if (!a.date || !a.lieu || !a.points.length) throw new ErreurHttp(409, 'Complétez la date, le lieu et l\'ordre du jour');
      const aujourdhui = dateLocale(maintenant());
      if (a.convocation.date_envoi !== aujourdhui) { a.convocation.date_envoi = aujourdhui; ecrireJson(id, 'convocation', a.convocation); }
      const tampon = pdfConvocation(a), h = empreinte(tampon);
      doc = a.documents.find((d) => d.type === 'convocation' && d.empreinte === h) || { id: enregistrerDocument(ctx, a, 'convocation', tampon, 'ecran', nomPdf(a, 'Convocation')).id };
    }
    const pieces = (Array.isArray(b.annexes) ? b.annexes : []).map((x) => a.annexes.find((y) => y.id === +x)).filter(Boolean);
    const poids = pieces.reduce((s, x) => s + x.taille, 0);
    if (poids > 20 * MO) throw new ErreurHttp(413, `Pièces jointes trop lourdes (${Math.round(poids / MO)} Mo) : la plupart des messageries refusent au-delà de 20 à 25 Mo`);
    const objet = texte(b.objet, 200), message = texte(b.message, 5000);
    if (!objet || !message) throw new ErreurHttp(400, 'Objet et message obligatoires');
    const envois = transaction(db, () => {
      const l = cibles.map((d) => ({ ...d, envoi: Number(db.prepare('INSERT INTO ag_envois (assemblee_id,document_id,membre_id,nom,courriel,statut,ts) VALUES (?,?,?,?,?,\'attente\',?)').run(id, doc.id, d.membre_id, d.nom, d.courriel, maintenant()).lastInsertRowid) }));
      journal.inscrire(ctx.auteur, id, `envoi.${type}`, { document: doc.id, destinataires: l.length, annexes: pieces.map((x) => x.reference) });
      return l;
    });
    return { envois, doc, pieces, objet, message, id };
  }
  async function executerEnvoi(e) {
    const { serveur, de, deNom, repondreA } = serveurEnvoi(), d = lireDocument(e.doc.id);
    const pieces = [{ nom: d.nom, mime: 'application/pdf', contenu: d.tampon }, ...e.pieces.map((x) => ({ nom: nomFichier(`Annexe-${x.numero}_${x.nom}`, 120), mime: FORMATS[x.ext].mime.split(';')[0], contenu: stock.lire(x.empreinte, x.ext) }))];
    for (const x of e.envois) {
      let statut = 'envoye', erreur = null;
      try { await smtp.envoyer(serveur, { de, deNom, repondreA, a: x.courriel, aNom: x.nom, objet: e.objet, corps: e.message, pieces }); } catch (err) { statut = 'echec'; erreur = String(err.message).slice(0, 300); }
      db.prepare('UPDATE ag_envois SET statut = ?, erreur = ?, ts = ? WHERE id = ?').run(statut, erreur, maintenant(), x.envoi);
      prevenir(e.id, { maj: true });
    }
  }
  const taches = new Set();
  function envoyer(ctx, id, b) {
    const e = preparerEnvoi(ctx, id, b);
    const t = executerEnvoi(e).catch((err) => console.error('Envoi interrompu :', err.message)).finally(() => taches.delete(t));
    taches.add(t);
    return touche(id, ctx);
  }
  async function essaiEnvoi(ctx, b) {
    if (!estCourriel(b.a)) throw new ErreurHttp(400, 'Adresse invalide');
    const { serveur, de, deNom, repondreA } = serveurEnvoi();
    try { await smtp.envoyer(serveur, { de, deNom, repondreA, a: b.a, objet: 'Essai d\'envoi – LeSacAG', corps: 'Ce message confirme que le serveur d\'envoi est correctement réglé.' }); } catch (e) { throw new ErreurHttp(502, e.message); }
    return { ok: true };
  }

  // ------------------------------------------------------------------ dossier de séance (export et import)
  function exporter(ctx, id) {
    const a = charger(id), numeroPoint = new Map(a.points.map((p, i) => [p.id, i])), numeroAnnexe = new Map(a.annexes.map((x, i) => [x.id, i])), numeroMembre = new Map(a.participants.map((p, i) => [p.membre_id, i]));
    const effets = (l) => (l || []).map((e) => ({ ...e, ...(e.type === 'logo' ? { annexe_id: null, annexe: numeroAnnexe.get(e.annexe_id) ?? null } : {}), ...(e.type === 'bureau' ? { membre_id: null, membre: numeroMembre.get(e.membre_id) ?? null } : {}) }));
    const fichiers = [];
    const ajouter = (nom, contenu) => { if (!fichiers.some((f) => f.nom === nom)) fichiers.push({ nom, contenu }); return nom; };
    const as = a.entete.logo;
    const m = {
      format: 'lesacag-dossier', version: 1, exporte_le: maintenant(),
      assemblee: { type: a.type, titre: a.titre, date: a.date, heure: a.heure, lieu: a.lieu, distanciel: a.distanciel, regles: a.regles, convocation: { ...a.convocation, signature: undefined }, entete: { nom: a.entete.nom, titre: a.entete.titre, adresse: a.entete.adresse, ville: a.entete.ville, logo: as ? ajouter(`logo.${as.ext}`, stock.lire(as.empreinte, as.ext)) : null } },
      points: a.points.map((p) => ({ titre: p.titre, detail: p.detail, notes: p.notes, partie: p.partie || undefined, blocs: p.blocs.map((b) => (b.type === 'texte' ? { type: 'texte', contenu: b.contenu } : { type: 'resolution', contenu: { ...b.contenu, etat: 'a_voter', resultat: null, documents: b.contenu.documents?.map((x) => a.annexes.findIndex((y) => y.id === x)).filter((x) => x >= 0), effets: effets(b.contenu.effets), options: b.contenu.options.map((o) => ({ ...o, effets: effets(o.effets) })) } })) })),
      // Les adresses de courriel ne sortent pas de l'application.
      membres: a.participants.map((p) => { const x = lireMembre(p.membre_id); return { civilite: x.civilite, nom: x.nom, prenom: x.prenom, fonction: x.fonction, categorie: x.categorie, a_jour: !!x.a_jour, mis_en_forme: true }; }),
      annexes: a.annexes.map((x) => { const v = lireVersion(x.version_id); return { titre: x.titre, point: numeroPoint.get(x.point_id) ?? null, joindre: !!x.joindre, au_cr: !!x.au_cr, nom: v.nom, empreinte: v.empreinte,
        fichier: ajouter(`annexes/${String(x.numero).padStart(2, '0')}_${nomFichier(v.nom)}`, stock.lire(v.empreinte, v.ext)), rendu: v.rendu_ext ? ajouter(`affichage/${String(x.numero).padStart(2, '0')}.${v.rendu_ext}`, stock.lire(v.rendu_empreinte, v.rendu_ext)) : null }; }),
    };
    fichiers.unshift({ nom: 'dossier.json', contenu: JSON.stringify(m, null, 1) });
    journal.inscrire(ctx.auteur, id, 'dossier.exporte', { annexes: a.annexes.length });
    return { $tampon: ecrireZip(fichiers), $type: 'application/zip', $nom: `${nomPdf(a, 'Dossier')}.zip`, $telecharger: true };
  }
  function importer(ctx, tampon) {
    const z = lireZip(tampon);
    let m;
    try { m = JSON.parse(z.get('dossier.json')().toString('utf8')); } catch { throw new ErreurHttp(400, 'Ce fichier n\'est pas un dossier de séance LeSacAG'); }
    if (m.format !== 'lesacag-dossier' || m.version !== 1) throw new ErreurHttp(400, 'Version de dossier non prise en charge');
    const lire = (n) => { const f = z.get(n); if (!f) throw new ErreurHttp(400, `Fichier manquant dans le dossier : ${n}`); return f(); };
    return transaction(db, () => {
      const x = m.assemblee, e = x.entete || {}, assoc = association();
      let logo = null;
      if (e.logo) { const b = lire(e.logo), ext = typeImage(b); if (!ext) throw new ErreurHttp(400, 'Logo illisible'); logo = { empreinte: stock.deposer(b, ext), ext }; }
      const entete = { nom: texte(e.nom, 120), titre: texte(e.titre, 400), adresse: texte(e.adresse, 400), ville: texte(e.ville, 80), logo };
      const id = insererAssemblee({ i: infos(x), entete, regles: normaliserRegles({ ...x.regles, verifiees: false }), convocation: normaliserConvocation({ ...x.convocation, signature: undefined }) });
      const connues = repertoire(), membres = (m.membres || []).map((y) => {
        const c = champsMembre(y), t = maintenant(), deja = connues.get(clePersonne(c));
        return deja ? deja.id : Number(db.prepare('INSERT INTO ag_membres (civilite,nom,prenom,fonction,categorie,a_jour,actif,cree_le,modifie_le) VALUES (?,?,?,?,?,?,1,?,?)').run(c.civilite, c.nom, c.prenom, c.fonction, c.categorie, c.a_jour, t, t).lastInsertRowid);
      });
      synchroniser(id);
      const points = (m.points || []).slice(0, 200).map((p, i) => ajouterPoint(id, i + 1, { ...p, blocs: [] }));
      const annexes = (m.annexes || []).slice(0, 200).map((y, i) => {
        const b = lire(y.fichier), ext = controler(y.nom, b);
        if (y.empreinte && empreinte(b) !== y.empreinte) throw new ErreurHttp(400, `Annexe altérée : ${y.nom}`);
        const r = y.rendu ? lire(y.rendu) : null, rext = r ? (FORMATS.pdf.ok(r) ? 'pdf' : typeImage(r) === 'png' ? 'png' : null) : null;
        const aid = Number(db.prepare('INSERT INTO ag_annexes (assemblee_id,ordre,titre,point_id,joindre,au_cr) VALUES (?,?,?,?,?,?)').run(id, i + 1, texte(y.titre, 200) || y.nom, points[y.point] ?? null, y.joindre ? 1 : 0, y.au_cr ? 1 : 0).lastInsertRowid);
        db.prepare('INSERT INTO ag_annexe_versions (annexe_id,version,nom,ext,taille,empreinte,rendu_ext,rendu_empreinte,rendu_origine,depose_le,depose_par) VALUES (?,1,?,?,?,?,?,?,?,?,?)').run(aid, texte(y.nom, 200), ext, b.length, stock.deposer(b, ext), rext, rext ? stock.deposer(r, rext) : null, rext ? 'depose' : null, maintenant(), ctx.auteur);
        return aid;
      });
      const effets = (l) => (l || []).map((f) => (f.type === 'logo' ? { ...f, annexe_id: annexes[f.annexe] ?? null } : f.type === 'bureau' ? { ...f, membre_id: membres[f.membre] ?? null } : f));
      (m.points || []).slice(0, 200).forEach((p, i) => (p.blocs || []).forEach((b, k) => ajouterBloc(points[i], k + 1, b.type === 'texte' ? b : { type: 'resolution', contenu: { ...b.contenu, documents: Array.isArray(b.contenu.documents) ? b.contenu.documents.map((x) => annexes[x]).filter(Boolean) : undefined, effets: effets(b.contenu.effets), options: (b.contenu.options || []).map((o) => ({ ...o, effets: effets(o.effets) })) } })));
      if (!assoc.nom) ecrireReglage('association', { ...assoc, ...entete, logo: logo || assoc.logo });
      journal.inscrire(ctx.auteur, id, 'dossier.importe', { points: points.length, annexes: annexes.length, membres: membres.length });
      return vue(id);
    });
  }

  const liste = () => db.prepare('SELECT id, type, titre, date, heure, lieu, statut, modifie_le, (SELECT count(*) FROM ag_points p WHERE p.assemblee_id = a.id) points, (SELECT count(*) FROM ag_annexes x WHERE x.assemblee_id = a.id AND x.retiree = 0) annexes, (SELECT id FROM ag_documents d WHERE d.assemblee_id = a.id AND d.type = \'cr\' ORDER BY id DESC LIMIT 1) document_id FROM ag_assemblees a WHERE statut <> \'archivee\' ORDER BY coalesce(date, \'9999\') DESC, id DESC').all();

  // ------------------------------------------------------------------ routes : [méthode, chemin, fonction(ctx, corps, params, requête), options]
  // options.brut : corps remis tel quel (fichier) ; options.ecran : accès par clé d'écran, sans compte ; options.admin : administrateur seul.
  const n = (v) => { const x = Number(v); if (!Number.isInteger(x) || x < 1) throw new ErreurHttp(404, 'Introuvable'); return x; };
  const A = '/api/assemblees';
  const routes = [
    ['GET', '/api/association', () => ({ ...association(), conversion: !!libreOffice() })],
    ['PUT', '/api/association', (c, b) => enregistrerAssociation(c, b)],
    ['POST', '/api/association/logo', (c, b) => enregistrerLogo(c, b), { brut: 6 * MO }],
    ['GET', '/api/envoi', () => envoiPublic(), { admin: true }],
    ['PUT', '/api/envoi', (c, b) => enregistrerEnvoi(c, b), { admin: true }],
    ['POST', '/api/envoi/essai', (c, b) => essaiEnvoi(c, b), { admin: true }],
    ['GET', '/api/membres', () => db.prepare('SELECT * FROM ag_membres ORDER BY actif DESC, nom COLLATE NOCASE, prenom COLLATE NOCASE').all()],
    ['POST', '/api/membres', (c, b) => enregistrerMembre(c, null, b)],
    ['POST', '/api/membres/import', (c, b) => importerMembres(c, b.lignes)],
    ['PUT', '/api/membres/:id', (c, b, p) => enregistrerMembre(c, n(p.id), b)],
    ['DELETE', '/api/membres/:id', (c, b, p) => supprimerMembre(c, n(p.id))],
    ['GET', A, () => liste()],
    ['POST', A, (c, b) => creer(c, b)],
    ['POST', `${A}/analyser`, (c, b, p, q) => analyser(c, b, q), { brut: 20 * MO }],
    ['POST', `${A}/analyser-texte`, (c, b) => analyserTexte(c, b)],
    ['POST', `${A}/importer`, (c, b) => importer(c, b), { brut: 400 * MO }],
    ['GET', `${A}/:id`, (c, b, p) => vue(n(p.id))],
    ['PATCH', `${A}/:id`, (c, b, p) => modifier(c, n(p.id), b)],
    ['POST', `${A}/:id/archiver`, (c, b, p) => archiver(c, n(p.id), b)],
    ['GET', `${A}/:id/journal`, (c, b, p) => ({ lignes: journal.lire(n(p.id)), controle: journal.verifier() })],
    ['GET', `${A}/:id/export`, (c, b, p) => exporter(c, n(p.id))],
    ['POST', `${A}/:id/points`, (c, b, p) => creerPoint(c, n(p.id), b)],
    ['PUT', `${A}/:id/points/ordre`, (c, b, p) => ordonner(c, n(p.id), 'points', b.ids)],
    ['PATCH', `${A}/:id/points/:pid`, (c, b, p) => modifierPoint(c, n(p.id), n(p.pid), b)],
    ['DELETE', `${A}/:id/points/:pid`, (c, b, p) => supprimerPoint(c, n(p.id), n(p.pid))],
    ['POST', `${A}/:id/points/:pid/conduite`, (c, b, p) => conduirePoint(c, n(p.id), n(p.pid), b)],
    ['POST', `${A}/:id/points/:pid/blocs`, (c, b, p) => creerBloc(c, n(p.id), n(p.pid), b)],
    ['PUT', `${A}/:id/blocs/ordre`, (c, b, p) => ordonner(c, n(p.id), 'blocs', b.ids)],
    ['PATCH', `${A}/:id/blocs/:bid`, (c, b, p) => modifierBloc(c, n(p.id), n(p.bid), b)],
    ['DELETE', `${A}/:id/blocs/:bid`, (c, b, p) => supprimerBloc(c, n(p.id), n(p.bid))],
    ['POST', `${A}/:id/blocs/:bid/vote`, (c, b, p) => voter(c, n(p.id), n(p.bid), b)],
    ['POST', `${A}/:id/participants`, (c, b, p) => ajouterParticipant(c, n(p.id), b)],
    ['PATCH', `${A}/:id/participants/:mid`, (c, b, p) => modifierParticipant(c, n(p.id), n(p.mid), b)],
    ['POST', `${A}/:id/quorum`, (c, b, p) => actualiserConstat(c, n(p.id))],
    ['POST', `${A}/:id/seance`, (c, b, p) => seance(c, n(p.id), b)],
    ['PUT', `${A}/:id/projection`, (c, b, p) => projeter(c, n(p.id), b)],
    ['POST', `${A}/:id/annexes`, (c, b, p, q) => deposerAnnexe(c, n(p.id), b, q), { brut: 200 * MO }],
    ['PUT', `${A}/:id/annexes/ordre`, (c, b, p) => ordonner(c, n(p.id), 'annexes', b.ids)],
    ['POST', `${A}/:id/annexes/:aid/version`, (c, b, p, q) => deposerAnnexe(c, n(p.id), b, q, n(p.aid)), { brut: 200 * MO }],
    ['GET', `${A}/:id/annexes/:aid/texte`, (c, b, p) => lireTexte(n(p.id), n(p.aid))],
    ['POST', `${A}/:id/annexes/:aid/texte`, (c, b, p) => modifierTexte(c, n(p.id), n(p.aid), b)],
    ['POST', `${A}/:id/annexes/:aid/affichage`, (c, b, p) => deposerRendu(c, n(p.id), n(p.aid), b), { brut: 200 * MO }],
    ['PATCH', `${A}/:id/annexes/:aid`, (c, b, p) => modifierAnnexe(c, n(p.id), n(p.aid), b)],
    ['DELETE', `${A}/:id/annexes/:aid`, (c, b, p) => retirerAnnexe(c, n(p.id), n(p.aid))],
    ['GET', '/api/fichiers/:vid', (c, b, p, q) => ({ ...fichierAnnexe(n(p.vid), q.affichage === '1'), $telecharger: q.dl === '1' })],
    ['GET', '/api/logo/:f', (c, b, p) => servirLogo(p.f), { ecran: true }],
    ['GET', `${A}/:id/cr`, (c, b, p) => lireCr(n(p.id))],
    ['GET', `${A}/:id/cr.pdf`, (c, b, p, q) => { const a = charger(n(p.id)); return servirPdf(pdfCr(a, a.statut !== 'final' && q.original !== '1'), nomPdf(a, q.original === '1' ? 'CR-a-signer' : 'Projet-CR'), q.dl === '1'); }],
    ['GET', `${A}/:id/convocation.pdf`, (c, b, p, q) => { const a = charger(n(p.id)); return servirPdf(pdfConvocation(a), nomPdf(a, 'Convocation'), q.dl === '1'); }],
    ['POST', `${A}/:id/signatures`, (c, b, p) => signer(c, n(p.id), b)],
    ['DELETE', `${A}/:id/signatures/:role`, (c, b, p) => effacerSignature(c, n(p.id), p.role)],
    ['POST', `${A}/:id/finaliser`, (c, b, p) => finaliser(c, n(p.id), b)],
    ['POST', `${A}/:id/finaliser-papier`, (c, b, p, q) => finaliser(c, n(p.id), { malgre_mentions: q.malgre_mentions === '1' }, b), { brut: 60 * MO }],
    ['POST', `${A}/:id/rouvrir`, (c, b, p) => rouvrir(c, n(p.id), b)],
    ['GET', '/api/documents/:did', (c, b, p, q) => { const d = lireDocument(n(p.did)); return { $tampon: d.tampon, $type: 'application/pdf', $nom: d.nom, $telecharger: q.dl === '1' }; }],
    ['GET', `${A}/:id/destinataires`, (c, b, p) => destinataires(n(p.id))],
    ['POST', `${A}/:id/envois`, (c, b, p) => envoyer(c, n(p.id), b)],
    ['GET', '/api/ecran/:cle', (c, b, p) => vueEcran(p.cle), { ecran: true }],
    ['GET', '/api/ecran/:cle/fichier/:vid', (c, b, p) => {
      // L'écran n'a accès qu'au fichier en cours de projection.
      const e = vueEcran(p.cle);
      if (!e.annexe || e.annexe.version_id !== n(p.vid)) throw new ErreurHttp(403, 'Ce document n\'est pas projeté');
      return fichierAnnexe(n(p.vid), e.annexe.genre !== 'image', e.id);
    }, { ecran: true }],
  ];
  function servirLogo(f) {
    const [h, ext] = String(f).split('.'), connu = lireReglage('association', {}).logo?.empreinte === h
      || db.prepare('SELECT 1 FROM ag_annexe_versions WHERE empreinte = ? OR rendu_empreinte = ?').get(h, h) || db.prepare('SELECT 1 FROM ag_assemblees WHERE entete LIKE ?').get(`%${/^[0-9a-f]{64}$/.test(h) ? h : 'x'}%`);
    if (!connu || !['png', 'jpg'].includes(ext)) throw new ErreurHttp(404, 'Logo introuvable');
    return { $tampon: stock.lire(h, ext), $type: FORMATS[ext].mime, $nom: `logo.${ext}` };
  }

  reprendreFiches();
  return { routes, abonner, parCle, existe: (id) => !!ligne(id), journal, attendreEnvois: () => Promise.all([...taches]), heureFr };
}

module.exports = { creerAssemblees };
