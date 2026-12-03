<div align="center">
  <strong>HESTA</strong><br>
  <em>Un univers, plusieurs outils.</em><br>
  <a href="https://hesta.dannytech.fr/">Portail Hesta</a> ·
  <a href="https://cartehesta.dannytech.fr/">Carte Hesta</a> ·
  <a href="https://pahesta.dannytech.fr/">Système PA</a> ·
  <a href="https://codexhesta.dannytech.fr/">Hesta Codex</a>
</div>

# Hesta Codex

[![Production](https://img.shields.io/badge/HESTA-en_ligne-c8aa67)](https://codexhesta.dannytech.fr/) ![Version](https://img.shields.io/github/package-json/v/Daneisra/Hesta-Codex?color=4f78a8) [![CI](https://github.com/Daneisra/Hesta-Codex/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Daneisra/Hesta-Codex/actions/workflows/ci.yml) [![Déploiement](https://github.com/Daneisra/Hesta-Codex/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/Daneisra/Hesta-Codex/actions/workflows/deploy.yml) ![React 19](https://img.shields.io/badge/React-19-61dafb) ![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178c6) ![Node.js 22](https://img.shields.io/badge/Node.js-22-43853d) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma_7-4169e1)

M3 commence avec un **convertisseur Obsidian local en lecture seule** :
`npm run --silent lore:obsidian:prepare -- --help`. Il prépare des lots staging v1
validés, sans connexion PostgreSQL, réseau ni création éditoriale. Inspection `--dry-run`,
coffre/identifiant explicites, sélection progressive et sortie privée hors Git.
Voir [docs/OBSIDIAN-IMPORT.md](docs/OBSIDIAN-IMPORT.md) pour les commandes et précautions.

La création éditoriale groupée depuis une Source Obsidian existante est disponible avec
`npm run --silent lore:staging:promote -- --help` : dry-run, plan approuvé par empreinte,
puis créations PROPOSED/GM transactionnelles avec association humaine, provenance et Revision.
Voir [docs/STAGING-PROMOTION.md](docs/STAGING-PROMOTION.md) pour les paramètres et commandes VPS.
Le [nettoyage ponctuel préalable](docs/STAGING-CLEANUP.md) fournit un inventaire et un
modèle SQL avec UUID explicites et ROLLBACK par défaut, à vérifier puis exécuter manuellement.

v0.7e ajoute la **mise à jour humaine depuis une association confirmée** : les valeurs finales
partent de la fiche actuelle ; le staging est repris champ par champ, puis un récapitulatif
Avant/Après précède l’application atomique (Entity + une Evidence + une Revision).
DRAFT/PROPOSED uniquement ; PUBLISHED reste comparable mais bloquée, ARCHIVED refusée.
Slug/publication et association restent inchangés, sans nouveau schéma ni migration.
Voir [docs/STAGING-UPDATE.md](docs/STAGING-UPDATE.md), notamment l’idempotence et la validation PostgreSQL future.

Base de connaissance structurée du Monde d’Hesta. À terme, le Codex sera la source de vérité
du lore durable et exposera des données sourcées aux autres applications. Le dépôt contient
le socle web/API et le premier modèle PostgreSQL ; aucune fiche lore n'est créée automatiquement.
L'interface publique permet de consulter les fiches et relations à la fois publiées et publiques.
L'espace `/admin`, protégé par Discord, permet d'inspecter et de réviser les fiches, puis de publier
explicitement les propositions validées. Le [Guide de découverte](docs/GUIDE-DECOUVERTE.md)
permet aux MJ de proposer des parcours de lecture à partir des fiches publiques. Dans une fiche
administrateur, la section **Sous-fiches** permet de créer une sous-fiche ou de modifier son
rattachement. Le public peut parcourir les sous-fiches publiées et publiques en gardant
les mêmes adresses de fiche. La suppression d’une fiche parente remet ses sous-fiches
directes à la racine.

## Stack

- Monorepo npm workspaces, Node.js 22, TypeScript.
- Frontend React + Vite dans `apps/web`.
- API Express dans `apps/api`.
- Types partagés dans `packages/shared`.
- PostgreSQL et Prisma dans `prisma/`, avec une première migration métier et un seed du
  seul catalogue de types de relations.
- Authentification Discord `identify` et sessions révocables dans PostgreSQL pour `/admin`.

## Développement local

```bash
npm ci
npm run dev
```

Le site est accessible sur `http://localhost:5173` et l’API sur
`http://localhost:3000/api/v1/health`. En développement, Vite relaie `/api` vers Express.
L’API utilise `DATABASE_URL` pour lire PostgreSQL ; sa route de santé vérifie aussi la base.
La bibliothèque est accessible à `/` et chaque fiche à `/fiches/:slug`. Les liens de fiche
sont partageables ; le serveur web doit renvoyer `index.html` pour ces chemins frontend.
La recherche démarre à deux caractères. La liste affiche au plus 100 fiches par requête,
limite actuelle de l'API ; il n'y a pas encore de pagination ni de total global.
La vue `/graphe` montre les fiches et relations publiques ; `/admin/graphe` montre le réseau
éditorial aux administrateurs. Les règles de visibilité sont appliquées dans les requêtes API,
pas dans le Canvas. v0.6d conserve la recherche locale, les filtres, le voisinage à profondeur
1–3 et le survol temporaire, puis ajoute des liens publics partageant l'état d'exploration,
« Copier le lien », des labels prioritaires et la sauvegarde des positions déplacées dans
ce navigateur. « Réinitialiser la disposition » libère ces positions sans écriture en base.
Le rendu propose une disposition plus aérée, des connexions discrètes, des étiquettes adaptées
au zoom et un plein écran avec commandes flottantes et panneaux Filtres/Détails masquables.
Les liens admin partagent seulement filtres, catégories et profondeur, sans sélection ni recherche privée.
Voir [docs/GRAPH.md](docs/GRAPH.md).

Pour lancer l’API, utiliser les migrations ou le seed, copier `.env.example` en `.env` et remplacer les
valeurs fictives de `DATABASE_URL` par celles d'une base PostgreSQL. Le fichier `.env` est
ignoré par Git. `PORT` vaut 3000 par défaut ; garder cette valeur avec la configuration
Vite actuelle.

L'administration locale utilise l'URI de callback
`http://localhost:5173/api/auth/discord/callback`, relayée par Vite. Les variables Discord et
de session de `.env.example` doivent être remplacées dans `.env` avant de démarrer l'API ;
aucun secret n'est versionné. Voir [docs/AUTH.md](docs/AUTH.md) pour la configuration.

Les [annonces Discord du lore](docs/DISCORD-LORE.md) peuvent relayer les changements
de la bibliothèque publique dans un salon de mises à jour.

## Vérifications

Les formulaires éditoriaux proposent l'import d'images, l'aide Markdown et le type
distinct **personnage joueur (PJ)**. Voir [Images et personnages joueurs](docs/EDITORIAL-MEDIA.md)
pour les limites, permissions, migration et réglage Nginx requis avant livraison.

Les [suggestions éditoriales](docs/EDITORIAL-SUGGESTIONS.md) proposent des alias/tags
et un scan des mentions non liées depuis le tableau de bord, avec aperçu, validation
humaine et révision avant tout ajout de wikilinks.

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run prisma:validate
npm run prisma:generate
```

La validation et la génération Prisma ne demandent pas de base locale. Une URL non joignable
sert seulement à la validation hors ligne quand `DATABASE_URL` est absente. Le workflow
GitHub Actions contrôle le code, puis le workflow de déploiement applique les migrations
sur le VPS si la CI de `main` réussit. Les tests API utilisent une source de données simulée
et les tests web simulent les réponses HTTP ; ils n’accèdent pas au VPS.

Sur une base PostgreSQL configurée, appliquer la migration puis créer ou actualiser les
quatre types de relations initiaux :

```bash
npm run prisma:migrate
npm run prisma:seed
```

`prisma:migrate` utilise `prisma migrate dev` pour le développement local. Pour appliquer
des migrations déjà validées dans un environnement non interactif, utiliser
`npm run prisma:deploy` après avoir configuré `DATABASE_URL`. Le seed est idempotent et
ne crée aucune `Entity`. Ces commandes ne sont pas exécutées par le workflow CI.

## Import éditorial contrôlé

Un fichier JSON versionné permet de proposer des fiches et des relations depuis la ligne
de commande, sans route d'écriture publique. Examiner d'abord le lot sans écrire en base :

```bash
npm run lore:import -- examples/lore-import.template.json --dry-run
```

Après revue du fichier et du résultat, effectuer l'import réel avec :

```bash
npm run lore:import -- chemin/vers/fichier.json
```

L'import utilise `DATABASE_URL` localement, valide le lot et ses références, puis écrit
dans une transaction unique. Les nouvelles fiches et relations restent `PROPOSED`, avec
visibilité `GM` par défaut ; chaque fiche obtient une première `Revision` et chaque fiche
ou relation importée doit avoir au moins une `Evidence` liée à la `Source` du lot. Aucune
publication n'est automatique. Le fichier dans `examples/` est un **template technique
non canonique** et n'est jamais chargé par le seed ni par la CI. Le format, les conflits
et les garanties du pipeline sont détaillés dans [docs/IMPORT.md](docs/IMPORT.md).

## Administration éditoriale

v0.7a ajoute un staging privé de contenus externes et sa consultation en lecture seule à
`/admin/ingestion`. `npm run lore:ingest -- fichier.json --dry-run` compare le lot à une base
configurée sans écrire ; sans `--dry-run`, une transaction conserve Sources, batch, snapshots
immuables et réceptions. Aucun connecteur, appel IA, Entity/Relation/Evidence/Revision
ou publication automatique n'est ajouté. `lore:import` conserve son comportement éditorial.
Le [template fictif](examples/lore-ingestion.template.json) n'est jamais ingéré automatiquement.
Format, idempotence, confidentialité et roadmap v0.7 : [docs/INGESTION.md](docs/INGESTION.md).

v0.7b ajoute la détection déterministe des fiches existantes dans le détail d’ingestion :
provenance exacte, titre/alias, slug et similarité conservatrice. Les résultats sont calculés
à la demande, bornés et explicables, tous statuts/visibilités inclus ; les fiches archivées et
les recherches tronquées sont signalées. Aucun rattachement, écriture ou nouvelle migration.
Les cinq signaux exacts sont recherchés en base avant toute limite ; seuls les candidats
approximatifs supplémentaires sont plafonnés à 200. Les comptes d’identité forts restent complets.
Le calcul reste informatif. Règles et limites : [docs/MATCHING.md](docs/MATCHING.md).

v0.7c ajoute les associations humaines persistantes dans `/admin/ingestion` : confirmer une
suggestion, choisir une autre fiche, rejeter un candidat, remplacer ou retirer une confirmation.
Les décisions suivent Source + identité externe entre versions ; sans externalId elles restent
limitées au snapshot. Auteur/date serveur, révision optimiste, transaction et unicité SQL
protègent les décisions concurrentes. La migration additive `20261006000000_ingestion_associations`
crée uniquement les tables dédiées. Association ≠ import éditorial, preuve ou publication :
aucune Entity/Relation/Evidence/Revision n’est écrite. Voir [docs/ASSOCIATION.md](docs/ASSOCIATION.md).

v0.7d ajoute une action humaine distincte « Créer une fiche dans le Codex » pour un item sans
confirmation : préparation, correction et récapitulatif avant création atomique d’une Entity
PROPOSED, Evidence, Revision #1 et association MANUAL. La Source est réutilisée, le staging
reste immuable et aucune publication n’a lieu. Aucune migration supplémentaire.
Voir [docs/STAGING-CREATION.md](docs/STAGING-CREATION.md).

Depuis `/admin`, « Nouvelle fiche » ouvre la création manuelle v0.5a. Chaque création impose
une Source existante ou nouvelle et une Evidence initiale. L'Entity, l'Evidence, la Source
éventuelle et la `Revision #1` sont écrites dans une seule transaction. La fiche reste
`PROPOSED`, avec visibilité `GM` par défaut, jusqu'à une publication humaine explicite.
Voir [docs/MANUAL-CREATION.md](docs/MANUAL-CREATION.md) pour le formulaire, les validations
et les conflits. Depuis une fiche non archivée, « Ajouter une relation » crée une arête
`PROPOSED` avec Source et Evidence obligatoires, sans créer de `Revision` Entity. Les sens
inverses et symétriques sont normalisés côté API ; voir
[docs/MANUAL-RELATIONS.md](docs/MANUAL-RELATIONS.md).

Le catalogue comporte 39 types éditoriaux (71 formulations), regroupés dans le sélecteur
avec leurs sens inverses et symétriques. Quatre migrations additives installent successivement
23, 5, 3 et 4 ajouts lors du déploiement,
sans modifier les types historiques ni les relations. Voir [docs/RELATION-CATALOG.md](docs/RELATION-CATALOG.md).

Le détail administrateur permet aussi une suppression définitive individuelle, avec bilan
des dépendances et confirmation explicite. La transaction conserve les Sources et tous les
originaux en staging ; voir [docs/ENTITY-DELETION.md](docs/ENTITY-DELETION.md).

La page admin **Relations à qualifier** centralise les références Obsidian résolues,
leur qualification et les décisions d’ignorance persistantes. Les preuves des relations
s’ouvrent à la demande dans les fiches. Voir [docs/REFERENCE-QUALIFICATION.md](docs/REFERENCE-QUALIFICATION.md),
notamment la migration dédiée à appliquer avant le démarrage de l’API mise à jour.

Depuis les références Obsidian résolues, « Définir une relation » préremplit les deux
fiches et la provenance vérifiable dans ce même formulaire. Le type, l’énoncé et la création
restent à confirmer humainement ; la référence automatique et le Markdown sont conservés.

Depuis v0.5c, « Ajouter une preuve » enrichit une fiche ou une relation existante avec
une Source existante ou nouvelle. L'ajout est transactionnel, refuse les doublons certains
et ne crée aucune Revision ni publication. Les preuves sont regroupées par Source dans
l'administration ; voir [docs/PROVENANCE-WORKFLOW.md](docs/PROVENANCE-WORKFLOW.md).

`/admin` est réservé aux Discord IDs inscrits dans `DISCORD_ADMIN_IDS`. Un administrateur y voit
les fiches de tout statut et toute visibilité, leurs sources, preuves, relations et révisions.
Il peut modifier les champs éditoriaux d'une fiche non archivée, publier une proposition ou
retirer une publication. Chaque changement réel d'Entity crée une Revision ; un `expectedUpdatedAt`
empêche l'écrasement silencieux des modifications d'un autre administrateur. Les actions de
publication sont distinctes de l'enregistrement et demandent confirmation. Seules les fiches
`PUBLISHED + PUBLIC` apparaissent dans l'API et la bibliothèque publiques ; les relations
importées restent privées tant qu'elles ne sont pas publiées séparément.

L'administration permet aussi de corriger le type et le sens d'une relation via « Modifier
la relation », visible sur chaque ligne, avec inversion des fiches et confirmation avant/après.
Les preuves sont conservées ; une correction de type/sens remet une relation publiée en Proposée.
La description et la visibilité restent éditables. Ses deux fiches doivent être publiées et publiques pour qu'elle
apparaisse dans le Codex public. Les champs éditoriaux des sources et preuves peuvent être
corrigés. Leur identité et leurs cibles restent fixes. Ces corrections utilisent
`expectedUpdatedAt` et ne produisent pas encore de `Revision` dédiée.

Le premier lot `PROPOSED + GM` reste invisible publiquement jusqu'aux validations humaines.
Le workflow est détaillé dans [docs/EDITORIAL-WORKFLOW.md](docs/EDITORIAL-WORKFLOW.md), et la
configuration Discord dans [docs/AUTH.md](docs/AUTH.md). La correction des relations, sources
et preuves est détaillée dans [docs/PROVENANCE-WORKFLOW.md](docs/PROVENANCE-WORKFLOW.md).

Les wikilinks des fiches Obsidian sont résolus en lecture seule depuis les associations confirmées.
L’administration affiche les références entrantes/sortantes et leurs diagnostics ; le graphe admin
distingue ces mentions textuelles des relations éditoriales. Aucune donnée n’est réimportée ou publiée.
Voir [docs/OBSIDIAN-REFERENCES.md](docs/OBSIDIAN-REFERENCES.md) pour la résolution, les compteurs
et la vérification du corpus réel.

## Structure

```text
apps/web/         Bibliothèque publique, fiches et tests d'interface
apps/api/         API Express, client Prisma, import/ingestion CLI et tests
packages/shared/  Contrats TypeScript communs
prisma/           Schéma PostgreSQL, migration initiale et seed RelationType
docs/             Décisions et contraintes du modèle de données
examples/         Modèles JSON techniques d'import/ingestion, jamais chargés automatiquement
scripts/          Scripts ponctuels d'exploitation, sans lancement automatique
```

Les modèles `Entity`, `RelationType`, `Relation`, `Source`, `Evidence`, `Revision`, `User` et `Session`, leurs
contraintes SQL et les fonctionnalités reportées sont décrits dans
[docs/DATA-MODEL.md](docs/DATA-MODEL.md).
Les routes de lecture et leurs limites sont décrites dans [docs/API.md](docs/API.md).

## Écosystème Hesta

| Application | Rôle | URL publique |
| --- | --- | --- |
| Hesta Hub | Portail central, communauté et support général | [hesta.dannytech.fr](https://hesta.dannytech.fr/) |
| Carte Hesta | Carte interactive, lieux, chronologie, planning et administration | [cartehesta.dannytech.fr](https://cartehesta.dannytech.fr/) |
| Système PA | Armures, règles et calculs | [pahesta.dannytech.fr](https://pahesta.dannytech.fr/) |
| Hesta Codex — ce projet | Encyclopédie, lore, relations éditoriales et provenance | [codexhesta.dannytech.fr](https://codexhesta.dannytech.fr/) |

## Place dans l'écosystème et prochaine intégration

Le [Portail Hesta](https://hesta.dannytech.fr/) centralise la communauté, Discord, le support général et l'accès aux applications. [Carte Hesta](https://cartehesta.dannytech.fr/) utilise désormais son [dépôt officiel public](https://github.com/Daneisra/Carte-Hesta) et ses [Issues de bugs](https://github.com/Daneisra/Carte-Hesta/issues/new/choose). [Système PA](https://pahesta.dannytech.fr/) conserve son indépendance fonctionnelle.

Hesta Codex est consacré aux connaissances et doit devenir le référentiel canonique du lore durable après qualification éditoriale. La connexion aux lieux, personnages, événements et à la chronologie de Carte Hesta reste à développer : inventorier les sources, définir les identifiants stables et les relations, valider les contrats de lecture et leurs permissions, puis migrer progressivement sans perte. Aucun connecteur, import ni changement de publication n'est réalisé par cette harmonisation.

La [roadmap globale du Hub](https://github.com/Daneisra/Hesta-Hub/blob/main/ROADMAP.md) porte ce prochain chantier. Les limites du modèle actuel restent documentées dans [DATA-MODEL.md](docs/DATA-MODEL.md).

Pour les corrections transverses, utiliser une branche et une PR sans fusion : la CI fonctionne sur les branches et PR, mais Deploy ne s'exécute automatiquement qu'après une CI réussie provenant d'un push sur main. Ne pas confondre une PR validée et une livraison.
