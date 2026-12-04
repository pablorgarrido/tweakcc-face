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

## Usar

Requer Node.js 20+. Feche **todas** as sessões do Claude Code antes de aplicar: no Windows, um binário em uso não pode ser substituído.

```sh
npx -y pnpm@10 install
npx -y pnpm@10 build

node dist/index.mjs                   # pergunta qual cara
node dist/index.mjs --face copilot    # aplica a cara Copilot
node dist/index.mjs --face original   # repõe o Claude Code original (o mesmo que --restore)
```

Depois abra uma sessão nova do Claude Code.

No Windows, `face/cara.ps1 -Acao Aplicar` e `face/cara.ps1 -Acao Reverter` fazem o mesmo com uma camada extra. Guardam uma cópia de cada ficheiro tocado (binário, `settings.json`, statusline, tema, fragmento do Windows Terminal), verificada por SHA-256. Também instalam a statusline e o esquema de cores.

Para trocar o texto do spinner sem mexer no código, ponha a frase em `face/spinner.local.txt` (não vai para o git) ou na variável `TWEAKCC_FACE_SPINNER`.

## Como funciona

- **Binário:** o tweakcc-face extrai o JavaScript do Claude Code, aplica os 9 patches visuais e volta a empacotar o binário. Se algum patch falhar, nada é escrito: o Claude Code e o tema ficam como estavam. O binário novo só substitui o antigo depois de arrancar com `--version`.
- **Cópia de segurança:** na primeira execução, o binário original fica em `~/.tweakcc/native-binary.backup` (ou `cli.js.backup` numa instalação npm). Cada aplicação parte dessa cópia, nunca de um binário já alterado. A cópia nunca é substituída por um binário com patch: o patch deixa um marcador (`__tweakcc`) e o guarda recusa-o.
- **Tema:** as cores vivem num tema nativo do Claude Code, não no binário. O tema anterior fica registado em `~/.tweakcc/face.json` e volta com `--face original`. Se entretanto escolheu outro tema em `/theme`, esse fica. Antes de alterar `settings.json`, fica uma cópia em `settings.json.tweakcc-face.bak`.
- **Atualizações do Claude Code:** cada atualização substitui o binário e leva os patches. O tema fica. Veja a secção seguinte para reaplicar automaticamente.

## Depois de uma atualização do Claude Code

O Claude Code atualiza-se sozinho e cada atualização remove os patches. O modo `--auto` repõe-nos:

```sh
node dist/index.mjs --auto
```

- Não faz nada se a cara escolhida for a original ou se o `claude.exe` ainda tiver a cara (verifica o marcador `__tweakcc`; demora uns 3 segundos).
- Se uma atualização tirou a cara, guarda a versão nova como cópia de segurança e aplica a cara outra vez, com o mesmo texto do spinner (fica guardado em `face.json`).
- Funciona com sessões do Claude Code abertas, como o próprio atualizador do Claude Code. O executável em uso passa a `claude.exe.tweakcc-old-*`: essas sessões continuam como estavam e as novas já abrem com a cara. A cópia posta de lado é apagada numa execução seguinte, quando já não está em uso.
- Se a cara falhar numa versão nova (o Claude Code mudou o código que um patch procura), o `--auto` regista a versão em `~/.tweakcc/auto-failed.txt` e não volta a tentar até sair outra versão. Para tentar de novo depois de ajustar o patch, apague esse ficheiro.
- O que faz fica em `~/.tweakcc/auto.log`.

No Windows, `face/auto.ps1` liga isto a uma tarefa agendada (sem administrador, sem janela):

```powershell
.\face\auto.ps1 -Acao Ligar       # a cada 30 min (-Minutos para mudar)
.\face\auto.ps1 -Acao Estado      # última execução, falhas e fim do registo
.\face\auto.ps1 -Acao Agora       # corre já
.\face\auto.ps1 -Acao Desligar
```

A tarefa usa o `dist/` deste repositório: depois de mudar o código, refaça o build.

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
```

O código está em `src/`: `main.ts` (linha de comandos), `apply.ts` (extrair, aplicar e reempacotar), `faces.ts` (paleta, tema, `face.json`) e `patches/` (os 9 patches). Os outros ficheiros tratam da deteção da instalação, das cópias de segurança e do formato do binário nativo.

## Origem e licença

Fork de [skrabe/tweakcc-fixed](https://github.com/skrabe/tweakcc-fixed), que por sua vez deriva de [Piebald-AI/tweakcc](https://github.com/Piebald-AI/tweakcc). Fica só a parte visual. O editor de prompts, os reminders, o router, o fff e a interface de configuração foram removidos. [MIT](LICENSE), © Piebald LLC e contribuidores.
