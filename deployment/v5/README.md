# RustDesk Sindora V5 — qualification LAB

La V5 associe la console Sindora, le backend Databk et les serveurs natifs Databk 1.1.1. Utiliser un poste de LAB isolé et deux clients de test. La qualification de production reste conditionnée à la recette Windows et aux résultats de sécurité.

| Composant | Version et identité |
| --- | --- |
| Web | Databk 1.8.0, commit `6156fc44`, personnalisé par `patches/frontend.patch` |
| Backend | Databk 1.12.0, commit `049f342e`, personnalisé par `patches/backend.patch` |
| HBBS et HBBR | Databk 1.1.1, index OCI `9f0950d5…`, image amd64 `3a08d13e…` |
| V4.2 | Console OSS et serveur officiel 1.1.16, projet Compose indépendant |

Les identités complètes sont dans [sources.lock](sources.lock). Les binaires HBBS/HBBR amd64 de l’image correspondent octet pour octet à l’archive de la release 1.1.1. Le label OCI référence `b8387fe`. Le commit de release ajoute le numéro de version et les changelogs au même code natif. HBBS et HBBR doivent provenir du même digest. Le HEAD serveur Databk examiné modifie le protocole privé entre HBBS et HBBR.

## Installer et vérifier sur Windows 11

Télécharger l’artefact du workflow V5 associé au commit cloné et vérifier le SHA-256 de `sindora-images.tar.gz` avec `SHA256SUMS`. Le pipeline peut joindre les images LAB alors que son étape de sécurité est en échec. Vérifier aussi la conclusion de l’étape d’intégration. Si les images ne sont pas disponibles, construire le kit depuis le checkout comme indiqué plus bas. Le build place l’archive dans `deployment/v5/artifacts`.

Depuis la racine du dépôt V5, avec Docker Desktop en mode conteneurs Linux, adapter l’adresse et le chemin d’archive.

```powershell
.\deployment\v5\lab.ps1 -LabIp 192.168.10.161 -ImageArchive C:\Temp\sindora-images.tar.gz
```

```powershell
.\deployment\v5\lab.ps1 -Action Check
```

Le script affiche l’adresse web, les ports clients et la clé publique LAB. Ouvrir la console sur le port 21225 avec l’utilisateur initial `databk`. Lire `ADMIN_PASSWORD` dans `deployment/v5/.lab-private/lab.env` sur le poste de LAB. Changer ce mot de passe après la connexion et utiliser le TOTP pour le compte de test. Restreindre au sous-réseau LAB les règles entrantes 21215/TCP, 21216/TCP+UDP, 21217/TCP et 21225/TCP. L’option `-StandardPorts`, réservée à la première installation, utilise 21115 à 21117 sur une adresse dédiée si la recette du remappage échoue.

La gestion de serveur est configurée par Compose, via les paramètres explicitement ajoutés au backend Sindora. Le frontend ne reçoit aucun secret de gestion. Le backend publie la configuration masquée à l’administrateur et refuse sa modification par l’API. L’API HBBS écoute sur son interface de gestion privée. HBBS génère et conserve l’identité signée. HBBR suit le démarrage amont sans générer une seconde paire de clés. La clé publique du serveur sert à vérifier son identité côté client. Docker autorise les gestionnaires du moteur à lire les variables des conteneurs. Garder l’accès Docker réservé aux administrateurs.

Pour arrêter la V5 et conserver ses volumes.

```powershell
.\deployment\v5\lab.ps1 -Action Stop
```

## Paramétrer les deux clients de test

| Réglage RustDesk | Valeur exemple |
| --- | --- |
| Serveur ID | `192.168.10.161:21216` |
| Serveur relais | `192.168.10.161:21217` |
| Serveur API | `http://192.168.10.161:21225` |
| Clé | Clé publique HBBS affichée par `lab.ps1 -Action Check` |

Sur un client standard Windows et un poste technique dédiés, vérifier les deux modes de connexion. Pour le client Assistance Sindora, utiliser une copie LAB à configuration réglable ou un poste de test sur lequel la configuration LAB est autorisée. Vérifier d’abord les ports client réellement utilisés.

1. Confirmer la présence des deux appareils et de leurs informations système, puis fermer un client et constater la transition hors ligne.
2. Établir une session directe et consigner son type et les événements de connexion et transfert. La déconnexion via la page d’audit est une demande transmise au prochain heartbeat. Une session P2P dépend de la coopération du client.
3. Forcer le relais sur le client de test. Observer la session dans **Serveurs › Sessions**, demander sa fermeture et confirmer la fin sur le client et la disparition de la session côté relais. Une réponse de fermeture acceptée est asynchrone.
4. Désactiver un appareil de test et vérifier le ban côté HBBS et le refus d’une nouvelle connexion native. Réactiver et vérifier le retour d’une connexion. L’état de la fiche, le résultat HBBS et la propagation à HBBR se contrôlent séparément.
5. Supprimer un appareil de test. Contrôler le tombstone et l’absence de réapparition après heartbeat. Vérifier le retrait éventuel de l’ID du registre HBBS. Restaurer via **Appareils supprimés**, puis vérifier le heartbeat et la connexion.
6. Tester le compte technicien, les rôles de groupe, les carnets partagés et personnels, les stratégies sur le poste et l’historique. Vérifier que les données hors périmètre sont refusées. Effectuer l’essai client Sindora et l’essai LAN/WAN seulement avec les chemins de test prévus.

Pour le trafic entrant, 21120 et 3000 restent internes. Le client navigateur, le générateur et les mises à jour automatiques sont retirés de l’application. Les télémétries publiques heartbeat, sysinfo et audit dépendent du client. Le proxy limite le débit par IP et la taille des corps. Les journaux côté service constituent la source pour les événements de gestion. La télémétrie client seule ne suffit pas à attester une connexion.

## Construire et retrouver les sources

Depuis un checkout propre, exécuter sous Bash avec un moteur Docker Linux.

```bash
bash deployment/v5/build.sh
```

Le build enregistre les identifiants et les empreintes dans `deployment/v5/artifacts`. Les images frontend/backend portent le commit Git du kit. L’image native reste épinglée à son digest. Les bases Node/Nginx sont épinglées et les mises à jour APK sont résolues au moment du build. Conserver les tarballs d’images, les identifiants et les SBOM pour reproduire un déploiement à l’identique. Les mises à jour passent par un nouveau build suivi d’une validation complète.

`bash deployment/v5/build.sh --sources-only` génère le code source correspondant, avec les arbres amont, leurs licences, le sous-module serveur, les lockfiles, les modifications, les assets et les scripts du kit. Le footer fournit le téléchargement de la même archive. Les dépendances tierces restent référencées par les lockfiles et les notices amont. Conserver le code source correspondant à chaque version distribuée et le mettre à disposition des utilisateurs qui interagissent avec la console. Voir aussi [Maintenance et migration](MAINTENANCE.md).
