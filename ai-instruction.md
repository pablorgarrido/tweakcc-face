# Instruções para o agente: deixar o tweakcc-face funcionando nesta máquina

Você é um agente de IA (provavelmente rodando dentro do Claude Code) e o usuário apontou este arquivo. O objetivo é deixar o **tweakcc-face** instalado e o visual Copilot aplicado no Claude Code desta máquina. Siga os passos na ordem, confira cada um e fale com o usuário em português do Brasil.

**Não é preciso clonar o repositório pra usar.** O padrão é instalar o pacote pronto da última release com `npm i -g` (passo 3A): sem git, sem build. Clone só se o usuário quiser mexer no código (passo 3B). Este arquivo pode ser lido direto do GitHub em texto puro: https://raw.githubusercontent.com/pablorgarrido/tweakcc-face/slim/ai-instruction.md

Visão geral do projeto: `README.md`. Manual visual com fluxos e estrutura: `docs/manual.html` (online em https://pablorgarrido.github.io/tweakcc-face/manual.html).

## O que o projeto faz (resumo)

- Aplica 9 patches visuais no binário do Claude Code (`~/.local/bin/claude.exe`) e instala um theme nativo (`~/.claude/themes/copilot-face.json`).
- O `face/cara.ps1` faz isso com backup verificado por SHA-256 e também instala a status line e o color scheme do Windows Terminal.
- Todo update do Claude Code remove os patches. Nada roda sozinho em background, e não é pra criar tarefa agendada. A seção "Manutenção" explica o que fazer depois de cada update.
- Só funciona no Windows.

## Espaço em disco

O espaço vai quase todo para os backups do `claude.exe` original. São cópias inteiras do executável (hoje ~360 MB cada), que garantem que dá pra voltar ao original:

| O quê                                                                                                          | Tamanho aprox. |
| -------------------------------------------------------------------------------------------------------------- | -------------- |
| Pacote instalado (`npm i -g`), quase todo o `node-lief`                                                        | ~50 MB         |
| `~/.tweakcc/native-binary.backup` (base dos patches)                                                           | ~360 MB        |
| `%LOCALAPPDATA%	weakcc-face-backup` (backup do `cara.ps1`)                                                      | ~360 MB        |
| `%LOCALAPPDATA%	weakcc-face-backup-anterior` (backup da aplicação anterior, existe depois da segunda aplicação) | ~360 MB        |
| Clone do repositório, só no modo 3B (desenvolvimento), com `node_modules`                                      | ~300 MB        |

Total: ~0,8 GB pra usar (3A) e até ~1,4 GB no modo de desenvolvimento (3B). Os backups são substituídos a cada update, não acumulam. Avise o usuário antes de começar se o disco estiver apertado.

## Passo 0: clonar o projeto (só no modo 3B, pra desenvolver)

Pule este passo no modo 3A. Pra desenvolver, se esta pasta ainda não é um clone:

```powershell
git clone -b slim https://github.com/pablorgarrido/tweakcc-face.git
cd tweakcc-face
```

O projeto fica na branch `slim`. A `main` ainda tem o código do projeto original.

## Sessões abertas (inclusive a sua)

Você pode aplicar com sessões do Claude Code abertas, inclusive a sua. O Windows não deixa sobrescrever um `.exe` em uso, mas deixa renomear. Então o `claude.exe` em uso vira `claude.exe.tweakcc-old-<número>` e o novo entra no lugar, que é o mesmo truque do atualizador do próprio Claude Code. As sessões abertas continuam rodando da cópia antiga, com o visual de antes. As novas já abrem com o visual novo. As cópias `.tweakcc-old-*` são apagadas na próxima execução, quando ninguém mais estiver usando. Não tente matar processos do Claude Code.

Rode os scripts sempre com `-SemPausa`: sem isso eles esperam um Enter no final, e você não tem como apertar.

## Passo 1: conferir os pré-requisitos

Rode e confira:

```powershell
$PSVersionTable.PSVersion        # PowerShell 7+ (pwsh) de preferência; 5.1 também funciona
node --version                   # precisa ser v20 ou mais novo
git --version
claude --version                 # Claude Code instalado
(Get-Command claude).Source      # deve ser ...\.local\bin\claude.exe (instalação nativa)
```

- Sem Node.js 20+: peça permissão ao usuário antes de instalar (`winget install OpenJS.NodeJS.LTS`). **Nunca** rode `winget upgrade --all` nem `choco upgrade all`.
- Se o Claude Code não for a instalação nativa (`~/.local/bin/claude.exe`), avise o usuário. O projeto suporta instalação via npm, mas o `cara.ps1` assume a nativa (dá pra apontar outro caminho com `TWEAKCC_CC_INSTALLATION_PATH`).
- Anote a versão do Claude Code e compare com `supportedClaudeCode` no `package.json`. Se a instalada for mais nova, os patches podem falhar; nesse caso, veja o passo 5.

## Passo 2: escolher o modo

- **Só usar (padrão):** instala o pacote da última release. Vá para o passo 3A. É o caminho certo sempre que o usuário só quer o visual, inclusive se ele te passou o link do GitHub.
- **Desenvolver:** só se o usuário pedir pra mexer no código, corrigir patches ou publicar releases. Vá para o passo 0 e depois para o 3B.

## Passo 3A: instalar pela release (sem clonar)

```powershell
npm i -g https://github.com/pablorgarrido/tweakcc-face/releases/latest/download/tweakcc-face.tgz
tweakcc-face --version
$cara = Join-Path (npm root -g) 'tweakcc-face\face\cara.ps1'
Test-Path $cara    # deve ser True
```

Se o download der 404, a release não foi encontrada. Confira em https://github.com/pablorgarrido/tweakcc-face/releases e avise o usuário antes de partir para o modo 3B.

Comando do passo 4:

```powershell
& "$(npm root -g)\tweakcc-face\face\cara.ps1" -Acao Aplicar -SemPausa
```

## Passo 3B: preparar a partir do repositório

Na raiz do repositório (a pasta deste arquivo):

```powershell
git status                       # confira a branch (o trabalho fica na "slim") e se há alterações pendentes
git remote -v                    # origin = pablorgarrido/tweakcc-face
git remote get-url upstream 2>$null
if ($LASTEXITCODE -ne 0) { git remote add upstream https://github.com/skrabe/tweakcc-fixed.git }
$env:CI = 'true'
npx -y pnpm@10 install
npx -y pnpm@10 build
npx -y pnpm@10 lint
npx -y pnpm@10 test
npx husky                        # ativa o pre-commit hook
```

- O `pnpm` não precisa estar instalado: use sempre `npx -y pnpm@10 …`.
- O remote `upstream` é usado pelo `face/atualizar.ps1` pra buscar correções no projeto original.
- Se lint ou testes falharem, pare e mostre o erro ao usuário antes de seguir.
- Texto do spinner: se o usuário quiser uma frase própria, grave em `face/spinner.local.txt` (fica fora do git). Sem esse arquivo, o texto é "Trabalhando".

Comando do passo 4 (`<repo>` é o caminho absoluto deste repositório):

```powershell
& "<repo>\face\cara.ps1" -Acao Aplicar -SemPausa
```

## Passo 4: aplicar

Rode você mesmo o comando do passo 3A ou 3B. Leva um ou dois minutos.

- Deu certo: cada patch aparece com ✓, a saída termina com "Cara aplicada" e o código de saída é 0.
- Se houver sessões abertas, o script avisa que elas só mudam de visual quando forem reabertas.
- Erro de execution policy: rode `powershell -ExecutionPolicy Bypass -File "<caminho>\cara.ps1" -Acao Aplicar -SemPausa`.

No fim, diga ao usuário pra abrir uma sessão nova do Claude Code. A sua continua com o visual de antes.

## Passo 5: se algum patch falhar

O script não grava nada quando um patch falha, então o Claude Code fica intacto. O que fazer depende do modo:

- **Modo 3B:** rode `.\face\atualizar.ps1 -SemPausa`. Ele busca correções no original e testa. Se os patches com falha forem `face-welcome`, `face-bypass-color` ou `face-user-pointer-color`, eles só existem neste projeto: o ajuste é no `src/patches/faceCopilot.ts`, com testes em `src/patches/faceCopilot.test.ts`.
- **Modo 3A:** a release ainda não suporta essa versão do Claude Code. Diga isso ao usuário. A correção é feita na máquina de desenvolvimento, que depois publica uma release nova.

## Passo 6: conferir que funcionou

Peça ao usuário pra abrir uma sessão nova e conferir:

- uma welcome box com o mascote azul e roxo e "… uses AI."
- o spinner `_` piscando com "Trabalhando…"
- o input sem borda, com `❯` azul
- fundo `#0d1117`, se o Windows Terminal estiver usando o color scheme **Copilot (tweakcc-face)**: Settings → perfil → Appearance → Color scheme

Arquivos que devem existir: `~/.tweakcc/face.json`, `~/.tweakcc/native-binary.backup`, `~/.claude/themes/copilot-face.json` e `%LOCALAPPDATA%\tweakcc-face-backup\manifesto.json`.

## Manutenção: depois de cada update do Claude Code

O Claude Code se atualiza sozinho, e cada update troca o `claude.exe` e leva os patches embora. O theme continua, mas a welcome box, o spinner e o input voltam ao padrão. Nada avisa: o usuário percebe porque o visual some. Se ele pedir pra "aplicar de novo" ou "atualizar o visual", ou apontar este arquivo outra vez, siga este caminho:

1. Confira a versão (`claude --version`) e se o visual sumiu mesmo.
2. **Modo 3A:** atualize o pacote com o mesmo `npm i -g …/tweakcc-face.tgz` do passo 3A, que pega a release mais nova, e rode o `cara.ps1` de novo (passo 4). O `cara.ps1` percebe sozinho que o Claude Code mudou: repõe o backup antigo, faz backup da versão nova e aplica.
3. **Modo 3B:** `git pull` e rode `.\face\atualizar.ps1 -SemPausa`. Ele tenta aplicar e, se algum patch falhar, busca correções no projeto original (passo 5). As perguntas de commit, push e release ficam sem resposta e valem "não": deixe isso pro usuário.
4. Se a release mais nova ainda não suporta essa versão do Claude Code (os patches falham), explique ao usuário que a correção é feita no repositório e publicada numa release nova, e que até lá o Claude Code segue funcionando normalmente, só sem o visual.

## Como desfazer

```powershell
& "<caminho>\face\cara.ps1" -Acao Reverter -SemPausa
```

## O que não fazer

- Não criar tarefas agendadas, serviços ou qualquer automação que rode sozinha.
- Não fazer commit, push nem publicar release sem o usuário pedir.
- Não apagar `~/.tweakcc/native-binary.backup` nem `%LOCALAPPDATA%\tweakcc-face-backup`: são os backups do original.
- Não editar o `claude.exe` à mão nem copiar binários entre máquinas: cada máquina aplica os patches no próprio binário.
