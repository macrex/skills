# /faz <pedido> — o interrogatório, que começa no comando

## Confira as seis em disco

Confira pelo localizador: a sua lista de skills esconde as reservadas
(`disable-model-invocation`), mesmo instaladas.

```bash
node "<pasta desta skill>/scripts/skills-do-matt.js"
```

Saiu 1: faltam as marcadas `FALTA`. Nomeie-as, dê o comando de instalação do seu harness
("Skills do Matt" na referência do seu harness) e **pare aqui**.

## Confira o repositório

```bash
git rev-parse --verify -q HEAD
```

Falhou (fora do git ou sem commit)? Siga com o interrogatório, mas diga isso ao usuário agora e
repita no aviso da linha: a revisão da leva compara contra `HEAD`, que ainda não existe, e fora
do git o `/cpv` não tem o que fechar. `git init` e o commit inicial são dele, antes de colar a
linha — nunca seus.

## Interrogue

Invoque `grilling` e `domain-modeling` **na mesma leva de chamadas, antes da primeira pergunta**,
e no Claude Code registre nela também o marco `grill` no painel da leva: ferramenta
`mcp__macrex-skills__faz_marco` (listada só pelo nome, carregue-a antes pelo `ToolSearch`), com o
`pedido` em poucas palavras (até 60 caracteres). As duas skills são o `/grill-with-docs`
(reservado ao usuário) montado com as duas peças, e o resultado tem de ser indistinguível dele.
Elas conduzem, não perguntas suas: o `grilling`, as rodadas; o `domain-modeling`, o vocabulário
dentro delas. As perguntas do `AskUserQuestion` entram no painel pelo `header`, que nomeia o tema
(nunca `Q1`). No mesmo painel, depois: `entendimento` com o `documento`, quando ele estiver
gravado, e o resumo do grill que a aba Grill mostra: `resumo`, o pedido e as decisões em até 600
caracteres, e `completo`, as decisões com o porquê, o que ficou fora e a execução, em até 6000. A
linha da leva o painel pega sozinho do localizador.

O canal do grill é o configurado (no Claude Code, a opção **Canal do grill** do plugin), salvo
quando o pedido nomeia outro para este grill — "pelo terminal", "pelo CLI", "pelo
`AskUserQuestion`", "na tela", "no painel". Esse vale só para este grill: **nunca** mude a opção, os
`settings.json`, o `GRILL_CANAL` nem o bloco `<grill-canal>` por causa dele, e não discuta o
configurado. O terminal no lugar da tela, no Claude Code, é o marco `grill` com `canal: "cli"`,
chamado **sozinho e antes** do `grilling` e do `domain-modeling`: o plugin não sobe a página e o
`AskUserQuestion` pergunta no terminal. A tela no lugar do terminal é a skill `grill-tela`
conduzindo o ciclo inteiro. O painel, no Claude Code, é o marco `grill` com `canal: "painel"`,
também **sozinho e antes** das duas skills: daí em diante, o resultado de cada `AskUserQuestion`
diz onde a rodada está e o que fazer. Com a opção já em `painel`, o "na tela" não tem marco: a
instrução do canal diz o que fazer. Nos outros harnesses, "no painel" vale "na tela".

## A rodada da execução

Fronteira de conteúdo vazia, a última rodada do grill, pelo mesmo canal das outras, decide como a
leva vai rodar, para ela não parar depois. Antes, faça a **previsão dos tickets** pela tabela de
decisões e pelos fatos do código: quantas fatias verticais, em quantas ondas, quais se acoplam
(reescrevem o mesmo trecho ou dependem de uma decisão que outra toma) e quão fundo cada uma vai.
Ela não precisa acertar: é a base da sugestão, e a leva segue o que ficar decidido. Com o
`time.md` do projeto disponível (a ferramenta `tempos` do vault-docs, `pasta` = a raiz do
repositório), a Calibração dele entra na razão da recomendação do modo e dos modelos, com o tempo
e o custo por fase e modo. Pergunte,
cada um com a previsão resumida no contexto:

- o **modo do implement**, entre os que o seu harness oferece ("Modo do implement" na referência
  dele), com o que a seção "O modo" de `references/leva.md` indica para a previsão marcado como
  recomendado e a razão de cada um na descrição. Harness com só o inline não pergunta o modo;
- só no Claude Code, os **modelos**, cada um com "o da sessão" recomendado ou outro que o usuário
  nomeia: o **da revisão** sempre, e o **do implement** só com o modo recomendado em sub-agents ou
  workflow (o usuário trocou o inline por um deles? pergunte-o na rodada seguinte).

Depois, consolide o entendimento numa tabela, com as linhas da execução no fim, e peça o **sim do
usuário** — a única confirmação de conteúdo da leva inteira.

## Grave o entendimento

Dado o sim, o entendimento vira **um documento**: a leva roda noutra sessão, sem este histórico,
e o que não estiver escrito não chega lá. Ele nasce onde as notas do projeto vivem, e é ele que o
`to-spec` expande in-place depois:

- MCP `vault-docs` na sessão → vault Obsidian pela `/obsidian-docs`, `salvar_nota tipo=spec`.
- Sem ele → o tracker que `/setup-matt-pocock-skills` configurou. Sem nenhum, os arquivos locais
  que `to-spec` e `to-tickets` já escrevem por padrão (`.scratch/<feature>/`).

O documento leva o pedido original, o vocabulário canônico do `domain-modeling`, a tabela de
decisões inteira do interrogatório e os fatos do código que as sustentam (caminho e linha). No
fim, a seção `## Execução`, que a leva lê no lugar de perguntar: o modo do implement, a previsão
de tickets que o sustentou e, no Claude Code, o modelo do implement (com o modo paralelo) e o da
revisão, cada um pelo nome ou "o da sessão".
Guarde como ele é endereçável (título da nota ou caminho do arquivo): a linha cita isso.

## Entregue a linha

Imprima o aviso e a linha para o usuário
colar, e pare: parar é ter entregado a linha. A linha sai **pronta do localizador**: rode-o com o
documento, imprima a saída num bloco de código exatamente como saiu, sem reescrever nem juntar
linhas.

```bash
node "<pasta desta skill>/scripts/skills-do-matt.js" --linha "<documento>"
```

`<documento>` é como a nota é endereçável. Fora do Claude Code a primeira linha sai com
`<abertura>`: troque só essa palavra pela abertura do seu harness ("Segurar a sessão" na
referência dele, que também diz o que o aviso acrescenta quando falta o pré-requisito). A linha
nomeia as skills como o localizador as acha, cada nome abrindo uma linha ("Autorização" na
referência do seu harness): é ela que autoriza as três reservadas, e um nome trocado ou partido
não autoriza. Ela é só a abertura e as três reservadas, mais, fora do Claude Code, a condição de
fechamento que o `/goal` lê; o resto da leva está em `leva.md`. O pedido original não vai na
linha: já está no documento.

> Cole numa **sessão nova** (`/clear` ou outra janela), neste mesmo workspace. O entendimento
> está todo no documento, e a leva é longa: começar com o contexto limpo é o que dá desempenho a
> ela.
