# Annonces Discord du lore

Le Codex annonce les changements de la bibliothèque publique. Une fiche est publique
quand son statut est *Publiée* et sa visibilité est *Public*. Une validation qui conserve
la visibilité MJ ne déclenche aucune annonce. Rendre une fiche publique, modifier ses
champs publics ou changer son type produit respectivement une annonce d’ajout, de mise à
jour ou de déplacement lorsque l’opération change effectivement l’état de la fiche.

Une fiche retirée ou supprimée apparaît avec son dernier titre public, sans lien. Les
publications et changements de visibilité groupés, ainsi que la validation groupée de
wikilinks, regroupent les fiches par catégorie du Codex. Si le récapitulatif dépasse la
limite Discord de 2 000 caractères, il est réparti sur plusieurs messages. Seule la
première partie peut mentionner le rôle configuré. Les annonces concernent les fiches,
y compris leur contenu, titre, résumé, alias et tags. Les changements effectués uniquement
sur une relation, une preuve ou une source ne produisent pas d’annonce.

## Activer sur le serveur

1. Créer un webhook entrant **Hesta Codex** dans les intégrations du salon de mises à jour.
   Discord demande la permission de gérer les webhooks.
2. Ajouter les variables suivantes au fichier local `/srv/hesta-codex/repo/.env`.
   Renseigner la première variable avec l’URL du webhook
   et utiliser l’origine publique du Codex sans chemin. Cette URL est un secret.

   ~~~dotenv
   DISCORD_LORE_WEBHOOK_URL=
   DISCORD_LORE_PUBLIC_ORIGIN=https://codexhesta.dannytech.fr
   DISCORD_LORE_UPDATE_ROLE_ID=
   ~~~

3. L’ID du rôle Update est facultatif. Le laisser vide supprime toutes les mentions
   automatiques. S’il est renseigné, vérifier que le rôle est mentionnable dans Discord.
4. La livraison normale applique la migration
   `20261123000000_discord_lore_announcements` avant le redémarrage PM2. Si le code et
   la migration sont déjà déployés, redémarrer l’API après la modification du fichier
   avec la commande `pm2 restart hesta-codex-api --update-env`.

Laisser `DISCORD_LORE_WEBHOOK_URL` vide puis redémarrer l’API pour désactiver les
nouvelles annonces et suspendre le traitement des annonces déjà en attente.
L’intégration ne publie aucun historique à l’activation. Pour vérifier le premier
envoi, utiliser un salon de test et une opération éditoriale publique prévue.

## Comportement en cas d’échec

La file d’annonces est enregistrée dans PostgreSQL avec la mutation éditoriale.
Le service d’envoi traite les annonces après validation de la transaction et reprend
les éléments en attente au redémarrage. Il vérifie la visibilité courante avant
d’envoyer un lien. Les messages contiennent seulement l’action, les titres publics,
les catégories et les liens publics encore accessibles. Un message déjà envoyé
reste dans Discord même si la fiche est retirée ensuite.

Une panne réseau ou une réponse temporaire est retentée avec un délai croissant,
et une limite Discord reporte l’envoi selon le délai communiqué. Un webhook révoqué
ou inaccessible suspend l’envoi jusqu’au redémarrage avec une configuration valide.
Les autres échecs définitifs sont conservés dans `DiscordLoreAnnouncement` avec `failedAt`
renseigné. L’état et l’identifiant apparaissent dans les logs PM2, sans URL de webhook
ni contenu. Une perte de réponse après réception par Discord peut causer un doublon
lors d’un nouvel essai.
