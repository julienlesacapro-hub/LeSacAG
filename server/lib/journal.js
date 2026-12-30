// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Journal chaîné : chaque ligne porte l'empreinte de la précédente. Modifier ou retirer une ligne après coup,
// même directement dans la base, rompt la chaîne ; verifier() le signale.
const { maintenant, empreinte, stable } = require('./commun');

const ORIGINE = '0'.repeat(64);
const SCHEMA = `
CREATE TABLE IF NOT EXISTS ag_journal (
  id INTEGER PRIMARY KEY, ts TEXT NOT NULL, auteur TEXT, assemblee_id INTEGER, action TEXT NOT NULL,
  details TEXT, precedent TEXT NOT NULL, empreinte TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS ag_journal_fige_u BEFORE UPDATE ON ag_journal BEGIN SELECT RAISE(ABORT, 'Journal : modification interdite'); END;
CREATE TRIGGER IF NOT EXISTS ag_journal_fige_d BEFORE DELETE ON ag_journal BEGIN SELECT RAISE(ABORT, 'Journal : suppression interdite'); END;`;

const calcul = (l) => empreinte(stable({ ts: l.ts, auteur: l.auteur ?? null, assemblee_id: l.assemblee_id ?? null, action: l.action, details: l.details ?? null, precedent: l.precedent }));

function creerJournal(db) {
  db.exec(SCHEMA);
  return {
    inscrire(auteur, assembleeId, action, details = null) {
      const dernier = db.prepare('SELECT empreinte FROM ag_journal ORDER BY id DESC LIMIT 1').get();
      const l = { ts: maintenant(), auteur: auteur || null, assemblee_id: assembleeId || null, action,
        details: details === null ? null : JSON.stringify(details), precedent: dernier ? dernier.empreinte : ORIGINE };
      db.prepare('INSERT INTO ag_journal (ts,auteur,assemblee_id,action,details,precedent,empreinte) VALUES (?,?,?,?,?,?,?)')
        .run(l.ts, l.auteur, l.assemblee_id, l.action, l.details, l.precedent, calcul(l));
      return l.ts;
    },
    lire: (assembleeId, limite = 500) => db.prepare('SELECT id, ts, auteur, action, details FROM ag_journal WHERE assemblee_id = ? ORDER BY id DESC LIMIT ?')
      .all(assembleeId, limite).map((l) => ({ ...l, details: l.details ? JSON.parse(l.details) : null })),
    verifier() {
      let precedent = ORIGINE, lignes = 0;
      for (const l of db.prepare('SELECT * FROM ag_journal ORDER BY id').iterate()) {
        lignes++;
        if (l.precedent !== precedent || calcul(l) !== l.empreinte) return { ok: false, lignes, rupture: l.id };
        precedent = l.empreinte;
      }
      return { ok: true, lignes, derniere: precedent };
    },
  };
}

module.exports = { creerJournal };
