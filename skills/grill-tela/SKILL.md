---
name: grill-tela
description: Canal tela do grilling do Matt Pocock — o mesmo grill, respondido numa página HTML local. Use quando o usuário escolhe o grill na tela ou pede "grill na tela", "grill no navegador", "grill em HTML".
---

# grill-tela — o grill do Matt numa tela HTML local

# Versao: 2.15

Esta skill só troca o canal do `grilling`, cujas regras continuam valendo: em vez de perguntar no
terminal, você publica cada rodada numa página local e espera o usuário responder lá. O
`grilling` ainda não está carregado nesta sessão? Carregue-o antes, como o seu harness carrega uma
skill.

O canal do grill tem quatro modos: `cli` (o padrão), `perguntar`, `tela` e `painel`, que é a tela
respondida na aba Grill do painel Faz do herdr-app e só existe no Claude Code: nos outros harnesses,
`painel` vale `tela`. No Claude Code é a opção
**Canal do grill** do plugin (`/config`); no Pi, `GRILL_CANAL`; no Codex e no Antigravity, o bloco
`<grill-canal>` no `AGENTS.md`. Em `cli`, esta skill só entra quando o usuário a pede.

O programa é `scripts/grill-tela.js`, relativo à pasta deste SKILL.md. Abaixo, `G` é
`node "<pasta>/scripts/grill-tela.js"`.

## O harness

Leia só o seu. **Esperar** é como rodar o passo 4 do ciclo.

- **Claude Code** — pasta: a "Base directory for this skill". Nos modos `tela` e `painel`, as rodadas não
  passam por esta skill: faça cada uma pelo `AskUserQuestion`, e o plugin sobe a página (no `painel`,
  leva a rodada ao painel Faz no lugar de abrir o navegador), publica a
  rodada e devolve a chamada sem respostas, com a URL do grill: siga o que o resultado dela diz, e a
  resposta chega na mensagem seguinte. A skill entra só
  na fronteira vazia, para o passo 6 nessa URL, que no `painel` o plugin também leva ao painel Faz; nenhum resultado trouxe a URL? O usuário voltou ao
  CLI, e o grill termina nele. Pedida pelo usuário, escolhida no `perguntar` ou mandada pelo
  plugin (o grill de fora da `/faz`, cujo `AskUserQuestion` ele não leva à página), ela faz o
  ciclo inteiro. Esperar: `G aguardar <url>` com `run_in_background: true`, e **encerre o turno**; o
  Claude Code reacorda você quando ele terminar. Em sessão sem supervisão, passe `timeout` de até 2 h.
- **Pi** — pasta: o `location` da skill. Esperar: o laço, com o `timeout` do `bash` acima de 150 s.
- **Codex** — pasta: `~/.codex/skills/grill-tela` ou, no clone do README,
  `~/.codex/skills/macrex/skills/grill-tela`. Com o sandbox ligado, todo comando `G` roda fora
  dele, com a escalação pedida ao usuário: o sandbox bloqueia rede até em 127.0.0.1, e sem ela o
  `iniciar` não sobe. Esperar: o laço, com o timeout do comando acima de 150 s; voltou com o
  processo ainda rodando, espere-o até o fim.
- **Antigravity (CLI `agy`)** — pasta: `~/.gemini/config/skills/grill-tela`. Esperar: o laço, em
  primeiro plano; se o comando for para segundo plano, acompanhe-o até o fim.

**Perguntar**, o canal do terminal para onde o grill volta: `AskUserQuestion` no Claude Code; nos
demais, em texto, e encerre o turno.

**O laço**: `G aguardar <url> --ate 120` em primeiro plano. Saiu `{"tipo":"pendente"}`? Rode de
novo, sem escrever nada ao usuário. Chegou mensagem do usuário entre duas voltas? É ele escrevendo
no terminal: "Voltar ao CLI", abaixo.

## O ciclo

