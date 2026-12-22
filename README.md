<p align="center">
  <img src="assets/logo.svg" width="64" height="64" alt="Logo do macrex skills">
</p>

<h1 align="center">macrex skills</h1>

<p align="center">
  <b>Skills para agentes de IA. Um pedido vira código verificado: interrogatório, spec, tickets, implementação, revisão e teste de qualidade.<br>O <code>/painel-macrex</code> mostra a leva ao lado da conversa, e a documentação vive num vault Obsidian fora do repositório.</b>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-blue" alt="Licença: MIT"></a>
  <a href="https://github.com/macrex/skills/actions/workflows/ci.yml"><img src="https://github.com/macrex/skills/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/macrex/skills/releases/latest"><img src="https://img.shields.io/github/v/release/macrex/skills" alt="Release"></a>
  <img src="https://img.shields.io/badge/funciona%20com-Claude%20Code%20%C2%B7%20Pi%20%C2%B7%20Codex%20%C2%B7%20Antigravity-black" alt="Funciona com Claude Code, Pi, Codex e Antigravity">
</p>

```
> /faz exportar os chamados em CSV
> /painel-macrex
> /cpv
```

O `/faz` interroga até o pedido ficar claro e entrega a linha da leva. Colada uma vez, a leva roda sozinha até
tudo estar verificado e num commit local, sem perguntar mais nada, e o `/painel-macrex` acompanha cada passo:

https://github.com/user-attachments/assets/b1894356-3e85-48c4-9da4-b91bd38bb613

<p align="center"><sub>Demonstração de 30 segundos. Ligue o som para ouvir a música.</sub></p>

## Usar

| Comando | O que faz |
|---|---|
| `/faz <pedido>` | Interroga, grava o entendimento e entrega a linha que roda a leva inteira: spec, tickets, implementação, revisão em dois eixos e teste de qualidade. O pedido de até três fatias rasas pode ir em leva curta, que implementa direto do entendimento, sem spec nem tickets |
| `/painel-macrex` | Abre e fecha o painel da leva ao lado da conversa (só no Claude Code; as abas estão abaixo) |
| `/cpv` | Commita no estilo do repositório, empurra e registra a evolução no vault; `/cpv sem-vault` fecha só o git |
| `/obsidian-docs` | Registra spec, plano, ADR, bug, evolução ou análise no vault, um hub por projeto; `migrar` e `migrar tudo` copiam a documentação que já está no repositório. Também dispara sozinha quando um documento nasce |
| `/grill-tela` | Faz o grill do Matt Pocock numa página HTML local. O canal do grill é `cli` (o padrão, no terminal), `perguntar` (o agente pergunta no início), `tela` ou `painel` (o grill da `/faz` na aba Grill do painel Faz do herdr-app, só no Claude Code; nos outros, vale `tela`): opção **Canal do grill** em `/config` no Claude Code, `GRILL_CANAL` no Pi, regra no `AGENTS.md` no Codex e no Antigravity. Um servidor só por máquina atende todos os grills, cada um na sua URL, que segue abrindo a leitura do grill depois do sim; a raiz é o histórico de grills, com os ativos no topo e a coluna Prompt, cujo Copiar leva o prompt do `/faz leva` de cada grill que virou leva, aberto pelo ícone de relógio da página. O Seguir no terminal, no fim da página, pede confirmação, e o grill que foi ao terminal volta à tela na mesma URL quando você pede ao agente |

