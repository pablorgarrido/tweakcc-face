# Instruções para o agente: instalar o tweakcc-face

Você é um agente de IA (provavelmente rodando dentro do Claude Code ou do Antigravity CLI). O usuário pediu pra deixar o **tweakcc-face** instalado nesta máquina, com o visual Copilot aplicado no Claude Code, no Antigravity CLI (`agy`), ou nos dois. Siga os passos na ordem, confira cada um e fale com o usuário em português do Brasil.

Não precisa clonar nada. O pacote pronto vem da última release no GitHub.

Mais detalhes no [README](https://github.com/pablorgarrido/tweakcc-face/blob/main/README.md) e no [manual](https://pablorgarrido.github.io/tweakcc-face/manual.html).

## O que o projeto faz

- **Claude Code:**
  - Até a **2.1.337**: aplica 10 patches visuais no binário (`~/.local/bin/claude.exe`) e instala um theme nativo (`~/.claude/themes/copilot-face.json`).
  - **2.1.339 ou mais recente** (Bun AOT, compilado sem JavaScript): não mexe no binário e aplica só via configuração oficial — theme, texto do spinner (`spinnerVerbs`) e o mod `copilot-welcome@tweakcc-face` pra welcome box.
- **Antigravity CLI (`agy`):** como o `agy.exe` é um binário compilado em Go (sem JavaScript embutido nem hooks de UI), aplica só o que ele aceita oficialmente em `~/.gemini/antigravity-cli/settings.json`:
  - `"colorScheme": "terminal"`, pra herdar as 16 cores ANSI da paleta Copilot no Windows Terminal;
  - status line Copilot (`tweakcc-face-statusline.mjs`), com cores do `face.json`, modelo, modo de ciclo, pasta, branch git e uso de contexto;
  - título da janela dinâmico (`tweakcc-face-title.mjs`), refletindo o estado do agente.
  - Tudo fica em configuração e sobrevive a `agy update`.
- **`face.ps1`:** incluído no pacote, também instala a status line do Claude Code e o color scheme do Windows Terminal (`Copilot (tweakcc-face)`). Antes de mexer, faz backup apenas dos arquivos de configuração que vão alterar (sem copiar executáveis, e remove cópias antigas de executável caso existam), conferido por SHA-256.
- O fluxo do `face.ps1` só funciona no Windows (a CLI `tweakcc-face` também roda em Node.js 20+).

## 1. Conferir os pré-requisitos

```powershell
node --version                   # precisa ser v20 ou mais novo
claude --version                 # se for aplicar no Claude Code
(Get-Command claude).Source      # deve ser ...\.local\bin\claude.exe (instalação nativa)
agy --version                    # se for aplicar no Antigravity CLI
```

- **Sem Node.js 20+:** peça permissão ao usuário antes de instalar (`winget install OpenJS.NodeJS.LTS`). **Nunca** rode `winget upgrade --all` nem `choco upgrade all`.
- **Claude Code fora de `~/.local/bin/claude.exe`:** avise o usuário. O caminho pode ser indicado com a variável `TWEAKCC_CC_INSTALLATION_PATH`.
- **Antigravity CLI em pasta customizada:** o padrão é `~/.gemini/antigravity-cli`; se for outro, use a variável `AGY_CONFIG_DIR`.
- **Espaço:** ocupa ~50 MB (não faz backup de executáveis).

## 2. Instalar

```powershell
npm i -g https://github.com/pablorgarrido/tweakcc-face/releases/latest/download/tweakcc-face.tgz
tweakcc-face --version
```

Se o download falhar, confira em https://github.com/pablorgarrido/tweakcc-face/releases se existe release e avise o usuário.

## 3. Aplicar

```powershell
& "$(npm root -g)\tweakcc-face\face\face.ps1" -Action Apply -NoPause
```

Por padrão o `face.ps1` usa `-Target All`, aplicando em quem estiver instalado (Claude Code e/ou Antigravity CLI). Para escolher só um, passe `-Target Claude` ou `-Target Antigravity`.

Se preferir rodar direto pela CLI (sem os backups em `%LOCALAPPDATA%\tweakcc-face-backup`, sem a `statusline-command.sh` do Claude e sem o fragment do Windows Terminal):

```powershell
tweakcc-face --face copilot --target all          # ou: claude | agy
```

- **Tempo e resultado:** no Claude Code ≤ 2.1.337 leva um ou dois minutos (deu certo se cada patch aparece com ✓ e o código de saída é 0). No Antigravity CLI e no Claude Code 2.1.339+ leva poucos segundos e não altera o executável.
- **Sempre use `-NoPause`.** Sem ele, o `face.ps1` espera um Enter no final.
- **Erro de execution policy:** use `powershell -ExecutionPolicy Bypass -File "$(npm root -g)\tweakcc-face\face\face.ps1" -Action Apply -NoPause`.
- **Sessões abertas:** pode aplicar com sessões abertas. As sessões já abertas continuam com o visual anterior até serem reabertas.
- **Patch com falha (apenas Claude Code ≤ 2.1.337):** se aparecer "face patch(es) failed", essa versão do Claude Code ainda não é suportada pela release. Nada foi alterado. Avise o usuário: a correção sai numa release nova e, até lá, o Claude Code funciona normalmente, só sem o visual.

## 4. Conferir

Peça ao usuário pra abrir uma sessão nova e conferir:

- **Windows Terminal (obrigatório pro fundo `#0d1117` e pras cores ANSI do `agy`):** Settings → perfil → Appearance → Color scheme → **Copilot (tweakcc-face)**.
- **Claude Code:**
  - a welcome box com o mascote azul e roxo e "… uses AI." (via patch na ≤ 2.1.337 ou mod `copilot-welcome@tweakcc-face` na ≥ 2.1.339);
  - o spinner `_` piscando com "Trabalhando…" (≤ 2.1.337) ou o texto em `spinnerVerbs` (≥ 2.1.339);
  - o input sem borda, com `❯` azul (só na ≤ 2.1.337).
- **Antigravity CLI (`agy`):**
  - `colorScheme: "terminal"` herdando as cores do esquema **Copilot (tweakcc-face)**;
  - a status line Copilot (modelo, modo, pasta, branch git, `ctx`);
  - o título dinâmico da janela (`_ Trabalhando… · pasta`, `❯ pasta — modelo`).
  - *(Não disponíveis no `agy` por ser binário compilado em Go: welcome box, spinner customizado e input em faixa sem borda.)*

## Release nova do tweakcc-face ou update dos CLIs

- **Update do `agy` ou do Claude Code ≥ 2.1.339:** como o visual fica só nas configurações, ele sobrevive aos updates sozinho.
- **Release nova do `tweakcc-face` ou update do Claude Code ≤ 2.1.337:** rode os passos 2 e 3 de novo, e só eles. O `npm i -g` pega a release mais nova, e o `face.ps1 -Action Apply` aplica por cima:
  - **A cara já estava aplicada:** o `Apply` reaplica direto. A cópia de segurança do original continua a do primeiro `Apply`.
  - **O Claude Code foi atualizado:** o update já tirou a welcome box, o spinner e o input (o theme continua). O `Apply` percebe a versão nova e refaz os backups.

**Não rode o `Revert` antes do `Apply`.** Ele não é necessário e só aumenta a chance de algo dar errado no meio.

Nada roda sozinho: só aplique quando o usuário pedir.

## Desfazer

```powershell
& "$(npm root -g)\tweakcc-face\face\face.ps1" -Action Revert -NoPause
npm rm -g tweakcc-face          # opcional: remove o pacote
```

O `Revert` restaura tudo o que foi salvo no backup (Claude Code e/ou Antigravity CLI). Pela CLI direta, o equivalente é `tweakcc-face --face original --target all` (ou `claude` / `agy`).

## O que não fazer

- Não criar tarefas agendadas, serviços ou qualquer automação que rode sozinha.
- Não apagar `~/.tweakcc` nem `%LOCALAPPDATA%\tweakcc-face-backup`: são os backups das configurações originais.
