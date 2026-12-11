# tweakcc-face

Deixa o Claude Code com o visual do GitHub Copilot CLI: welcome box com mascote, spinner `_` piscando, input sem borda, `❯` azul e a paleta de cores do Copilot. É só visual: prompts, comportamento, atalhos e comandos continuam iguais. E dá pra voltar ao original com um comando.

> Inspirado no Copilot, **não oficial**. O mascote é desenho próprio, não é o da GitHub.

Testado no Claude Code **2.1.337** (instalação nativa no Windows): todos os patches aplicam e o binário patcheado roda normalmente. Instalações via npm também funcionam.

**Claude Code 2.1.339 ou mais recente** (testado no 2.1.341): essas versões vêm compiladas (Bun AOT), sem o JavaScript que os patches alteram. Nelas o `tweakcc-face` não mexe no binário e aplica só o que o Claude Code aceita por configuração: as cores (theme) e o texto do spinner (`spinnerVerbs` no `settings.json`), além da status line e do esquema do Windows Terminal. A welcome box do Copilot é desenhada por um mod do Claude Code (`copilot-welcome@tweakcc-face`, instalado a partir de `~/.tweakcc/mod` com `claude plugin install`; o `--face original` desinstala). Ficam de fora o input em faixa sem borda, o `_` piscando e as cores do `❯` e do "bypass permissions". Como tudo fica nas configurações do Claude Code, o visual sobrevive aos updates e não é preciso fixar a versão.

