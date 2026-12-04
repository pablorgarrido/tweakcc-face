# Publica uma release no GitHub com o pacote pronto a instalar noutra maquina:
#   npm i -g https://github.com/<owner>/tweakcc-face/releases/latest/download/tweakcc-face.tgz
#
#   release.ps1            # sobe a versao (0.1.0 -> 0.1.1) se a atual ja tiver release
#   release.ps1 -Version 0.2.0
param([string]$Version)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
. (Join-Path $PSScriptRoot 'dev.ps1')
Set-Location $repo

Assert-ArvoreLimpa
$origem = Get-OrigemRepo
$branch = (git branch --show-current).Trim()
$atual = (Get-PackageJson).version

if (-not $Version) {
    & gh release view "v$atual" -R $origem *> $null
    if ($LASTEXITCODE -eq 0) {
        $p = $atual.Split('.'); $p[2] = [int]$p[2] + 1; $Version = $p -join '.'
    } else { $Version = $atual }
}
& gh release view "v$Version" -R $origem *> $null
if ($LASTEXITCODE -eq 0) { throw "A release v$Version ja existe em $origem." }

Invoke-Pnpm install
Invoke-Pnpm lint
Invoke-Pnpm test
if ($Version -ne $atual) {
    & npm version $Version --no-git-tag-version | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm version falhou.' }
    Invoke-Git commit -q -m "release: v$Version" -- package.json
}
Invoke-Pnpm build
Invoke-Git push -q origin $branch

$saida = Join-Path ([IO.Path]::GetTempPath()) "tweakcc-face-release-$Version"
Remove-Item -LiteralPath $saida -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $saida | Out-Null
$tgz = (& npm pack --silent --pack-destination $saida | Select-Object -Last 1).Trim()
if ($LASTEXITCODE -ne 0) { throw 'npm pack falhou.' }
# Nome fixo: o link .../releases/latest/download/tweakcc-face.tgz serve sempre a ultima.
$fixo = Join-Path $saida 'tweakcc-face.tgz'
Move-Item -LiteralPath (Join-Path $saida $tgz) $fixo

$cc = (Get-PackageJson).supportedClaudeCode
$url = "https://github.com/$origem/releases/latest/download/tweakcc-face.tgz"
$notas = @"
Testado no Claude Code $cc (instalacao nativa no Windows).

Pra instalar ou atualizar em outra maquina (Node.js 20+):

``````powershell
npm i -g $url
tweakcc-face --face copilot
``````
"@
& gh release create "v$Version" $fixo -R $origem --target $branch --title "tweakcc-face $Version" --notes $notas
if ($LASTEXITCODE -ne 0) { throw 'gh release create falhou.' }
Remove-Item -LiteralPath $saida -Recurse -Force
Write-Host "Release v$Version publicada. Em outra maquina:`n  npm i -g $url" -ForegroundColor Green
