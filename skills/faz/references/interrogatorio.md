# /faz <pedido> — o interrogatório, que começa no comando

## Confira as skills do Matt em disco

Confira pelo localizador: a sua lista de skills esconde as reservadas
(`disable-model-invocation`), mesmo instaladas.

```bash
node "<pasta desta skill>/scripts/skills-do-matt.js"
```

Saiu 1: nomeie as que faltam, dê o comando de instalação do seu harness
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
`mcp__macrex-skills__faz_marco`, com o `pedido`. As duas skills são o `/grill-with-docs`
(reservado ao usuário) montado com as duas peças, e o resultado tem de ser indistinguível dele.
Elas conduzem, não perguntas suas: o `grilling`, as rodadas; o `domain-modeling`, o vocabulário
dentro delas. As perguntas do `AskUserQuestion` entram no painel pelo `header`, que nomeia o tema
(nunca `Q1`). No mesmo painel, depois: `entendimento` com o `documento`, quando ele estiver
gravado, e o resumo do grill que a aba Grill mostra: `resumo`, o pedido e as decisões, e
`completo`, as decisões com o porquê, o que ficou fora e a execução. A
linha da leva o painel pega sozinho do localizador.

Questão que só se responde vendo ou rodando (o desenho de uma tela, um modelo de estado) passa antes
pela `prototype`: mostre o protótipo e só então pergunte. O veredito vai ao documento, com o trecho que
o decide quando a prosa diz menos que o código (uma máquina de estados, um tipo). O protótipo fica sem
commit e, decidida a questão, sai da working tree: apague o que ele criou e desfaça o que ele mudou,
senão a leva o toma por trabalho seu e para no squash.

O canal do grill é o configurado (no Claude Code, a opção **Canal do grill** do plugin), salvo
quando o pedido nomeia outro para este grill — "pelo terminal", "pelo CLI", "pelo
`AskUserQuestion`", "na tela", "no painel". Esse vale só para este grill: **nunca** mude a opção, os
`settings.json`, o `GRILL_CANAL` nem o bloco `<grill-canal>` por causa dele, e não discuta o
configurado. O terminal no lugar da tela, no Claude Code, é o marco `grill` com `canal: "cli"`,
chamado **sozinho e antes** do `grilling` e do `domain-modeling`: o plugin não sobe a página e o
`AskUserQuestion` pergunta no terminal. A tela no lugar do terminal é a skill `grill-tela`
conduzindo o ciclo inteiro. O painel, no Claude Code, é o marco `grill` com `canal: "painel"`,
também **sozinho e antes** das duas skills. Com a opção já em `painel`, o "na tela" não tem marco: a
instrução do canal diz o que fazer. Nos outros harnesses, "no painel" vale "na tela".

## A rodada da execução

Fronteira de conteúdo vazia, a última rodada do grill, pelo mesmo canal das outras, decide como a
leva vai rodar, porque depois dela nada mais é perguntado. Antes, faça a **previsão dos tickets**
pela tabela de decisões e pelos fatos do código: quantas fatias verticais, em quantas ondas, quais se
acoplam e quão fundo cada uma vai. Ela não precisa acertar: é a base da sugestão. Com o `time.md` do
projeto (a ferramenta `tempos` do vault-docs, `pasta` = a raiz do repositório), o tempo e o custo por
modo da Calibração entram na razão. Pergunte, com a previsão resumida no contexto:

- **como a leva roda**, numa questão só, com a recomendada primeiro e a razão de cada uma na descrição:
  - **curta** — só com até três fatias rasas: a tabela já diz onde mexer, e cada uma é questão de
    minutos. Implementa direto do documento, inline, sem spec nem tickets;
  - **completa**, uma opção por modo do implement que o seu harness oferece ("Modo do implement" na
    referência dele): escreve a spec e os tickets e os implementa nesse modo. A seção "O modo" de
    `references/tickets.md` diz qual indicar.

  Uma opção só? Não pergunte;
- só no Claude Code, os **modelos**, cada um com "o da sessão" recomendado ou outro que o usuário
  nomeia: o **da revisão** sempre, e o **do implement** só com sub-agents ou workflow recomendado (o
  usuário trocou o inline por um deles? pergunte-o na rodada seguinte).

Depois, consolide o entendimento numa tabela, com os **seams** em que a leva testa (na curta, o de cada
fatia) e as linhas da execução no fim, e peça o **sim do usuário** — a única confirmação da leva
inteira.

## Grave o entendimento

Dado o sim, o entendimento vira **um documento** ("Onde as notas vivem", no SKILL.md; no vault,
`salvar_nota tipo=spec`), que o `to-spec` expande in-place depois. A leva pode rodar noutra sessão,
sem este histórico: o que não estiver escrito não chega lá. Ele leva o pedido original, o
vocabulário canônico do `domain-modeling`, a tabela de decisões inteira, com os seams, e os fatos do
código que as sustentam (caminho e linha). No fim, a seção `## Execução`, que a leva lê no lugar de
perguntar: curta ou completa e o modo, os modelos, cada um pelo nome ou "o da sessão", e a previsão de
tickets que sustentou a escolha — na curta, as fatias em ordem, cada uma com o que entrega, o seam em
que se testa e a fatia de que depende.

## Entregue a linha

Rode o localizador com o tipo da leva — `curta` ou, na completa, `inline` ou `paralela` (sub-agents e
workflow) — e o título da nota ou o caminho do arquivo. Imprima a saída num bloco de código exatamente
como saiu, com o aviso, e pare: parar é ter entregado a linha.

```bash
node "<pasta desta skill>/scripts/skills-do-matt.js" --linha <curta|inline|paralela> "<documento>"
```

A linha é a que autoriza as reservadas (no Claude Code, "Autorização" na referência dele), e um nome
trocado ou partido não autoriza. Fora do Claude Code, ela sai com `<abertura>`: troque só essa
palavra pela abertura do seu harness ("Segurar a sessão" na referência dele, que também diz o que o
aviso acrescenta quando falta o pré-requisito).

O aviso da completa:

> Cole numa **sessão nova** (`/clear` ou outra janela), neste mesmo workspace. É a única colagem: a
> leva vai da spec ao commit local sem perguntar nada, e o contexto limpo é o que dá desempenho a ela.

O da curta:

> Cole **aqui mesmo**: a leva aproveita o que esta conversa já sabe, e vai até o commit local sem
> perguntar nada.
