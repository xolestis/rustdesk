# Recette V7 sur Windows 11

Docker Desktop en conteneurs Linux et Git for Windows. Utiliser uniquement des postes de test. Vérifier les stacks existantes dans Docker Desktop et arrêter les projets qui occupent les ports, sans suppression de leurs volumes. Garder V7 dans un dossier indépendant.

```powershell
Set-Location D:\
git clone --branch v7-databk-native https://github.com/xolestis/rustdesk.git 'D:\rustdesk-v7-lab'
Set-Location 'D:\rustdesk-v7-lab'
$lab = Resolve-Path '.\deployment\v7\lab.ps1'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Configure -LabIp 192.168.10.161
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Build
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Up
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Status
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Key
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Password
```

Si tu charges l’archive d’images, vérifie son SHA-256 avec Get-FileHash, utilise le commit des images, puis docker load -i suivi de l’action Up. Build -NoCache force la reconstruction. L’action Key utilise docker cp. La console s’ouvre sur http://192.168.10.161:21114, compte databk et mot de passe généré par LAB.

| Champ RustDesk standard 1.5.3 | Valeur |
|---|---|
| Serveur ID | 192.168.10.161:21116 |
| Relais | 192.168.10.161:21117 |
| Serveur API | http://192.168.10.161:21120 |
| Clé | Clé publique LAB V7 |

La sonde NAT utilise 21115/TCP. HBBS utilise 21116/TCP et UDP. HBBR utilise 21117/TCP. Restreindre les ports au réseau de test. Pour tester les passkeys, OIDC ou des comptes soumis à TLS, termin­er TLS avec un proxy LAB et un certificat approuvé sur les mêmes deux ports hôte. Adapter Nginx et V7_WEB_SCHEME à HTTPS. Garder les ports natifs. Le Compose livré démarre en HTTP sur une IP explicitement choisie. Utiliser des secrets et données de test.

1. Configurer deux clients standards sur des postes de test sans compiler. Vérifier les deux ID, la présence HBBS, le heartbeat et les infos système en Équipements.
2. Créer deux groupes d’équipements, un par entreprise. Affecter par lot. Donner à un technicien un rôle limité à un seul groupe et confirmer l’affichage du seul périmètre. Ajouter alias et tags dans le carnet, notes techniques dans la fiche.
3. Depuis la fiche destination, ouvrir le client installé. Accepter le bureau distant et fermer. Vérifier que le client indique P2P et que l’audit d’autorisation et l’audit de fin apparaissent. Observer la portée des deux sources. Refaire en forçant le relais via le client ou en filtrant uniquement les échanges directs entre les deux postes.
4. Sur les deux parcours, transférer un fichier test dans les deux sens. Vérifier nom, taille et sens déclarés, puis l’arrivée effective sur le poste destinataire. Comparer à un transfert annulé. Actions Logs pour diagnostiquer une absence.
5. Scanner le QR TOTP dans Microsoft Authenticator. Vérifier l’activation, la reconnexion, puis la politique obligatoire avec un deuxième compte. Garder un compte administrateur LAB distinct pour les tests de récupération. Vérifier la rétention et exporter les journaux.
6. Arrêter V7 avec l’action Stop et conserver ses volumes. Redémarrer une version précédente uniquement si ses ports sont libres.

[Client RustDesk 1.5.3](https://github.com/rustdesk/rustdesk/releases/tag/1.5.3)
