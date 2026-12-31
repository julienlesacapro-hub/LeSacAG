// LeSacAG — Copyright © 2026 LESACA Julien. Tous droits réservés. Voir le fichier LICENSE.
'use strict';
// Paragraphes pré-rédigés, choisis d'après l'intitulé de chaque point de l'ordre du jour. Ce sont des points de départ :
// tout est modifiable à l'écran. Les mentions [entre crochets] restent à compléter et sont surlignées jusqu'au PDF final.
// Les {variables} se remplissent seules (heure d'ouverture, voix présentes…).
const { sansAccent } = require('./convocation');

const T = (texte) => ({ type: 'texte', contenu: { texte } });
const R = (intitule, texte, o = {}) => ({ type: 'resolution', contenu: { intitule, texte, mode: 'vote', majorite: 'simple', scrutin: 'main_levee', options: [], sieges: 1, effets: [], etat: 'a_voter', resultat: null, ...o } });

const majStatuts = (type) => (type === 'ago' ? 'simple' : 'deux_tiers');

// Sous-thèmes énumérés entre parenthèses dans un point : « Finances (droits, changement de banque, …) ».
const SOUS = [
  [/changement de banque|^banque/, 'Changement de banque', () => [T('**Changement de banque.** Le motif du changement et l\'établissement envisagé sont présentés : [nom de l\'établissement, motif, conditions tarifaires].'),
    R('Changement d\'établissement bancaire', 'L\'assemblée générale autorise l\'ouverture d\'un compte au nom de l\'association auprès de [établissement bancaire] et la clôture du compte détenu auprès de [ancien établissement], après transfert du solde. Elle donne tous pouvoirs au Président et au Trésorier pour accomplir les formalités.')]],
  [/rescrit/, 'Rescrit fiscal', () => [T('**Rescrit fiscal.** L\'intérêt d\'interroger l\'administration fiscale sur la capacité de l\'association à délivrer des reçus fiscaux est exposé : [état du dossier].'),
    R('Demande de rescrit fiscal', 'L\'assemblée générale mandate le Président pour déposer une demande de rescrit relative au régime du mécénat auprès de l\'administration fiscale.')]],
  [/logiciel de compta/, 'Logiciel de comptabilité', () => [T('**Logiciel de comptabilité.** L\'outil proposé est présenté : [nom, fonctions, coût, hébergement des données].'),
    R('Choix du logiciel de comptabilité', 'L\'assemblée générale approuve l\'utilisation de [nom du logiciel] pour la tenue de la comptabilité de l\'association à compter du [date].')]],
  [/cloture de l'exercice|comptes de l'exercice/, 'Clôture de l\'exercice', (s) => [T(`**${s.charAt(0).toUpperCase()}${s.slice(1)}.** Le Trésorier présente la situation : recettes [montant] €, dépenses [montant] €, résultat [montant] €, trésorerie au [date] : [montant] €.`)]],
  [/budget/, 'Budget prévisionnel', () => [T('**Budget prévisionnel.** Le Trésorier présente le projet de budget : recettes [montant] €, dépenses [montant] €.'),
    R('Budget prévisionnel', 'L\'assemblée générale adopte le budget prévisionnel de l\'exercice [année], équilibré à [montant] €.')]],
  [/annexe comptable/, 'Annexe comptable', () => [T('**Annexe comptable.** Le contenu de l\'annexe aux comptes annuels est présenté : [observations].')]],
  [/helloasso/, 'HelloAsso', () => [T('**HelloAsso.** L\'usage de la plateforme pour les adhésions, dons ou inscriptions est présenté : [périmètre retenu, personnes habilitées].'),
    R('Utilisation de HelloAsso', 'L\'assemblée générale approuve l\'utilisation de la plateforme HelloAsso pour [adhésions, dons, billetterie] et habilite [noms] à administrer le compte.')]],
  [/^droits/, 'Droits d\'accès', () => [T('**Droits.** Les accès et délégations nécessaires sont listés : [outils, comptes, personnes habilitées].')]],
  [/linkedin/, 'LinkedIn', () => [T('**LinkedIn.** [Ouverture ou reprise de la page, administrateurs désignés].')]],
  [/webmestre/, 'Webmestre', () => [T('**Webmestre.** [Nom] est proposé(e) pour administrer le site.')]],
];

