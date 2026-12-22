# A spec e os tickets da leva completa

Os dois primeiros passos da leva completa. O usuário já confirmou o conteúdo, os seams e o modo no
interrogatório: o que as duas skills mandam conferir com ele (os seams, o corte) você decide pelo
documento, mostra e segue, sem perguntar.

1. **`to-spec <documento>`**, expandindo o documento in-place. Os seams são os da tabela de decisões; o
   que a spec precisar além deles entra nela, no ponto mais alto que servir. A seção `## Execução` fica
   no fim.
2. **`to-tickets <spec>`**: um ticket por fatia vertical, com o `bloqueadoPor` e a onda que ele dá
   (1, 2, ...), cortados por "O modo", abaixo, para o modo que a seção `## Execução` traz. Siga esse modo
   mesmo que a tabela saia diferente da previsão: diga em uma linha se ela a confirmou, e a nota de
   evolução registra a diferença.

## O modo: o paralelismo que o acoplamento deixa

O objetivo é o **máximo de paralelismo que a complexidade e o acoplamento dos tickets permitem**,
não o máximo que o harness oferece. Pese três coisas na tabela de tickets (no interrogatório, na
previsão dela):

- **Acoplamento.** Tickets que reescrevem o mesmo trecho (o mesmo tipo central, a mesma função, o
  mesmo arquivo de configuração), ou que dependem de uma decisão que o anterior toma no código,
  chegam à conciliação em conflito, e resolvê-lo custa mais do que rodá-los em série. Tocar o
  mesmo arquivo em trechos diferentes não é acoplamento: a conciliação resolve. Acoplado só um
  par? Ele vai em ondas seguidas, e o resto da onda segue junto. A maior parte dos tickets
  acoplada? Inline: a continuidade vê o conflito antes de ele acontecer, o que nenhum repasse
  conta.
- **Complexidade por ticket.** Ticket fundo (explora o código sozinho, mexe em vários arquivos,
  leva mais que minutos) ganha com um agente que chega limpo e com atenção cheia. Ticket raso (a
  spec já diz onde mexer, um arquivo, minutos) custa mais em agente do que em série: cada agente
  lê de novo o código que toca, os tokens se multiplicam pelos agentes, cada onda paralela traz a
  sua conciliação, e os sub-agentes dividem a janela de 5 h com a sessão.
- **Volume.** A soma dos tickets não cabe numa sessão? Sai do inline: a qualidade cai no fim da
  leva.

Daí o modo:

- **inline** — tickets acoplados, rasos, ou em cadeia (ondas de um ticket só), com o volume
  cabendo na sessão.
- **sub-agents** — ondas com tickets fundos e independentes entre si, ou spec com pontos em
  aberto: a sessão lê o retorno de cada ticket e ajusta o prompt do seguinte antes da próxima onda.
- **workflow** (só no Claude Code) — muitas ondas largas de tickets independentes, com portão
  forte (suíte e tipos que reprovam de verdade): a orquestração determinística e a sessão livre
  valem mais do que ler cada retorno, que ele só devolve no fim.

Em dúvida entre dois, o menos paralelo.

**No modo paralelo, as ondas o mais largas que o acoplamento deixa**, porque o paralelismo só se
paga com elas:

- só o `bloqueadoPor` real separa ondas: o ticket que usa código que outro cria ou reescreve o
  mesmo trecho que ele; bloqueio por precaução sai;
- o contrato que prenderia vários tickets (um tipo, uma assinatura) vira um ticket pequeno na
  primeira onda, para os outros partirem juntos na seguinte;
- ticket grande que segura a onda seguinte sozinho se divide, onde a spec permite, em partes que
  rodam juntas.
