# Cahier des charges V6.1

La V6.1 part de la V6 qualifiée au commit 647a175. LAB isolé Windows 11 / Docker Desktop, client standard RustDesk 1.5.3 précompilé, saisie manuelle des quatre paramètres. Source native unique HBBS/HBBR officiels 1.1.16. Production Eridan et installations précédentes hors périmètre.

| Ordre | Critère d'acceptation | Preuve |
|---|---|---|
| 1 | Entreprises, affectations, fiches, visibilité par entreprise | API, SQLite, navigateur et deux comptes distincts |
| 2 | Historique, notes, provenance explicite | Clic, événements natifs filtrés et télémétrie déclarative distincts |
| 3 | Journaux persistants, filtres, pagination, CSV et rétention | Tests des limites, des droits et des exports |
| 4 | Déclaration de transfert et métadonnées minimisées | Schéma réel et essais avec fichiers de test |
| 5 | TOTP, QR, récupération, obligation et révocation | Tests automatisés puis scan dans une application standard |
| Transverse | API cliente dédiée et collecteur OSS autonome | Contrats 1.5.3, tests de panne et de cloisonnement |
| Exploitation | Images, Compose, PowerShell, migrations, reprise, comparatif et recette | CI épinglée, checksums et rapport de qualification |

Un transfert ou une session déclarée doit rester distinct d'une preuve indépendante. Un ID natif n'authentifie personne. Le PC LAB cible valide la prise en main P2P et relayée, le transfert et Microsoft Authenticator.
