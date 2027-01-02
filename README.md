<img src="public/icone-192.png" alt="Logo de LeSacAG : un sac d'où sort une assemblée" width="96">

# LeSacAG

Application de préparation, de conduite et de compte rendu des assemblées générales d'association, pour ordinateur, tablette et téléphone.

- **Avant** : lecture de la convocation (Word ou PDF), compte rendu préécrit point par point, annexes, règles de vote, convocation en PDF avec bon de pouvoir, envoi aux membres.
- **Pendant** : pointage des présents et des pouvoirs, quorum, ouverture et levée horodatées, votes, textes modifiables, projection sur un second écran (ordre du jour, résolution, annexe en plein écran, compte rendu).
- **Entre appareils** : connexion chiffrée entre l'ordinateur et la tablette, transfert de fichiers dans les deux sens.
- **Après** : signature à l'écran du président et du secrétaire de séance, PDF définitif, envoi individuel par courriel sans adresse visible, reprise pour l'assemblée suivante.

Le papier à en-tête suit les votes : le logo, le siège, le nom et le titre de l'association changent dès que la résolution correspondante est adoptée, et reviennent à l'état antérieur si le vote est corrigé.

## Démarrer

1. Installer [Node.js](https://nodejs.org) 22.13 ou plus récent. Aucune autre dépendance n'est à télécharger.
2. Récupérer ce dossier (bouton « Code », puis « Download ZIP ») et le décompresser.
3. Lancer `demarrer.bat` (Windows) ou `demarrer.command` (Mac, Linux). En ligne de commande : `npm start`.
4. Le navigateur s'ouvre sur la création du compte administrateur. Le code demandé est affiché dans la fenêtre de démarrage.

[LibreOffice](https://fr.libreoffice.org) est facultatif : s'il est installé, les fichiers Word, PowerPoint et Excel déposés sont convertis en PDF pour la projection. Sinon, il faut ajouter une version PDF aux PowerPoint et aux Excel.

## Guides

- [Préparer et conduire une assemblée](docs/GUIDE.md)
- [Le jour J : matériel, réseau, second écran, incidents](docs/JOUR-J.md)
- [Intégrer le module dans une autre application](docs/INTEGRATION.md)

## Données et sécurité

Tout reste dans le dossier `donnees/` de l'ordinateur qui exécute l'application : base, annexes, documents signés, sauvegarde quotidienne de la base (30 conservées). **Copiez ce dossier entier, application arrêtée, pour une sauvegarde complète.**

Les échanges avec les tablettes et les téléphones sont chiffrés (TLS 1.2 ou 1.3), avec un certificat créé sur l'ordinateur au premier démarrage. Chaque appareil doit l'approuver une fois : voir [Le jour J](docs/JOUR-J.md#relier-la-tablette). Sans chiffrement, le réseau n'obtient que la page de préparation.

- `donnees/certificat/` contient une clé secrète. Elle ne peut signer que pour des adresses de réseau privé ; celle du certificat racine, approuvé par la tablette, est détruite dès sa création.
- Les fichiers transférés passent par `donnees/transferts/`, chiffrés (AES-256-GCM) avec une clé gardée en mémoire seulement. Ils disparaissent après 24 heures ou à l'arrêt de l'application.
- Le reste du dossier `donnees/` n'est pas chiffré : protégez l'ordinateur par un mot de passe et le chiffrement de son disque.

## Logo et couleurs

Le sac est celui des autres applications LeSacA. `node outils/logo.mjs` redessine toutes les icônes (Playwright nécessaire, uniquement pour cela). Les couleurs sont des variables en tête de `public/css/app.css` et `public/css/ecran.css` ; `npm test` refuse un contraste inférieur à 4,5:1.

## Développement

```bash
npm test
```

Variables facultatives : `PORT` (8080), `HOTE` (0.0.0.0), `DOSSIER` (./donnees), `COOKIES_SURS=1`, `PROXYS=1` derrière un proxy inverse HTTPS, `LIBREOFFICE` (chemin, ou `non`), `FUSEAU` (Europe/Paris), `OUVRIR=1`.

Copyright © 2026 LESACA Julien. Tous droits réservés. Voir [LICENSE](LICENSE) et [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