| Aba do painel | Mostra |
|---|---|
| Resumo | O andamento da leva numa tela: o trilho das sete fases, do grill à qualidade (na leva curta, sem spec nem tickets), cada uma com o estado e o tempo, a marca `!` na fase que entrou sem a skill dela e a previsão da leva; e quatro blocos, cada um com o botão que leva à aba dele: o grill (respondidas, estado e tempo), a execução (tickets verdes, um segmento por ticket, o ticket em curso e os agentes vivos), o código (arquivos alterados, linhas somadas e tiradas e o total do projeto) e o uso (custo, total de tokens com a parte em cache, janela de 5 horas e contexto). Fechada a leva, também o histórico das 5 últimas levas. Só o botão Limpar painel limpa o painel: tira o grill e a leva, aberta ou fechada, com o uso dela (a aberta perde a retomada); o `/clear` não mexe nele |
| Grill | O pedido, o estado, o tempo e quantas perguntas foram respondidas; cada pergunta do grill desta janela com o tema e a resposta, venha ela do terminal ou da página da `/grill-tela`; no herdr-app, com o canal `painel`, a rodada aberta do grill no painel, com a faixa de todas as questões e o estado de cada resposta no topo, uma questão por vez embaixo e, depois da última, a revisão de todas antes do envio, e a tela final dele, respondidas ali; o prompt da leva já executada, num cartão recolhido com o Ver, o Copiar e o Executar de novo; o entendimento gravado; o botão Histórico, que abre o histórico de grills, e, enquanto o grill corre na tela, o Grill na tela, que abre a página dele. Fica até o Limpar painel da aba Resumo |
| Execução | Os tickets verdes e a previsão da leva; por onda, cada ticket com o portão (testes e reparos), o modelo do agente, o tempo contra o previsto, o custo e os tokens, e a conciliação da onda embaixo deles (no modo inline, a verificação inteira); o clique no ticket abre e fecha as notas do que ele entregou. Depois, os sub-agentes, teammates e workflows fora dos tickets, com modelo, estado e o aviso de sem saída, e os passos da revisão, das correções e da qualidade, com os tokens do que rodou sozinho (o que se cruzou com outro da fase fica sem os dele) e o custo e os tokens de cada fase, que somam os que rodaram juntos. Os tokens saem do transcript que o Claude Code grava da sessão e de cada agente, medidos no portão de cada ticket e item e refeitos no fechamento. O agente vivo tem o botão Parar |
| Git | Recarrega do git em segundo plano a cada abertura e troca de aba, porque outro agente pode ter mexido no repositório; a tela só muda se o repositório mudou. Em cima de todas as abas, a barra de ações: Commit (leva aos Arquivos), Pull, Push, Fetch, Branch e Merge, com o selo do que há por commitar, por baixar (do último Fetch) e por enviar; a ação que roda gira, e ao terminar deixa embaixo da barra o aviso verde ou vermelho com a mensagem do git. O Branch abre o nome da branch nova; o Merge, a escolha do branch ou remoto que entra na atual. O merge que para em conflito traz no aviso o ✦ Resolver com IA, que manda ao agente, direto no terminal, o pedido de resolver os arquivos em conflito sem commitar o merge antes de mostrar o resultado. Embaixo das abas, os grupos Branches, Tags e Remotos: o aberto lista os refs, cada branch com o que tem por baixar e enviar (`40↓`), e o clique (ou o botão direito, no herdr-app) abre o menu do ref, com o Checkout, o Merge na atual e o Nova branch a partir dele. No Histórico, a primeira aba, o Todas as branches, a busca por mensagem, autor ou hash e o grafo do `git log --graph` (no herdr-app, desenhado em SVG: cada raia uma linha contínua na sua cor, curvas nos merges e o HEAD vazado), cada commit com os branches e tags, o assunto, o autor, há quanto e o hash, laranja no ainda não enviado; o commit aberto mostra o hash inteiro, o pai, o autor, a mensagem, o Copiar hash, o Desfazer no do HEAD ainda não enviado e os arquivos, cada um abrindo o diff. Nos Arquivos, o No commit e o Fora do commit, cada arquivo com a caixa e o diff, e a mensagem na barra, com o Escrever com IA, o (squash) Emendar o último commit, o Push logo em seguida e o Commit. Nas Worktrees, sempre com o número das que não são a principal, cada worktree com o branch, o estado e o Copiar caminho, o Remover na limpa e o Limpar registro na que saiu do disco. Na Files, o repositório, quantos arquivos a sessão alterou (e quantos deles já foram commitados) e as linhas somadas e tiradas; a árvore do projeto, sem o que o git ignora, com `N` no arquivo que a sessão criou, `M` no que ela alterou e ainda falta commitar e `✓` no que ela alterou e já commitou, as linhas de cada um, `•` na pasta fechada que tem algum deles e um filtro por trecho do caminho; o clique na pasta a abre e fecha. O Só alterados deixa só eles, com as pastas sempre abertas, e já vem ligado quando a sessão mudou algum arquivo. O `›` do arquivo alterado ou novo abre o diff embaixo dele, um por vez: abrir outro fecha o anterior |
| Uso | Os tokens desde o início da leva e o custo dela, com os tokens em cache e a parte deles embaixo do total, a janela de 5 horas com o reinício, o contexto, e os tokens por modelo e por agente |

