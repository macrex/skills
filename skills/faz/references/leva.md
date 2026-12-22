# /faz leva — a leva que a linha dispara

A linha colada autoriza as skills reservadas que ela nomeia, porque é o usuário quem as nomeia: na leva
curta, a `implement`; na completa, `to-spec`, `to-tickets` e a do implement, `implement` no inline e
`implement-spec` nos modos paralelos. O `code-review` você invoca sozinho. Onde o harness tem laço
(o `/goal` do Pi e do Codex), a condição dele é a leva inteira; se a sessão não o confirmou, diga isso
ao usuário em uma linha e siga assim mesmo: a linha vale como pedido dele.

**Todas se cumprem como o seu harness invoca skills** ("Invocar uma skill" na referência do seu
harness); seguir de memória o que a skill faria não é invocá-la, e ainda faz o relatório dizer que
ela rodou. Antes do primeiro passo, nesta ordem:

1. o localizador, `node "<pasta desta skill>/scripts/skills-do-matt.js"`;
2. onde a autorização das reservadas vale só no turno da linha ("Autorização" na referência do seu
   harness), as da linha em sequência — depois você as cumpre na ordem dos passos, sem invocá-las de
   novo. Confira que todas carregaram: recusa se resolve agora, com o usuário ainda presente;
3. `git status --porcelain`: o que já estiver sujo não é da leva;
4. onde o harness tem painel da leva, os marcos de `references/painel.md`, a começar pelo
   `inicio`.

**A leva não para, e nada é perguntado**: o usuário pode estar longe por horas. O que uma skill mandar
conferir com ele, e a dúvida que surgir no caminho, você decide pelo documento e, onde ele cala, pela
opção mais fácil de desfazer; a nota e o relatório final listam cada uma como decidida por você. O
principal foi decidido no interrogatório, e está na seção `## Execução` do documento:
curta ou completa, o modo do implement (a curta é sempre inline), o modelo do implement (os agentes
por ticket, os reparos deles e a conciliação) e o da revisão (os agentes do `code-review` e os das
correções). "O da sessão" é `model` omitido; fora do Claude Code, todo agente roda no modelo que o
harness configura. A spec da curta é o próprio documento, e os tickets dela, as fatias dessa seção.
Documento sem a seção: a leva é completa, com os modelos da sessão, no modo que "O modo" de
`references/tickets.md` indicar entre os que a skill da linha permite; diga qual e por quê em uma linha.

## Os passos, e o que cada um produz

| Passo | Faz | Produz |
|---|---|---|
| spec e tickets | só na completa: `to-spec` e `to-tickets`, por `references/tickets.md` | a spec, no próprio documento, e um ticket por fatia vertical, em ondas separadas só pelo acoplamento real |
| implement | a skill da linha, **no modo da seção `## Execução`** ("Os modos", abaixo). O commit vai só nos branches da leva, nunca na working tree principal; o `code-review`, as correções e o fechamento que ela pede são os passos seguintes desta tabela, e o PR fica de fora | o branch da leva verde, com um commit por ticket ou o merge de cada um |
| squash | sem skill: `git merge --squash leva/<slug>` na working tree principal ("Worktrees e squash", abaixo) | tudo da leva staged, sem commit |
| code-review | `code-review`, com `HEAD` de ponto fixo. O squash está staged e sem commit: a lista de commits é vazia por desenho, e o diff é `git diff HEAD` mais os arquivos de `git ls-files --others --exclude-standard`, lidos inteiros, menos o que já estava sujo antes da leva; a checagem de diff vazio é sobre ele (a skill de antes da 1.3.2 ancora em `<fixo>...HEAD`, que aqui é vazio). Passe a spec como argumento (o conteúdo, via `ler_nota integral=true`, quando está no vault). Os sub-agentes que ela manda abrir você mesmo abre ("Sub-agente" na referência do seu harness), no modelo da revisão; sem sub-agente no harness, os eixos rodam na sessão, um de cada vez, cada um com o seu relatório | um relatório por eixo, lado a lado |
| correções | sem skill: um sub-agente novo (ou a sessão, onde não há), no modelo da revisão, recebe os relatórios e aplica os achados de Spec, as quebras de padrão documentado e todo defeito de comportamento. O smell é julgamento: entra só quando o conserto apaga código, e os outros vão à nota como não aplicados. Achado que se revela errado é recusado com o motivo. Mais de dez a aplicar vão em lotes de uns cinco relacionados, um sub-agente novo por lote, um lote de cada vez. O que mudou entra no índice só pelos caminhos da leva (`git add <caminho>`, nunca `git add -A`) | working tree corrigida e staged, suíte verde |
| qualidade | sem skill: os verificadores do projeto; depois um script no scratchpad sobe o que der para subir (no Claude Code a skill `run` ajuda) e exercita os caminhos reais | contagem de verificações; falha causada pelo script conserta o script e reexecuta |
| fechamento | só com a qualidade verde, a ordem de "O fechamento", abaixo | um commit local só; na nota, as portas de mão única, o que mudou, o que a revisão pegou, o que não foi verificado e os tempos, previsto contra real |

