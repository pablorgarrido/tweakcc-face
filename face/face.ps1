# Aplica ou reverte a cara Copilot, com uma copia de seguranca verificada por SHA-256.
#   face.ps1 -Action Apply | Revert
param(
    [Parameter(Mandatory)][ValidateSet('Apply', 'Revert')][string]$Action,
    [switch]$NoPause
)
$ErrorActionPreference = 'Stop'

$repo = Split-Path $PSScriptRoot -Parent
$claudeDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.claude' }
$tweakDir = if ($env:TWEAKCC_CONFIG_DIR) { $env:TWEAKCC_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.tweakcc' }
$exe = if ($env:TWEAKCC_CC_INSTALLATION_PATH) { $env:TWEAKCC_CC_INSTALLATION_PATH } else { Join-Path $env:USERPROFILE '.local\bin\claude.exe' }
$env:TWEAKCC_CC_INSTALLATION_PATH = $exe
$fragDir = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows Terminal\Fragments\tweakcc-face'
$backup = Join-Path $env:LOCALAPPDATA 'tweakcc-face-backup'
$manifestFile = Join-Path $backup 'manifesto.json'

$files = [ordered]@{
    claude       = $exe
    settings     = Join-Path $claudeDir 'settings.json'
    settingsBak  = Join-Path $claudeDir 'settings.json.tweakcc-face.bak'
    statusline   = Join-Path $claudeDir 'statusline-command.sh'
    tema         = Join-Path $claudeDir 'themes\copilot-face.json'
    fragmento    = Join-Path $fragDir 'copilot.json'
}
$dirs = [ordered]@{ tweakcc = $tweakDir; temas = (Join-Path $claudeDir 'themes'); fragmento = $fragDir; fragmentos = (Split-Path $fragDir -Parent) }

function Get-Sha($p) { if (Test-Path -LiteralPath $p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash } }
function Get-CcVersion($p) { (& $p --version | Select-Object -First 1) }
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

# Um claude.exe em uso nao pode ser sobrescrito, mas pode ser renomeado (o
# atualizador do proprio Claude Code faz o mesmo com claude.exe.old.*). As
# sessoes abertas seguem a correr da copia renomeada; as novas abrem o ficheiro novo.
$sufixoAntigo = '.tweakcc-old-'
function Get-SessoesAbertas { @(Get-Process -Name claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }).Count }

function Remove-CopiasAntigas {
    # Apaga as copias postas de lado numa execucao anterior; as que ainda estao em uso ficam para a proxima.
    Get-ChildItem -LiteralPath (Split-Path $exe -Parent) -Filter "$(Split-Path $exe -Leaf)$sufixoAntigo*" -ErrorAction SilentlyContinue |
        ForEach-Object { try { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction Stop } catch {} }
}

function Copy-SobreEmUso($origem, $destino) {
    try { Copy-Item -LiteralPath $origem $destino -Force -ErrorAction Stop; return } catch {
        if (-not (Test-Path -LiteralPath $destino)) { throw }
    }
    $deLado = "$destino$sufixoAntigo$([DateTimeOffset]::Now.ToUnixTimeMilliseconds())"
    Rename-Item -LiteralPath $destino -NewName (Split-Path $deLado -Leaf)
    try { Copy-Item -LiteralPath $origem $destino -Force -ErrorAction Stop }
    catch { Rename-Item -LiteralPath $deLado -NewName (Split-Path $destino -Leaf); throw }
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
    foreach ($nome in $files.Keys) {
        $destino = $files[$nome]; $o = $m.ficheiros.$nome
        if ($nome -eq 'claude' -and (Test-Path -LiteralPath $destino) -and (Get-CcVersion $destino) -ne $m.versao) {
            Write-Warning "O Claude Code foi atualizado desde a copia ($($m.versao)). A atualizacao ja removeu a cara; o executavel atual fica como esta."
            continue
        }
        if ((Get-Sha $destino) -eq $o.sha) { continue }
        # Guarda a versao atual antes de a substituir (alteracoes feitas depois de aplicar).
        if ($nome -ne 'claude' -and (Test-Path -LiteralPath $destino)) { Copy-Item -LiteralPath $destino (Join-Path $extra $nome) -Force }
        if ($o.existia) { Copy-SobreEmUso (Join-Path $backup $nome) $destino }
        else { Remove-Item -LiteralPath $destino -Force -ErrorAction SilentlyContinue }
        if ((Get-Sha $destino) -ne $o.sha) { $falhas += $destino }
    }
    foreach ($nome in $dirs.Keys) {
        $d = $dirs[$nome]
        if ($m.pastas.$nome -or -not (Test-Path -LiteralPath $d)) { continue }
        if ($nome -eq 'tweakcc' -or -not (Get-ChildItem -LiteralPath $d -Force)) { Remove-Item -LiteralPath $d -Recurse -Force }
    }
    if ($falhas) { throw "Nao ficaram iguais ao original: $($falhas -join ', '). A copia continua em $backup" }
}

