// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Chiffrement du mot de passe du serveur d'envoi (AES-256-GCM). La clé est un fichier distinct de la base de données.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function creerCoffre(dossier) {
  const fichier = path.join(dossier, 'cle.bin');
  const cle = () => {
    if (!fs.existsSync(fichier)) fs.writeFileSync(fichier, crypto.randomBytes(32), { mode: 0o600 });
    return fs.readFileSync(fichier);
  };
  return {
    fermer(clair) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', cle(), iv);
      const corps = Buffer.concat([c.update(String(clair), 'utf8'), c.final()]);
      return `g1.${Buffer.concat([iv, c.getAuthTag(), corps]).toString('base64url')}`;
    },
    ouvrir(scelle) {
      if (!String(scelle || '').startsWith('g1.')) return null;
      try {
        const b = Buffer.from(scelle.slice(3), 'base64url');
        const d = crypto.createDecipheriv('aes-256-gcm', cle(), b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
      } catch { return null; }
    },
  };
}

module.exports = { creerCoffre };
