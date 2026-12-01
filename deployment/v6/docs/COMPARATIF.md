# Comparatif des fonctions et de leurs dépendances

Sources examinées : Databk backend 049f342 (NestJS, TypeORM, SQLite), Web 6156fc4 (React, Umi, Ant Design), serveur 2a16eef (Rust, gestion HTTP et contrôle relais), client RustDesk 95cca3f (1.5.3), Sindora V4.2 (déploiement OSS avec proxy), V5 6fcaeed (qualification Databk), V6 647a175 (collecteur natif), et documentation publique Pro. Les capacités Databk et Pro viennent des sources ou de la documentation.

| Fonction | Databk backend/Web/serveur | RustDesk Pro | V4.2 | V5 | V6 | V6.1 et prérequis |
|---|---|---|---|---|---|---|
| Signalisation, P2P, relais | Fork HBBS/HBBR pris en charge | HBBS/HBBR Pro | OSS officiel | Fork qualifié | OSS officiel | OSS officiel |
| Inventaire | Sysinfo, heartbeat, pairs du serveur géré | Appareils et groupes | HTTP Databk | API et état géré | SQLite OSS | SQLite, enrichissement déclaratif |
| Présence | Heartbeat et état serveur | État des appareils | Heartbeat à qualifier | État serveur/API | OnlineRequest OSS | OnlineRequest indépendant |
| Machine, OS, version | Sysinfo | Informations appareils | HTTP Databk | HTTP Databk | — | API standard déclarative |
| Organisations | Groupes d’appareils/utilisateurs | Groupes et assignation | Groupes | Groupes | Groupes simples | Entreprises, affectations et visibilité |
| Archivage | Suppression administrative, tombstones | Gestion des appareils | Fiches Databk | Fiche et gestion native selon mode | — | Archivage console |
| Alias, notes, recherche | Appareils, groupes et carnets | Appareils et carnets | UI Databk | UI Databk | Libellé de carnet, recherche par ID | Fiche et recherche client/ID/alias |
| Comptes et rôles | Rôles, règles, sessions, MFA, SSO | Comptes et rôles délégués, 2FA, OIDC/LDAP | Périmètre Databk | Périmètre Databk | Deux rôles | Profil et accès par entreprise |
| MFA TOTP | otplib et compte Databk | Documenté | Backend Databk | Backend Databk | — | otplib, console seule |
| SSO OIDC, LDAP, passkeys, SMTP | Modules d’authentification dédiés | OIDC, LDAP, SMTP, vérification documentés | Selon modules actifs | Selon modules actifs | — | Roadmap |
| Carnets, tags, partage et sync | Carnets personnels/partagés, API et tags | Carnets et partage | UI/API Databk | UI/API Databk | Carnets console partagés | Carnets console filtrés par accès. Sync, tags et carnets personnels en roadmap |
| Session, notes, historique | Audit client et/ou relais géré | Connexions, journaux et sessions actives | HTTP Databk à qualifier | Relais géré et audit client | Événements limités et lien natif | Lancement, déclarations client, observations serveur distincts |
| Connexion directe/relayée | Rapport du client et observation relais selon source | Fonctions de session documentées | OSS ne prouve pas une session P2P | Fork observe le relais | Relais observé | Mode inconnu lorsque la source est silencieuse |
| Transferts | Audit fichiers client | Audit documenté | HTTP Databk | HTTP Databk | — | Déclaration client, sans résultat final |
| Sécurité et alarmes | Audits client et console | Journaux audit | HTTP Databk | HTTP Databk | Auth et administration | API alarm et journal filtré |
| Bannissement, libération ID, coupure relais | Routes du fork et agent hôte | Gestion selon édition | Bloquées | Lab Databk qualifié | — | Hors OSS natif |
| Couper P2P | Technologiquement possible via le client et heartbeat | Stratégies/gestion selon édition | Non qualifié | Mécanismes distincts | — | Roadmap, authentification client requise |
| Configuration et mises à jour serveur | Routes serveur, agent de déploiement, système de mise à jour | Console et procédures Pro | Entrées masquées | Gestion Databk | Build CI | Build/rollback LAB documentés |
| Stratégies client | strategy et modified_at via heartbeat | Synchronisation documentée | API Databk à qualifier | API Databk | — | Étude et roadmap. Aucune commande au client |
| Client web distant | URL, autorisation HTTP, proxy et intégration web | WSS et client web documentés | Route masquée | Route masquée | — | Étude WebSocket |
| Générateur d’EXE | Routes de payload/personnalisation et chaîne externe selon version | Builds personnalisés sous licence | Masqué | Masqué / hors qualification | — | Hors LAB |
| Widgets, métriques, alertes | Dashboard et tendances | Vue parc et logs | UI Databk | UI Databk | Supervision TCP | Supervision et compteurs. Alertes actives en roadmap |
| Sauvegarde | Migrations TypeORM et archive DB | Procédure éditeur | Base Databk | Base Databk | SQLite console | Migration versionnée et restauration indépendante |

## Réutilisation

Le collecteur V6 et son parsing des journaux, le build et les protections du serveur web, le stockage SQLite, les carnets et les actifs Sindora sont réutilisés. Databk modules/sysinfo, heartbeat et audit apportent les contrats et les cas limites. Leur réemploi direct imposerait leurs entités, gardes, services et conventions NestJS/TypeORM et séparerait l’autorisation des accès historiques du RBAC Sindora. Le point d’intégration choisi est le protocole compatible. Les modules React/Umi/Ant Design dépendent des DTO Databk et de son état global de permissions. La surface V6 est conservée et étendue avec des composants simples. Le choix de la bibliothèque TOTP suit celui de Databk. Aucun code du serveur fork ou Pro n’est redistribué dans les deux images console. Le dépôt conserve les licences existantes. Un emprunt futur à Databk exige les avis et l’accès au code source correspondant sous AGPL-3.0, y compris pour un service réseau soumis à cette obligation.

## Liens historiques

Les routes d’intégration du client Web, du générateur et des mises à jour étaient bloquées ou masquées dans le profil OSS V4.2. Voir deployment/OSS-LAB.md, deployment/v5/patches et les modules Databk webClient.ts, custom-client.ts et systemUpdate.ts. Un ancien favori, une URL intégrée au produit ou un proxy privé de son backend peut donc rendre 404/403. Une console Web admin correspond au site de gestion. Le client Web distant est une application et requiert ses propres ressources et l’accès WebSocket HBBS/HBBR (21118/21119 natifs), éventuellement WSS via proxy. Le lien rustdesk://connect/<ID> délègue au client natif installé. Aucun lien Web distant n’est proposé par V6.1. La destination exacte d’un lien dans un exécutable Assistance Sindora dépend de cet exécutable et reste hors LAB.

[Databk backend](https://github.com/databk/rustdesk-console/tree/049f342) · [Databk Web](https://github.com/databk/rustdesk-console-web/tree/6156fc4) · [Databk serveur](https://github.com/databk/rustdesk-server/tree/2a16eef) · [Console RustDesk Pro](https://rustdesk.com/docs/en/self-host/rustdesk-server-pro/console/) · [Audit Pro](https://rustdesk.com/docs/en/self-host/rustdesk-server-pro/audit-logs/) · [Ports OSS](https://rustdesk.com/docs/en/self-host/rustdesk-server-oss/install/)