1. **Uma vez:** `G iniciar --projeto <nome do projeto> --pedido "<o pedido do usuário, em poucas
   palavras>"`. Ele garante o servidor da máquina (um só, que atende todos os grills e fica no ar
   até o reboot), cria o grill com o pedido como nome no histórico, abre o navegador e imprime a
   URL do grill, que todo comando seguinte recebe e que segue abrindo o grill depois do sim.
   Escreva-a ao usuário: o navegador pode não abrir (SSH, contêiner, sandbox).
2. **Cada rodada:** escreva o JSON da rodada (num arquivo temporário, ou por stdin com `-`) e rode
   `G rodada <url> <arquivo.json>`. Saiu com código 1? Corrija o JSON pela lista de erros e repita
   antes de seguir: o usuário ainda não viu nada.
3. Escreva ao usuário a linha que o comando imprimiu.
4. Espere com `G aguardar <url>`, do jeito do seu harness. Terminou sem JSON (morto por tempo)?
   Rode de novo: a resposta não se perde. `{"tipo":"substituido"}` é um `aguardar` anterior que
   outro substituiu: ignore-o.
5. Mostre ao usuário a tabela das respostas (vem pronta, acima do JSON), para o histórico da
   sessão guardá-la, e siga o `grilling` com o JSON da última linha; os comentários contam como
   resposta do usuário. A questão que voltou sem escolha segue a marca:
   - `delegado` (Decida você): decida você, diga ao usuário o que escolheu e por quê, e a linha
     dela na final leva `"origem": "agente"`.
   - `esclarecer` (Não entendi): reescreva a questão em termos mais simples na próxima rodada.
   - `adiado` (Adiar): a questão fica na fronteira, para uma rodada depois.

   `{"tipo":"texto","texto":"…"}` é uma mensagem que o usuário escreveu à parte na tela: trate-a
   como mensagem dele. A rodada segue aberta na tela, então espere de novo (passo 4) pelas
   respostas dela.
6. Fronteira vazia: `G final <url> <arquivo.json>` com a tabela consolidada de decisões, cada
   linha com a sua proveniência (em "Contratos"), depois espere de novo.
   - `{"tipo":"sim","adrs":[…]}` vale como o sim do usuário ao entendimento (por exemplo o sim que
     a `/faz` pede). `adrs` traz as linhas que o usuário marcou como ADR:
     com o vault na sessão (alguma ferramenta do servidor `vault-docs`, seja qual for o prefixo),
     registre cada uma como ADR pela skill `obsidian-docs` (`salvar_nota tipo=adr`), com o
     `motivo` e as `alternativas` rejeitadas no corpo; sem o vault, liste-as ao usuário.
   - `{"tipo":"ajuste","texto":"…"}`: reabra uma rodada a partir do texto e volte ao passo 2.

## Retomar

Cada sessão fica em disco, e `G sessoes [--projeto <nome>]` as lista. Um comando disse que o
servidor não respondeu, ou você voltou de uma compactação: tente **uma vez**
`G iniciar --projeto <nome> --retomar --id <id>`, com o `<id>` o carimbo `AAAAMMDD-HHMMSS` da URL
(sem `--id`, a última sessão do projeto, que pode ser o grill de outra janela). Ele sobe o servidor
se preciso, traz de volta o histórico, a rodada em aberto e a final, e imprime a URL (a mesma,
salvo se a porta fixa 47110 estava ocupada e o servidor subiu noutra), que substitui a antiga em
todo comando seguinte. Repita o comando que falhou ou, com a rodada já na tela, espere (passo 4):
a resposta que você não recebeu volta no `aguardar`. A sessão já terminou
com o sim? O `--retomar` não sobe servidor e imprime o JSON do sim na última linha: siga o passo 6
com ele. A sessão voltou ao CLI? O `--retomar` a devolve à tela, na mesma URL, esperando a rodada
seguinte. Saiu com código 1 (não há o que retomar)? Voltar ao CLI.

## Histórico

`G historico` sobe o servidor se preciso, abre o navegador e imprime a URL do histórico de grills
(a raiz do servidor): os ativos no topo e todos os grills da máquina, com o projeto e o status de
cada um, e o Copiar do prompt da leva no grill que virou leva. Passe-a ao usuário que pedir o histórico. `G abrir <url>` reabre um grill ou o
histórico, subindo o servidor se ele caiu.

