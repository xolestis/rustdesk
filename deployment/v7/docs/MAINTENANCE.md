# Maintenance, mise à jour et sauvegarde

## Sources

Les commits Databk sont verrouillés dans sources.lock. Le frontend reste une application Umi qui utilise Ant Design Pro. Le backend garde NestJS, TypeORM, la base et ses migrations Databk. Le build assemble les sources complètes dans une archive proposée depuis le pied de page AGPL. L’archive contient les licences et mentions amont, les scripts de compilation, les sources patchées et les adaptations. Elle ne contient pas les clés ou bases LAB. Le build ne récupère pas le fork serveur.

| Fichiers | Comportement ajusté | Motivation |
|---|---|---|
| Frontend config, manifest, login, footer et thèmes | Logos Sindora, couleurs, français, lien vers le code correspondant | Identité, licence, composants conservés |
| Frontend routes, app, modèle Web, build PWA | Entrées d’admin du fork, client Web, générateur et auto-mise à jour écartés. Cache des réponses API désactivé | Leurs transports et chaîne de distribution sont distincts. Évite une lecture cross-compte du cache |
| Colonnes équipements et pages d’audit | Présence HBBS séparée de la présence API. Provenance des audits explicitée | Mesures et déclarations ont des sens différents |
| Backend application.ts et modules Databk | Origine du LAB exacte, routes compatibles et validation Nest conservées | Contrôle d’origine, API standard à 21120 |
| Contrôleurs heartbeat, sysinfo et audit | Admission cohérente au registre, réponses RustDesk. Fichiers minimisés | Évite les équipements fantômes et les retries 1.5.3 générés par une réponse incorrecte |
| Adaptateur OSS et collecteur | Transaction SQLite read-only pour ID et UUID natif. Sondage OnlineRequest. Fiches Databk créées sans toucher à HBBS. Les appareils supprimés restent archivés | Réutilise les entités Databk, évite une deuxième base métier |
| Settings et suppressions de fiche | Préférences françaises en nouveau LAB, désactivation des demandes de ban et de libération d’ID | Délimite les effets réels d’OSS |
| Patches de dépendances réutilisés de V5 | Correctifs et versions npm verrouillées, déclaration des modifications dans le lockfile | Empreinte CI et mises à jour reproductibles |

Le registre natif et la projection sont séparés du volume des clés. Seul l’exporteur lit le registre. Il n’a pas de réseau. Le backend non privilégié reçoit les projections en lecture seule et n’a pas accès aux ports natifs ou au socket Docker. Le collecteur reprend V6 OnlineRequest, santé TCP et lecture filtrée. CaptureNativeLogs collecte les deux services LAB dans le dossier dédié. La console Databk expose ses audits d’applications. Elle ne fournit pas une vue d’administration centrale complète des logs HBBS/HBBR avec ce profil.

La table peers Databk conserve les propriétés, groupes, notes et référentiels. Le registre de projection vérifie la fraîcheur. Une collision ID/UUID est ignorée à l’import plutôt que de rattacher l’équipement d’une autre entreprise. Une attribution manuelle reste requise. Les secrets TOTP sont soumis au modèle et à la sélection des champs Databk. Le volume et ses sauvegardes doivent rester protégés. Databk n’expose pas dans ce profil de jeu de codes de secours ni de réinitialisation administrative documentée. Qualifier la voie de récupération avec un second propriétaire LAB. Le mécanisme MFA de Databk est conservé.

## Sauvegarde et retour

Sauvegarder avant une mise à jour. Sous PowerShell, sur le PC LAB uniquement.

```powershell
docker exec sindora-v7-lab-backend-1 node /app/backup.mjs save /data/rustdesk-console.db /data/backup-lab.sqlite
docker cp sindora-v7-lab-backend-1:/data/backup-lab.sqlite .\backup-lab.sqlite
docker exec sindora-v7-lab-backend-1 node /app/backup.mjs restore /data/backup-lab.sqlite /data/restored-lab.sqlite
```

La dernière commande valide la restauration dans un fichier neuf, sans substituer la base active. Pour un retour, arrêter la V7, garder le volume actuel, remettre la copie autonome sous rustdesk-console.db dans un nouveau volume de qualification, avec le même propriétaire UID 1000, puis démarrer les images correspondant au schéma. Maintenir les secrets LAB dans un canal distinct et faire tourner la clé JWT après un incident ou une reprise qui doit invalider les sessions antérieures. Les clés et données natives RustDesk sont dans des volumes indépendants.

Pour mettre Databk à jour, sauvegarder, créer une branche de travail, verrouiller une paire frontend/backend et appliquer les patches avec git apply --check. Résoudre chaque conflit dans le checkout amont, régénérer le patch, réexécuter les migrations sur une copie et revalider les tableaux de bord, les permissions et le contrat du client précompilé. Construire depuis un commit propre. Vérifier les labels de révision et SHA256SUMS. Pour revenir, redémarrer les images précédentes et leur sauvegarde avant migration. Garder les anciennes branches et projets Compose.
