# Instruções para o agente: instalar o tweakcc-face

Você é um agente de IA (provavelmente rodando dentro do Claude Code). O usuário pediu pra deixar o **tweakcc-face** instalado nesta máquina, com o visual Copilot aplicado no Claude Code. Siga os passos na ordem, confira cada um e fale com o usuário em português do Brasil.

Não precisa clonar nada. O pacote pronto vem da última release no GitHub.

Mais detalhes no [README](https://github.com/pablorgarrido/tweakcc-face/blob/main/README.md) e no [manual](https://pablorgarrido.github.io/tweakcc-face/manual.html).

## O que o projeto faz

- Aplica 9 patches visuais no Claude Code (`~/.local/bin/claude.exe`) e instala um theme nativo (`~/.claude/themes/copilot-face.json`).
- O `cara.ps1`, que vem no pacote, também instala a status line e o color scheme do Windows Terminal. Antes, ele faz backup de tudo o que vai mudar, conferido por SHA-256.
- Só funciona no Windows.

## 1. Conferir os pré-requisitos

```powershell
node --version                   # precisa ser v20 ou mais novo
claude --version                 # Claude Code instalado
(Get-Command claude).Source      # deve ser ...\.local\bin\claude.exe (instalação nativa)
```

- **Sem Node.js 20+:** peça permissão ao usuário antes de instalar (`winget install OpenJS.NodeJS.LTS`). **Nunca** rode `winget upgrade --all` nem `choco upgrade all`.
- **Claude Code fora de `~/.local/bin/claude.exe`:** avise o usuário. O caminho pode ser indicado com a variável `TWEAKCC_CC_INSTALLATION_PATH`.
- **Espaço:** precisa de ~0,8 GB livres. O pacote ocupa ~50 MB e o resto são backups do `claude.exe` original (~360 MB cada), que permitem voltar atrás.

## 2. Instalar

```powershell
npm i -g https://github.com/pablorgarrido/tweakcc-face/releases/latest/download/tweakcc-face.tgz
tweakcc-face --version
```

Se o download falhar, confira em https://github.com/pablorgarrido/tweakcc-face/releases se existe release e avise o usuário.

## 3. Aplicar

```powershell
& "$(npm root -g)\tweakcc-face\face\cara.ps1" -Acao Aplicar -SemPausa
```

- **Leva um ou dois minutos.** Deu certo se cada patch aparece com ✓, a saída termina com "Cara aplicada" e o código de saída é 0.
- **Sempre use `-SemPausa`.** Sem ele, o script espera um Enter no final.
- **Erro de execution policy:** use `powershell -ExecutionPolicy Bypass -File "$(npm root -g)\tweakcc-face\face\cara.ps1" -Acao Aplicar -SemPausa`.
- **Sessões abertas, inclusive a sua:** pode aplicar com elas abertas. O `claude.exe` em uso é renomeado para `claude.exe.tweakcc-old-*` e o novo entra no lugar. As sessões abertas continuam com o visual de antes, e a cópia antiga é apagada na próxima execução. Não mate processos do Claude Code.
- **Patch com falha:** se aparecer "face patch(es) failed", essa versão do Claude Code ainda não é suportada pela release. Nada foi alterado. Avise o usuário: a correção sai numa release nova e, até lá, o Claude Code funciona normalmente, só sem o visual.

## 4. Conferir

Peça ao usuário pra abrir uma sessão nova do Claude Code e conferir:

- a welcome box com o mascote azul e roxo e "… uses AI."
- o spinner `_` piscando com "Trabalhando…"
- o input sem borda, com `❯` azul
- o fundo `#0d1117`. Pra isso, no Windows Terminal: Settings → perfil → Appearance → Color scheme → **Copilot (tweakcc-face)**

## Depois de um update do Claude Code

Cada update do Claude Code tira o visual. O theme continua, mas a welcome box, o spinner e o input voltam ao padrão. Nada roda sozinho: quando o usuário pedir pra aplicar de novo, rode os passos 2 e 3 outra vez. O `npm i -g` pega a release mais nova, e o `cara.ps1` percebe que o Claude Code mudou e refaz os backups.

## Desfazer

```powershell
& "$(npm root -g)\tweakcc-face\face\cara.ps1" -Acao Reverter -SemPausa
npm rm -g tweakcc-face          # opcional: remove o pacote
```

## O que não fazer

- Não criar tarefas agendadas, serviços ou qualquer automação que rode sozinha.
- Não apagar `~/.tweakcc` nem `%LOCALAPPDATA%\tweakcc-face-backup`: são os backups do original.
- Não copiar o `claude.exe` de outra máquina: cada máquina aplica os patches no próprio binário.
