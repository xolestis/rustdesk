# Qualification et deux revues

Le workflow V6.1 regroupe compilation, tests Node, intégration des conteneurs OSS, test Chromium et scan des images/sources. Les tests de laboratoire enregistrent des pairs synthétiques et un flux TCP réel relayé par HBBR. Les messages HTTP reproduisent le contrat du client. Une réussite de ce scénario ne prouve ni une session graphique RustDesk entre deux postes ni l’émission effective d’un audit par un client Windows.

## Revue 1

La revue des contrats a identifié les distinctions nécessaires entre autorisation, transport et fin, et le retour 200 vide attendu pour l’audit. Le code a été corrigé pour n’inférer ni durée de session ni réussite de transfert, distinguer la portée client et l’instant d’affectation, et retirer les champs non nécessaires. La première exécution a détecté un conflit de bundle ESM avec qrcode. Les dépendances serveur sont maintenant installées et conservées dans l’image web avec leurs notices, et l’image collecteur en reste indépendante. Le test d’affectation avec notes multilignes a détecté une validation trop stricte. La correction distingue les notes des champs sur une ligne.

## Revue 2

Revalidation de la cohérence du journal et des affectations, de la séparation des deux ports et des sessions, de l’absence de clés natives ou socket Docker, des limites d’API, des doublons, des conflits de déclarations, du nettoyage des métadonnées et du cycle TOTP. Le test de migration reproduit un fichier SQLite V6 et vérifie que le retour V6 repose sur sa sauvegarde ou son volume indépendant.

## Recette humaine

Deux clients standards Windows dans un réseau isolé, parcours graphique direct et relayé, transfert réel, comportement de Windows pour rustdesk:// et scan de QR dans Microsoft Authenticator. Exécuter RECETTE-WINDOWS.md et consigner les observations du client. Les fonctions de serveur fork, l’enforcement de droits natifs et les transferts prouvés par le seul serveur OSS ne font pas partie des capacités V6.1.

La deuxième revue a détecté un risque de divulgation indirecte de l’ID d’un pair d’une autre entreprise dans l’export et dans la recherche. Les valeurs sont masquées pour les techniciens sans droit sur ce pair. La recherche technicien limite les champs indexés et le test vérifie l’export et la recherche.

Le scénario Linux de CI télécharge et vérifie l’AppImage officielle 1.5.3 avant d’exécuter son service dans un environnement Xvfb jetable. Il vise l’inscription native, la présence et les véritables trames sysinfo et heartbeat. Le scénario de connexion P2P, relais et transfert graphique complet demeure la recette des deux postes Windows. Le runner local refuse les sockets Unix utilisées par l’IPC du client standard.

Une seconde lecture du script PowerShell a trouvé une vérification universelle de LASTEXITCODE, qui pouvait faire échouer Configure ou Password quand aucune commande native n’était exécutée. Le contrôle est désormais limité aux appels natifs. Le test TLS exécute les deux écouteurs et vérifie le cookie Secure, la confiance dans le certificat du LAB et le cloisonnement des routes.

La relecture HTTP a ajouté un refus des requêtes typiques de navigateur à l’écouteur client. Le test vérifie ce refus sans toucher aux requêtes natives. Le certificat public de LAB est aussi exporté en DER pour l’import Windows.

Le paquet Debian du client nécessitait une bibliothèque PulseAudio absente du runner. Le workflow utilise maintenant l’AppImage officielle, dont les bibliothèques nécessaires sont livrées avec le binaire, et vérifie son SHA-256 et sa version avant le test.
