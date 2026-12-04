# Volta a por a cara Copilot depois de uma atualizacao do Claude Code.
#   atualizar.ps1
#
# Corre-se a mao, quando a cara desaparece (cada atualizacao do Claude Code a tira).
#  1. Tenta aplicar a cara (cara.ps1). Se resultar, acabou.
#  2. Se algum patch falhar, vai buscar ao projeto original (skrabe/tweakcc-fixed,
#     remote "upstream") o que ele mudou desde a ultima sincronizacao, so nos
#     ficheiros que este projeto partilha com ele (os que chocam com as mudancas
#     deste projeto ficam como estao), e as versoes novas das dependencias. Faz build, lint e testes e tenta outra vez.
#  3. Se resultar, mostra o que mudou e pergunta se grava o commit, se envia
#     para o GitHub e se publica uma release nova. Se nao resultar, desfaz tudo.
# Os patches "face-*" so existem aqui: o original nao os corrige. Se forem eles
# a falhar, abra o Claude Code neste repositorio e peca para os ajustar.
param([switch]$SemPausa)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
. (Join-Path $PSScriptRoot 'dev.ps1')
Set-Location $repo

$exe = if ($env:TWEAKCC_CC_INSTALLATION_PATH) { $env:TWEAKCC_CC_INSTALLATION_PATH } else { Join-Path $env:USERPROFILE '.local\bin\claude.exe' }
$manifesto = Join-Path $env:LOCALAPPDATA 'tweakcc-face-backup\manifesto.json'
$baseFile = Join-Path $PSScriptRoot 'upstream-base.txt'

function Invoke-Cara {
    & (Join-Path $PSScriptRoot 'cara.ps1') -Acao Aplicar -SemPausa
    $LASTEXITCODE -eq 0
}

function Update-PackageJson($upstreamRev, $ccVersao) {
    # Adota a versao do original das dependencias que os dois tem; regista a
    # versao do Claude Code em que a cara foi verificada. Escreve o que mudou.
    $js = Join-Path ([IO.Path]::GetTempPath()) 'tweakcc-face-deps.cjs'
    Set-Content -LiteralPath $js -Value @'
const { execFileSync } = require('child_process');
const fs = require('fs');
const [rev, cc] = process.argv.slice(2);
const me = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const out = [];
if (rev) {
  const up = JSON.parse(execFileSync('git', ['show', `${rev}:package.json`], { encoding: 'utf8' }));
  for (const [k, v] of Object.entries(me.dependencies ?? {})) {
    const novo = up.dependencies?.[k];
    if (novo && novo !== v) { me.dependencies[k] = novo; out.push(`${k} ${v} -> ${novo}`); }
  }
}
if (cc && me.supportedClaudeCode !== cc) { out.push(`supportedClaudeCode ${me.supportedClaudeCode} -> ${cc}`); me.supportedClaudeCode = cc; }
fs.writeFileSync('package.json', JSON.stringify(me, null, 2) + '\n');
console.log(out.join('\n'));
'@
    $r = & node $js $upstreamRev $ccVersao
    if ($LASTEXITCODE -ne 0) { throw 'Falhou a atualizar o package.json.' }
    $r
}

function Build-Tudo {
    Invoke-Pnpm install
    Invoke-Pnpm build
}

