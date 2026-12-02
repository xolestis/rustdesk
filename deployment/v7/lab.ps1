[CmdletBinding()]
param(
    [ValidateSet('Configure','Tls','Build','Up','Stop','Status','Key','Password','Logs','CaptureNativeLogs')]
    [string]$Action = 'Up',
    [string]$LabIp = '127.0.0.1',
    [switch]$NoCache
)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if ($Action -in 'Configure','Tls') {
        $ip = [Net.IPAddress]::Parse($LabIp)
        if ($ip.AddressFamily -ne 'InterNetwork' -or
            $LabIp -notmatch '^(127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$') {
            throw 'Saisir une adresse IPv4 privée du PC LAB ou 127.0.0.1.'
        }
        New-Item -ItemType Directory -Force .lab | Out-Null
        $scheme = 'http'
        if ($Action -eq 'Tls') {
            if ((Test-Path .lab/cert.pem) -or (Test-Path .lab/tls-key.pem)) { throw 'Le LAB possède déjà une paire TLS.' }
            $gitExe = (Get-Command git.exe -ErrorAction Stop).Source
            $bashExe = Join-Path (Split-Path (Split-Path $gitExe)) 'bin\bash.exe'
            & $bashExe -c "umask 077; MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:3072 -nodes -days 30 -sha256 -subj '/CN=Sindora V7 LAB' -addext 'subjectAltName=IP:$LabIp' -addext 'extendedKeyUsage=serverAuth' -keyout .lab/tls-key.pem -out .lab/cert.pem && openssl x509 -in .lab/cert.pem -outform DER -out .lab/cert.cer"
            if ($LASTEXITCODE -ne 0) { throw 'Échec de la génération du certificat LAB.' }
            $scheme = 'https'
        }
        @("V7_LAB_IP=$LabIp","V7_WEB_SCHEME=$scheme") | Set-Content -Encoding ascii '.lab/network.env'
        Write-Output "Console ${scheme}://${LabIp}:21114 | API ${scheme}://${LabIp}:21120"
        return
    }
    if ($Action -eq 'Password') { Get-Content .lab/admin; return }
    if ($Action -eq 'Key') {
        $path = Join-Path $PSScriptRoot '.lab\id_ed25519.pub'
        & docker cp sindora-v7-lab-hbbs-1:/root/id_ed25519.pub $path
        if ($LASTEXITCODE -ne 0) { throw 'Clé publique LAB indisponible.' }
        Get-Content $path
        return
    }
    $git = (Get-Command git.exe -ErrorAction Stop).Source
    $gitBash = Join-Path (Split-Path (Split-Path $git)) 'bin\bash.exe'
    if (!(Test-Path $gitBash)) { throw 'Git Bash introuvable.' }
    if ($Action -eq 'Build') {
        if ($NoCache) { & $gitBash ./build.sh --no-cache } else { & $gitBash ./build.sh }
    } else {
        $command = @{ Up='up'; Stop='stop'; Status='ps'; Logs='logs'; CaptureNativeLogs='native-logs' }[$Action]
        & $gitBash ./lab.sh $command
    }
    if ($LASTEXITCODE -ne 0) { throw "Échec de l'action $Action (code $LASTEXITCODE)." }
}
finally { Pop-Location }
