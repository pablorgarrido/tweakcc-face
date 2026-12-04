# Publica uma release no GitHub com o pacote pronto a instalar noutra maquina:
#   npm i -g https://github.com/<owner>/tweakcc-face/releases/latest/download/tweakcc-face.tgz
#
#   release.ps1            # sobe a versao (0.1.0 -> 0.1.1) se a atual ja tiver release
#   release.ps1 -Versao 0.2.0
param([string]$Versao)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
. (Join-Path $PSScriptRoot 'dev.ps1')
Set-Location $repo

Assert-ArvoreLimpa
$origem = Get-OrigemRepo
$branch = (git branch --show-current).Trim()
$atual = (Get-PackageJson).version

if (-not $Versao) {
    & gh release view "v$atual" -R $origem *> $null
    if ($LASTEXITCODE -eq 0) {
        $p = $atual.Split('.'); $p[2] = [int]$p[2] + 1; $Versao = $p -join '.'
    } else { $Versao = $atual }
}
& gh release view "v$Versao" -R $origem *> $null
if ($LASTEXITCODE -eq 0) { throw "A release v$Versao ja existe em $origem." }

Invoke-Pnpm install
Invoke-Pnpm lint
Invoke-Pnpm test
if ($Versao -ne $atual) {
    & npm version $Versao --no-git-tag-version | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm version falhou.' }
    Use-PnpmShim
    Invoke-Git commit -q -m "release: v$Versao" -- package.json
}
Invoke-Pnpm build
Invoke-Git push -q origin $branch

$saida = Join-Path ([IO.Path]::GetTempPath()) "tweakcc-face-release-$Versao"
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
& gh release create "v$Versao" $fixo -R $origem --target $branch --title "tweakcc-face $Versao" --notes $notas
if ($LASTEXITCODE -ne 0) { throw 'gh release create falhou.' }
Remove-Item -LiteralPath $saida -Recurse -Force
Write-Host "Release v$Versao publicada. Em outra maquina:`n  npm i -g $url" -ForegroundColor Green