try {
    $ccVersao = (& $exe --version | Select-Object -First 1) -replace '\s.*$', ''
    Write-Host "Claude Code $ccVersao em $exe"
    if (Test-Path -LiteralPath $manifesto) {
        $m = Get-Content -LiteralPath $manifesto -Raw | ConvertFrom-Json
        if (((& $exe --version | Select-Object -First 1)) -eq $m.versao) {
            Write-Host 'A cara ja esta aplicada nesta versao. Nada a fazer.' -ForegroundColor Green
            $codigo = 0; return
        }
    }

    Write-Host "`n== 1. Aplicar com o codigo atual" -ForegroundColor Cyan
    Build-Tudo
    if (Invoke-Cara) { Write-Host "`nCara aplicada. Nao foi preciso mudar nada." -ForegroundColor Green; $codigo = 0; return }

    Write-Host "`n== 2. Procurar correcoes no projeto original" -ForegroundColor Cyan
    Assert-ArvoreLimpa
    Invoke-Git fetch -q upstream
    $base = (Get-Content -LiteralPath $baseFile -Raw).Trim()
    $novo = (git rev-parse upstream/main).Trim()
    if ($base -eq $novo) {
        throw "O original nao mudou desde a ultima sincronizacao ($($novo.Substring(0,7))). Se falharam os patches face-*, ajuste-os aqui; se nao, espere que o original acompanhe o Claude Code $ccVersao."
    }
    git log --oneline "$base..$novo" | Select-Object -First 15 | ForEach-Object { "  $_" }

    $mudados = @(git diff --name-only $base $novo -- src | Where-Object { Test-Path -LiteralPath $_ })
    $tocados = @($mudados + 'package.json', 'pnpm-lock.yaml', 'face/upstream-base.txt')
    $ok = $false
    try {
        # Ficheiro a ficheiro: os que este projeto reescreveu (types.ts,
        # patches/index.ts...) costumam chocar e ficam como estao; os patches e
        # o leitor do binario, iguais aos do original, entram limpos.
        $diff = Join-Path ([IO.Path]::GetTempPath()) 'tweakcc-face-upstream.diff'
        $entrou = @(); $ficou = @()
        foreach ($f in $mudados) {
            Invoke-Git diff --binary "--output=$diff" $base $novo -- $f
            & git apply --3way $diff 2>$null
            if ($LASTEXITCODE -eq 0) { $entrou += $f }
            else { $ficou += $f; & git reset -q -- $f; & git checkout -q HEAD -- $f }
        }
        & git reset -q -- @mudados 2>$null
        if ($entrou) { Write-Host "Trazido do original: $($entrou -join ', ')" }
        if ($ficou) { Write-Host "Ficou como estava (choca com as mudancas deste projeto): $($ficou -join ', ')" -ForegroundColor Yellow }
        if (-not $mudados) { Write-Host 'O original nao mudou nenhum ficheiro que este projeto use.' }
        $deps = Update-PackageJson $novo $ccVersao
        if ($deps) { Write-Host "Dependencias e versao:`n$($deps -join "`n")" }

        Write-Host "`n== 3. Build, lint, testes e aplicar outra vez" -ForegroundColor Cyan
        Build-Tudo
        Invoke-Pnpm lint
        Invoke-Pnpm test
        if (-not (Invoke-Cara)) { throw 'Mesmo com as correcoes do original a cara nao aplica (patches que falharam acima). Se forem face-*, ajuste-os aqui.' }
        Set-Content -LiteralPath $baseFile -Value $novo
        $ok = $true
    } finally {
        if (-not $ok) {
            Write-Warning 'A desfazer as mudancas no repositorio...'
            & git reset -q -- @tocados
            & git checkout -q HEAD -- @tocados
            Build-Tudo
        }
    }

    Write-Host "`nCara aplicada com as correcoes do original." -ForegroundColor Green
    git --no-pager diff --stat
    if (Read-Sim 'Gravar commit?') {
        Use-PnpmShim
        Invoke-Git add -A -- @tocados
        Invoke-Git commit -q -m "chore: sincroniza com o tweakcc-fixed $($novo.Substring(0,7)) para o Claude Code $ccVersao"
        if (Read-Sim 'Enviar para o GitHub?') { Invoke-Git push -q }
        if (Read-Sim 'Publicar uma release nova (para as outras maquinas)?') { & (Join-Path $PSScriptRoot 'release.ps1') }
    } else { Write-Host 'As mudancas ficaram por gravar no repositorio.' }
    $codigo = 0
} catch {
    Write-Host "`nERRO: $_" -ForegroundColor Red
    $codigo = 1
} finally {
    if (-not $SemPausa) { Read-Host "`nEnter para fechar" | Out-Null }
}
exit $codigo