Entre as abas e o conteúdo fica a **barra de ação**, com a ação da aba aberta: na aba Grill, a rodada do
grill no painel (o Anterior, o Próxima e, na última questão, o Revisar antes de enviar; na revisão, o Voltar
às perguntas e o Enviar tudo ao agente) ou o prompt do `/faz leva` ainda não executado, com os botões Clear, que roda o `/clear`, Executar, que põe o texto exato na caixa de envio, e,
com a página da `/grill-tela` aberta, Grill na tela; na Files da aba Git, o arquivo com o diff aberto, com o
Copiar diff e o Descartar; nos Arquivos, o commit. Sem ação da aba, ela mostra o que mais pede você, nesta ordem: no Resumo, o prompt ainda
não executado; o grill que aguarda resposta (com o Abrir Grill), o alerta da vez (portão vermelho,
permissão pendente, agente aguardando ou sem saída, com o Parar quando é de um agente vivo) e, fechada a
leva, o lembrete do `/cpv`. Sem nada a pedir, a barra some. Quando o grill termina, o painel não troca de
aba nem rola sozinho: o prompt aparece na barra do Resumo e da aba Grill, e segue lá depois do Clear, até a
leva dele começar; dali em diante ele fica só no cartão da aba Grill. Nas outras abas a barra não o traz.

