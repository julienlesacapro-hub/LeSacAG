// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Écriture des personnes : Prénom, NOM, courriel. Mêmes règles que server/lib/casse.js (un test compare les deux).
const net = (s) => String(s ?? '').normalize('NFC').trim().replace(/\s+/g, ' '), bas = (s) => net(s).toLocaleLowerCase('fr');
export const CASSES = {
  prenom: (s) => bas(s).replace(/(^|[\s'’.-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('fr')),
  nom: (s) => net(s).toLocaleUpperCase('fr'),
  courriel: bas,
};
// Première saisie : mise en forme. Retouche (seule la casse change, ou le champ portait déjà une retouche) : gardée telle quelle.
export function ecrire(genre, avant, v) {
  const f = CASSES[genre]; v = net(v); avant = net(avant);
  return avant && v && (avant !== f(avant) || bas(avant) === bas(v)) ? v : f(v);
}
// « vu » retient la dernière valeur traitée : un champ non touché n'est jamais réécrit.
export function mettreEnForme(x) {
  const avant = x.dataset.vu ?? x.defaultValue;
  if (x.value !== avant) x.value = x.dataset.vu = ecrire(x.dataset.casse, avant, x.value);
}
