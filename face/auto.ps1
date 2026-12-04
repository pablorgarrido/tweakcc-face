# Mantem a cara Copilot depois das atualizacoes do Claude Code.
#   auto.ps1 -Acao Ligar | Desligar | Estado | Agora
#
# Ligar regista uma tarefa agendada do Windows que corre "tweakcc-face --auto"
# a cada 30 minutos (e logo ao ligar). O --auto nao faz nada se a cara escolhida
# for a original ou se o claude.exe ainda tiver a cara; se uma atualizacao a
# tirou, aplica-a de novo, mesmo com sessoes do Claude Code abertas (essas
# continuam como estavam; as novas ja abrem com a cara).
# Registo: ~/.tweakcc/auto.log. Sem privilegios de administrador.
param(
    [Parameter(Mandatory)][ValidateSet('Ligar', 'Desligar', 'Estado', 'Agora')][string]$Acao,
    [ValidateRange(5, 1440)][int]$Minutos = 30
)
$ErrorActionPreference = 'Stop'

$repo = Split-Path $PSScriptRoot -Parent
$entrada = Join-Path $repo 'dist\index.mjs'
$tarefa = 'tweakcc-face auto'
$tweakDir = if ($env:TWEAKCC_CONFIG_DIR) { $env:TWEAKCC_CONFIG_DIR } else { Join-Path $env:USERPROFILE '.tweakcc' }
$log = Join-Path $tweakDir 'auto.log'

function Find-Node {
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    $pastas = foreach ($ambito in 'User', 'Machine') { [Environment]::GetEnvironmentVariable('Path', $ambito) -split ';' }
    $pastas += Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Author Software\nvm\.nodejs'
    foreach ($p in $pastas) {
        if (-not $p) { continue }
        $n = Join-Path ([Environment]::ExpandEnvironmentVariables($p)) 'node.exe'
        if (Test-Path -LiteralPath $n) { return $n }
    }
    throw 'Nao encontrei o node.exe.'
}

switch ($Acao) {
    'Ligar' {
        if (-not (Test-Path -LiteralPath $entrada)) { throw "Falta o build. Rode 'npx -y pnpm@10 build' em $repo" }
        $node = Find-Node
        # conhost --headless corre o node sem abrir janela.
        $execucao = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" `
            -Argument "--headless `"$node`" `"$entrada`" --auto" -WorkingDirectory $repo
        $gatilho = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $Minutos)
        $config = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -MultipleInstances IgnoreNew
        Register-ScheduledTask -TaskName $tarefa -Action $execucao -Trigger $gatilho -Settings $config `
            -Description 'Volta a aplicar a cara Copilot quando uma atualizacao do Claude Code a remove (tweakcc-face --auto).' -Force | Out-Null
        Write-Host "Ligado: '$tarefa' corre a cada $Minutos min com $node." -ForegroundColor Green
        Write-Host "Registo em $log"
    }
    'Desligar' {
        if (Get-ScheduledTask -TaskName $tarefa -ErrorAction SilentlyContinue) {
            Unregister-ScheduledTask -TaskName $tarefa -Confirm:$false
            Write-Host 'Desligado.' -ForegroundColor Green
        } else { Write-Host 'Nao estava ligado.' }
    }
    'Estado' {
        $t = Get-ScheduledTask -TaskName $tarefa -ErrorAction SilentlyContinue
        if (-not $t) { Write-Host 'Desligado.' } else {
            $i = $t | Get-ScheduledTaskInfo
            Write-Host "Ligado ($($t.State)). Ultima execucao: $($i.LastRunTime) (resultado $($i.LastTaskResult)). Proxima: $($i.NextRunTime)"
        }
        $falhou = Join-Path $tweakDir 'auto-failed.txt'
        if (Test-Path -LiteralPath $falhou) {
            Write-Warning "A cara falhou no Claude Code $(Get-Content -LiteralPath $falhou): o --auto nao volta a tentar nesta versao. Ajuste o patch, refaca o build e apague $falhou."
        }
        if (Test-Path -LiteralPath $log) { Write-Host "`nUltimas linhas de $log"; Get-Content -LiteralPath $log -Tail 15 }
    }
    'Agora' {
        & (Find-Node) $entrada --auto
        if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 15 }
    }
}
