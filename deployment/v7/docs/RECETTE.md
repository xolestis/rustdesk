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

Pour utiliser les images CI, vérifier les empreintes des fichiers avec Get-FileHash et SHA256SUMS. Se placer sur le commit qui correspond aux images, puis exécuter docker load -i .\sindora-images.tar.gz depuis le dossier contenant le fichier. L’action Up remplace l’étape Build dans ce parcours. L’option Build -NoCache force une reconstruction. L’action Key utilise docker cp. Commencer dans un profil de navigateur LAB neuf si une ancienne version utilisait déjà cette origine. La console s’ouvre sur http://192.168.10.161:21114, compte databk et mot de passe généré par LAB.

| Champ RustDesk standard 1.5.3 | Valeur |
|---|---|
| Serveur ID | 192.168.10.161:21116 |
| Relais | 192.168.10.161:21117 |
| Serveur API | http://192.168.10.161:21120 |
| Clé | Clé publique LAB V7 |

La sonde NAT utilise 21115/TCP. HBBS utilise 21116/TCP et UDP. HBBR utilise 21117/TCP. Limiter ces ports au réseau de test. Pour tester passkeys et fournisseurs d’identité, arrêter le projet et activer TLS avec les mêmes ports.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Stop
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Tls -LabIp 192.168.10.161
Import-Certificate -FilePath '.\deployment\v7\.lab\cert.cer' -CertStoreLocation 'Cert:\CurrentUser\Root'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Up
```

Importer le certificat public uniquement sur les postes et dans le magasin de confiance du client de test. Saisir https://192.168.10.161:21120 dans RustDesk et ouvrir https://192.168.10.161:21114 dans le navigateur. Les ports natifs et la clé publique RustDesk sont distincts du certificat TLS. Le certificat expire après 30 jours. Retirer sa confiance après la recette et protéger .lab par les ACL Windows.

1. Configurer deux clients standards sur des postes de test sans compiler. Vérifier les deux ID, la présence HBBS, le heartbeat et les infos système en Équipements.
2. Créer deux groupes d’équipements, un par entreprise. Affecter par lot. Donner à un technicien un rôle limité à un seul groupe et confirmer l’affichage du seul périmètre. Ajouter alias et tags dans le carnet, notes techniques dans la fiche.
3. Depuis la fiche destination, ouvrir le client installé. Accepter le bureau distant et fermer. Vérifier que le client indique P2P et que l’audit d’autorisation et l’audit de fin apparaissent. Observer la portée des deux sources. Refaire en forçant le relais via le client ou en filtrant uniquement les échanges directs entre les deux postes.
4. Sur les deux parcours, transférer un fichier test dans les deux sens. Vérifier nom, taille et sens déclarés, puis l’arrivée effective sur le poste destinataire. Comparer à un transfert annulé. Actions Logs pour diagnostiquer une absence.
5. Scanner le QR TOTP dans Microsoft Authenticator. Vérifier l’activation, la reconnexion, puis la politique obligatoire avec un deuxième compte. Garder un compte administrateur LAB distinct pour les tests de récupération. Vérifier la rétention et exporter les journaux.
6. Arrêter V7 avec l’action Stop et conserver ses volumes. Redémarrer une version précédente uniquement si ses ports sont libres.

[Client RustDesk 1.5.3](https://github.com/rustdesk/rustdesk/releases/tag/1.5.3)
