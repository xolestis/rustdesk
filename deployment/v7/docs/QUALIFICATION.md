# Qualification et deux audits

## Audit 1 — Architecture, fonctionnalités et conformité

La paire Databk est identique à la base amont de V5. La construction applique des patches, reprend tous ses modules compatibles, garde son stockage et son RBAC et n’embarque pas un frontend V6. La revue a trouvé deux incompatibilités pour les rapports du client 1.5.3. Sysinfo échoue avant la création de la fiche et les audits 1.5.3 attendent une enveloppe HTTP vide. Le registre natif permet l’admission et la création de fiche avant heartbeat. Les audits continuent à être stockés par Databk et le corps de la réponse est vide. Les risques de réinterprétation du poste technicien et du résultat des transferts ont conduit aux libellés de provenance.

## Audit 2 — Visuel et sécurité

Le script compare onze pages ou états réellement rendus dans Chromium, par paire Databk amont et Sindora. Les deux frontends compilés interrogent un backend Databk de LAB commun pour contrôler les données d’entrée. Les captures avec appareils et audits utilisent des données synthétiques de LAB. Il vérifie présence des composants, absence de débordement à 1 440 × 1 000, nombre de champs du formulaire utilisateur, routes et erreurs JS. La revue a détecté le lien OpenAPI lié au drapeau CI et des préférences anglaises restaurées par le backend. Les corrections portent sur le vrai mode de développement et la préférence de langue, laissée configurable. Les libellés de provenance du tableau de bord se replient dans les cartes existantes. Les tests frontaux conservent les assertions de droits Web et vérifient désormais que la page distante ne fait pas partie du profil OSS. Les builds Web comparatifs doivent être exécutés après toute variation des patches.

La revue a séparé par port les routes clientes et les routes des administrateurs, refusé les requêtes navigateur sur l’entrée cliente, limité les requêtes et retiré le cache PWA des réponses API. Les détails d’alarme opaques et les chemins complets des transferts sont écartés. Aucune opération de ban ou libération native n’est proposée par le profil OSS. Le premier scan a relevé Nginx et la dépendance transitive tar. Le build épingle l’image officielle Nginx 1.30.8 et tar 8.0.5. Les bibliothèques et images sont scannées par Trivy. Voir le résumé du workflow associé à l’archive d’images.

## Niveaux de preuve

- Les scripts d’intégration enregistrent un pair synthétique sur le vrai OSS officiel et envoient les trames HTTP de test du contrat. Les entrées d’audits ainsi créées sont des fixtures.
- Le test AppImage utilise le client Linux officiel 1.5.3 sans compilation. Le test vérifie l’enregistrement, sysinfo avec nom de machine et OS, la version 1.5.3 et le heartbeat. Un test graphique séparé tente la mise en relation de deux profils Linux.
- La qualification Linux Desktop exige une surface X11 et une session D-Bus accessibles à chaque profil. Le test standard d’inventaire et de l’API cible le processus de service. Les prises en main P2P et relayées entre deux clients Windows, les transferts réels et leur annulation, un rôle technicien sur deux entreprises et Microsoft Authenticator restent les points de recette. Ne pas déduire un résultat de transfert des métadonnées reçues.
- La récupération MFA Databk sans le second facteur, les fournisseurs OIDC/LDAP/SMTP, les passkeys, la synchronisation client des carnets et les stratégies font l’objet de qualifications distinctes.

## Changelog

V7 rétablit Databk Web et NestJS, applique la DA Sindora, sépare l’API cliente et ajoute l’admission native OSS et les diagnostics de provenance. Le LAB dispose d’un projet Compose dédié et reprend les ports 21114 à 21117 et 21120. Les branches précédentes et Eridan sont hors livraison.