try {
    Remove-CopiasAntigas
    $sessoes = Get-SessoesAbertas
    $m = if (Test-Path -LiteralPath $manifestFile) { Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json }

    if ($Action -eq 'Apply') {
        $node = Find-Node
        $env:PATH = "$(Split-Path $node -Parent);$env:PATH"
        if (-not (Test-Path -LiteralPath (Join-Path $repo 'dist\index.mjs'))) { throw "Falta o build. Rode 'npx -y pnpm@10 build' em $repo" }
        # Ja aplicada nesta versao do Claude Code (por exemplo, uma release nova do
        # tweakcc-face): aplica de novo por cima. A copia de seguranca do primeiro
        # Apply continua a ser a do original, para o Revert.
        $reaplicar = [bool]($m -and (Get-CcVersion $exe) -eq $m.versao)
        if ($reaplicar) { Write-Host 'A cara ja estava aplicada: a aplicar de novo (a copia de seguranca do original fica como esta).' }
        elseif ($m) {
            Write-Host 'O Claude Code foi atualizado: a repor o estado original antes de aplicar de novo.'
            Restore-Original $m
        }
        if (-not $reaplicar) {
            if (Test-Path -LiteralPath $backup) {
                $anterior = "$backup-anterior"
                if (Test-Path -LiteralPath $anterior) { Remove-Item -LiteralPath $anterior -Recurse -Force }
                Move-Item -LiteralPath $backup $anterior
            }
            New-Item -ItemType Directory -Force $backup | Out-Null

            Write-Host 'A criar a copia de seguranca...'
            $m = [pscustomobject]@{ versao = (Get-CcVersion $exe); data = (Get-Date -Format s); ficheiros = [ordered]@{}; pastas = [ordered]@{} }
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
            & $node (Join-Path $repo 'dist\index.mjs') --face copilot
            if ($LASTEXITCODE -ne 0) { throw "O tweakcc terminou com o codigo $LASTEXITCODE." }
            # Claude Code 2.1.339+ (compilado, sem JavaScript): a cara vem so das
            # definicoes e o executavel fica como esta, de proposito.
            $estado = Get-Content -LiteralPath (Join-Path $tweakDir 'face.json') -Raw | ConvertFrom-Json
            $soDefinicoes = $estado.binaryPatched -eq $false
            if (-not $soDefinicoes -and (Get-Sha $exe) -eq $m.ficheiros.claude.sha) { throw 'O executavel nao foi alterado.' }
            if ((Get-CcVersion $exe) -ne $m.versao) { throw 'O executavel alterado nao arranca como devia.' }
            Copy-Item (Join-Path $PSScriptRoot 'statusline-command.sh') $files.statusline -Force
            New-Item -ItemType Directory -Force $fragDir | Out-Null
            Copy-Item (Join-Path $PSScriptRoot 'windows-terminal-copilot.json') $files.fragmento -Force
        } catch {
            Write-Warning "Falhou: $_  A repor o original..."
            if ($reaplicar) {
                # So o executavel: settings, theme e status line ficam como estavam,
                # e a copia de seguranca continua a valer para o Revert.
                if ((Get-Sha $exe) -ne $m.ficheiros.claude.sha) { Copy-SobreEmUso (Join-Path $backup 'claude') $exe }
                if ((Get-Sha $exe) -ne $m.ficheiros.claude.sha) { throw "Nao foi aplicado e o claude.exe nao ficou igual ao original. A copia continua em $backup" }
                throw 'Nao foi aplicado. O claude.exe original foi reposto (sem a cara); rode o Apply de novo para tentar outra vez.'
            }
            Restore-Original $m
            Remove-Item -LiteralPath $backup -Recurse -Force   # so chega aqui com o original verificado
            throw 'Nao foi aplicado. O original foi reposto.'
        }
        if ($soDefinicoes) { Write-Host "`nCara aplicada sem alterar o executavel (este Claude Code vem compilado): tema, frase do spinner e um mod que desenha a caixa de boas-vindas. Copia de seguranca em $backup" -ForegroundColor Green }
        else { Write-Host "`nCara aplicada. Copia de seguranca em $backup" -ForegroundColor Green }
        if ($sessoes) { Write-Host "Ha $sessoes sessao(oes) do Claude Code abertas: so mudam de visual quando forem reabertas." }
    }
    else {
        if (-not $m) { throw 'Nao ha copia de seguranca ativa: a cara nao esta aplicada por este atalho.' }
        Write-Host "A repor o estado de $($m.data)..."
        Restore-Original $m
        $guardado = "$backup-anterior"
        if (Test-Path -LiteralPath $guardado) { Remove-Item -LiteralPath $guardado -Recurse -Force }
        Move-Item -LiteralPath $backup $guardado
        Write-Host "`nOriginal reposto e verificado por SHA-256. A copia usada ficou em $guardado" -ForegroundColor Green
        if ($sessoes) { Write-Host "Ha $sessoes sessao(oes) do Claude Code abertas: so mudam de visual quando forem reabertas." }
    }
    $codigo = 0
} catch {
    Write-Host "`nERRO: $_" -ForegroundColor Red
    $codigo = 1
}
if (-not $NoPause) { Read-Host "`nEnter para fechar" | Out-Null }
exit $codigo
