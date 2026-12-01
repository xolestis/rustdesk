# Console Sindora V6.1 OSS Native

Interface de supervision et gestion de parc du LAB. RustDesk Server OSS officiel 1.1.16 reste le plan de signalisation et de relais. Une API HTTP séparée reçoit les déclarations du client standard RustDesk 1.5.3. Les paramètres du client se saisissent à la main. Aucun EXE à compiler. Cette branche est réservée au LAB.

| Documentation | Contenu |
|---|---|
| [Déploiement et recette](docs/RECETTE-WINDOWS.md) | PowerShell, Docker Desktop, deux clients, P2P, relais, fichiers, MFA |
| [Comparatif](docs/COMPARATIF.md) | Databk, Pro, V4.2, V5, V6 et V6.1, dépendances |
| [Protocole client](docs/API-CLIENT.md) | Routes, schémas, confidentialité et limites de preuve |
| [Maintenance](docs/MAINTENANCE.md) | Architecture, droits, schéma, migration, mises à jour, sauvegarde et retour |
| [Cahier des charges](docs/PERIMETRE.md) | Critères d’acceptation |
| [Qualification](docs/QUALIFICATION.md) | Preuves et contrôles restants |
| [Changelog et roadmap](docs/CHANGELOG.md) | Évolutions et suite proposée |

Pour lancer les tests locaux npm ci, npm run build et npm test dans ce dossier. Le workflow v61-oss-native publie le code correspondant, deux images Linux amd64, les sommes SHA-256, l’intégration sur OSS officiel, Trivy et deux SBOM. Réutiliser la branche v6-oss-native pour la V6.
