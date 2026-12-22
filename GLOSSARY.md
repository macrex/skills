# Glossário

## Linguagem

**Leva**:
O trabalho que um `/faz <pedido>` interroga e um `/faz leva <documento>` cumpre, do entendimento até a validação, terminando num commit local só, que o `/cpv` empurra.
_Evitar_: tarefa, feature, sprint

**Prompt**:
O texto que o `/faz <pedido>` imprime ao fim do grill para o usuário colar, uma vez só: dispara o `/faz leva <documento>` e autoriza as skills reservadas ao usuário que a leva usa.
_Evitar_: linha da leva, comando

**Leva curta**:
A leva de até três fatias rasas, implementada inline direto do documento do entendimento, sem spec nem tickets publicados; as outras são a leva completa.
_Evitar_: leva rápida, leva simples

**Fase da leva**:
O ponto em que a leva está: grill, spec, tickets, implement, revisão, correções, qualidade, fechamento; a leva curta não tem spec nem tickets. No painel da leva, cada fase aparece pelo nome da skill que a cumpre (`to-spec`, `to-tickets`, `implement`, `code-review`), e o fechamento vira o aviso do `/cpv`.
_Evitar_: passo (quando se fala do estado observado), etapa

**Estado da leva**:
O que a própria leva grava dos seus marcos, lido por quem a acompanha.
_Evitar_: log, progresso

**Marco**:
Um registro que a leva acrescenta ao estado da leva quando algo muda: a fase, o ticket em curso, o resultado de um portão.
_Evitar_: evento, checkpoint

**Portão**:
A verificação que decide se um ticket fechou: verde ou vermelho, com até dois reparos; vermelho depois deles para só o ticket e os que dependem dele.
_Evitar_: gate, check

**Onda**:
Os tickets cujos bloqueadores já fecharam. Nos modos paralelos rodam juntos, cada um na sua worktree, e entram no branch da leva pela conciliação antes da onda seguinte; no inline rodam em série, na worktree da leva. Só o bloqueio entre tickets separa ondas; mexer no mesmo arquivo, não.
_Evitar_: fronteira, lote

**Branch da leva**:
O branch local e temporário que acumula o que cada onda conciliou ou, no inline, o commit de cada ticket; nunca vai para a origem, e no fechamento vira um commit só no branch de onde a leva partiu.
_Evitar_: branch de feature, branch de integração

**Conciliação**:
A fase automática ao fim de cada onda dos modos paralelos que junta os tickets dela no branch da leva, resolve os conflitos entre eles e verifica a soma.
_Evitar_: integração, merge (sozinho)

**Painel da leva**:
O painel que o `/painel-macrex` abre com o grill e a leva do workspace, uma aba por assunto: o pane do Claude Code ao lado da conversa, como o do `/diff`, ou, numa sessão em terminal do herdr-app, o painel Faz na coluna da direita.
_Evitar_: dashboard, monitor, statusline, TUI

**Barra de ação**:
A faixa do painel da leva, separada do conteúdo da aba, com a ação da aba aberta ou, sem ela, o que mais pede o usuário: o Prompt ainda não executado, o grill esperando resposta, um alerta, a leva fechada sem o `/cpv`. Some quando não há nada.
_Evitar_: rodapé, barra de status

**Barra de abas**:
A fileira no topo do painel da leva que troca o assunto da tela (Resumo, Grill, Execução, Git, Uso). O Resumo é a leva numa tela só; a Execução junta os tickets, os agentes da leva e os itens das fases; a Git é o repositório no git: a barra de ações (Commit, Pull, Push, Fetch, Branch e Merge) e as abas Histórico, Arquivos, Files, que junta o diff da sessão e a árvore do projeto, e Worktrees.
_Evitar_: menu, navegação

**Diff da sessão**:
O que a sessão mudou nos arquivos do repositório: o working tree comparado com a foto tirada quando a sessão começou, inclusive o que mudou por shell e sem o que já estava sujo antes.
_Evitar_: git status, alterações pendentes

**Alterações por commitar**:
A aba Arquivos da aba Git: o `git status` contra o HEAD em dois lados, o que vai no commit (o index) e o que fica fora (o working tree e o não rastreado), com a mensagem do commit na barra de ação, que a IA pode escrever pelo diff do que vai nele. O grafo dos commits fica no Histórico. A leva em curso trava a aba: ela comita sozinha no fechamento.
_Evitar_: stage, staging, diff da sessão

**Árvore do projeto**:
Os arquivos e pastas da raiz do projeto, sem o que o git ignora, que a aba Files da aba Git mostra com o arquivo novo marcado em verde e o alterado em amarelo; a lista muda quando surge arquivo novo, nunca pelo diff da sessão.
_Evitar_: explorer, navegador de arquivos

**Agentes da leva**:
Os sub-agentes, teammates e workflows que a leva abriu, que o próprio mod observa enquanto ela está ativa. Fora da leva o mod também os observa, mas só para o alerta.
_Evitar_: Agora, atividade, feed

**Alerta**:
O aviso na faixa acima do prompt e num toast de que a sessão espera por você: portão vermelho, agente aguardando ou sem saída, permissão pendente. Vale em qualquer sessão, com ou sem leva.
_Evitar_: notificação, aviso

**Retomada**:
Uma sessão nova que continua a leva aberta do mesmo documento a partir do estado da leva, sem refazer os tickets que já fecharam.
_Evitar_: resume, recomeço

**Conferência das skills**:
O registro de quais skills da leva a sessão em curso invocou de fato, confrontado com as fases que a leva declarou.
_Evitar_: auditoria, checklist

**Histórico de levas**:
As levas já fechadas de um workspace, com tempos, portões, reparos, modo do implement e modelos observados.
_Evitar_: log, métricas

**Grill na tela**:
Um grill respondido na página da grill-tela, de qualquer projeto da máquina, com endereço próprio que segue valendo depois do sim.
_Evitar_: sessão da tela, página do grill

**Grill no painel**:
Um grill na tela respondido no painel da leva do herdr-app, na aba Grill, uma questão por vez, com a faixa de todas no topo e a revisão antes do envio; é o mesmo grill da página da grill-tela, com o mesmo endereço, e fora do herdr-app segue na página.
_Evitar_: grill no mod, grill no herdr, grill no Faz

**Grill no terminal**:
Um grill respondido no diálogo do terminal, que o plugin registra no histórico de grills rodada a rodada e que lá aparece como No terminal; o grill na tela que voltou ao terminal aparece como Voltou ao CLI.
_Evitar_: grill do CLI, grill registrado

**Grill ativo**:
Um grill na tela sem o sim e sem a volta ao CLI, com algo acontecendo nele nas últimas 2 horas; o aberto mais velho que isso é um grill abandonado.
_Evitar_: grill em curso, grill aberto

**Histórico de grills**:
A tela inicial da grill-tela: os grills ativos num bloco no topo e, abaixo, todos os grills já feitos na máquina, na tela ou no terminal (os do terminal entram pelo plugin), com o projeto, o status e, no que virou leva, o prompt dela para copiar.
_Evitar_: lista de sessões, histórico (sozinho, que também é o de levas)
