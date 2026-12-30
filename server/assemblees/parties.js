// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Assemblée mixte : chaque point relève de la partie extraordinaire ou ordinaire, dont le quorum et la majorité diffèrent.
// Un point sans partie appartient à l'ouverture de la séance (bureau, mot du président).
const PARTIES = { extraordinaire: 'Partie extraordinaire', ordinaire: 'Partie ordinaire' };
const OUVERTURE = 'Ouverture de la séance';
const sansAccent = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, '\'').trim();

// Intertitre d'ordre du jour : « Partie extraordinaire », « À titre ordinaire », « Résolutions relevant de l'assemblée générale ordinaire »…
const RE = /^(?:[-–—#*]\s*)?(?:[ivx\d]{1,3}\s*[.)–-]\s*)?(?:partie|a titre|(?:de la competence|relevant) de l'assemblee(?: generale)?|resolutions? relevant de l'assemblee(?: generale)?|assemblee(?: generale)?)\s+(extraordinaire|ordinaire)\s*:?$/;
const lirePartie = (ligne) => RE.exec(sansAccent(ligne))?.[1] || null;

// Points regroupés dans l'ordre du jour. Hors assemblée mixte, un seul groupe sans titre.
function groupes(ag) {
  const mixte = ag.type === 'mixte' && ag.points.some((p) => p.partie), out = [];
  ag.points.forEach((p, i) => {
    const partie = mixte ? p.partie || null : null, d = out.at(-1);
    if (d && d.partie === partie) d.points.push(p);
    else out.push({ partie, titre: mixte ? PARTIES[partie] || (i ? 'Autres points' : OUVERTURE) : null, debut: i + 1, points: [p] });
  });
  return out;
}
module.exports = { PARTIES, lirePartie, groupes };
