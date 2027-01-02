# Préparer et conduire une assemblée

## 1. Créer l'assemblée

Écran **Assemblées**, bouton **Nouvelle assemblée** :

| Départ | Ce qui est repris |
|---|---|
| Une convocation (Word ou PDF) | Date, heure, lieu, ordre du jour. Une fenêtre permet de corriger avant de créer. |
| Un dossier de séance (`.zip`) | Tout : textes, résolutions, annexes, notes. |
| Une assemblée précédente | Ordre du jour, règles de vote, texte de la convocation. Ni les votes ni les textes de séance. |
| À blanc | Rien. |

## 2. Membres

Écran **Membres** : saisie, ou import d'une liste au format CSV (dans Excel : Enregistrer sous › CSV). Un membre actif à jour de cotisation a le droit de vote. Les fiches alimentent la feuille de présence jusqu'à l'ouverture de la séance ; ensuite, passez par **Ajouter un participant**.

En quittant chaque champ, le prénom prend une majuscule initiale (« Anne-Laure »), le nom passe en majuscules et le courriel en minuscules. Pour une autre écriture (« de LA TOUR »), corrigez le champ **après** cette mise en forme : votre version est gardée, y compris lors d'un nouvel import. La même règle s'applique aux comptes d'accès et aux adresses d'envoi. Le nom d'une assemblée déjà ouverte ne change plus.

Les adresses de courriel ne servent qu'à l'envoi. Elles n'apparaissent ni dans le compte rendu, ni à l'écran de projection, ni dans l'export du dossier.

## 3. Préparation

- **Textes** : chaque paragraphe se modifie sur place et s'enregistre seul. `**gras**`, `*italique*`, et `- ` en début de ligne pour une liste.
- **Mentions entre crochets** : `[à compléter]` est surligné et compté jusqu'à ce qu'il soit remplacé.
- **Notes de préparation** : visibles de vous seuls, jamais imprimées ni projetées.
- **Résolutions** : pour / contre / abstention, ou choix entre options ou candidats ; majorité et scrutin réglables une par une.
- **Effet d'une résolution** : logo, siège, nom ou titre de l'association, bureau de séance. Une résolution peut avoir plusieurs effets.
- **Règles de vote** : recopiez le quorum, la majorité, le nombre de pouvoirs et le délai de convocation **des statuts en vigueur le jour de l'assemblée**, pas du projet soumis au vote. Cochez ensuite « vérifiées ».

### Assemblée mixte

Une assemblée mixte réunit le même jour une assemblée extraordinaire (statuts) et une assemblée ordinaire (comptes, cotisations, élections). Avec le type **Mixte** :

- chaque point porte sa **partie** : ouverture de la séance, partie extraordinaire ou partie ordinaire. Les intertitres apparaissent dans la convocation, le compte rendu et la projection ; la numérotation continue d'une partie à l'autre.
- le **quorum** et la **majorité** saisis sont ceux de la partie extraordinaire. Les autres résolutions sont proposées à la majorité simple. Si vos statuts fixent un quorum pour la partie ordinaire, vérifiez-le vous-même : l'application n'en calcule qu'un.
- après un changement de partie, le bouton « Appliquer cette majorité à la partie extraordinaire, et la majorité simple au reste » met à jour les résolutions encore à voter.

À la création, une ligne « Partie extraordinaire » ou « Partie ordinaire » (ou « À titre extraordinaire », « À titre ordinaire ») dans la convocation, ou dans la liste des points, classe les points qui la suivent.

## 4. Annexes

Onglet **Annexes** : PDF, Word, PowerPoint, Excel, images, vidéos, pages web. Chaque annexe reçoit une référence stable (`AGE-2031-03-22-A01`) et une empreinte SHA-256. Le menu « ⋯ » permet de déposer une nouvelle version, ou une version PDF faite avec Word ou PowerPoint quand la conversion automatique ne convient pas.

### Modifier une annexe Word

Bouton **Modifier** (onglets Annexes et Séance, ou document ouvert en plein écran). Le texte s'affiche paragraphe par paragraphe : touchez celui à corriger. Vous pouvez aussi ajouter ou supprimer un paragraphe, chercher un mot, aller à un article. **Enregistrer la version N** crée une nouvelle version du fichier ; l'ancienne reste consultable (« ⋯ » › Versions et empreintes).

