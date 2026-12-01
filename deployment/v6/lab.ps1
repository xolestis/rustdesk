[CmdletBinding()]
param(
    [ValidateSet('Configure','Build','Up','Down','Stop','Logs','WatchLogs','Key','Password','Status','Tls')]
    [string]$Action = 'Up',
    [string]$LabIp = '127.0.0.1',
    [ValidateRange(1,65535)][int]$WebPort = 21226,
    [ValidateRange(1,65535)][int]$ApiPort = 21227,
    [ValidateRange(1,65535)][int]$NatPort = 22215,
    [ValidateRange(1,65535)][int]$IdPort = 22216,
    [ValidateRange(1,65535)][int]$RelayPort = 22217,
    [switch]$Https,
    [switch]$NoCache
)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $git = (Get-Command git.exe -ErrorAction Stop).Source
    $gitRoot = Split-Path (Split-Path $git)
    $gitBash = Join-Path $gitRoot 'bin\bash.exe'
    if (!(Test-Path $gitBash)) { throw 'Git Bash introuvable dans Git for Windows.' }
    if ($Action -in 'Configure','Tls') {
        $ip = [Net.IPAddress]::Parse($LabIp)
        if ($ip.AddressFamily -ne 'InterNetwork' -or
            $LabIp -notmatch '^(127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$') {
            throw 'Saisis une IPv4 privée du PC LAB ou 127.0.0.1.'
        }
        if ($NatPort -ne ($IdPort - 1) -or $RelayPort -ne ($IdPort + 1)) {
            throw 'Conserve les ports NAT, ID et relais consécutifs (ID - 1, ID, ID + 1).'
        }
        if ((@($WebPort,$ApiPort,$NatPort,$IdPort,$RelayPort) | Sort-Object -Unique).Count -ne 5) { throw 'Ports du LAB en conflit.' }
        if ($Action -eq 'Tls') {
            New-Item -ItemType Directory -Force .lab | Out-Null
            if ((Test-Path .lab/cert.pem) -or (Test-Path .lab/tls-key.pem)) { throw 'Le LAB possède déjà des fichiers TLS. Préserve-les avant de changer de certificat.' }
            & $gitBash -c "umask 077; MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:3072 -nodes -days 30 -sha256 -subj '/CN=Sindora V6.1 LAB' -addext 'subjectAltName=IP:$LabIp' -addext 'extendedKeyUsage=serverAuth' -keyout .lab/tls-key.pem -out .lab/cert.pem && openssl x509 -in .lab/cert.pem -outform DER -out .lab/cert.cer"
            if ($LASTEXITCODE -ne 0) { throw 'La génération du certificat LAB a échoué.' }
            $Https = $true
        }
        New-Item -ItemType Directory -Force .lab | Out-Null
        $scheme = if ($Https) { 'https' } else { 'http' }
        if ($Https -ne ((Test-Path .lab/cert.pem) -and (Test-Path .lab/tls-key.pem))) { throw 'La configuration doit correspondre aux fichiers TLS du LAB.' }
        @(
            "V61_BIND_IP=$LabIp", "V61_LAB_LAN=1",
            "V61_WEB_PORT=$WebPort", "V61_API_EXTERNAL_PORT=$ApiPort",
            "V61_NAT_PORT=$NatPort", "V61_ID_PORT=$IdPort", "V61_RELAY_PORT=$RelayPort",
            "V6_ORIGIN=${scheme}://${LabIp}:$WebPort", "V61_API_ORIGIN=${scheme}://${LabIp}:$ApiPort",
            "V61_RELAY_ADVERTISE=${LabIp}:$RelayPort"
        ) | Set-Content -Encoding ascii .lab/network.env
        Write-Output "Console ${scheme}://${LabIp}:$WebPort"
        Write-Output "API ${scheme}://${LabIp}:$ApiPort"
    } elseif ($Action -eq 'Build') {
        if ($NoCache) { & $gitBash ./build-images.sh --no-cache } else { & $gitBash ./build-images.sh }
        if ($LASTEXITCODE -ne 0) { throw "Échec de la compilation Docker (code $LASTEXITCODE)." }
    } elseif ($Action -eq 'Key') {
        $path = Join-Path $PSScriptRoot '.lab\id_ed25519.pub'
        & docker cp sindora-v61-oss-lab-hbbs-oss-1:/root/id_ed25519.pub $path
        if ($LASTEXITCODE -ne 0) { throw 'Impossible de lire la clé publique du LAB.' }
        Get-Content $path
    } elseif ($Action -eq 'Password') {
        Get-Content .lab/admin_password
    } else {
        $command = @{ Up='up'; Down='down'; Stop='stop'; Logs='logs'; WatchLogs='watch-logs'; Status='ps' }[$Action]
        & $gitBash ./lab.sh $command
        if ($LASTEXITCODE -ne 0) { throw "Échec de l'action $Action (code $LASTEXITCODE)." }
    }
}
finally { Pop-Location }
