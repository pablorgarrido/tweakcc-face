# tweakcc-face

Deixa o Claude Code com o visual do GitHub Copilot CLI: welcome box com mascote, spinner `_` piscando, input sem borda, `❯` azul e a paleta de cores do Copilot. É só visual: prompts, comportamento, atalhos e comandos continuam iguais. E dá pra voltar ao original com um comando.

> Inspirado no Copilot, **não oficial**. O mascote é desenho próprio, não é o da GitHub.

Testado no Claude Code **2.1.336** (instalação nativa no Windows): todos os patches aplicam e o binário patcheado roda normalmente. Instalações via npm também funcionam.

## O que muda

| No visual Copilot                                                   | Como é feito                                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Azul, roxo, verde e tons de cinza na interface                      | Theme nativo do Claude Code (`~/.claude/themes/copilot-face.json`), selecionado no `settings.json` |
| Welcome box com mascote, "_Modelo_ vX uses AI." e "Getting started" | Patch `face-welcome`                                                                               |
| Spinner `_` piscando com o texto "Trabalhando…"                     | Patches `thinking-verbs` e `thinker-symbol-*`                                                      |
| Input sem borda, com `❯` azul                                       | Patches `input-box-border` e `input-chevron-color`                                                 |
| `❯` azul nas mensagens do usuário, com uma faixa de fundo           | Patch `face-user-pointer-color` + `userMessageBackground` do theme                                 |
| "bypass permissions on" em roxo                                     | Patch `face-bypass-color`                                                                          |
| Fundo `#0d1117`                                                     | Color scheme do Windows Terminal em `face/windows-terminal-copilot.json` (instalado à parte)       |
| Status line (modelo, pasta, branch)                                 | `face/statusline-command.sh`, que pega as cores do `~/.tweakcc/face.json`                          |

## Instalar em outra máquina

