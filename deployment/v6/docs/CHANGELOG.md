# V6.1 et suite du produit

- Espaces entreprise, affectation simple/groupée, filtres, fiches, alias, notes et droits techniciens par entreprise.
- Historique durable avec demandes console, déclarations client et observations natives, notes opérateur et export CSV.
- API 1.5.3 de télémétrie, métadonnées des transferts et alarmes, sans dépendance au fork.
- MFA TOTP et secours, profils techniciens enrichis, sidebar responsive et projet Compose LAB LAN/HTTPS dédié.
- Migration SQLite v1 vers v2, compatibilité de lecture des sauvegardes V6 et vérification de restauration.

| Suite | Condition |
|---|---|
| Tags, carnets personnels et vue d’activité agrégée | Étendre les permissions et conserver la provenance par entreprise |
| Alertes, suivi explicite de la disponibilité et rotation des secrets | Définir les usages de notification, le traitement des traces et la charge |
| SSO OIDC, intégration Entra et rôles plus granulaires | Ajouter la validation de jeton, l’accès d’urgence et l’isolation de l’autorisation. Examiner Databk ou un proxy OIDC maintenu |
| Synchronisation des carnets et stratégies | Reproduire les appels client authentifiés, les DTO et les options protégées du client. Qualifier les effets et l’administration des groupes |
| Sessions actives et transfert confirmé | Exige preuve cliente vérifiable et constat de fin réel. Le heartbeat et les déclarations de fichier seuls ne suffisent pas |
| Client web distant | Vérifier le client, licence, WSS, accès proxy à 21118/21119 et limites de sécurité OSS |
| Bannissement protocolaire, coupure serveur et libération d’ID | Exige un mécanisme d’administration du serveur modifié ou une autre stratégie autorisée. Hors OSS 1.1.16 |
| Production | Projet séparé avec autorisation. Éventuel nouveau client avec API préconfigurée distinct d'une recette de la console |