const THEMES = [
  [/election du president de seance|president de seance/, () => ({ blocs: [
    T('La séance est ouverte à {heure_ouverture}. Il est procédé à l\'élection du président de séance. [Prénom NOM] se porte candidat.'),
    R('Élection du président de séance', 'L\'assemblée générale élit [Prénom NOM] président de séance.', { effets: [{ type: 'bureau', role: 'president', membre_id: null }] })] })],
  [/secretaire de seance/, () => ({ blocs: [
    T('Il est procédé à l\'élection du secrétaire de séance, chargé de rédiger le présent compte rendu. [Prénom NOM] se porte candidat.'),
    R('Élection du secrétaire de séance', 'L\'assemblée générale élit [Prénom NOM] secrétaire de séance.', { effets: [{ type: 'bureau', role: 'secretaire', membre_id: null }] })] })],
  [/mot du president|rapport moral/, () => ({ blocs: [
    T('Le Président remercie les membres de leur présence. Il constate, au vu de la feuille de présence, que {voix} membres sur {inscrits} disposant du droit de vote sont présents ou représentés ; {constat_quorum}.'),
    T('Il rappelle l\'activité de l\'association et les objectifs de la présente assemblée : [synthèse de l\'intervention].')] })],
  [/logo|identite visuelle/, () => ({ blocs: [
    T('Le projet de logo est projeté en séance et commenté. [Remarques des membres].'),
    R('Adoption du logo', 'L\'assemblée générale adopte le logo présenté en annexe. Il remplace toute identité visuelle antérieure sur les documents, le site internet et les supports de l\'association.', { effets: [{ type: 'logo', annexe_id: null }] })] })],
  [/^election .*(conseil d'administration|administrateurs)/, (ctx, titre) => ({ blocs: [
    T('Les candidatures reçues sont présentées : [noms].'),
    R(titre.replace(/,.*$/, ''), 'L\'assemblée générale élit les administrateurs suivants, pour la durée prévue par les statuts.', { mode: 'choix', sieges: 3, options: [{ id: 'a', libelle: '[Prénom NOM]', effets: [] }] })],
    notes: 'Réglez le nombre de sièges d\'après les statuts. Tout changement dans l\'administration de l\'association se déclare dans les trois mois (loi du 1er juillet 1901, art. 5).' })],
  [/reglement interieur/, () => ({ blocs: [
    T('Le projet de règlement intérieur, joint à la convocation ou projeté en séance, est présenté dans ses grandes lignes : [points saillants].'),
    R('Règlement intérieur', 'L\'assemblée générale approuve le règlement intérieur dans la version annexée au présent compte rendu.')],
    notes: 'Vérifiez dans les statuts quel organe adopte le règlement intérieur : assemblée générale ou conseil d\'administration.' })],
  [/statuts/, (ctx) => ({ blocs: [
    T('Le projet de nouveaux statuts est présenté article par article. Les principales modifications portent sur : [dénomination, objet, siège social, gouvernance].'),
    T('Discussion : [questions, amendements proposés et suite donnée].'),
    R('Adoption des nouveaux statuts', 'L\'assemblée générale adopte, dans leur ensemble, les statuts annexés au présent compte rendu. Ils remplacent les statuts antérieurs. Le siège social est fixé au [adresse].', { majorite: majStatuts(ctx.type), effets: [{ type: 'siege', adresse: '', ville: '' }] }),
    R('Pouvoirs pour les formalités', 'L\'assemblée générale donne tous pouvoirs au Président, ou à toute personne qu\'il mandate, pour accomplir les déclarations et publications requises.')],
    notes: 'La majorité et le quorum applicables au vote sont ceux des statuts en vigueur au jour de l\'assemblée, et non ceux du projet soumis au vote.' })],
  [/cotisation/, () => ({ blocs: [
    T('Les montants proposés pour l\'année sont : membres actifs [montant] € ; membres bienfaiteurs [montant minimal] € ; [autres catégories].'),
    R('Montant des cotisations', 'L\'assemblée générale fixe la cotisation annuelle à [montant] € pour les membres actifs et à [montant] € au minimum pour les membres bienfaiteurs.')],
    notes: 'Vérifiez dans les statuts quelle assemblée fixe les cotisations.' })],
  [/conseil executif|conseil d'administration|bureau|dirigeants/, (ctx, titre) => ({ blocs: [
    T('Les candidatures reçues sont présentées : [noms et fonctions].'),
    R(titre, 'L\'assemblée générale procède à l\'élection des personnes suivantes.', { mode: 'choix', sieges: 1, options: [{ id: 'a', libelle: '[Prénom NOM — fonction]', effets: [] }] })],
    notes: 'Vérifiez dans les statuts quel organe élit les dirigeants. Tout changement dans l\'administration de l\'association se déclare dans les trois mois (loi du 1er juillet 1901, art. 5).' })],
  [/comite d'ethique|comite de la recherche/, () => ({ blocs: [
    T('Le rôle, l\'indépendance et la composition envisagée du comité d\'éthique sont présentés : [synthèse].'),
    R('Comité d\'éthique', 'L\'assemblée générale approuve la création du comité d\'éthique et prend acte de sa composition : [noms, qualités].')] })],
  [/conseil scientifique/, () => ({ blocs: [
    T('Les missions et la composition envisagée du conseil scientifique sont présentées : [synthèse].'),
    R('Conseil scientifique', 'L\'assemblée générale approuve la constitution du conseil scientifique et prend acte de sa composition : [noms, qualités].')] })],
  [/caution scientifique|label/, () => ({ blocs: [
    T('Le projet est présenté : [objet, porteur, calendrier, méthodologie, conflits d\'intérêts éventuels].'),
    R('Caution scientifique', 'L\'assemblée générale se prononce [favorablement] sur l\'octroi de la caution scientifique de l\'association au projet [nom], sous réserve de [conditions].')] })],
  [/registre/, () => ({ blocs: [
    T('L\'outil est présenté : [finalités, données recueillies, hébergement, responsable, sécurité].'),
    R('Registre informatique', 'L\'assemblée générale approuve la poursuite du projet de registre et mandate [organe ou personne] pour [suite à donner].')] })],
  [/formation/, () => ({ blocs: [
    T('Le projet de formation est présenté : [public, contenu, organisme, calendrier, financement].'),
    R('Formation', 'L\'assemblée générale approuve le principe de la formation et mandate [nom] pour [suite à donner].')] })],
  [/rapport d'activite|rapport financier|comptes/, (ctx, titre) => ({ blocs: [
    T('Le rapport est présenté à l\'assemblée : [synthèse].'), R(titre, `L'assemblée générale approuve ce rapport.`)] })],
  [/questions diverses/, () => ({ blocs: [T('Sont évoqués, sans donner lieu à un vote : [points abordés].')] })],
];

