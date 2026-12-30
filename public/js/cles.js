// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
// Clés des champs enregistrés automatiquement :
//   « ag:date », « regles:quorum », « convocation:cloture », « entete:nom »  → propriété de l'assemblée ;
//   « point:12:titre », « annexe:4:joindre », « bloc:31:texte »               → propriété d'un élément.
const PARTIES = ['regles', 'convocation', 'entete'];
const ELEMENTS = { point: 'points', annexe: 'annexes', bloc: 'blocs' };

export function requeteDe(cle, valeur, rev) {
  const m = cle.split(':'), quoi = m[0];
  if (m.length === 2 && m[1] && quoi === 'ag') return ['PATCH', '', { [m[1]]: valeur }];
  if (m.length === 2 && m[1] && PARTIES.includes(quoi)) return ['PATCH', '', { [quoi]: { [m[1]]: valeur } }];
  if (m.length === 3 && m[2] && ELEMENTS[quoi]) return ['PATCH', `/${ELEMENTS[quoi]}/${m[1]}`, quoi === 'bloc' ? { rev, contenu: { [m[2]]: valeur } } : { [m[2]]: valeur }];
  throw new Error(`Champ inconnu : ${cle}`);
}
