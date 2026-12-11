# Aplica ou reverte a cara Copilot, com copia de seguranca das configuracoes verificada por SHA-256.
#   face.ps1 -Action Apply | Revert [-Target Claude | Antigravity | All]
param(
    [Parameter(Mandatory)][ValidateSet('Apply', 'Revert')][string]$Action,
    [ValidateSet('Claude', 'Antigravity', 'All')][string]$Target = 'All',
    [switch]$NoPause
)
$ErrorActionPreference = 'Stop'

$repo = Split-Path $PSScriptRoot -Parent
$claudeDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.claude' }
$agyDir = if ($env:AGY_CONFIG_DIR) { $env:AGY_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.gemini\antigravity-cli' }
$tweakDir = if ($env:TWEAKCC_CONFIG_DIR) { $env:TWEAKCC_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.tweakcc' }
$exe = if ($env:TWEAKCC_CC_INSTALLATION_PATH) { $env:TWEAKCC_CC_INSTALLATION_PATH } else { Join-Path $env:USERPROFILE '.local\bin\claude.exe' }
if (-not (Test-Path -LiteralPath $exe)) {
    $cmdClaude = Get-Command claude -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmdClaude) { $exe = $cmdClaude.Source }
}
if (Test-Path -LiteralPath $exe) { $env:TWEAKCC_CC_INSTALLATION_PATH = $exe }

$fragDir = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows Terminal\Fragments\tweakcc-face'
$backup = Join-Path $env:LOCALAPPDATA 'tweakcc-face-backup'
$manifestFile = Join-Path $backup 'manifesto.json'

$temClaude = Test-Path -LiteralPath $exe
$temAgy = (Test-Path -LiteralPath $agyDir) -or [bool](Get-Command agy -ErrorAction SilentlyContinue)
$usarClaude = switch ($Target) { 'Claude' { $true } 'Antigravity' { $false } 'All' { $temClaude } }
$usarAgy = switch ($Target) { 'Claude' { $false } 'Antigravity' { $true } 'All' { $temAgy } }

$todosDestinos = [ordered]@{
    settings       = Join-Path $claudeDir 'settings.json'
    settingsBak    = Join-Path $claudeDir 'settings.json.tweakcc-face.bak'
    statusline     = Join-Path $claudeDir 'statusline-command.sh'
    tema           = Join-Path $claudeDir 'themes\copilot-face.json'
    agySettings    = Join-Path $agyDir 'settings.json'
    agySettingsBak = Join-Path $agyDir 'settings.json.tweakcc-face.bak'
    agyStatusline  = Join-Path $agyDir 'tweakcc-face-statusline.mjs'
    agyTitle       = Join-Path $agyDir 'tweakcc-face-title.mjs'
    fragmento      = Join-Path $fragDir 'copilot.json'
}
$todasPastas = [ordered]@{
    tweakcc    = $tweakDir
    temas      = (Join-Path $claudeDir 'themes')
    agy        = $agyDir
    fragmento  = $fragDir
    fragmentos = (Split-Path $fragDir -Parent)
}

$files = [ordered]@{}
if ($usarClaude) {
    foreach ($k in 'settings', 'settingsBak', 'statusline', 'tema') { $files[$k] = $todosDestinos[$k] }
}
if ($usarAgy) {
    foreach ($k in 'agySettings', 'agySettingsBak', 'agyStatusline', 'agyTitle') { $files[$k] = $todosDestinos[$k] }
}
$files['fragmento'] = $todosDestinos['fragmento']

$dirs = [ordered]@{ tweakcc = $tweakDir }
if ($usarClaude) { $dirs['temas'] = $todasPastas['temas'] }
if ($usarAgy) { $dirs['agy'] = $todasPastas['agy'] }
$dirs['fragmento'] = $todasPastas['fragmento']
$dirs['fragmentos'] = $todasPastas['fragmentos']

function Get-Sha($p) { if (Test-Path -LiteralPath $p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash } }
function Save-Manifest($m) { $m | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifestFile }

function Find-Node {
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    # Aberto por um atalho, o PATH herdado pode estar desatualizado: le o do registo.
    $pastas = foreach ($ambito in 'User', 'Machine') { [Environment]::GetEnvironmentVariable('Path', $ambito) -split ';' }
    $pastas += Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Author Software\nvm\.nodejs'
    foreach ($p in $pastas) {
        if (-not $p) { continue }
        $n = Join-Path ([Environment]::ExpandEnvironmentVariables($p)) 'node.exe'
        if (Test-Path -LiteralPath $n) { return $n }
    }
    throw 'Nao encontrei o node.exe. Nada foi alterado.'
}

function Remove-ModBoasVindas {
    # O mod que desenha a caixa de boas-vindas (Claude Code compilado) vive fora
    # dos ficheiros copiados: desinstala-o pelo proprio Claude Code.
    $estado = Join-Path $tweakDir 'face.json'
    if (-not (Test-Path -LiteralPath $estado)) { return }
    if (-not (Get-Content -LiteralPath $estado -Raw | ConvertFrom-Json).welcomeMod) { return }
    if (-not (Test-Path -LiteralPath $exe)) { return }
    & $exe plugin uninstall 'copilot-welcome@tweakcc-face' --scope user *> $null
    & $exe plugin marketplace remove 'tweakcc-face' *> $null
}

function Restore-Original($m) {
    Remove-ModBoasVindas
    $extra = Join-Path $backup 'antes-de-reverter'
    New-Item -ItemType Directory -Force $extra | Out-Null
    $falhas = @()
    foreach ($nome in $m.ficheiros.PSObject.Properties.Name) {
        $destino = $todosDestinos[$nome]; if (-not $destino) { continue }
        $o = $m.ficheiros.$nome
        if ((Get-Sha $destino) -eq $o.sha) { continue }
        # Guarda a versao atual antes de a substituir (alteracoes feitas depois de aplicar).
        if (Test-Path -LiteralPath $destino) { Copy-Item -LiteralPath $destino (Join-Path $extra $nome) -Force }
        if ($o.existia) { Copy-Item -LiteralPath (Join-Path $backup $nome) $destino -Force }
        else { Remove-Item -LiteralPath $destino -Force -ErrorAction SilentlyContinue }
        if ((Get-Sha $destino) -ne $o.sha) { $falhas += $destino }
    }
    foreach ($nome in $m.pastas.PSObject.Properties.Name) {
        $d = $todasPastas[$nome]; if (-not $d) { continue }
        if ($m.pastas.$nome -or -not (Test-Path -LiteralPath $d)) { continue }
        if ($nome -eq 'tweakcc' -or -not (Get-ChildItem -LiteralPath $d -Force)) { Remove-Item -LiteralPath $d -Recurse -Force }
    }
    if ($falhas) { throw "Nao ficaram iguais ao original: $($falhas -join ', '). A copia continua em $backup" }
}

function Remove-BackupExecutavelAntigo {
    foreach ($p in (Join-Path $backup 'claude'), (Join-Path "$backup-anterior" 'claude')) {
        if (Test-Path -LiteralPath $p) {
            Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
        }
    }
}

try {
    Remove-BackupExecutavelAntigo
    $m = if (Test-Path -LiteralPath $manifestFile) { Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json }

    if ($Action -eq 'Apply') {
        if (-not $usarClaude -and -not $usarAgy) {
            throw 'Nao encontrei nem o Claude Code nem o Antigravity CLI.'
        }
        $node = Find-Node
        $env:PATH = "$(Split-Path $node -Parent);$env:PATH"
        if (-not (Test-Path -LiteralPath (Join-Path $repo 'dist\index.mjs'))) { throw "Falta o build. Rode 'npx -y pnpm@10 build' em $repo" }
        # Ja aplicada com os mesmos alvos: aplica de novo por cima.
        # A copia de seguranca do primeiro Apply continua a ser a do original, para o Revert.
        $reaplicar = [bool]($m -and (@($files.Keys | Where-Object { $_ -notin $m.ficheiros.PSObject.Properties.Name }).Count -eq 0))
        if ($reaplicar) { Write-Host 'A cara ja estava aplicada: a aplicar de novo (a copia de seguranca do original fica como esta).' }
        elseif ($m) {
            Write-Host 'A repor o estado anterior antes de criar a nova copia de seguranca.'
            Restore-Original $m
        }
        if (-not $reaplicar) {
            if (Test-Path -LiteralPath $backup) {
                $anterior = "$backup-anterior"
                if (Test-Path -LiteralPath $anterior) { Remove-Item -LiteralPath $anterior -Recurse -Force }
                Move-Item -LiteralPath $backup $anterior
            }
            New-Item -ItemType Directory -Force $backup | Out-Null

            Write-Host 'A criar a copia de seguranca das configuracoes...'
            $m = [pscustomobject]@{ data = (Get-Date -Format s); ficheiros = [ordered]@{}; pastas = [ordered]@{} }
            foreach ($nome in $files.Keys) {
                $sha = Get-Sha $files[$nome]
                if ($sha) {
                    Copy-Item -LiteralPath $files[$nome] (Join-Path $backup $nome)
                    if ((Get-Sha (Join-Path $backup $nome)) -ne $sha) { throw "A copia de $($files[$nome]) nao confere. Nada foi alterado." }
                }
                $m.ficheiros[$nome] = @{ existia = [bool]$sha; sha = $sha }
            }
            foreach ($nome in $dirs.Keys) { $m.pastas[$nome] = Test-Path -LiteralPath $dirs[$nome] }
            Save-Manifest $m
            $m = Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json
        }

        try {
            Write-Host 'A aplicar a cara Copilot...'
            $frase = Join-Path $PSScriptRoot 'spinner.local.txt'
            if (Test-Path -LiteralPath $frase) { $env:TWEAKCC_FACE_SPINNER = (Get-Content -LiteralPath $frase -Raw -Encoding utf8).Trim() }
            $targetCli = if ($usarClaude -and $usarAgy) { 'all' } elseif ($usarAgy) { 'antigravity' } else { 'claude' }
            & $node (Join-Path $repo 'dist\index.mjs') --face copilot --target $targetCli
            if ($LASTEXITCODE -ne 0) { throw "O tweakcc terminou com o codigo $LASTEXITCODE." }

            $soDefinicoes = $false
            if ($usarClaude) {
                $estado = Get-Content -LiteralPath (Join-Path $tweakDir 'face.json') -Raw | ConvertFrom-Json
                $soDefinicoes = $estado.binaryPatched -eq $false
                Copy-Item (Join-Path $PSScriptRoot 'statusline-command.sh') $files.statusline -Force
            }
            New-Item -ItemType Directory -Force $fragDir | Out-Null
            Copy-Item (Join-Path $PSScriptRoot 'windows-terminal-copilot.json') $files.fragmento -Force
        } catch {
            Write-Warning "Falhou: $_"
            if ($reaplicar) { throw $_ }
            Write-Warning 'A repor o original...'
            Restore-Original $m
            Remove-Item -LiteralPath $backup -Recurse -Force   # so chega aqui com o original verificado
            throw 'Nao foi aplicado. O original foi reposto.'
        }
        if ($usarClaude -and $soDefinicoes) { Write-Host "`nCara aplicada no Claude Code sem alterar o executavel (este Claude Code vem compilado): tema, frase do spinner e um mod que desenha a caixa de boas-vindas." -ForegroundColor Green }
        elseif ($usarClaude) { Write-Host "`nCara aplicada no Claude Code." -ForegroundColor Green }
        if ($usarAgy) { Write-Host "Cara aplicada no Antigravity CLI (colorScheme: terminal + statusLine + title)." -ForegroundColor Green }
        Write-Host "Copia de seguranca das configuracoes em $backup" -ForegroundColor Green
    }
    else {
        if (-not $m) { throw 'Nao ha copia de seguranca ativa: a cara nao esta aplicada por este atalho.' }
        Write-Host "A repor o estado de $($m.data)..."
        Restore-Original $m
        $guardado = "$backup-anterior"
        if (Test-Path -LiteralPath $guardado) { Remove-Item -LiteralPath $guardado -Recurse -Force }
        Move-Item -LiteralPath $backup $guardado
        Write-Host "`nOriginal reposto e verificado por SHA-256. A copia usada ficou em $guardado" -ForegroundColor Green
    }
    $codigo = 0
} catch {
    Write-Host "`nERRO: $_" -ForegroundColor Red
    $codigo = 1
}
if (-not $NoPause) { Read-Host "`nEnter para fechar" | Out-Null }
exit $codigo
