# Os marcos da leva no painel (Claude Code)

- `inicio`, logo depois das reservadas da linha, com o `documento` dela (o que vem depois de `leva` na abertura) e os `sujos`.
  A leva completa entra na fase `spec`; a curta leva também `fase: "implement"` e começa nela.
- `fase` ao entrar em cada fase seguinte. A de `implement` leva o `modo` e o `branch` da leva
  (`leva/<slug>`), que o estado da leva guarda para a retomada; a curta a manda assim que cria o branch.
- `tickets` com a lista `{ id, titulo, perfil, onda }` e o `modo` da seção `## Execução`, assim que o
  `to-tickets` publicar ou, na curta, logo depois do `inicio`, com as fatias. De novo, inteira e com os
  novos no fim, quando a leva ganhar tickets (os que já
  andaram guardam o portão, o tempo, a previsão, o perfil e a onda; nunca reenvie o `portao` deles); `ticket` com o campo
  `ticket`, o `id` dele, ao começar cada um; `portao` com o `ticket`, os `reparos` e os `testes` quando o executor
  os informou, e as `notas`. Nos modos workflow e sub-agents quem marca `ticket` e
  `portao` são os agentes de cada ticket (as linhas de `marcos`, em `workflow-tickets.md`, vão no
  prompt deles), porque só eles veem a hora real do começo e do fim, e o painel soma ao ticket o
  custo dos turnos do agente que o marcou e mede os tokens dele no transcript da sessão e dos
  agentes. Quando a notificação do fim chegar, a sessão só acerta o que diverge do retorno:
  `portao` vermelho para os `parados` e os `pendentes`, e `ticket` e `portao` para o fechado que
  nenhum agente marcou.
- `item` na fase implement: nos modos paralelos, `Conciliação <n>`, com o `<n>` da onda, pelas chamadas
  do prompt `conciliar()` de `workflow-tickets.md`; no inline, `Verificação inteira`, ao abri-la e, com o
  `portao`, ao fechá-la.
- `item` em cada passo da revisão, das correções e da qualidade: um por eixo da revisão
  (`Standards`, `Spec`) ao abrir o sub-agente e de novo, com `portao` e o número de achados em
  `detalhe`, quando o relatório chegar; nas correções, `Achados da revisão`, com a contagem de
  aplicadas e recusadas; na qualidade, um por verificador, nomeado por ele (`Testes`, `Build`,
  `Download real`), com a contagem em `detalhe`.
- `fechamento` no fim, depois do commit squash: o hook `so_com_pedido` só libera esse commit com
  a leva aberta, e o `fechamento` a fecha. O `fechamento` leva o resumo que a aba Grill passa a
  mostrar no lugar do resumo do entendimento: `resumo`, o pedido e o que a leva entregou, e
  `completo`, as decisões do grill, os tickets com o que cada um entregou, o que a revisão achou
  e as pendências.

**Retomada:** resposta do `inicio` com `retomada na fase` traz a leva aberta do mesmo
documento. Diga ao usuário em uma linha de onde retomou, pule as fases já passadas, comece o
implement do primeiro ticket que não está verde, da ponta do `branch` da leva que a resposta
devolve (no workflow, as notas dos verdes semeiam `entregues`, no fim de `workflow-tickets.md`), e use no
`code-review` os sujos gravados. Os modelos não ficam no estado da leva: com implement ou revisão
pela frente, leia-os de novo na seção `## Execução` do documento (`leva.md`).

**Conferência das skills:** resposta que traz `sem /<skill> invocada` quer dizer que esta
sessão entrou na fase sem ter invocado a skill dela. O `code-review` você invoca na hora. A
reservada que a linha nomeia e que só agora se vê que faltou, com o turno da linha já passado, não para a
leva: cumpra-a pelo `SKILL.md` dela (o caminho sai do localizador com `--json`), e o relatório final diz
que ela não foi invocada. Na curta, `sem /to-spec` quer dizer que o `inicio` foi sem a `fase`: mande a
`fase` `implement`.
