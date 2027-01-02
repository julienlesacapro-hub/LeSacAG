// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Écriture des personnes : Prénom, NOM, courriel. Sert aux imports et aux fiches antérieures ;
// les formulaires font la même chose à l'écran (public/js/casse.js) pour qu'une retouche reste possible.
const net = (s) => String(s ?? '').normalize('NFC').trim().replace(/\s+/g, ' '), bas = (s) => net(s).toLocaleLowerCase('fr');
const CASSES = {
  prenom: (s) => bas(s).replace(/(^|[\s'’.-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('fr')),
  nom: (s) => net(s).toLocaleUpperCase('fr'),
  courriel: bas,
};
// Valeurs d'un formulaire (« mis_en_forme ») : déjà traitées à l'écran, retouches comprises.
const ecrire = (b, genre, v) => (b.mis_en_forme ? v : CASSES[genre](v));
module.exports = { CASSES, ecrire, bas };
