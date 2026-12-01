# Qualification et deux revues V6

## Audit 1 · Architecture, données et compteurs

Le scénario Linux en espace de noms à boucle locale tournait sur les binaires officiels HBBS/HBBR 1.1.16 identiques à l’image épinglée. L’inventaire a découvert deux ID via SQLite, sans API client. Le statut d’un pair est passé hors ligne à l’expiration de sa présence native pendant qu’un autre restait en ligne. Le relais TCP est resté opérationnel avant, pendant et après les sondes. Le journal a montré l’appairage et le passage hors ligne. Les rôles, la révocation d’un technicien, la création de groupes/carnets et les contrôles d’origine ont passé.

La première restauration a échoué. Le fichier créé par la sauvegarde héritait du mode WAL. La correction convertit la copie en base autonome avec journal DELETE, vérifie l’intégrité avant publication et effectue la vérification des fichiers annexes avant l’ouverture en restauration.

Le contrôle Chromium a détecté que le DOM recevait des tableaux au lieu des éléments des groupes, des carnets et des comptes. Le rendu déplie désormais les éléments et le contrôle couvre les trois vues. Le premier workflow a également repéré un chemin d’archivage Git résolu depuis le mauvais dossier. La commande d’archivage part maintenant de la racine du dépôt.

## Audit 2 · Sécurité et non-régression

La lecture du registre a été éprouvée avec un writer SQLite et une transaction non validée. La projection a exclu la colonne de clés et la transaction non validée. Les accès par symlink et les fichiers trop grands ont été refusés. Les tests de journalisation vérifient que l’export ne reprend pas les champs sensibles ni les lignes opaques. Le backend revérifie le statut administrateur après un traitement asynchrone et révoque les sessions lors d’un changement de mot de passe, de rôle ou d’état.

La sauvegarde et la restauration publient par lien atomique depuis un dossier privé. La restauration sur une destination neuve vérifie la présence des données de groupe et l’absence de sessions restaurées. Le workflow publie les résultats du build, les inspections runtime, l’intégration réelle et les rapports Trivy. Utiliser les rapports de la révision de l’image qualifiée. Une alerte élevée ou critique sur les composants V6 bloque le contrôle de sécurité. L’image OSS officielle épinglée est un élément distinct, reproduit sans modification en LAB. Les alertes propres à Eridan restent à traiter dans son propre périmètre.

L’intégration Docker a détecté que Compose refuse un secret de type `environment` sur un conteneur dont la racine est en lecture seule. La console reçoit maintenant un secret de type `file`, en lecture seule et depuis le dossier privé du LAB. Le contrôle vérifie les montages attendus, le réseau de chaque conteneur et l’absence du secret dans les variables du conteneur.

La sonde HTTP interne fixe explicitement l’en-tête `Host` via `node:http`. Elle atteint le port interne en passant le même contrôle d’origine que la requête d’un navigateur sur le port publié.

La recette automatisée vérifie des trames et du trafic de relais réels avec des pairs synthétiques. Le lien de prise en main est vérifiable dans Chromium. Le comportement du gestionnaire associé à l’EXE Sindora, la session graphique Windows et les chemins LAN/WAN sont à mesurer sur des postes de test. L’étude API client ne valide pas les EXE propriétaires du parc.

[Registre SQLite OSS 1.1.16](https://github.com/rustdesk/rustdesk-server/blob/73523b31cfd25d77dee862e6fc9f5e1fb5e485ef/src/database.rs) · [Protocole présence](https://github.com/rustdesk/rustdesk-server/blob/73523b31cfd25d77dee862e6fc9f5e1fb5e485ef/src/rendezvous_server.rs#L785) · [Qualification V5 de référence](https://github.com/xolestis/rustdesk/actions/runs/46609873806)
