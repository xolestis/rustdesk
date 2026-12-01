[CmdletBinding()]
param(
    [ValidateSet('Install', 'Check', 'Stop')][string] $Action = 'Install',
    [string] $LabIp,
    [switch] $StandardPorts,
    [string] $ImageArchive
)
$ErrorActionPreference = 'Stop'
$project = 'sindora-v5-lab'
$privateDir = Join-Path $PSScriptRoot '.lab-private'
$settingsPath = Join-Path $privateDir 'lab.env'
$lockPath = Join-Path $PSScriptRoot 'sources.lock'
$composePath = Join-Path $PSScriptRoot 'compose.yml'
$windows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT

function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker a échoué (code $LASTEXITCODE)." }
}

function Invoke-Compose {
    Invoke-Docker compose --project-name $project --env-file $lockPath --env-file $settingsPath --file $composePath @args
}

function New-RandomHex {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}

function Read-Settings {
    $values = @{}
    foreach ($line in [IO.File]::ReadAllLines($settingsPath)) {
        if ($line -notmatch '^([A-Z0-9_]+)=([a-zA-Z0-9.]+)$' -or $values.ContainsKey($Matches[1])) {
            throw 'Le fichier de configuration LAB est invalide.'
        }
        $values[$Matches[1]] = $Matches[2]
    }
    return $values
}