O grill feito no terminal entra no histórico por `G registrar`, que grava direto no disco, sem
servidor, só em sessão no terminal (a fase `cli`) ou na que nenhum servidor no ar segura, que ele
leva ao terminal, e imprime a URL do grill:
`G registrar --projeto <nome> [--pedido <texto>] <arquivo.json | ->` cria a sessão,
`G registrar <url> <arquivo.json | ->` anexa a ela. O corpo é `{"tipo":"terminal","questoes":[…],"respostas":[…]}`
(as questões no contrato da rodada; as respostas `{id, marca, escolha, comentario}`, a marca em
`aceito`, `outra`, `delegado`, `esclarecer` ou `adiado`) ou `{"tipo":"sim","documento":"…"}`.
`{"tipo":"linha","linha":"…"}`, só com a `<url>`, grava a linha da leva que o grill virou em
qualquer fase, para o Copiar do histórico. No Claude Code o plugin o roda sozinho a cada rodada do
grill da `/faz` no terminal e na linha da leva; você não o roda.

## Voltar ao CLI

- O `aguardar` devolveu `{"tipo":"cli"}`, ou o `--retomar` falhou: siga o grill no terminal, pelo
  "perguntar" do seu harness, a partir da rodada em aberto.
- O usuário escreveu no terminal enquanto você esperava: pare de esperar (no Claude Code,
  `TaskStop` no id da tarefa em background; no laço, não rode a próxima volta), rode
  `G cli <url>`, trate a mensagem dele e siga o grill no terminal.
- O usuário pediu para o grill que foi ao terminal voltar à tela: rode
  `G iniciar --projeto <nome> --retomar --id <id>` (Retomar), passe a URL a ele e publique a rodada
  seguinte nela; no Claude Code com o canal tela, o plugin leva o `AskUserQuestion` seguinte à página.

## Contratos

Rodada — 2 a 4 opções por questão, exatamente uma `"recomendada": true`, ids únicos; `contexto` e
`descricao` são opcionais e aceitam markdown curto (negrito, itálico, código, link); `previa`,
opcional, é o desenho da opção (mockup ASCII, trecho de código), que a página mostra como veio,
num bloco monoespaçado:

```json
{"rodada": 1, "questoes": [
  {"id": "Q1", "cabecalho": "Transporte", "titulo": "Como o agente e a tela conversam?",
   "contexto": "Hoje o grill é **todo no CLI**.",
   "opcoes": [{"rotulo": "Servidor local", "descricao": "Node, só stdlib", "recomendada": true},
              {"rotulo": "Artifact", "descricao": "Página no claude.ai", "previa": "+------+\n| tela |\n+------+"}]}]}
```

Final — só `decisao` e `escolha` são obrigatórios:

```json
{"tabela": [{"decisao": "Transporte", "escolha": "Servidor local", "motivo": "Só stdlib, sem dependência",
  "alternativas": ["Artifact"], "origem": "aceitou", "duravel": true}]}
```

A proveniência, que a tela mostra, sai das respostas:

- `origem`: `aceitou` quando a marca foi `aceito`; `ditou` quando foi `outra` (outra opção ou
  resposta própria); `agente` quando a marca foi `delegado`, quando o usuário delegou a escolha a
  você num comentário como "decida você", ou quando você a tirou do código sem perguntar.
- `motivo`: por que esta escolha, numa frase: o comentário do usuário, senão a `descricao` da
  opção escolhida.
- `alternativas`: os `rotulo` das outras opções da questão, as rejeitadas.
- `duravel`: `true` só quando valem os três critérios de ADR: difícil de reverter, surpreendente
  para quem não viu o contexto e fruto de um trade-off real. A caixa "Registrar como ADR" já abre
  marcada nessas linhas, e o usuário marca ou desmarca as outras.

Na resposta da rodada, `marca` é `aceito` (a recomendada), `outra` (outra opção ou resposta
própria, em `escolha`), ou uma das que vêm com `escolha: null`: `delegado`, `esclarecer` ou
`adiado`.
