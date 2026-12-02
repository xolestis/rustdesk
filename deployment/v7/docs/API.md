# API cliente et lecture des preuves

RustDesk standard 1.5.3, code source 95cca3f. Le champ Serveur API explicite dirige le client vers 21120. Le client qui reçoit la prise en main émet les audits, indépendamment du choix du transport attendu par le code. L’absence de télémétrie peut venir d’une configuration différente entre les deux postes, d’un pare-feu, d’un service local arrêté, d’un mauvais schéma, d’un ID non encore disponible ou d’une erreur de parsing. Le résultat de la V6.1 sur Windows ne suffit pas à choisir entre ces hypothèses.

| Route du client | Comportement |
|---|---|
| POST /api/sysinfo | Databk stocke machine, OS, version et traits système. Retour texte SYSINFO_UPDATED. ID_NOT_FOUND invite le client à réessayer |
| POST /api/sysinfo_ver | Texte 1. Utilisé par les chemins de cache concernés |
| POST /api/heartbeat | Databk maintient présence API, connexions actives déclarées et stratégies |
| POST /api/audit/conn | Databk gère demande réseau, autorisation déclarée, fin déclarée. 200 vide |
| POST /api/audit/file | Databk conserve direction, poste, taille et jusqu’à dix noms simples. 200 vide. Les chemins complets et contenu sont écartés. Le résultat du transfert est indisponible |
| POST /api/audit/alarm | Databk conserve le type d'événement. 200 vide |
| /api/login, /api/currentUser, /api/ab et sous-routes | Contrats Databk conservés pour client standard. Authentification et RBAC amont |
| /api/audits, /api/devices, /api/settings | Fonctions de la console sur le port 21114. Elles ne sont pas exposées par la liste autorisée de 21120 |

Les audits, sysinfo et heartbeats standard arrivent sans preuve cryptographique de l’identité de l’émetteur. Le rapprochement ID et UUID vérifie qu’un appairage a été observé dans le registre OSS. Il ne rend pas les déclarations incontestables. La session authentifiée de la console est indépendante. L’adresse IP, le nom du pair ou l’ouverture du client n’établissent pas l’identité du technicien. Les actions de connexion Databk affichent les étapes et heures de réception observées par le backend. Les durées présentent l’intervalle entre l’autorisation et la fermeture déclarées côté client quand disponibles. HBBR peut indiquer l’appairage et la fermeture d’un flux relayé global sans identité fiable. Ni le mode P2P ni le résultat d’un transfert ne sont déduits.

Sur Windows, lancer l’action Logs puis vérifier les POST sur 21120. Les traces ingress n’impriment ni corps JSON, ni chaîne de requête, ni jeton. Pour un 409, vérifier l’ID correct et la fraîcheur du collecteur. Pour les audits, chercher deux 200 vides après autorisation et fermeture. Un 404 sur 21114 pour un POST de télémétrie indique que le port API distinct doit être saisi.

[Code source RustDesk 1.5.3](https://github.com/rustdesk/rustdesk/blob/95cca3f661f635b3cc85c04935fe8d96d8f432ef/src/server/connection.rs#L1535) · [Synchronisation](https://github.com/rustdesk/rustdesk/blob/95cca3f661f635b3cc85c04935fe8d96d8f432ef/src/hbbs_http/sync.rs)