## A previsão de tempo

**O tempo é o da máquina**: o seu, com as ferramentas, os sub-agentes e os verificadores rodando, sem
a espera pelo usuário — nunca o de um desenvolvedor humano escrevendo o código.

No painel, o marco `tickets` leva o perfil e a onda de cada ticket (1 em todas as fatias da curta), e
devolve a previsão de cada um, pela mediana do perfil no modo, e a da leva inteira, que é a que você
diz ao usuário, em uma linha com o modo, antes do implement. Mande a sua previsão só quando o ticket
tem um fato que os da base não tinham — um verificador a mais que roda por minutos —, com ele no
`motivo`, ou quando falta a mediana do perfil no modo: aí parta da de outro modo e diga que o fez.
Sem `time.md`, mande a de cada ticket e a da leva.

Sem o painel (Pi, Codex, Antigravity), a base é a seção `## Calibração` do `time.md`, que a
ferramenta `tempos` do vault-docs devolve (`pasta` = a raiz do repositório): cada ticket prevê a
mediana, no modo, do perfil dele, o mais pesado que o portão roda: `texto` (só .md ou configuração),
`unidade` (a suíte de unidade), `tela` (interface conferida no navegador) ou `pesado` (e2e, bateria ou
build de minutos). A leva que você mesmo prevê soma, no inline, os tickets e uma verificação inteira; no modo
paralelo, cada onda dura o seu ticket mais longo mais a conciliação dela; e as outras
fases (na curta, sem spec nem tickets) somam a mediana de cada uma. Sem base, minutos de máquina, com o portão pesando mais que o código.

Linha que não serve mais — a leva que rodou com a máquina travada, as de antes de uma mudança no
portão — se apaga do Registro do `time.md` à mão.

## Os modos

**Todo ticket, nos três**, cumpre: a `tdd` do Matt, nos seams da spec, que já estão acordados e não se
perguntam de novo;
serviço externo dublado; toda linha alterada rastreando até o ticket; a versão do projeto intocada,
porque ela sobe uma vez, no fechamento; e o portão no fim — a suíte e os verificadores de minutos, e
do pesado (o e2e no navegador, as baterias) só a parte que cobre o que ele mudou. A parte que falha
roda de novo sozinha uma vez, e a que passa aí conta como verde e é relatada como instável. Vermelho
tem até dois reparos.

- **inline**: você, na worktree da leva, um ticket por vez, na ordem do `bloqueadoPor`. Portão verde,
  commit no branch da leva (`ticket <n>: <o que entregou>`), e o seguinte parte dele. Fechado o
  último, a verificação inteira do projeto roda uma vez, com o pesado (no painel, o item
  `Verificação inteira`), com a mesma repetição única da parte que falha. Vermelha por algo que
  nenhum ticket toca? Rode-a no `HEAD` de onde a leva partiu: vermelha lá também, a falha é de antes, e
  nenhum ticket sai por ela ("Quando algo trava"). Senão, ache o commit culpado pelo que a falha toca ou
  por `git bisect`, e conserte em até dois reparos, cada um commitado.
