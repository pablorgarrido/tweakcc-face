# Funcoes partilhadas por atualizar.ps1 e release.ps1 (desenvolvimento, nao vai no pacote).

$PnpmVersao = '10.34.9'

function Invoke-Pnpm {
    $env:CI = 'true'   # sem isto o pnpm pergunta antes de limpar node_modules
    # Com CI=true o install exige o lockfile em dia; o atualizar.ps1 muda dependencias.
    [string[]]$todos = $args
    if ($args[0] -eq 'install') { $todos += '--no-frozen-lockfile' }
    & npx -y "pnpm@$PnpmVersao" @todos
    if ($LASTEXITCODE -ne 0) { throw "pnpm $($args -join ' ') falhou (codigo $LASTEXITCODE)." }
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
