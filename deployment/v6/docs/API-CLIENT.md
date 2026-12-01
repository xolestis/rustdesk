# API cliente du LAB

Référence client standard 1.5.3 au commit 95cca3f661f635b3cc85c04935fe8d96d8f432ef. La configuration explicite de l’API prévaut sur la dérivation à partir du serveur ID, sauf configuration embarquée dans un nom d’exécutable Windows. En l’absence d’API renseignée, le client utilise l’adresse ID avec port diminué de deux ou 21114 par défaut. Il retire le slash final. Sur HTTPS, le client peut retirer explicitement le port 21114. no_register_device coupe cette résolution. La synchronisation ne cible pas les domaines publics rustdesk.com et est suspendue si le service est arrêté. Les builds avec proxy HTTP RustDesk imposé ont une condition supplémentaire. Le LAB fournit de l’HTTP ou HTTPS direct. Le serveur OSS officiel ne fournit pas le proxy de télémétrie du fork.

| Requête 1.5.3 | Champs utiles et comportement | Réponse V6.1 |
|---|---|---|
| POST /api/sysinfo | id, uuid, hostname, os, version, autres valeurs ignorées. L’OS peut ajouter username, cpu et mémoire, qui ne sont pas conservés | Texte exact SYSINFO_UPDATED. ID_NOT_FOUND si registre absent ou périmé, invite le client à réessayer |
| POST /api/sysinfo_ver | Corps vide dans le chemin de vérification de cache client public | Texte constant 1. Aucun effet de bord |
| POST /api/heartbeat | id, uuid, ver, modified_at et conns éventuel. Environ 15 s au repos, 3 s si des connexions sont actives | Objet vide. Actualise uniquement l’horodatage déclaré |
| POST /api/audit/conn | id contrôlé, uuid, conn_id, session_id, nonce, action new/close. Après autorisation, peer = [ID pair, nom] et type 0 bureau, 1 fichiers, 2 tunnel, 3 caméra, 4 terminal | 200 vide. Ne conserve ni IP, ni nom de pair, ni données d’authentification. Un appel de note exige une API de comptes native, écarté de ce LAB |
| POST /api/audit/file | id contrôlé, uuid, peer_id, conn_id, nonce, type 0 sortant du poste contrôlé ou 1 entrant, is_file, path, info chaîne JSON avec num et files de type [nom, taille] | 200 vide. Dix fichiers maximum, nom simple et taille uniquement. Pas de chemin complet, d’IP ni de contenu |
| POST /api/audit/alarm | id, uuid, conn_id, typ, info, nonce | 200 vide. Seul le type numérique est retenu |

Le poste contrôlé envoie les audits, indépendamment du choix du transport P2P ou relai. Une connexion autorisée et une fin reçue sont des déclarations distinctes. Une déclaration de fin peut être corrélée par poste, émetteur, conn_id et entreprise, dans une fenêtre bornée, sans reconstruire une durée réelle ou un résultat absent. HBBR observe l’appairage et la fermeture du flux relayé, souvent sans ID de poste. La console ne fusionne pas ces deux preuves en une session. Un clic console journalise le compte qui a demandé l’ouverture du client et le poste visé.

Le gestionnaire de fichiers, la transmission de listes via le presse-papiers selon plateforme et l’impression distante peuvent déclencher le même audit. Le code émet ces événements près de l’annonce d’un envoi, d’une réception ou d’une liste, avant confirmation de la livraison. Le client tronque les fichiers les plus volumineux à 10 entrées. L’étape de fin et le statut réel du transfert ne sont pas transmis par ce contrat. Le mode précis est indisponible sauf marqueur explicite d’impression.

Les appels de télémétrie partent sans Bearer. Le code des audits exige une réponse HTTP 2xx vide et réessaie certaines pannes de transport et 5xx dans une fenêtre de 120 s. Erreur 4xx permanente. Le heartbeat continue à sa cadence, sans commande native ni blocage intentionnel de la prise en main. La V6.1 ne sert aucune route de connexion client, de compte natif, de carnets synchronisés ou de commande cliente. Une version différente peut attendre des réponses différentes.

## Autres familles repérées dans le client

| Routes du client | Usage hors télémétrie |
|---|---|
| /api/login, /api/login-options, /api/logout, /api/currentUser, /api/oidc/auth et auth-query | Contrats de compte client, connexion et autorisation. La session navigateur Sindora est séparée |
| /api/ab et sous-routes get, personal, shared/profiles, peer, tag, peers, settings | Carnets et synchronisation. Lecture/écriture selon route, compte et jeton |
| /api/users, /api/peers, /api/device-group/accessible, /api/devices/cli, /api/devices/deploy | Gestion et opérations de comptes/appareils, avec autorisation spécifique |
| PUT /api/audit, /api/switch-grant, /api/record | Notes clientes, autorisations de commutation et fonctions de session/enregistrement. Hors API déclarative |

## Confiance et limites

Deux écouteurs et deux origines. Les seules routes sur l’origine cliente sont les POST listés. Les cookies admin ne sont jamais interprétés par l’API cliente. Les requêtes de navigateur renseignant Origin ou Sec-Fetch-Site sont rejetées. Validation des champs publiés, maximum 32 KiB par POST, 100 connexions simultanées et 240 requêtes par minute par IP de socket. L’option V61_API_ALLOWED_IPS accepte une liste d’IP de socket, sans confiance dans un en-tête proxy. Sous Docker Desktop, confirmer d’abord quelle adresse est visible. Bloquer les réseaux non LAB par le pare-feu. TLS authentifie le serveur et protège le transport. Le client standard utilise des déclarations sans preuve d’identité exploitable ici. Un ID du registre et un UUID ne suffisent pas à prouver l’identité. Le contrôle par adresse source limite la surface mais ne signe pas les déclarations. Le registre frais est requis et un changement d’empreinte UUID est rejeté et journalisé. Un émetteur peut cependant anticiper ou imiter une déclaration. Aucune déclaration n’attribue un accès, une identité de technicien ou un statut de présence OSS. Ne pas exposer cette API comme registre d’audit authentifié. En cas de remplacement contrôlé d’un client, l’empreinte se libère à expiration de la rétention ou via une maintenance SQLite isolée documentée.

[Client : résolution](https://github.com/rustdesk/rustdesk/blob/95cca3f661f635b3cc85c04935fe8d96d8f432ef/src/common.rs#L1253) · [Client : synchronisation](https://github.com/rustdesk/rustdesk/blob/95cca3f661f635b3cc85c04935fe8d96d8f432ef/src/hbbs_http/sync.rs) · [Client : événements et fichiers](https://github.com/rustdesk/rustdesk/blob/95cca3f661f635b3cc85c04935fe8d96d8f432ef/src/server/connection.rs#L1535) · [Databk : routeurs d’audit](https://github.com/databk/rustdesk-console/blob/049f342/src/modules/audit/audit.controller.ts)