function decouper(titre) {
  const sous = [];
  const court = titre.replace(/\(([^()]*)\)/g, (_, d) => { sous.push(...d.split(/[,;]/).map((x) => x.trim()).filter((x) => x && !/^(etc\.?|autres?( \?)?|\.\.\.)$/i.test(x))); return ''; }).replace(/\s+/g, ' ').trim();
  return { court: court || titre, sous };
}

function modelePoint(titre, ctx = {}) {
  const { court, sous } = decouper(titre), cle = sansAccent(court);
  const theme = THEMES.find(([re]) => re.test(cle));
  const m = theme ? theme[1](ctx, court) : { blocs: [] };
  const blocs = [...m.blocs];
  if (!theme && !sous.length) blocs.push(T('[Exposé du point et synthèse des échanges].'), R(court, 'L\'assemblée générale [décision].'));
  // Un thème connu dont les sous-thèmes sont énumérés : on ajoute seulement ceux qu'il ne couvre pas.
  for (const s of sous) {
    const x = SOUS.find(([re]) => re.test(sansAccent(s)));
    if (x) blocs.push(...x[2](s));
    else if (!theme) blocs.push(T(`**${s.charAt(0).toUpperCase()}${s.slice(1)}.** [Synthèse des échanges et suite donnée].`));
  }
  return { titre: court, detail: sous.join(', ') || null, notes: m.notes || null, blocs };
}

module.exports = { modelePoint, T, R };
