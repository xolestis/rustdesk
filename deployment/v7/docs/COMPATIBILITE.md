# Audit préalable de compatibilité

Base Databk épinglée à la paire déjà compilée en V5. V5 et V4.2 montrent le coût des adaptations au fork. V6 et V6.1 apportent la lecture SQLite, OnlineRequest et l'observation du contrat client 1.5.3. La V7 s'appuie sur leur collecteur, avec l'interface et les services Databk.

| Capacité | Dépendance constatée | Classe et adaptation |
|---|---|---|
| Dashboard, statistiques, profils, utilisateurs, rôles, groupes et actions groupées | React/Umi/Ant Design, NestJS et RBAC Databk | Direct. Conserver les pages et services |
| Entreprises | Groupes d'équipements, règles RBAC et carnets Databk | Direct. Utiliser un groupe par client |
| Alias, notes, tags, filtres, fiches, CSV | Fiches et carnets Databk | Direct. L'alias et les tags appartiennent aux carnets |
| Carnets personnels et partagés | Modules locaux et API de comptes RustDesk | Direct pour la console. Synchronisation à qualifier sur client authentifié |
| OIDC, LDAP, passkeys, TOTP, SMTP | Modules d'authentification Databk. TLS et fournisseur externe au besoin | Direct pour le code. Qualification de chaque fournisseur distincte |
| Inventaire et présence indépendante | SQLite HBBS et OnlineRequest natif, comparaison de présence Databk | Adaptation ciblée. Le collecteur transmet une projection en lecture seule |
| Sysinfo et heartbeat | API cliente HTTP Databk, table peers. Le sysinfo initial refuse un ID absent de peers | Adaptation ciblée. Amorcer la fiche à partir du registre OSS avant le premier heartbeat |
| Connexions, transferts et alarmes | DTO audit et repositories Databk. Client envoyé depuis le poste contrôlé | Adaptation ciblée du contrat HTTP 1.5.3 et des libellés de provenance |
| Disconnexion par heartbeat, stratégies | Commandes reçues via l'API cliente, indépendantes du relais. Ne pas assimiler à une commande HBBS/HBBR | Conserver les modules. Tester prérequis, droits et effet client séparément |
| Bannissement protocolaire, libération d'ID, administration à chaud du relais, coupure serveur | API Databk /v1 de gestion et contrôle de relais, absentes d'OSS 1.1.16 | Mécanisme serveur absent |
| Client Web distant Databk | Client Umi distinct, jetons Web, options de routage, WebSockets HBBS/HBBR | Non qualifié sur ce LAB. Ports 21118/21119 indisponibles dans le plan. Le client installé reste le parcours testé |
| Générateur de client | Service de build externe Databk et paramètres de distribution | Non qualifié et hors mission. Le LAB configure un client standard précompilé |
| Mise à jour intégrée | Programme de mise à jour et packaging Databk, qui peut remplacer la distribution adaptée | Incompatible avec ce packaging. Mise à jour reproductible par les deux commits, patches et images |
| RustDesk Pro | Référence commerciale publique pour groupes, permission d'accès et audits | Ne remplace aucun composant, aucune licence contournée |

La recette Windows V6.1 a observé des demandes et aucun transfert. Les captures n'établissent pas l'origine du défaut. Les contrôles prioritaires sont l'adresse API configurée sur le poste contrôlé, la visibilité de POST sur 21120, les codes HTTP, la présence de l'ID dans SQLite puis Databk, et l'obtention d'une réponse 200 vide. Vérifier les deux postes et le transport. Le clic sur un lien natif n'écrit pas dans le journal des connexions Databk.

[Databk backend](https://github.com/databk/rustdesk-console/tree/049f342) · [Databk Web](https://github.com/databk/rustdesk-console-web/tree/6156fc4) · [Documentation Pro](https://rustdesk.com/docs/en/self-host/rustdesk-server-pro/) · [Journalisation Pro](https://rustdesk.com/docs/en/self-host/rustdesk-server-pro/audit-logs/)
