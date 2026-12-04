# tweakcc-face

Dá ao Claude Code a cara do GitHub Copilot CLI e tira-a quando quiseres. Só muda a aparência: prompts, comportamento, atalhos e comandos ficam como estão.

Estilo Copilot, **não oficial**. O mascote é próprio e não é o da GitHub.

Os patches aplicam no Claude Code **2.1.336** (instalação nativa no Windows) e o binário resultante arranca. O aspeto foi verificado no 2.1.335. Instalações npm também são suportadas.

## O que muda

| Na cara Copilot                                                              | Como                                                                                              |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Azul, roxo, verde e cinzas na interface                                      | Tema nativo do Claude Code (`~/.claude/themes/copilot-face.json`), selecionado em `settings.json` |
| Caixa de boas-vindas com mascote, "_Modelo_ vX uses AI." e "Getting started" | Patch `face-welcome`                                                                              |
| Spinner `_` a piscar com o texto "Trabalhando…"                              | Patches `thinking-verbs`, `thinker-symbol-*`                                                      |
| Input sem moldura, com `❯` azul                                              | Patches `input-box-border`, `input-chevron-color`                                                 |
| `❯` azul nas mensagens do utilizador, sobre uma faixa                        | Patch `face-user-pointer-color` + `userMessageBackground` do tema                                 |
| "bypass permissions on" a roxo                                               | Patch `face-bypass-color`                                                                         |
| Fundo `#0d1117`                                                              | Esquema do Windows Terminal em `face/windows-terminal-copilot.json` (instalado à parte)           |
| Linha de estado (modelo, caminho, branch)                                    | `face/statusline-command.sh`, que lê as cores de `~/.tweakcc/face.json`                           |

## Instalar noutra máquina

