# Console Sindora V6 · RustDesk OSS

La console supervise RustDesk Server OSS officiel 1.1.16. Le laboratoire autonome utilise des volumes neufs et des ports hôte propres. L’infrastructure Eridan, `aide.sindora.fr`, les conteneurs, clés, identifiants et exécutables en service sont hors de ce laboratoire.

## Lancer le laboratoire

Sur Windows, utiliser Docker Desktop en mode conteneurs Linux et Git Bash. Sur Linux, utiliser Docker Compose v2. Les images du workflow sont destinées à Linux amd64. Vérifier `SHA256SUMS` puis importer l’archive contenant les deux images et utiliser **le même commit** pour le Compose. Le projet de test ferme ses ports hôte à la boucle locale.

```bash
git clone --branch v6-oss-native https://github.com/xolestis/rustdesk.git
cd rustdesk
docker load -i /chemin/vers/sindora-v6-images.tar.gz
bash deployment/v6/lab.sh up
```

Ouvrir [la console LAB](http://127.0.0.1:21226). Le compte initial est `admin`. Le secret initial est généré dans `deployment/v6/.lab/settings.env`. Le fichier est local et exclu de Git. La capture des journaux est faite au démarrage. Pour actualiser les journaux tant que le LAB tourne, lancer la commande suivante dans un autre terminal.

```bash
bash deployment/v6/lab.sh watch-logs
```

Pour reconstruire localement les deux images du commit courant.

```bash
bash deployment/v6/build-images.sh
```

Pour arrêter le LAB et conserver les volumes.

```bash
bash deployment/v6/lab.sh down
```

## Frontières et données

| Élément | Source et fraîcheur | Accès |
| --- | --- | --- |
| Appareils connus | Transaction SQLite sur `peer.id`, journal WAL honoré, projection atomique | Exporteur en lecture seule sur le volume registre de LAB, réseau désactivé |
| En ligne et hors ligne | `OnlineRequest` sur le port NAT TCP de HBBS. OSS applique son propre délai de 30 secondes | Collecteur vers HBBS, sans clé. Une absence de réponse ou une mesure vieille de 90 secondes donne « Inconnu » |
| Santé | Connexion TCP à HBBS 21115/21116 et HBBR 21117, horodatée | Les indicateurs attestent une écoute TCP. Les parcours UDP et WAN ont leur propre recette |
| Journaux | Événements sélectionnés dans les lignes HBBS/HBBR et horodatés. Une capture inactive ou vieille de 150 secondes est signalée | L’hôte exporte les sorties du projet LAB. Le collecteur publie événement et source. Il retire le texte brut, les IP, UUID et clés |
| Données console | SQLite dédié et historique administratif | Backend seulement. Les techniciens lisent la supervision, les appareils, groupes et carnets. Les administrateurs gèrent ces données et accèdent aux journaux |
| Secret initial | Secret Compose monté uniquement dans la console | La console stocke un hash scrypt salé et des empreintes de session. Les clés OSS restent dans le volume distinct de l’identité native |

La console lit uniquement `snapshot.json` depuis le volume d’observations. Aucun accès au réseau natif ou au socket Docker depuis la console. L’exporteur n’accède qu’au registre de LAB, qui est volontairement distinct du volume de clés. Les chemins et ACL d’une éventuelle projection sur Eridan devront être qualifiés avant toute autorisation de déploiement. La V6 n’effectue aucune action de bannissement, de libération d’ID ou d’arrêt de session. Les groupes et carnets organisent les entrées de console.

Le collecteur conserve jusqu’à 750 événements observés, le backend jusqu’à 5 000 actions administratives. La projection accepte jusqu’à 20 000 identifiants au format natif ASCII et signale les omissions. Au-delà de 256 identifiants, les sondes parcourent la liste par rotation de lots. Le cycle de LAB dure au moins cinq secondes. Adapter la cadence lors d’une qualification dédiée si le parc est plus important. Une mesure non renouvelée devient inconnue. La capture des journaux est limitée aux 200 dernières lignes par service et par export hôte. Elle ne constitue pas un journal exhaustif des connexions P2P.

## Recette technicien

1. Vérifier les états TCP et l’heure de collecte.
2. Enregistrer un client **de test** sur le serveur de LAB. Adresse d’ID `127.0.0.1:22216` et relais `127.0.0.1:22217` si le client tourne sur le poste du LAB. Utiliser uniquement la clé publique du LAB. Les identifiants des postes livrés ne sont pas importés.
3. Vérifier l’apparition dans **Appareils** et la transition en ligne puis hors ligne après arrêt du client. Vérifier les événements dans **Journaux** en administrateur.
4. Sur le poste technicien de test, vérifier quel exécutable est associé à `rustdesk://`. Cliquer **Ouvrir RustDesk**. Valider que l’ID visible dans l’application est celui demandé et effectuer la prise en main d’un poste de test. Vérifier séparément le parcours portable si aucun gestionnaire de protocole n’est enregistré. Le lien transporte uniquement l’identifiant. Le navigateur ne confirme pas le succès de la connexion.
5. Avec le rôle technicien, vérifier la lecture de l’inventaire et le lancement. Vérifier l’absence des onglets administratifs et le refus des routes protégées. Garder la prise en main native ouverte pendant un cycle de collecte.
6. Renommer un carnet et y ajouter un poste. Sauvegarder la base console, restaurer sur une destination neuve et vérifier les comptes, le carnet et l’historique.

Pour lire la clé **publique du LAB** depuis le conteneur défini par Compose, avec le nom du projet dédié.

```bash
docker cp sindora-v6-oss-lab-hbbs-oss-1:/root/id_ed25519.pub ./v6-lab-id_ed25519.pub
```

## Sauvegarde et reprise

`backup.mjs` utilise le mécanisme de sauvegarde en ligne de SQLite. La commande de restauration vérifie intégrité, version de schéma et relations, exige une destination nouvelle et invalide les sessions. Le fichier contient les mots de passe hachés et l’historique administratif. Le protéger et le chiffrer avant archivage. Les observations sont régénérées depuis leurs sources. Les données natives OSS, les clients et les clés n’entrent pas dans cette sauvegarde.

Dans `deployment/v6`, préparer le contexte de LAB.

```bash
source sources.lock
export OSS_IMAGE V6_TAG=$(git rev-parse --short=12 HEAD)
```

Sauvegarder et vérifier une restauration isolée avec les deux commandes suivantes.

```bash
docker compose --env-file .lab/settings.env -f compose.lab.yml exec -T console node /app/backup.mjs save /data/console.sqlite /data/backup-lab.sqlite
docker compose --env-file .lab/settings.env -f compose.lab.yml exec -T console node /app/backup.mjs restore /data/backup-lab.sqlite /data/console-restored.sqlite
```

Exporter le fichier de sauvegarde dans un dossier protégé. Pour une reprise de la console, arrêter l’instance V6, restaurer vers une base neuve dans un volume V6 dédié et démarrer une instance de qualification sur ce volume. Conserver la base antérieure et son volume. La recette automatisée vérifie la base restaurée et les sessions invalidées.

## Déploiement futur

Le Compose fourni sert au LAB. La console exige une URL d’origine HTTPS fixe hors LAB, le maintien de cette autorité HTTP par le proxy et des cookies Secure. Le réseau d’observation ne doit accepter que les accès vers les ports natifs autorisés. Le futur export du registre doit passer par SQLite en lecture seule, avec les fichiers journaux accessibles lorsque requis. Il ne faut pas copier à chaud le seul fichier SQLite ni monter le volume de clés. Un export cohérent peut être produit par un compte OS limité à la lecture des fichiers du registre, avec un dossier de projection indépendant. Confirmer chemins, propriétaire, journalisation et ACL sur une copie de qualification avant d’autoriser cette architecture. La source des journaux peut être un flux existant ou un exporteur hôte limité à HBBS/HBBR. Le frontal ne doit recevoir qu’un flux filtré.

Voir [l’étude API client](API-CLIENT.md), [le périmètre et les critères](SCOPE.md) et [l’audit de qualification](AUDITS.md).
