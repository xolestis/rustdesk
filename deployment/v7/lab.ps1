[CmdletBinding()]
param(
    [ValidateSet('Configure','Build','Up','Stop','Status','Key','Password','Logs','CaptureNativeLogs')]
    [string]$Action = 'Up',
    [string]$LabIp = '127.0.0.1',
    [switch]$NoCache
)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if ($Action -eq 'Configure') {
        $ip = [Net.IPAddress]::Parse($LabIp)
        if ($ip.AddressFamily -ne 'InterNetwork' -or
            $LabIp -notmatch '^(127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$') {
            throw 'Saisir une adresse IPv4 privée du PC LAB ou 127.0.0.1.'
        }
        New-Item -ItemType Directory -Force .lab | Out-Null
        "V7_LAB_IP=$LabIp" | Set-Content -Encoding ascii '.lab/network.env'
        Write-Output "Console http://${LabIp}:21114 | API http://${LabIp}:21120"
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
