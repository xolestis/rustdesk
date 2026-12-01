# Maintenance et migration Eridan

## Exploitation du LAB

- État courant et configuration Nginx via `lab.ps1 -Action Check`. Examiner les journaux par service en masquant identifiants de clients et adresses avant partage.
- Arrêt et redémarrage du LAB depuis les commandes du [guide](README.md). Pour une mise à jour d’image, conserver l’archive et les identifiants des images précédentes, sauvegarder les volumes puis qualifier la nouvelle version sur des copies. Le script refuse un commit différent de celui enregistré pour le LAB.
- État durable dans trois volumes Docker distincts. HBBS conserve la paire de clés, la DB des pairs et l’état de gestion. HBBR conserve les fichiers de bannissement et les paramètres du relais. Le backend conserve SQLite et les pièces jointes. La configuration locale des secrets est requise pour reproduire l’accès et doit être protégée séparément.
- Le backend est prévu en UID/GID 1000, Nginx en 101, et tous les conteneurs avec capacités retirées. Lors d’une restauration, conserver les permissions et propriétaires des données, en particulier pour le volume backend. Dans la base, sauvegarder les secrets de la console tels que les paramètres OIDC/SMTP éventuels comme données sensibles.
- Pour un incident de disponibilité, distinguer la santé HTTP du backend, les ports RustDesk, l’API de gestion et la présence du relais. L’API de gestion et le port 3000 doivent rester inaccessibles depuis les postes. Renouveler le jeton de gestion dans les trois services dans la même fenêtre et revalider les accès ainsi que l’enregistrement des relais. Le renouvellement du secret JWT nécessite la reconnexion des utilisateurs.

## Sauvegarde et restauration

1. Relever les digests, tailles, propriétaires et noms des volumes avec les sorties filtrées de Docker. Faire l’inventaire des fichiers persistants avant la fenêtre de maintenance. Pour HBBS, relever en privé les empreintes des deux fichiers de clé, sans afficher leur contenu privé.
2. Arrêter les services du projet visé. Confirmer la fin des processus et copier hors ligne l’intégralité des trois volumes vers un emplacement protégé. Inclure `-wal`, `-shm` et `-journal` présents à côté de SQLite. Conserver la configuration de déploiement, les secrets et les images dans des sauvegardes séparées et restreintes.
3. Comparer les empreintes avant/après copie. Sur copies jetables, exécuter `PRAGMA integrity_check;` sur les DB et contrôler les fichiers des clés. Ouvrir les copies avec leurs sidecars. Consigner la version, les empreintes et les résultats, sans les données.
4. Restaurer les archives dans des volumes neufs, sur une instance de LAB isolée avec ports et réseaux propres. Démarrer uniquement cette instance. Vérifier identité publique, inventaire, bans, journaux, configuration et reprise après redémarrage. Tester ensuite une connexion native de LAB.
5. En retour arrière, réutiliser les images et volumes intacts du projet précédent. Garder les archives précédentes jusqu’à la validation de la restauration.

## Dossier Eridan — préparation hors production

| Point à relever avant bascule | Vérification |
| --- | --- |
| Hôte et réseau | Version Alpine, espaces libres, à qui appartiennent les ports et règles NAT, accès LAN et WAN |
| Stack existante | IDs et digests réels des conteneurs `rustdesk-hbbs` et `rustdesk-hbbr`, arguments, chemin de travail, réseau, volumes et droits |
| Service existant | Résolution de `aide.sindora.fr`, destinations 21115/TCP, 21116/TCP+UDP et 21117/TCP, relais effectivement annoncé |
| Identité | Lire uniquement la clé publique et calculer localement l’empreinte des deux fichiers de clé avant la copie |
| Proxy | Version réelle de Traefik, réseau `rvproxy`, certificat, middlewares et limites à l’administration |
| Données | DB et sidecars, listes HBBR, volumes console existants, présence et intégrité des sauvegardes |

1. Valider T01 à T18, qualifier la version des clients et corriger ou faire accepter explicitement chaque alerte de sécurité pertinente avant décision de bascule. Réserver une fenêtre et une méthode de contact indépendante de RustDesk.
2. Relever les routes API réellement utilisées sur les versions natives, ainsi que les URL OIDC si activées. Sur Traefik, terminer TLS en 443, limiter la console d’administration au LAN/VPN et envoyer au backend seulement les routes client justifiées. Le proxy de la console rejoint `rvproxy`, la gestion HBBS reste accessible uniquement sur le réseau interne prévu. Définir l’origine HTTPS exacte pour `SINDORA_WEB_ORIGIN`. Tester les cookies et retours OIDC depuis l’origine définitive. Le LAB HTTP et les réseaux API internes actuels n’autorisent pas une recette SSO externe.
3. Geler la stack historique et copier son état hors ligne selon la procédure précédente. Préparer une copie HBBS Databk avec la clé et la DB natives. Comparer les migrations de schéma sur la copie. Garder la console et les serveurs natifs dans des volumes séparés. Configurer l’adresse publique du relais et contrôler la résolution LAN/WAN.
4. Démarrer la V5 avec l’identité vérifiée sur copies, basculer les entrées Traefik et NAT selon le relevé et lancer les tests LAN puis WAN. Vérifier le client Sindora, l’accès direct et relayé, le proxy HTTPS, la conservation de la clé et la restriction des ports administratifs.
5. Déclencher le rollback en cas de clé différente, rupture de connexion, erreur de migration, de RBAC, de journaux ou de politique de sécurité. Arrêter le projet V5, restaurer le routage et les publications précédents, redémarrer les conteneurs historiques sur leurs volumes d’origine et tester une prise en main LAN et WAN. Conserver les copies V5 pour analyse. Identifier les changements survenus après la bascule qui ne figurent pas dans l’ancien état.

Références amont

- [Databk — versions HBBS/HBBR](https://github.com/databk/rustdesk-server/releases/tag/1.1.1)
- [Databk — contrat de gestion native](https://github.com/databk/rustdesk-server/blob/2a16eefc0a7bca461a5d827947917dcf3f154386/docs/management.md)
- [Databk — données et profil serveur](https://github.com/databk/rustdesk-console/blob/049f342e5a956db7683e01436fe046e7ebfbcb17/docs/server-management.md)
