# Funcoes partilhadas por atualizar.ps1 e release.ps1 (desenvolvimento, nao vai no pacote).

$PnpmVersao = '10.34.9'

function Invoke-Pnpm {
    $env:CI = 'true'   # sem isto o pnpm pergunta antes de limpar node_modules
    & npx -y "pnpm@$PnpmVersao" @args
    if ($LASTEXITCODE -ne 0) { throw "pnpm $($args -join ' ') falhou (codigo $LASTEXITCODE)." }
}

# O hook de pre-commit (husky) chama "pnpm", que nesta maquina so existe via npx.
function Use-PnpmShim {
    $dir = Join-Path ([IO.Path]::GetTempPath()) 'tweakcc-face-pnpm'
    New-Item -ItemType Directory -Force $dir | Out-Null
    Set-Content -LiteralPath (Join-Path $dir 'pnpm') -Value "#!/bin/sh`nexec npx -y pnpm@$PnpmVersao `"`$@`"`n" -NoNewline
    Set-Content -LiteralPath (Join-Path $dir 'pnpm.cmd') -Value "@npx -y pnpm@$PnpmVersao %*"
    $env:PATH = "$dir;$env:PATH"
}

function Invoke-Git {
    & git @args
    if ($LASTEXITCODE -ne 0) { throw "git $($args -join ' ') falhou." }
}

function Assert-ArvoreLimpa {
    $sujos = git status --porcelain --untracked-files=no
    if ($sujos) { throw "Ha alteracoes por gravar no repositorio:`n$($sujos -join "`n")`nGrave-as ou descarte-as primeiro." }
}

# Sem terminal interativo (por exemplo, quando um agente de IA roda o script) a resposta e "nao".
function Read-Sim($pergunta) {
    try { (Read-Host "$pergunta (s/N)") -match '^\s*s' }
    catch { Write-Host "$pergunta (s/N): sem terminal interativo, fica nao."; $false }
}

# owner/nome do repositorio do remote origin (gh escolheria o upstream num fork).
function Get-OrigemRepo {
    $url = git remote get-url origin
    if ($url -notmatch 'github\.com[:/](.+?)(\.git)?$') { throw "O remote origin nao e do GitHub: $url" }
    $Matches[1]
}

function Get-PackageJson { Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json }
