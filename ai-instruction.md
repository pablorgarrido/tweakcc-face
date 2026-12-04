# Instruções para o agente: deixar o tweakcc-face funcionando nesta máquina

Você é um agente de IA (provavelmente rodando dentro do Claude Code) e o usuário apontou este arquivo. O objetivo é deixar o **tweakcc-face** instalado e o visual Copilot aplicado no Claude Code desta máquina. Siga os passos na ordem, confira cada um e fale com o usuário em português do Brasil.

Visão geral do projeto: `README.md`. Manual visual com fluxos e estrutura: `docs/manual.html` (online em https://pablorgarrido.github.io/tweakcc-face/manual.html).

## O que o projeto faz (resumo)

- Aplica 9 patches visuais no binário do Claude Code (`~/.local/bin/claude.exe`) e instala um theme nativo (`~/.claude/themes/copilot-face.json`).
- O `face/cara.ps1` faz isso com backup verificado por SHA-256 e também instala a status line e o color scheme do Windows Terminal.
- Todo update do Claude Code remove os patches. Pra aplicar de novo, rode `face/atualizar.ps1`. Nada roda sozinho em background, e não é pra criar tarefa agendada.

## Regra mais importante

**O binário não pode ser trocado enquanto qualquer sessão do Claude Code estiver aberta, inclusive a sua.** O `cara.ps1` se recusa a rodar nesse caso. Então você prepara tudo e, no último passo, pede para o usuário fechar todas as sessões e rodar o comando de aplicar num PowerShell comum. Não tente matar processos do Claude Code.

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

Pergunte ao usuário, se não estiver claro:

- **Só usar** (outra máquina, sem mexer no código): instala o pacote da última release. Vá para o passo 3A.
- **Desenvolver** (esta pasta é um clone do repositório e o usuário quer mexer no projeto): vá para o passo 3B.

Se você foi chamado a partir do caminho deste arquivo dentro de um clone, o modo padrão é o **3B**.

## Passo 3A: instalar pela release

```powershell
npm i -g https://github.com/pablorgarrido/tweakcc-face/releases/latest/download/tweakcc-face.tgz
tweakcc-face --version
$cara = Join-Path (npm root -g) 'tweakcc-face\face\cara.ps1'
Test-Path $cara    # deve ser True
```

Se o download der 404, ainda não existe release publicada: use o modo 3B.

Comando que o usuário vai rodar no passo 4:

```powershell
& "$(npm root -g)\tweakcc-face\face\cara.ps1" -Acao Aplicar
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

Comando que o usuário vai rodar no passo 4 (`<repo>` é o caminho absoluto deste repositório):

```powershell
& "<repo>\face\cara.ps1" -Acao Aplicar
```

## Passo 4: aplicar (o usuário roda)

Passe o comando ao usuário com o caminho completo, pronto pra copiar, e explique:

1. Fechar **todas** as sessões do Claude Code (terminais, VS Code, etc.), inclusive esta.
2. Abrir um PowerShell comum e rodar o comando.
3. O script mostra cada patch com ✓. No fim aparece "Cara aplicada" e ele pede Enter pra fechar.
4. Abrir uma sessão nova do Claude Code.

Se aparecer erro de execution policy, o comando é este:
`powershell -ExecutionPolicy Bypass -File "<caminho>\cara.ps1" -Acao Aplicar`

## Passo 5: se algum patch falhar

O script não grava nada quando um patch falha, então o Claude Code fica intacto. O que fazer depende do modo:

- **Modo 3B:** rode `.\face\atualizar.ps1` (também com as sessões fechadas). Ele busca correções no original e testa. Se os patches com falha forem `face-welcome`, `face-bypass-color` ou `face-user-pointer-color`, eles só existem neste projeto: o ajuste é no `src/patches/faceCopilot.ts`, com testes em `src/patches/faceCopilot.test.ts`.
- **Modo 3A:** a release ainda não suporta essa versão do Claude Code. Diga isso ao usuário. A correção é feita na máquina de desenvolvimento, que depois publica uma release nova.

## Passo 6: conferir que funcionou

Depois que o usuário abrir uma sessão nova, peça para ele conferir:

- uma welcome box com o mascote azul e roxo e "… uses AI."
- o spinner `_` piscando com "Trabalhando…"
- o input sem borda, com `❯` azul
- fundo `#0d1117`, se o Windows Terminal estiver usando o color scheme **Copilot (tweakcc-face)**: Settings → perfil → Appearance → Color scheme

Arquivos que devem existir: `~/.tweakcc/face.json`, `~/.tweakcc/native-binary.backup`, `~/.claude/themes/copilot-face.json` e `%LOCALAPPDATA%\tweakcc-face-backup\manifesto.json`.

## Como desfazer

```powershell
& "<caminho>\face\cara.ps1" -Acao Reverter     # também com todas as sessões fechadas
```

## O que não fazer

- Não criar tarefas agendadas, serviços ou qualquer automação que rode sozinha.
- Não fazer commit, push nem publicar release sem o usuário pedir.
- Não apagar `~/.tweakcc/native-binary.backup` nem `%LOCALAPPDATA%\tweakcc-face-backup`: são os backups do original.
- Não editar o `claude.exe` à mão nem copiar binários entre máquinas: cada máquina aplica os patches no próprio binário.