- La mise en forme d'origine est gardée : un mot remplacé prend celle du mot qu'il remplace (un surlignage reste donc).
- Avant l'ouverture de la séance, ce sont de simples versions. **Pendant la séance, chaque changement devient un amendement** : texte initial et texte amendé, avec l'article, s'inscrivent au compte rendu sous le point concerné. Il en va de même si vous déposez une nouvelle version faite dans Word.
- Sous chaque amendement : **Projeter** (l'ancien et le nouveau texte sur l'écran de l'assistance), **Mettre aux voix** (résolution placée avant le vote du document), **Rétablir le texte initial**.
- Une résolution engage les documents que son texte cite (« annexe 4 ») ; la liste se corrige dans ses réglages. Le compte rendu indique la version mise aux voix. **Un document adopté est verrouillé** ; corriger le vote le déverrouille.
- Ne se modifient pas ici : images, en-têtes et pieds de page, notes de bas de page, mise en forme, numéros de page du sommaire. Les fichiers `.doc`, `.odt` et PDF non plus.

## 5. Convocation

Aperçu en PDF, signature, puis **Envoyer aux membres**. Le bon de pouvoir est ajouté à la fin. Les annexes cochées « Jointe à la convocation » partent avec le message.

L'envoi se règle dans **Réglages** (serveur SMTP du fournisseur de messagerie). Faites un **message d'essai** avant le premier envoi réel. Sans réglage, téléchargez le PDF et envoyez-le vous-même, adresses en **Cci**.

## 6. Séance

1. **Participants** : présent, représenté (avec le mandataire), excusé, absent. Le quorum se calcule seul.
2. **Séance › Ouvrir** : l'heure est inscrite, le quorum est constaté.
3. Pour chaque point : projeter, modifier les textes, saisir les voix, **Enregistrer le vote**. « Le reste est pour » complète le décompte.
4. **Lever la séance** : l'heure est inscrite.

Les heures peuvent être corrigées ; la correction est tracée au journal. Un vote enregistré fige le texte voté : il faut l'annuler pour le modifier.

## 7. Clôture

1. Relire l'onglet **Compte rendu** ; toucher un paragraphe pour le corriger.
2. Les deux signataires signent au doigt ou au stylet. **Toute modification ultérieure du texte annule les signatures.**
3. **Produire le PDF définitif**, puis **Envoyer par courriel** : un message par personne, avec le suivi des échecs.

Autre voie : imprimer, signer à la main, déposer le document numérisé.

La signature à l'écran est une signature électronique simple. Elle est recevable, mais si elle est contestée, c'est à l'association d'en prouver la fiabilité (règlement eIDAS, article 25 ; Code civil, article 1367). Pour une banque ou une préfecture qui demande un original, préférez la signature manuscrite.

## 8. Transferts entre appareils

Écran **Transferts** : choisissez le destinataire, puis les fichiers (500 Mo au plus chacun, tous types).

- L'autre appareil est prévenu aussitôt ; une pastille compte les fichiers à récupérer. Il touche **Télécharger**. Vous voyez « Récupéré par… » avec l'heure.
- **Mes autres appareils** : tous ceux où votre compte est connecté. Vous pouvez aussi viser un seul appareil ou, si plusieurs comptes existent, tout le conseil exécutif. Un autre compte ne voit que ce qui lui est adressé.
- Un appareil non relié trouvera le fichier à sa prochaine connexion, tant que l'application n'a pas été arrêtée et pendant 24 heures. **Ce n'est pas un lieu de stockage** : gardez l'original.
- Un fichier transféré ne devient pas une annexe. Pour cela, déposez-le dans l'onglet **Annexes**, possible depuis la tablette.
- Tout passe par l'ordinateur qui exécute l'application, même entre une tablette et un téléphone.

## 9. Limites

- L'application ne juge pas de la compétence de l'assemblée ni de la validité des statuts.
- Le vote est tenu par le secrétaire : les membres ne votent pas depuis leur téléphone. Un scrutin secret se fait sur papier, puis se saisit.
- La conversion LibreOffice peut décaler la mise en page d'un document Word.
