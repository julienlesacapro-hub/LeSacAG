// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Tables du module « Assemblées ». Toutes sont préfixées ag_ pour cohabiter avec celles d'un logiciel hôte.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS ag_reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ag_membres (
  id INTEGER PRIMARY KEY, civilite TEXT, nom TEXT NOT NULL, prenom TEXT, courriel TEXT, fonction TEXT,
  categorie TEXT NOT NULL DEFAULT 'actif' CHECK (categorie IN ('actif','bienfaiteur','honneur','invite')),
  a_jour INTEGER NOT NULL DEFAULT 0, actif INTEGER NOT NULL DEFAULT 1, cree_le TEXT NOT NULL, modifie_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ag_assemblees (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL, titre TEXT NOT NULL, date TEXT, heure TEXT, lieu TEXT, distanciel TEXT,
  statut TEXT NOT NULL DEFAULT 'preparation' CHECK (statut IN ('preparation','en_seance','suspendue','levee','final','archivee')),
  entete TEXT NOT NULL, regles TEXT NOT NULL, convocation TEXT NOT NULL, seance TEXT NOT NULL DEFAULT '{}', projection TEXT NOT NULL DEFAULT '{}',
  cle_ecran TEXT NOT NULL UNIQUE, point_courant INTEGER, rev INTEGER NOT NULL DEFAULT 1, cree_le TEXT NOT NULL, modifie_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ag_points (
  id INTEGER PRIMARY KEY, assemblee_id INTEGER NOT NULL REFERENCES ag_assemblees(id) ON DELETE CASCADE, ordre INTEGER NOT NULL,
  titre TEXT NOT NULL, detail TEXT, notes TEXT, statut TEXT NOT NULL DEFAULT 'a_venir' CHECK (statut IN ('a_venir','en_cours','traite','reporte')),
  debut TEXT, fin TEXT, partie TEXT CHECK (partie IN ('extraordinaire','ordinaire'))
);
CREATE TABLE IF NOT EXISTS ag_blocs (
  id INTEGER PRIMARY KEY, point_id INTEGER NOT NULL REFERENCES ag_points(id) ON DELETE CASCADE, ordre INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('texte','resolution')), contenu TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, modifie_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ag_participants (
  assemblee_id INTEGER NOT NULL REFERENCES ag_assemblees(id) ON DELETE CASCADE, membre_id INTEGER NOT NULL REFERENCES ag_membres(id),
  nom TEXT NOT NULL, fonction TEXT, categorie TEXT NOT NULL, votant INTEGER NOT NULL DEFAULT 0,
  presence TEXT NOT NULL DEFAULT 'attendu' CHECK (presence IN ('attendu','present','represente','excuse','absent')),
  mandataire_id INTEGER, arrivee TEXT, depart TEXT, PRIMARY KEY (assemblee_id, membre_id)
);
CREATE TABLE IF NOT EXISTS ag_annexes (
  id INTEGER PRIMARY KEY, assemblee_id INTEGER NOT NULL REFERENCES ag_assemblees(id) ON DELETE CASCADE, ordre INTEGER NOT NULL,
  titre TEXT NOT NULL, point_id INTEGER REFERENCES ag_points(id) ON DELETE SET NULL, joindre INTEGER NOT NULL DEFAULT 1,
  au_cr INTEGER NOT NULL DEFAULT 1, retiree INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ag_annexe_versions (
  id INTEGER PRIMARY KEY, annexe_id INTEGER NOT NULL REFERENCES ag_annexes(id) ON DELETE CASCADE, version INTEGER NOT NULL,
  nom TEXT NOT NULL, ext TEXT NOT NULL, taille INTEGER NOT NULL, empreinte TEXT NOT NULL, rendu_ext TEXT, rendu_empreinte TEXT, rendu_origine TEXT,
  depose_le TEXT NOT NULL, depose_par TEXT, UNIQUE (annexe_id, version)
);
CREATE TABLE IF NOT EXISTS ag_signatures (
  assemblee_id INTEGER NOT NULL REFERENCES ag_assemblees(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK (role IN ('president','secretaire')),
  nom TEXT NOT NULL, image TEXT NOT NULL, contenu_empreinte TEXT NOT NULL, signe_le TEXT NOT NULL, compte TEXT, PRIMARY KEY (assemblee_id, role)
);
CREATE TABLE IF NOT EXISTS ag_documents (
  id INTEGER PRIMARY KEY, assemblee_id INTEGER NOT NULL REFERENCES ag_assemblees(id) ON DELETE CASCADE, type TEXT NOT NULL CHECK (type IN ('cr','convocation')),
  version INTEGER NOT NULL, origine TEXT NOT NULL, nom TEXT NOT NULL, empreinte TEXT NOT NULL, taille INTEGER NOT NULL, cree_le TEXT NOT NULL, par TEXT
);
CREATE TABLE IF NOT EXISTS ag_envois (
  id INTEGER PRIMARY KEY, assemblee_id INTEGER NOT NULL REFERENCES ag_assemblees(id) ON DELETE CASCADE, document_id INTEGER NOT NULL REFERENCES ag_documents(id) ON DELETE CASCADE,
  membre_id INTEGER NOT NULL, nom TEXT NOT NULL, courriel TEXT NOT NULL, statut TEXT NOT NULL CHECK (statut IN ('attente','envoye','echec')), erreur TEXT, ts TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ag_points_i ON ag_points(assemblee_id, ordre);
CREATE INDEX IF NOT EXISTS ag_blocs_i ON ag_blocs(point_id, ordre);
CREATE INDEX IF NOT EXISTS ag_envois_i ON ag_envois(assemblee_id, document_id);`;

// Bases créées par une version antérieure : colonnes ajoutées depuis, sans toucher aux données.
function migrer(db) {
  if (!db.prepare('PRAGMA table_info(ag_points)').all().some((c) => c.name === 'partie')) db.exec("ALTER TABLE ag_points ADD COLUMN partie TEXT CHECK (partie IN ('extraordinaire','ordinaire'))");
}

// Transaction : tout ou rien. Les appels imbriqués rejoignent la transaction en cours.
function transaction(db, f) {
  if (db.isTransaction) return f();
  db.exec('BEGIN IMMEDIATE');
  try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { SCHEMA, migrer, transaction };