Requer Node.js 20+. Cada [release](https://github.com/pablorgarrido/tweakcc-face/releases) traz o pacote pronto, sem build:

```powershell
npm i -g https://github.com/pablorgarrido/tweakcc-face/releases/latest/download/tweakcc-face.tgz
tweakcc-face --face copilot
```

O mesmo comando `npm i -g` atualiza para a última release. Para ter também a statusline, o esquema do Windows Terminal e a cópia verificada por SHA-256 (ver abaixo), use o `cara.ps1` que vem no pacote:

```powershell
& "$(npm root -g)\tweakcc-face\face\cara.ps1" -Acao Aplicar
```

## Usar

Feche **todas** as sessões do Claude Code antes de aplicar: no Windows, um binário em uso não pode ser substituído.

```sh
tweakcc-face                     # pergunta qual cara
tweakcc-face --face copilot      # aplica a cara Copilot
tweakcc-face --face original     # repõe o Claude Code original (o mesmo que --restore)
```

A partir deste repositório, troque `tweakcc-face` por `node dist/index.mjs`, depois de `npx -y pnpm@10 install` e `npx -y pnpm@10 build`. Depois abra uma sessão nova do Claude Code.

No Windows, `face/cara.ps1 -Acao Aplicar` e `face/cara.ps1 -Acao Reverter` fazem o mesmo com uma camada extra. Guardam uma cópia de cada ficheiro tocado (binário, `settings.json`, statusline, tema, fragmento do Windows Terminal), verificada por SHA-256. Também instalam a statusline e o esquema de cores.

Para trocar o texto do spinner sem mexer no código, ponha a frase em `face/spinner.local.txt` (não vai para o git) ou na variável `TWEAKCC_FACE_SPINNER`.

## Como funciona

- **Binário:** o tweakcc-face extrai o JavaScript do Claude Code, aplica os 9 patches visuais e volta a empacotar o binário. Se algum patch falhar, nada é escrito: o Claude Code e o tema ficam como estavam. O binário novo só substitui o antigo depois de arrancar com `--version`.
- **Cópia de segurança:** na primeira execução, o binário original fica em `~/.tweakcc/native-binary.backup` (ou `cli.js.backup` numa instalação npm). Cada aplicação parte dessa cópia, nunca de um binário já alterado. A cópia nunca é substituída por um binário com patch: o patch deixa um marcador (`__tweakcc`) e o guarda recusa-o.
- **Tema:** as cores vivem num tema nativo do Claude Code, não no binário. O tema anterior fica registado em `~/.tweakcc/face.json` e volta com `--face original`. Se entretanto escolheu outro tema em `/theme`, esse fica. Antes de alterar `settings.json`, fica uma cópia em `settings.json.tweakcc-face.bak`.
- **Atualizações do Claude Code:** cada atualização substitui o binário e leva os patches. O tema fica. Veja a secção seguinte.

## Depois de uma atualização do Claude Code

Cada atualização do Claude Code tira a cara. Nada corre sozinho: quando der pela falta dela, feche as sessões do Claude Code e, neste repositório, corra

```powershell
.\face\atualizar.ps1
```

1. Faz o build e aplica a cara com o código atual (`cara.ps1`). Na maioria das atualizações isto basta.
2. Se algum patch falhar (o Claude Code mudou o código que ele procura), vai buscar ao projeto original ([skrabe/tweakcc-fixed](https://github.com/skrabe/tweakcc-fixed), remote `upstream`) o que mudou desde a última sincronização, guardada em `face/upstream-base.txt`. Traz só os ficheiros que os dois partilham. Os que chocam com as mudanças deste projeto ficam como estão. Também traz as versões novas das dependências (o leitor do binário, por exemplo).
3. Corre build, lint e testes e aplica outra vez. Se resultar, mostra o que mudou e pergunta se grava o commit, se o envia para o GitHub e se publica uma release para as outras máquinas. Se não resultar, desfaz tudo e o Claude Code fica original.

O original só corrige os patches que vieram dele (spinner, input, leitura do binário). Os patches `face-welcome`, `face-bypass-color` e `face-user-pointer-color` só existem aqui: se forem eles a falhar, o script diz quais, e o ajuste faz-se neste repositório (por exemplo, abrindo o Claude Code aqui e pedindo para os corrigir).

Nas outras máquinas, depois de uma release nova: `npm i -g …/tweakcc-face.tgz` e `tweakcc-face --face copilot` outra vez.

## Variáveis de ambiente

| Variável                       | Para quê                                                              |
| ------------------------------ | --------------------------------------------------------------------- |
| `TWEAKCC_CC_INSTALLATION_PATH` | Caminho do `claude.exe` / `cli.js` a alterar (por omissão é detetado) |
| `TWEAKCC_CONFIG_DIR`           | Pasta das cópias e do `face.json` (por omissão `~/.tweakcc`)          |
| `CLAUDE_CONFIG_DIR`            | Pasta de configuração do Claude Code (por omissão `~/.claude`)        |
| `TWEAKCC_FACE_SPINNER`         | Texto do spinner                                                      |

Para testar sem tocar na instalação real, aponte as três primeiras para uma cópia do binário e pastas temporárias.

## Desenvolvimento

```sh
npx -y pnpm@10 test     # vitest
npx -y pnpm@10 lint     # tsc + eslint
npx husky               # depois de clonar: liga o hook de pre-commit (lint + testes)
```

`face/release.ps1` publica uma release no GitHub: corre lint e testes, sobe a versão se a atual já tiver release, faz o build e anexa o pacote como `tweakcc-face.tgz` (nome fixo, para o link `releases/latest/download/tweakcc-face.tgz` servir sempre a última).

O código está em `src/`: `main.ts` (linha de comandos), `apply.ts` (extrair, aplicar e reempacotar), `faces.ts` (paleta, tema, `face.json`) e `patches/` (os 9 patches). Os outros ficheiros tratam da deteção da instalação, das cópias de segurança e do formato do binário nativo.

## Origem e licença

Fork de [skrabe/tweakcc-fixed](https://github.com/skrabe/tweakcc-fixed), que por sua vez deriva de [Piebald-AI/tweakcc](https://github.com/Piebald-AI/tweakcc). Fica só a parte visual. O editor de prompts, os reminders, o router, o fff e a interface de configuração foram removidos. [MIT](LICENSE), © Piebald LLC e contribuidores.