- **sub-agents**: a onda inteira dispara junta, um sub-agente por ticket ("Sub-agente" na
  referência do seu harness), no modelo do implement, cada um na sua worktree. O prompt de cada
  um sai de `workflow-tickets.md`, ao lado deste arquivo: o `PREAMBULO`, a worktree e o branch do
  ticket (as linhas de `naWorktree` e `commitar`), as notas dos bloqueadores dele e, onde há painel,
  as linhas dos marcos do próprio ticket (`marcos`); e o portão é você lendo o que ele
  devolve. O ticket cujos bloqueadores já pousaram todos no branch da leva parte da ponta atual
  dele sem esperar a onda anterior fechar — salvo quando a inteira tem parte pesada: aí ele
  espera a onda fechar, e a máquina livre. A onda de um
  branch só você mesmo pousa, pelas linhas do `conciliar()`, sem abrir sub-agente de conciliação.
  Nas outras, a conciliação não espera a onda fechar, onde o harness manda mensagem a um
  sub-agente ("Mensagem a um sub-agente" na referência dele): o primeiro ticket verde abre o
  sub-agente que concilia, no modelo do implement, com o prompt de `conciliar` só com ele e a
  linha "outros tickets da onda chegam por mensagem: depois do pouso de cada um, devolva o que fez
  e espere, com o item em espera no painel; a inteira e a remoção, só quando a mensagem disser que
  a onda fechou". Cada verde seguinte vai a ele por mensagem, na ordem em que chega; a última,
  depois que o último ticket da onda voltou, diz que ela fechou e traz as worktrees e os branches a
  remover e os parados da onda. Sem mensagem a sub-agente, fechada a onda, um sub-agente no modelo
  do implement concilia.
- **workflow** (só no Claude Code): o esqueleto de `workflow-tickets.md`.

## Worktrees e squash

- **O branch da leva**, `leva/<slug>`, nasce do `HEAD`, com o `<slug>` tirado do título do documento;
  a working tree principal fica no branch de onde a leva partiu. No inline, a worktree dele é a
  única: `git worktree add -b leva/<slug> <pasta> HEAD`, com a pasta fora da working tree principal (o
  scratchpad, onde há). Nos modos paralelos, `git branch leva/<slug> HEAD`, e cada ticket ganha
  `leva/<slug>-<n>` a partir da ponta dele: `git worktree add -b leva/<slug>-<n> <pasta> leva/<slug>`.
  Dependência que o `.gitignore` deixa de fora (`node_modules`, venv) e a verificação pede se instala
  em cada worktree.
- **Conciliação**, ao fim de cada onda dos modos paralelos, automática e sem perguntar nada: o prompt
  `conciliar()` de `workflow-tickets.md`. A onda seguinte parte da ponta conciliada; ticket nunca é
  refeito porque a base mudou.
- **Squash**, depois do implement, na working tree principal: antes, compare
  `git diff --name-only HEAD leva/<slug>` com os sujos de antes da leva. Sujo que o squash
  sobrescreveria interrompe a leva ali, sem squash, e o relatório diz qual é. Sem colisão,
  `git merge --squash leva/<slug>`: a revisão, as correções e a qualidade rodam sobre o que ele deixa
  staged.
- **Sem git ou sem commit no repositório**, a worktree não nasce: os tickets rodam em cadeia na
  working tree principal, sem commit, sem conciliação e sem squash, e o fechamento não commita.
  Diga isso ao usuário e sugira iniciar o git e fazer o primeiro commit (o commit é dele).
- **Retomada:** a leva interrompida continua da ponta do branch da leva; o que já está nele não se
  refaz, nem a spec já expandida e os tickets já publicados. Ticket verde cujo branch `leva/<slug>-<n>`
  ainda está fora da ponta (`git branch --no-merged leva/<slug>`) entra nela antes do seguinte: nos modos
  paralelos, pela conciliação; no inline, por `git merge --no-ff`. No inline, use a worktree que
  `git worktree list` mostra nele (sem ela, `git worktree add <pasta> leva/<slug>`), e descarte dela o
  que o ticket interrompido deixou sem commit.

## O fechamento

Só com a qualidade verde, nesta ordem, na working tree principal:

1. a versão sobe **uma vez**, aqui, onde o projeto versiona, conferida pelo verificador dele, e
   entra no índice;
2. o varredor de segredos do `/cpv`, o `scripts/segredos.js` da skill `cpv` instalada
   (`node <pasta da cpv>/scripts/segredos.js <raiz>`). Só segue com a última linha começando com
   `LIMPO`;
3. onde há painel, o marco `fase` `fechamento`, que grava a leva no `time.md` do vault; ele nunca
   entra no repositório;
4. o commit squash, local: `git commit -m "<mensagem>" -- <caminhos da leva>` (os do
   `git diff --cached --name-only HEAD`, fora os sujos de antes dela, que o pathspec deixa de
   fora), com a mensagem no estilo do `git log` do repositório e a autoria do usuário (o
   `user.name` e o `user.email` do git), sem `Co-Authored-By` nem trailer de assistente. **Nunca
   push**: enviar à origem é do `/cpv`, que o usuário digita;
