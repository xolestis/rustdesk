# Démarrage et recette sur le PC LAB Windows 11

Docker Desktop en mode conteneurs Linux et Git for Windows. Ouvrir PowerShell. Le client standard 1.5.3 se prend depuis la publication officielle. La V6.1 tient dans un projet Compose dédié dans D:\rustdesk-v6.1-lab et crée ses propres clés. Les sous-réseaux et postes de test doivent être isolés des postes et identifiants de production.

## Arrêter la V6 et préparer la V6.1

Si le projet V6 occupe 21226 et 22215–22217, contrôler le nom de ses conteneurs et arrêter exactement ceux de ce projet. Aucun volume n’est effacé.

```powershell
$old = @(docker ps --filter 'label=com.docker.compose.project=sindora-v6-oss-lab' -q)
if ($old.Count) { docker stop $old }
Set-Location D:\
git clone --branch v6.1-oss-native https://github.com/xolestis/rustdesk.git 'D:\rustdesk-v6.1-lab'
Set-Location 'D:\rustdesk-v6.1-lab'
$lab = Resolve-Path '.\deployment\v6\lab.ps1'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Configure -LabIp 192.168.10.161
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Build
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Up
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Status
```

Si tu utilises l’archive CI, fais le checkout du SHA de l’archive et passe la commande suivante à la place de l’action Build. Les deux images portent ce SHA.

```powershell
# Renseigner le répertoire où tu as extrait l'archive CI
$images = 'D:\Téléchargements\sindora-v61-images.tar.gz'
(Get-FileHash -Algorithm SHA256 $images).Hash.ToLower()
docker load -i $images
```

Comparer le hash avec SHA256SUMS. Pour confirmer l’image lancée, inspecter org.opencontainers.image.revision de l’image avec docker image inspect. Pour forcer une reconstruction, utiliser l’action Build -NoCache. Les noms des deux images sont sindora-v61-web et sindora-v61-collector.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Password
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Key
```

Ouvrir http://192.168.10.161:21226 et se connecter avec admin et le mot de passe affiché localement. L’action Key utilise docker cp sur le conteneur HBBS officiel et ne lit que la clé publique. Lancer l’action WatchLogs dans un deuxième PowerShell pour rafraîchir la capture des deux journaux durant la recette.

## Réseau et HTTPS

Le mode HTTP LAN est explicite et exige une IPv4 privée et une origine exacte. Utiliser uniquement des comptes et fichiers de test, depuis un réseau isolé. Pour le MFA et une recette TLS, créer un certificat du LAB avec SAN IP. Si le LAB HTTP est déjà démarré, arrêter la V6.1 avant le changement.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Stop
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Tls -LabIp 192.168.10.161
Import-Certificate -FilePath '.\deployment\v6\.lab\cert.pem' -CertStoreLocation 'Cert:\CurrentUser\Root'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Up
```

Importe le certificat public uniquement sur les postes LAB concernés et dans le magasin de l’identité qui exécute le client. Si le service client utilise un autre magasin, vérifier sa confiance ou commencer en mode portable. Les URL deviennent https://192.168.10.161:21226 et https://192.168.10.161:21227. Le certificat expire après 30 jours. Retirer sa confiance à la fin de la recette. Conserver la clé TLS dans le répertoire LAB avec ACL Windows restreintes. Garder la synchronisation horaire sur le PC et le téléphone. Si les ports sont occupés, Configure et Tls acceptent -WebPort, -ApiPort, -NatPort, -IdPort et -RelayPort. Les trois ports RustDesk hôte doivent rester consécutifs dans l’ordre NAT, ID, relais. Aucun besoin de GitHub CLI ni de distribution WSL supplémentaire.

## Deux clients standards

1. Sur deux postes de test, dans RustDesk 1.5.3, ouvrir Paramètres > Réseau > Serveur ID/Relais. Saisir serveur ID 192.168.10.161:22216, relais 192.168.10.161:22217, serveur API http://192.168.10.161:21227 (ou HTTPS si choisi), et la clé publique LAB. Ne pas renseigner d’adresse de production. Vérifier que les deux clients indiquent qu’ils sont prêts.
2. Sur Équipements, vérifier les deux ID, leur présence native et les dates système déclarées. Si l’ID apparaît mais la machine ou la version manque, vérifier l’API, le schéma HTTP/HTTPS, la confiance TLS, l’adresse de publication et le service local RustDesk. Le nom de la version doit provenir d’un champ reçu.
3. Créer deux entreprises, affecter chaque poste par lot ou individuellement, renommer un poste et écrire une note. Créer un technicien affecté à la première entreprise. Dans un profil navigateur séparé, vérifier qu’il voit uniquement les équipements et l’historique autorisés. Faire une recherche par alias, client et ID. Tester l’archivage puis la réactivation depuis le filtre d’archives.
4. Depuis la fiche destination, cliquer Ouvrir RustDesk. Vérifier la demande dans Prises en main. Si Windows n’a aucun gestionnaire natif installé pour rustdesk://, saisir manuellement l’ID dans le client standard pour la suite. Accepter une prise en main de test, noter l’icône ou le statut de transport du client, puis fermer. Vérifier l’arrivée de la déclaration d’autorisation et de fin. Si le client annonce une connexion directe, aucun événement HBBR corrélé n’est attendu. L’historique peut afficher des événements séparés et la date de réception de fin. Le clic doit rester une demande.
5. Pour tester le relais, utiliser une option de forçage du relais dans le client standard si disponible, ou faire l’essai sur deux segments LAB où les connexions directes entre postes sont bloquées tout en gardant les ports HBBS/HBBR autorisés. Confirmer le transport dans le client, puis l’appairage et la fermeture du flux dans Journaux / HBBR. Ne jamais déduire P2P de la seule absence de journal HBBR.
6. Sur chaque transport, envoyer un fichier de test dans les deux sens dans la fenêtre Transfert de fichiers. Comparer les noms, tailles et sens déclarés. Confirmer manuellement l’arrivée effective sur le poste. Une annulation reste un cas utile pour vérifier que la console n’affiche pas « réussi ». Un test presse-papiers fichier est distinct et dépend de la plateforme.
7. En HTTPS, Paramètres > Activer le MFA. Ajouter dans Microsoft Authenticator un compte de type Autre compte, scanner le QR et saisir le premier code. Garder les codes de secours hors de la console. Déconnecter et tester un code courant, sa réutilisation, puis un code de secours deux fois. Tester la politique obligatoire avec un deuxième compte. Vérifier les traces de MFA et la révocation.
8. Exporter le CSV par entreprise et source. Tester la sauvegarde et la restauration dans un fichier neuf selon Maintenance. Consigner ce qui a été réellement vu, les dates, le transport et les éventuels événements manquants.

## Arrêt, retour V6 et reprise

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $lab -Action Stop
$old = @(docker ps -a --filter 'label=com.docker.compose.project=sindora-v6-oss-lab' -q)
if ($old.Count) { docker start $old }
```

Éviter de démarrer deux variantes sur les mêmes ports. V6 et V6.1 ont des volumes indépendants. Pour la configuration de client, revenir aux paramètres de son environnement de test lorsqu’on change de serveur et de clés.

[Client RustDesk 1.5.3](https://github.com/rustdesk/rustdesk/releases/tag/1.5.3) · [Configuration officielle](https://rustdesk.com/docs/en/self-host/client-configuration/)