function Assert-LocalAddress([string] $Address) {
    $parsed = $null
    if ($Address -notmatch '^([0-9]{1,3}\.){3}[0-9]{1,3}$' -or
        -not [Net.IPAddress]::TryParse($Address, [ref]$parsed) -or
        $parsed.IPAddressToString -ne $Address -or $Address -eq '0.0.0.0') {
        throw 'Indique une adresse IPv4 locale explicite pour le LAB.'
    }
    $addresses = [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
        ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
        ForEach-Object { $_.Address.IPAddressToString }
    if ($Address -ne '127.0.0.1' -and $addresses -notcontains $Address) {
        throw "L’adresse $Address n’est pas configurée sur ce poste."
    }
}

function Write-Settings([string] $Address, [string] $Tag) {
    if (-not (Test-Path -LiteralPath $privateDir)) {
        New-Item -ItemType Directory -Path $privateDir | Out-Null
    }
    if ($windows) {
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        & icacls $privateDir '/inheritance:r' '/grant:r' "*${sid}:(OI)(CI)F" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Impossible de protéger le dossier des secrets LAB.' }
    } else {
        & chmod 700 -- $privateDir
        if ($LASTEXITCODE -ne 0) { throw 'Impossible de protéger le dossier des secrets LAB.' }
    }
    $base = 21216
    if ($StandardPorts) { $base = 21116 }
    $temporary = Join-Path $privateDir ([Guid]::NewGuid().ToString('N'))
    try {
        [IO.File]::WriteAllLines($temporary, [string[]]@(
            "LAB_IP=$Address", "LAB_NAT_PORT=$($base - 1)", "LAB_ID_PORT=$base",
            "LAB_RELAY_PORT=$($base + 1)", "V5_IMAGE_TAG=$Tag",
            "JWT_SECRET=$(New-RandomHex)", "ADMIN_PASSWORD=$(New-RandomHex)",
            "SERVER_MANAGEMENT_TOKEN=$(New-RandomHex)"
        ), [Text.UTF8Encoding]::new($false))
        if (-not $windows) {
            & chmod 600 -- $temporary
            if ($LASTEXITCODE -ne 0) { throw 'Impossible de protéger les secrets LAB.' }
        }
        [IO.File]::Move($temporary, $settingsPath)
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
}

function Test-Stack {
    $running = @(Invoke-Compose ps --services --status running)
    foreach ($service in @('backend', 'web', 'hbbs', 'hbbr')) {
        if ($running -notcontains $service) { throw "Service LAB inactif ($service)." }
    }
    Invoke-Compose exec -T web nginx -t
    Invoke-Compose exec -T backend node /app/sindora-verify.mjs
    $url = "http://$($settings.LAB_IP):21225"
    $probe = Invoke-WebRequest -UseBasicParsing -Uri "$url/api/login-options" -TimeoutSec 10
    if ($probe.StatusCode -ne 200) { throw 'Réponse HTTP inattendue de la console.' }
    Write-Host "Console $url | ID $($settings.LAB_IP):$($settings.LAB_ID_PORT) | Relais $($settings.LAB_IP):$($settings.LAB_RELAY_PORT)"
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop ou Docker Engine est requis.' }
Invoke-Docker compose version | Out-Null
if ((Invoke-Docker info --format '{{.OSType}}').Trim() -ne 'linux') {
    throw 'Utilise le moteur Docker Linux.'
}
$managedKeys = @('LAB_IP','LAB_NAT_PORT','LAB_ID_PORT','LAB_RELAY_PORT','V5_IMAGE_TAG','JWT_SECRET','ADMIN_PASSWORD','SERVER_MANAGEMENT_TOKEN','SERVER_IMAGE')
foreach ($key in $managedKeys) {
    if ($null -ne [Environment]::GetEnvironmentVariable($key, 'Process')) {
        throw "Une variable d’environnement ($key) écraserait la configuration LAB."
    }
}

if ($Action -eq 'Install') {
    $commit = (& git -C $PSScriptRoot rev-parse HEAD)
    if ($LASTEXITCODE -ne 0 -or $commit -notmatch '^[a-f0-9]{40}$') { throw 'Exécute le script depuis le dépôt Git V5.' }
    if (-not (Test-Path -LiteralPath $settingsPath)) {
        if (-not $LabIp) { throw "Indique -LabIp avec l’IPv4 du poste LAB lors de la première installation." }
        Assert-LocalAddress $LabIp
        Write-Settings $LabIp $commit.Substring(0, 12)
    }
}
if (-not (Test-Path -LiteralPath $settingsPath)) { throw 'Installe le LAB avant cette opération.' }
$settings = Read-Settings
foreach ($name in @('JWT_SECRET', 'ADMIN_PASSWORD', 'SERVER_MANAGEMENT_TOKEN')) {
    if ($settings[$name] -notmatch '^[a-f0-9]{64}$') { throw "Secret LAB absent ou invalide ($name)." }
}
if ($Action -ne 'Stop') {
    Assert-LocalAddress $settings.LAB_IP
    if ($LabIp -and $LabIp -ne $settings.LAB_IP) { throw "L’IP demandée diffère de la configuration LAB conservée." }
    if ($StandardPorts -and $settings.LAB_ID_PORT -ne '21116') { throw 'Le LAB utilise déjà les ports remappés.' }
}
Invoke-Compose config --quiet

switch ($Action) {
    'Check' { Test-Stack }
    'Stop' { Invoke-Compose stop }
    'Install' {
        if ($settings.V5_IMAGE_TAG -ne $commit.Substring(0, 12)) { throw 'Les images LAB configurées appartiennent à un autre commit.' }
        if ($ImageArchive) { Invoke-Docker image load --input (Resolve-Path -LiteralPath $ImageArchive).Path }
        foreach ($image in @('sindora-console-backend', 'sindora-console-web')) {
            $revision = Invoke-Docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "${image}:$($settings.V5_IMAGE_TAG)"
            if ($revision -ne $commit) { throw "L’image $image ne correspond pas au commit courant." }
        }
        $before = @(Invoke-Compose ps --services --status running)
        if ($windows -and $before.Count -eq 0) {
            $tcpPorts = @(21225, [int]$settings.LAB_NAT_PORT, [int]$settings.LAB_ID_PORT, [int]$settings.LAB_RELAY_PORT)
            $binds = @('0.0.0.0', '::', $settings.LAB_IP)
            $tcpBusy = Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in $tcpPorts -and $_.LocalAddress -in $binds }
            $udpBusy = Get-NetUDPEndpoint | Where-Object { $_.LocalPort -eq [int]$settings.LAB_ID_PORT -and $_.LocalAddress -in $binds }
            if ($tcpBusy -or $udpBusy) { throw 'Un port LAB demandé est déjà occupé.' }
        }
        try {
            Invoke-Compose up -d --wait --wait-timeout 110
            Test-Stack
        } catch {
            $failure = $_
            $started = @(@(Invoke-Compose ps --services --status running) | Where-Object { $before -notcontains $_ })
            if ($started.Count -gt 0) { Invoke-Compose stop @started }
            throw $failure
        }
        Write-Host "Compte initial databk. Mot de passe dans ADMIN_PASSWORD du fichier $settingsPath."
    }
}
