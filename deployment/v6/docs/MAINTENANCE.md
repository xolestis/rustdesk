# Architecture et maintenance

La branche V6.1 évolue dans deployment/v6 pour conserver l’historique des composants V6. Les workflows de la V6 et des versions antérieures sont conservés. Le projet Compose et les noms d'images V6.1 sont distincts.

- Collecteur indépendant : export SQLite WAL, OnlineRequest et TCP, projection JSON et journaux filtrés. L’image collector reste sans otplib et qrcode. Console et collecteur s’exécutent en UID/GID 1000, sans capacités Linux ni socket Docker. La console ne voit ni la clé privée RustDesk ni le réseau natif. L’hôte exécute la capture limitée aux deux conteneurs LAB.
- HTTP : server.mjs conserve l'authentification, les sessions HttpOnly et la validation de l’origine. routes61.mjs dessert les opérations V6.1. telemetry.mjs mappe un écouteur distinct vers des opérations autorisées en liste blanche. Le processus et la boucle SQLite sont communs. Les limites de flux sont donc nécessaires même sur un LAB. Renforcer l’isolation vers deux processus et un relais de messages si le volume ou le risque augmente.
- Domaine : organization.mjs filtre entreprises, inventaire et carnets. Un administrateur gère toutes les sociétés. Un technicien a des droits explicites par entreprise et ne voit pas les équipements non affectés. Sa session est révoquée lors d’un changement de droits. Un classement administratif n’agit jamais sur HBBS/HBBR.
- Historique : history.mjs conserve des catégories et sources avec une affectation à l’instant de l’événement. Les journaux d’authentification, administration et sécurité sont réservés aux admins. Les données antérieures à l’affectation ou dépourvues d’ID restent visibles aux administrateurs. Les événements HBBR globaux ne sont pas rendus aux techniciens. Recherche, dates, source et pagination. CSV limité à 5 000 lignes par page, X-Sindora-Next-Offset pour les lots suivants. Rétention 1 à 365 jours, défaut 90. Les métadonnées des équipements expirent après inactivité.
- MFA : otplib 13, qrcode et AES-256-GCM via node:crypto. Clé séparée du fichier SQLite. Pertes de clé et enrôlement sont des situations de reprise. Codes de secours aléatoires de 96 bits stockés sous empreinte. Vérification TOTP à pas de 30 secondes et fenêtre de ±1 pas, sans rejeu d’un pas déjà consommé. Réinitialisation par un autre administrateur avec second facteur valide. Le changement de politique révoque toutes les sessions. Autrement, les sessions précédentes d'un utilisateur sont révoquées lors de l’activation ou réinitialisation de son MFA.
- Frontend : app.mjs fournit l’infrastructure de navigation et les composants V6. workspace.mjs assemble les vues d’exploitation. Aucune dépendance UI côté navigateur.

## Données et routes

| Table | Données |
|---|---|
| users, sessions | Authentification et profils, session sous hash |
| companies, devices, grants | Organisation, affectations et droits |
| collections, entries | Groupes et carnets locaux |
| client_state | Dernière déclaration, heure, machine, OS, version et empreinte de l’émetteur |
| events, intervention_notes | Journal persistant, événements scindés selon preuve et notes |
| settings, user_mfa, recovery | Rétention, règle MFA, secrets chiffrés et empreintes de secours |
| audit | Table V6 conservée pour lecture des anciens fichiers. Transfert des lignes par migration |

Routes admin V6.1 (préfixe /api) : GET/POST companies, PATCH companies/:id, GET/PATCH devices, GET devices/:id, POST devices/:id/launch, GET history, POST history/:id/notes, GET journal.csv, GET/PATCH settings, GET mfa, POST mfa/enroll, mfa/confirm et mfa/reset/:id, PUT users/:id/grants. GET/POST users, PATCH users/:id et les routes de session et carnets V6 restent utiles. GET snapshot est cloisonné. Tous les appels modifiants exigent l’origine exacte de la console. L’historique utilise l’heure de réception pour les déclarations, l’heure d’observation pour les journaux OSS. La route snapshot signale la fraîcheur native. Les erreurs ne journalisent pas les corps HTTP.

## Sauvegarde, migration et retour

Sauvegarder avant toute évolution. La migration de version 1 vers 2 est atomique et ne doit être appliquée que sur une copie dans le projet V6.1. Sauvegarder la base via le moteur SQLite, conserver séparément la clé de chiffrement MFA (coffre, droits limités), conserver le paramétrage hors dépôt et chiffrer les sauvegardes. Une sauvegarde de la console ne contient ni clés natives ni registre HBBS. Le script valide le schéma et l’intégrité avec trusted_schema désactivé. La restauration vers un fichier neuf supprime les sessions. Le paquet V6.1 peut restaurer un ancien fichier V6, qui sera migré au démarrage. Le retour V6 exige la sauvegarde V6 antérieure ou les volumes intacts de son projet, puisque la V6 refuse la version 2.

Dans Git Bash, dossier deployment/v6. Ajouter -f compose.https.yml après le premier -f si TLS est activé.

    source sources.lock
    export OSS_IMAGE V6_TAG=$(git rev-parse --short=12 HEAD)
    docker compose --env-file .lab/network.env -f compose.lab.yml exec -T console node /app/backup.mjs save /data/console.sqlite /data/backup-lab.sqlite
    docker cp sindora-v61-oss-lab-console-1:/data/backup-lab.sqlite ./backup-lab.sqlite
    docker compose --env-file .lab/network.env -f compose.lab.yml exec -T console node /app/backup.mjs restore /data/backup-lab.sqlite /data/restored-lab.sqlite

La dernière commande valide la reprise dans un second fichier. Pour l’utiliser, arrêter cette instance, conserver la base originale, placer le fichier autonome restauré sous le nom console.sqlite dans un nouveau volume V6.1 et conserver la même clé MFA. Envoyer la clé MFA par un canal différent de la sauvegarde. Restaurer sur une copie et confirmer accès, affectations et historique avant substitution. Si un client de LAB est réinstallé et change d’identifiant UUID, examiner la trace reporter_conflict. Après vérification du remplacement, arrêter la console et supprimer uniquement la ligne client_state du poste dans une copie SQLite maintenue hors ligne. Le futur flux crée une nouvelle empreinte. Les événements antérieurs sont conservés selon rétention.

## Mise à jour et dépendances

Modifier une branche de travail. Lire les avis de sécurité, mettre à jour les versions épinglées et le lockfile, reconstruire et qualifier. npm ci, npm run build, npm test. Les deux images portent le SHA OCI. Utiliser lab.ps1 Build -NoCache si le contenu ne correspond pas à la révision. Contrôler via docker image inspect et SHA256SUMS. Les images incluent les notices des bibliothèques installées. L’OSS officiel est épinglé par digest et n’est pas modifié par ce projet. Le contrôle CI publie rapports Trivy et SBOM, avec gate HIGH/CRITICAL et détection de secrets.

Surveiller les évolutions de Databk et RustDesk 1.5.x sur les routes auditées. Comparer les contrats d’entrée/sortie et reproduire avec un client standard avant de reprendre une modification. Garder les migrations réversibles par restauration. Après un changement de provenance ou d’identité, vérifier le cloisonnement des données historiques sur deux entreprises distinctes.