`/faz` e `/cpv` só rodam quando você digita. A `/faz` precisa das skills do
[Matt Pocock](https://github.com/mattpocock/skills). No Codex e no Pi ela segura a sessão com um `/goal`
(nativo no Codex, extensão no Pi); no Antigravity, responda `continue` se a sessão parar antes do fim.
No Codex as skills atendem por `$macrex-skills:<nome>`, e a grill-tela roda fora do sandbox, que
bloqueia a rede local, com a sua aprovação.

## Instalar

Requisitos: Python 3.9+ e Node. Troque `~/obsidian/projetos` pela pasta de projetos do seu vault;
sem Obsidian, pule o que fala de vault.

### Claude Code

```
/plugin marketplace add macrex/skills
/plugin install macrex-skills@macrex
/plugin marketplace add mattpocock/skills
/plugin install mattpocock-skills@mattpocock
```

- Informe a pasta do vault ao habilitar e ligue o auto-update em `/plugin`, aba Marketplaces, `macrex`.
- Pede o Claude Code 2.1.287 ou mais novo. O `/painel-macrex` é um mod: só aparece onde a Anthropic já
  liberou os mods, e sem eles o resto do plugin funciona igual.
- No [herdr-app](https://herdr.dev), com o [painel-faz-herdr](https://github.com/macrex/painel-faz-herdr)
  instalado, o `/painel-macrex` mostra o painel **Faz** na coluna da direita, ao
  lado de Files e Changes, no lugar do pane do terminal; o botão Faz da barra de abas o abre também. Lá, a
  partir da versão 1.23.0 do plugin, o painel tem desenho próprio de aplicativo, com as mesmas cinco abas: a fonte de interface do app, pílulas
  e barras de progresso, o cabeçalho e as abas parados no topo e a barra de ação parada no rodapé. Com um
  painel-faz-herdr de antes desse desenho, ele segue aparecendo em células, igual ao pane: atualize-o com
  `git pull` e `node instalar.mjs`. Cada sessão no herdr-app roda o reparo dele, que repõe o painel e o
  botão quando outro instalador os tira. Num layout sem o painel, abre o pane de sempre. Com o **Canal do
  grill** em `painel`, o grill da `/faz` é um grill no painel: cada rodada abre o painel Faz na aba Grill e é
  respondida ali, uma questão por vez, com a faixa de todas no topo (opções com a recomendada marcada, resposta
  própria, nota e mensagem à parte recolhidas atrás dos botões que as abrem, Decida você, Não entendi, Adiar e
  Seguir no terminal) e a revisão de todas antes do Enviar tudo ao agente, e a tela final também, com o sim, o
  ajuste e a marca de ADR. É o mesmo grill da página da `/grill-tela`, no mesmo endereço: fora do
  herdr-app, num layout sem o painel ou com um painel-faz-herdr que ainda não desenha o grill, a rodada
  cai na página, e um toast diz por quê.
- Depois de instalar ou atualizar, reinicie a sessão (`claude --continue` mantém a conversa); até lá
  vale a versão anterior.
- O servidor do vault sobe com o primeiro de `python3`, `python` e `py` que rode Python 3.9+; o atalho da Microsoft Store fica de fora.
- Skills antigas em `~/.claude/skills` ganham do plugin: remova-as.
- Opcional: `/plugin install image-preview@macrex` mostra a imagem de um `[Image #N]` colado ao passar
  o ponteiro sobre ele. É a cópia do mod Image Preview do
  [better-claude](https://github.com/midudev/better-claude), de midudev; pede o `"tui": "fullscreen"`.

### Pi

```bash
pi install https://github.com/macrex/skills
pi install https://github.com/mattpocock/skills
pi install npm:@narumitw/pi-goal
export OBSIDIAN_VAULT=~/obsidian/projetos      # Windows: setx OBSIDIAN_VAULT D:\obsidian\projetos
export GRILL_CANAL=perguntar                   # opcional: cli (padrão), perguntar ou tela
```

- Em `~/.pi/agent/settings.json`, troque a entrada do Matt por
  `{ "source": "https://github.com/mattpocock/skills", "skills": ["skills/engineering/**", "skills/productivity/**"] }`,
  as mesmas skills que o plugin do Claude Code instala.
- Levas de vários tickets: suba `continuationLimits.automaticTurns` em `~/.pi/agent/pi-goal.json`.
- `pi install npm:pi-subagents` habilita o modo sub-agents.

### Codex

```bash
git clone https://github.com/macrex/skills ~/.codex/skills/macrex
git clone https://github.com/mattpocock/skills ~/.codex/skills/mattpocock
codex mcp add vault-docs -- python ~/.codex/skills/macrex/skills/obsidian-docs/scripts/servidor_vault.py --vault ~/obsidian/projetos   # python3 fora do Windows
```

Regras do vault no `AGENTS.md`: `node ~/.codex/skills/macrex/hooks/vault-rules.js regra >> AGENTS.md`.
Para o grill perguntar o canal,
`node ~/.codex/skills/macrex/hooks/grill-canal.js regra >> AGENTS.md` (`regra tela` vai sempre à tela;
apagar o bloco `<grill-canal>` volta ao CLI). Atualize com `git pull` nas duas pastas e troque o bloco
`<vault-obsidian>`, como no passo 3 de "Outros agentes".

### Antigravity (CLI `agy`)

```bash
git clone https://github.com/macrex/skills ~/.gemini/antigravity-cli/macrex
git clone https://github.com/mattpocock/skills ~/.gemini/antigravity-cli/mattpocock
cp -r ~/.gemini/antigravity-cli/macrex/skills/* ~/.gemini/antigravity-cli/mattpocock/skills/*/*/ ~/.gemini/config/skills/
agy mcp add vault-docs -- python ~/.gemini/config/skills/obsidian-docs/scripts/servidor_vault.py --vault ~/obsidian/projetos   # python3 fora do Windows
```

O `agy` só lê skill direto em `~/.gemini/config/skills/` (a pasta global desde a 1.2.14), daí a cópia.
Regras do vault no `~/.gemini/GEMINI.md`, o arquivo de regras de todo projeto, como o do grill:
`node ~/.gemini/antigravity-cli/macrex/hooks/vault-rules.js regra >> ~/.gemini/GEMINI.md`.
Para o grill perguntar o canal,
`node ~/.gemini/antigravity-cli/macrex/hooks/grill-canal.js regra >> ~/.gemini/GEMINI.md` (`regra tela`
vai sempre à tela; apagar o bloco `<grill-canal>` volta ao CLI). Atualize com `git pull` nos dois
clones, repita o `cp` e troque o bloco `<vault-obsidian>`, como no passo 3 de "Outros agentes".

### Outros agentes (Cursor, Gemini CLI, Copilot, OpenCode, Windsurf...)

1. Skills: `npx skills@latest add macrex/skills -g -a cursor` (ou `gemini-cli`, `github-copilot`,
   `opencode`, `windsurf`, `'*'`). Se também usa o plugin no Claude Code, clone na pasta de skills do
   agente, como no Codex: o `npx` grava em `~/.agents/skills`, que o Claude Code também lê, e cada
   skill aparece duas vezes.
2. MCP `vault-docs`, como servidor stdio no config de MCP do agente:
   `python <pasta da skill obsidian-docs>/scripts/servidor_vault.py --vault ~/obsidian/projetos`
   (`python3` fora do Windows).
3. Regras do vault, no `AGENTS.md` ou `CLAUDE.md`; a cada atualização das skills, repita e apague o
   bloco `<vault-obsidian>` antigo, que não acompanha o hook:

   ```bash
   curl -fsSLo vault-rules.js https://raw.githubusercontent.com/macrex/skills/main/hooks/vault-rules.js
   node vault-rules.js regra >> AGENTS.md && rm vault-rules.js
   ```

## Créditos e licença

O fluxo que a `/faz` encadeia é do [Matt Pocock](https://github.com/mattpocock/skills) (MIT); este
repositório não redistribui código dele. Licença MIT, veja [LICENSE](LICENSE).