Precisa de Node.js 20+. Cada [release](https://github.com/pablorgarrido/tweakcc-face/releases) já vem com o pacote pronto, sem precisar de build:

```powershell
npm i -g https://github.com/pablorgarrido/tweakcc-face/releases/latest/download/tweakcc-face.tgz
tweakcc-face --face copilot
```

Pra atualizar pra última release, é só rodar o mesmo `npm i -g`.

Se quiser também a status line, o color scheme do Windows Terminal e o backup verificado por SHA-256 (veja abaixo), use o `cara.ps1` que vem no pacote:

```powershell
& "$(npm root -g)\tweakcc-face\face\cara.ps1" -Acao Aplicar
```

## Como usar

Feche **todas** as sessões do Claude Code antes: no Windows não dá pra substituir um executável que está em uso.

```sh
tweakcc-face                     # pergunta qual visual aplicar
tweakcc-face --face copilot      # aplica o visual Copilot
tweakcc-face --face original     # volta o Claude Code original (mesmo que --restore)
```

Depois é só abrir uma sessão nova do Claude Code.

Rodando direto deste repositório, troque `tweakcc-face` por `node dist/index.mjs` (antes rode `npx -y pnpm@10 install` e `npx -y pnpm@10 build`).

No Windows, `face/cara.ps1 -Acao Aplicar` e `face/cara.ps1 -Acao Reverter` fazem a mesma coisa com uma camada extra de segurança: guardam um backup de cada arquivo que vai ser alterado (binário, `settings.json`, status line, theme, fragment do Windows Terminal), conferido por SHA-256. Também instalam a status line e o color scheme.

Pra trocar o texto do spinner sem mexer no código, coloque a frase em `face/spinner.local.txt` (fica fora do git) ou na variável `TWEAKCC_FACE_SPINNER`.

## Como funciona

- **Binário:** o tweakcc-face extrai o JavaScript de dentro do Claude Code, aplica os 9 patches visuais e reempacota o binário. Se algum patch falhar, nada é gravado: o Claude Code e o theme ficam do jeito que estavam. O binário novo só substitui o antigo depois de passar num teste com `--version`.
- **Backup:** na primeira vez, o binário original é salvo em `~/.tweakcc/native-binary.backup` (ou `cli.js.backup` numa instalação via npm). Toda aplicação parte desse backup, nunca de um binário já patcheado. E o backup nunca é sobrescrito por um binário com patch: o patch deixa um marcador (`__tweakcc`) e essa checagem recusa o arquivo.
- **Theme:** as cores ficam num theme nativo do Claude Code, não no binário. O theme anterior fica registrado no `~/.tweakcc/face.json` e volta com `--face original`. Se você escolheu outro theme no `/theme` nesse meio-tempo, ele é mantido. Antes de mexer no `settings.json`, é feita uma cópia em `settings.json.tweakcc-face.bak`.
- **Updates do Claude Code:** cada update troca o binário e leva os patches embora. O theme continua. Veja a próxima seção.

## Depois de um update do Claude Code

Todo update do Claude Code remove o visual. Nada roda sozinho em background: quando perceber que o visual sumiu, feche as sessões do Claude Code e rode, neste repositório:

```powershell
.\face\atualizar.ps1
```

1. Faz o build e aplica o visual com o código atual (`cara.ps1`). Na maioria dos updates isso já resolve.
2. Se algum patch falhar (o Claude Code mudou o código que o patch procura), busca no projeto original ([skrabe/tweakcc-fixed](https://github.com/skrabe/tweakcc-fixed), remote `upstream`) o que mudou desde o último sync, registrado em `face/upstream-base.txt`. Só traz os arquivos que os dois projetos têm em comum; os que dão conflito com as mudanças daqui ficam como estão. Também atualiza as dependências que o original atualizou (o leitor do binário, por exemplo).
3. Roda build, lint e testes e tenta aplicar de novo. Se der certo, mostra o diff e pergunta se quer fazer commit, push pro GitHub e publicar uma release nova pras outras máquinas. Se não der, desfaz tudo e o Claude Code fica original.

O original só corrige os patches que vieram dele (spinner, input e leitura do binário). Os patches `face-welcome`, `face-bypass-color` e `face-user-pointer-color` só existem aqui: se forem eles que quebraram, o script mostra quais foram, e a correção tem que ser feita neste repositório (por exemplo, abrindo o Claude Code aqui e pedindo pra ajustar).

Nas outras máquinas, depois de uma release nova: `npm i -g …/tweakcc-face.tgz` e `tweakcc-face --face copilot` de novo.

## Variáveis de ambiente

| Variável                       | Pra que serve                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `TWEAKCC_CC_INSTALLATION_PATH` | Caminho do `claude.exe` / `cli.js` que vai receber o patch (padrão: detectado) |
| `TWEAKCC_CONFIG_DIR`           | Pasta dos backups e do `face.json` (padrão: `~/.tweakcc`)                      |
| `CLAUDE_CONFIG_DIR`            | Pasta de config do Claude Code (padrão: `~/.claude`)                           |
| `TWEAKCC_FACE_SPINNER`         | Texto do spinner                                                               |

Pra testar sem mexer na instalação de verdade, aponte as três primeiras pra uma cópia do binário e pastas temporárias.

## Desenvolvimento

```sh
npx -y pnpm@10 test     # vitest
npx -y pnpm@10 lint     # tsc + eslint
npx husky               # depois de clonar: ativa o pre-commit hook (lint + testes)
```

`face/release.ps1` publica uma release no GitHub: roda lint e testes, sobe a versão se a atual já tiver release, faz o build e anexa o pacote como `tweakcc-face.tgz`. O nome é fixo pra que o link `releases/latest/download/tweakcc-face.tgz` sempre aponte pra última.

O código fica em `src/`: `main.ts` (CLI), `apply.ts` (extrai, aplica e reempacota), `faces.ts` (paleta, theme e `face.json`) e `patches/` (os 9 patches). O resto cuida de detectar a instalação, dos backups e do formato do binário nativo.

## Origem e licença

Fork do [skrabe/tweakcc-fixed](https://github.com/skrabe/tweakcc-fixed), que por sua vez vem do [Piebald-AI/tweakcc](https://github.com/Piebald-AI/tweakcc). Aqui ficou só a parte visual: o editor de prompts, os reminders, o router, o fff e a interface de configuração foram removidos. [MIT](LICENSE), © Piebald LLC e contribuidores.