5. a limpeza: `git worktree remove --force` de cada worktree da leva, `git worktree prune` e
   `git branch -D` do branch da leva e dos `leva/<slug>-<n>`. No Windows a remoção falha com
   arquivo preso por processo: apague a pasta, rode o `git worktree prune` de novo e apague o
   branch; worktree ou branch `leva/*` órfão de leva já fechada sai junto. A worktree de ticket
   parado que sobrou passa antes pelo que o `conciliar()` faz com os parados, e o
   `parado/<slug>-<n>` fica: é do usuário;
6. onde há painel, o marco `fechamento`, depois do commit;
7. a nota de evolução no tracker, que abre com uma frase do que a leva entregou e traz em seguida
   as **portas de mão única** dela — o que é
   difícil de desfazer depois de entrar (migração de dado, chamada a serviço externo, mudança de
   segurança ou de permissão), cada uma com o ticket dela, ou a frase de que não há nenhuma —,
   porque é a parte que pede a leitura do usuário; e com a seção `## Tempos`: a tabela do
   resultado do `fechamento`, e uma frase sobre o maior desvio. Sem painel, a seção leva
   só as previsões. As falhas instáveis que os portões e as conciliações relataram vão nas
   Pendências, com o texto literal e o que rodava junto, para o projeto corrigir, e os
   `parado/<slug>-<n>` também, com o ticket de cada um.

Qualidade vermelha, segredo achado ou validação reprovada: o commit squash e o `fechamento` não
acontecem; tudo fica staged, o branch da leva fica (o trabalho está commitado nele), a nota segue
com as previsões em `## Tempos`, e o relatório diz por quê.

## Quando algo trava

- Ticket vermelho depois dos dois reparos para **só ele e os que dependem dele**, em qualquer
  modo: os independentes seguem, e o trabalho dele fica commitado em `parado/<slug>-<n>`. Nos modos
  paralelos, o branch dele não entra na conciliação, e o `conciliar()` o guarda; no inline, commite o
  que há, `git branch parado/<slug>-<n>` e volte a worktree à ponta de antes dele
  (`git reset --hard <ponta>`). O relatório diz qual ficou e o nome desse branch; os passos seguintes
  rodam sobre os tickets que fecharam.
- Verificação inteira do inline vermelha depois dos dois reparos: guarde a ponta em
  `parado/<slug>-<n>`, com o `<n>` do culpado, volte à ponta de antes dos reparos
  (`git reset --hard <ponta>`), reverta o commit dele e os dos que dependem dele, do último ao primeiro
  (`git revert`), e rode a inteira de novo.
- Ticket que a conciliação recusa (o merge dele ficou vermelho depois dos dois reparos dela, e ela
  o desfez) para, com os que dependem dele e com o que já trazia o merge dele: o da mesma onda que
  mesclou a ponta depois dele, que a conciliação recusa junto, e o que já tinha partido dessa
  ponta, que você para (`git merge-base --is-ancestor <o merge do recusado> <branch>`), porque
  pousá-lo traria o recusado de volta. O branch de cada um fica como o do ticket vermelho, e os
  outros da onda seguem conciliando.
- Verificação inteira do inline cuja falha já está no `HEAD` de onde a leva partiu: os tickets ficam.
  Conserte o que for do portão ou do código, **uma vez**, num commit à parte; vermelho de novo, siga,
  e o relatório diz qual falha é de antes: com ela o fechamento não commita.
- A conciliação cuja falha já está na ponta de antes da onda desfaz todos os merges e para o implement
  inteiro, com `entregues`, `parados` e `pendentes` no retorno. Rode a verificação você mesmo,
  conserte o que for do portão ou do código, e retome do próximo (fim de `workflow-tickets.md`) —
  **uma vez**. Vermelho de novo: o implement para ali, os passos seguintes rodam sobre os tickets
  conciliados, e o relatório diz qual ficou.
- Passo bloqueado por causa externa (túnel, credencial, rede) é relatado com o
  motivo; os seguintes continuam sobre o que está pronto.
- Verificado é o que você viu na saída. O relatório final separa o que foi
  exercitado do que não foi (a interface que ninguém abriu no navegador).
