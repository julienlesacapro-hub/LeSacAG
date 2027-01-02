# Intégrer le module « Assemblées »

Le métier est dans `server/assemblees` et `server/lib`. L'hôte (`server/app.js`, `server/comptes.js`, `server/transferts.js`, `server/lib/certificat.js`, `server/index.js`) est volontairement mince : il fournit HTTP et HTTPS, les comptes, les transferts entre appareils et les fichiers statiques, et peut être remplacé par ceux d'une autre application. Une application d'accueil déjà servie en HTTPS avec un certificat public n'a pas besoin du certificat local ni de la page de préparation.

## Côté serveur

```js
const { creerAssemblees } = require('./assemblees');
const ag = creerAssemblees({ db, dossier }); // db : DatabaseSync (node:sqlite) ; dossier : chemin des fichiers
```

| Membre | Rôle |
|---|---|
| `ag.routes` | Liste `[méthode, chemin, f, options]`. `f(ctx, corps, params, requête)` renvoie la réponse ou une promesse. |
| `ag.abonner(id, f)` | Prévient `f(message)` à chaque changement ; renvoie la fonction de désabonnement. |
| `ag.parCle(cle)` | Assemblée correspondant à une clé d'écran de projection. |
| `ag.existe(id)` | Vérifie qu'une assemblée existe (lève une erreur sinon). |
| `ag.journal.inscrire(auteur, id, action, détails)` | Ajoute une ligne au journal chaîné. |
| `ag.attendreEnvois()` | Attend la fin des courriels en cours, avant l'arrêt. |

**Ce que l'hôte doit garantir**

- `ctx.auteur` : identifiant de la personne connectée. `ctx.client` : identifiant de l'onglet (en-tête `X-Client`).
- Options de route : `admin` (réservé à l'administrateur), `ecran` (accès par clé de projection, **sans session**), `brut` (corps binaire, la valeur est la taille maximale).
- Contrôle du rôle **avant** l'appel : le module ne connaît pas les droits. Toute route sans `ecran` doit être réservée aux fonctions du conseil exécutif.
- Protection contre les requêtes forgées sur toute méthode autre que GET et HEAD.
- Erreurs : `ErreurHttp` porte `statut`, `message` et `details`.
- Réponses de fichier : `{ $tampon | $chemin, $type, $nom, $telecharger, $isole }`. Avec `$isole`, appliquer la politique `sandbox` de `server/app.js` : une page web déposée en annexe ne doit pas atteindre la session.
- Lecture partielle (`Range`) pour les vidéos sur iPad et iPhone.
- Flux SSE : `/api/assemblees/:id/flux` et `/api/ecran/:cle/flux`.

**Base** : le module crée ses tables, toutes préfixées `ag_`, et ne lit ni n'écrit aucune autre table. Il active `PRAGMA foreign_keys`.

**Fichiers** : annexes et documents sont rangés par empreinte dans `dossier`. La clé qui chiffre le mot de passe SMTP y est aussi : elle doit entrer dans la sauvegarde, à protéger comme telle.

## Côté navigateur

Modules ES sans outil de construction : `public/js/vues/*` (écrans), `espace.js` (enregistrement automatique et synchronisation), `cles.js` (correspondance champ → requête), `rendu.js` (compte rendu), `ecran.html` et `ecran.js` (projection). Chaque écran exporte `charger`, `rendre`, `actions` et, selon les cas, `apres`, `deposer`, `touche`.

## Plan d'intégration proposé

1. **Droits** : associer les fonctions du conseil exécutif de l'application d'accueil à l'accès au module.
2. **Membres** : remplacer la saisie par la liste des adhérents d'accueil, avec le statut de cotisation à la date de l'assemblée. `ag_participants` recopie le nom, la fonction et le droit de vote tant que l'assemblée est en préparation, puis ne change plus : une modification ultérieure de la fiche ne doit pas toucher un compte rendu passé.
3. **Identité de l'association** : une seule source pour le nom, le siège et le logo ; mise à jour lors de la version définitive.
4. **Courriels** : réutiliser l'envoi de l'application d'accueil et retirer le réglage SMTP du module.
5. **Sauvegarde** : inclure les tables `ag_*` et le dossier de fichiers ; tester une restauration.
6. **Données personnelles** : inscrire le traitement au registre et fixer les durées de conservation.

Les tests du module (`test/`) doivent passer sans changement après l'intégration, hors ceux de l'hôte.