📖 **[Manual rápido](https://pablorgarrido.github.io/tweakcc-face/manual.html)** (fluxos, estrutura e comandos) · 🤖 **[ai-instruction.md](ai-instruction.md)**: aponte esse arquivo pra um agente de IA e ele deixa tudo funcionando na máquina.

## O que muda

| No visual Copilot                                                   | Como é feito                                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Azul, roxo, verde e tons de cinza na interface                      | Theme nativo do Claude Code (`~/.claude/themes/copilot-face.json`), selecionado no `settings.json` |
| Welcome box com mascote, "_Modelo_ vX uses AI." e "Getting started" | Patch `face-welcome`                                                                               |
| Spinner `_` piscando com o texto "Trabalhando…"                     | Patches `thinking-verbs` e `thinker-symbol-*`; o texto também vai pro `spinnerVerbs` do settings   |
| Input numa faixa de fundo, com barra roxa e `❯` azul                | Patches `input-box-border`, `input-chevron-color` e `face-input-band`                              |
| `❯` azul nas mensagens do usuário, com uma faixa de fundo           | Patch `face-user-pointer-color` + `userMessageBackground` do theme                                 |
| "bypass permissions on" em roxo                                     | Patch `face-bypass-color`                                                                          |
| Fundo `#0d1117`                                                     | Color scheme do Windows Terminal em `face/windows-terminal-copilot.json` (instalado à parte)       |
| Status line (modelo, pasta, branch)                                 | `face/statusline-command.sh`, que pega as cores do `~/.tweakcc/face.json`                          |

## Instalar em outra máquina

Não precisa clonar o repositório: precisa só de Node.js 20+. Cada [release](https://github.com/pablorgarrido/tweakcc-face/releases) já vem com o pacote pronto, sem build:

```powershell
npm i -g https://github.com/pablorgarrido/tweakcc-face/releases/latest/download/tweakcc-face.tgz
tweakcc-face --face copilot
```

Pra atualizar pra última release, é só rodar o mesmo `npm i -g` e aplicar de novo. Não precisa voltar ao original antes: com a cara já aplicada, o `tweakcc-face --face copilot` (e o `face.ps1 -Action Apply`) aplica por cima.

Se quiser também a status line, o color scheme do Windows Terminal e o backup verificado por SHA-256 (veja abaixo), use o `face.ps1` que vem no pacote:

```powershell
& "$(npm root -g)\tweakcc-face\face\face.ps1" -Action Apply
```

## Como usar

Pode rodar com sessões do Claude Code abertas. O Windows não deixa sobrescrever um executável em uso, mas deixa renomear. Então o `claude.exe` em uso vira `claude.exe.tweakcc-old-*`, que é o mesmo truque do atualizador do próprio Claude Code. As sessões abertas continuam com o visual de antes, e as novas já abrem com o novo. Essas cópias são apagadas na próxima execução.

```sh
tweakcc-face                                # pergunta qual visual aplicar (Claude Code)
tweakcc-face --face copilot                 # aplica no Claude Code (padrão)
tweakcc-face --face copilot --target agy    # aplica no Antigravity CLI (agy)
tweakcc-face --face copilot --target all    # aplica nos dois (pula o que não estiver instalado)
tweakcc-face --face original                # volta o Claude Code original (mesmo que --restore)
tweakcc-face --face original --target agy   # volta o Antigravity CLI original
```

Depois é só abrir uma sessão nova.

Rodando direto deste repositório, troque `tweakcc-face` por `node dist/index.mjs` (antes rode `npx -y pnpm@10 install` e `npx -y pnpm@10 build`).

No Windows, `face/face.ps1 -Action Apply` e `face/face.ps1 -Action Revert` (com `-Target All`, `Claude` ou `Antigravity`; padrão `All`) fazem a mesma coisa com uma camada extra de segurança: guardam um backup das configurações que vão ser alteradas (`settings.json`, status line, theme, scripts do Antigravity, fragment do Windows Terminal — sem backup de executável), conferido por SHA-256. Também instalam a status line e o color scheme.

### Antigravity CLI (`agy`)

O `agy` é um binário nativo compilado em Go (sem JavaScript embutido nem API de mod de UI), então não dá pra alterar a welcome box, o spinner nem o layout do input. O `tweakcc-face` aplica tudo o que o `agy` suporta oficialmente — de forma reversível e que sobrevive a updates do `agy`:

- **`colorScheme: "terminal"`** no `~/.gemini/antigravity-cli/settings.json`, para herdar as 16 cores ANSI do esquema `Copilot (tweakcc-face)` no Windows Terminal (`face/windows-terminal-copilot.json`).
- **Status line Copilot** (`tweakcc-face-statusline.mjs`), usando as mesmas cores do `face.json` (modelo, modo de ciclo, pasta, branch git e uso de contexto).
- **Título da janela** (`tweakcc-face-title.mjs`), refletindo o estado do agente (`_ Trabalhando…`, `? Aguardando`, `! Erro`, `❯ pasta — modelo`).

O `settings.json` original recebe backup em `settings.json.tweakcc-face.bak` e os valores anteriores de `colorScheme`, `statusLine` e `title` voltam no `--face original --target agy`.

Pra trocar o texto do spinner sem mexer no código, coloque a frase em `face/spinner.local.txt` (fica fora do git) ou na variável `TWEAKCC_FACE_SPINNER`.

## Como funciona

- **Binário:** o tweakcc-face extrai o JavaScript de dentro do Claude Code, aplica os 10 patches visuais e reempacota o binário. Se algum patch falhar, nada é gravado: o Claude Code e o theme ficam do jeito que estavam. O binário novo só substitui o antigo depois de passar num teste com `--version`.
- **Backup:** no Claude Code 2.1.339+ (Bun AOT) e no Antigravity CLI, os executáveis não são alterados e nenhum backup de binário é criado. Apenas em versões legadas do Claude Code (≤ 2.1.337) a CLI salva o original em `~/.tweakcc/native-binary.backup` (ou `cli.js.backup` via npm), recusando sobrescrever com um arquivo já patcheado (`__tweakcc`).
- **Theme:** as cores ficam num theme nativo do Claude Code, não no binário. O theme anterior fica registrado no `~/.tweakcc/face.json` e volta com `--face original`. Se você escolheu outro theme no `/theme` nesse meio-tempo, ele é mantido. Antes de mexer no `settings.json`, é feita uma cópia em `settings.json.tweakcc-face.bak`.
- **Updates do Claude Code:** cada update troca o binário e leva os patches embora. O theme continua. Veja a próxima seção.

## Depois de um update do Claude Code

Todo update do Claude Code remove o visual. Nada roda sozinho em background: quando perceber que o visual sumiu, rode neste repositório:

```powershell
.\face\update.ps1
```

O script faz isso em três passos:

1. **Tenta aplicar de novo.** Faz o build e roda o `face.ps1`. Na maioria dos updates, só isso já resolve.
2. **Se algum patch quebrou, busca a correção no projeto original.** Isso acontece quando o update muda o trecho de código que o patch procura. O script puxa do [skrabe/tweakcc-fixed](https://github.com/skrabe/tweakcc-fixed) (remote `upstream`) tudo o que mudou desde o último sync, inclusive versões novas das dependências. O commit do último sync fica salvo em `face/upstream-base.txt`. Só entram os arquivos que os dois projetos compartilham, e se algum der conflito com as mudanças daqui, ele é pulado.
3. **Testa e pede sua confirmação.** Roda build, lint e testes e aplica de novo. Se funcionar, mostra o que mudou e pergunta se pode fazer commit, push e publicar uma release. Se não funcionar, desfaz tudo e o Claude Code fica no original.

Só tem um caso em que o original não ajuda: os patches `face-welcome`, `face-input-band`, `face-bypass-color` e `face-user-pointer-color` foram criados aqui e não existem lá. Se for um deles que quebrou, o script avisa qual foi, e aí a correção é feita neste repositório (por exemplo, abrindo o Claude Code aqui e pedindo pra ajustar).

Nas outras máquinas, depois de uma release nova: `npm i -g …/tweakcc-face.tgz` e `tweakcc-face --face copilot` de novo.

## Variáveis de ambiente

| Variável                       | Pra que serve                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `TWEAKCC_CC_INSTALLATION_PATH` | Caminho do `claude.exe` / `cli.js` que vai receber o patch (padrão: detectado) |
| `TWEAKCC_CONFIG_DIR`           | Pasta dos backups e do `face.json` (padrão: `~/.tweakcc`)                      |
| `CLAUDE_CONFIG_DIR`            | Pasta de config do Claude Code (padrão: `~/.claude`)                           |
| `AGY_CONFIG_DIR`               | Pasta de config do Antigravity CLI (padrão: `~/.gemini/antigravity-cli`)       |
| `TWEAKCC_FACE_SPINNER`         | Texto do spinner                                                               |

Pra testar sem mexer na instalação de verdade, aponte as três primeiras pra uma cópia do binário e pastas temporárias.

## Desenvolvimento

```sh
npx -y pnpm@10 test     # vitest
npx -y pnpm@10 lint     # tsc + eslint
npx -y pnpm@10 format   # prettier
```

`face/release.ps1` publica uma release no GitHub: roda lint e testes, sobe a versão se a atual já tiver release, faz o build e anexa o pacote como `tweakcc-face.tgz`. O nome é fixo pra que o link `releases/latest/download/tweakcc-face.tgz` sempre aponte pra última.

O código fica em `src/`: `main.ts` (CLI), `apply.ts` (extrai, aplica e reempacota), `faces.ts` (paleta, theme e `face.json`) e `patches/` (os 10 patches). O resto cuida de detectar a instalação, dos backups e do formato do binário nativo.

## Origem e licença

Fork do [skrabe/tweakcc-fixed](https://github.com/skrabe/tweakcc-fixed), que por sua vez vem do [Piebald-AI/tweakcc](https://github.com/Piebald-AI/tweakcc). Aqui ficou só a parte visual: o editor de prompts, os reminders, o router, o fff e a interface de configuração foram removidos. [MIT](LICENSE), © Piebald LLC e contribuidores.
