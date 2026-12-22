# Esqueleto do Workflow de implementação

Vale inteiro quando o implement do `/faz` roda em **workflow** (só no Claude Code); no sub-agents
valem os prompts dele, o `PREAMBULO` e o `conciliar()`. O `/faz` já invocou a `implement-spec`; os
agentes por ticket não a invocam de novo — o preâmbulo carrega o que ela pede, e o portão é quem cobra.

Seis coisas você preenche antes de rodar, e todas saem do projeto, não daqui: onde os tickets
estão (o tracker que o `/faz` já escolheu), o `bloqueadoPor` de cada um, **os comandos de verificação do projeto** em três listas (a inteira, o
portão do ticket e a rápida), a `RAIZ` com o `BRANCH` da leva e a pasta `LEVA_WT` da worktree
dele, o nome da `tdd` que o localizador imprimiu, e uma dica por ticket que economize exploração ao agente. Ao adaptá-lo, o portão segue decidindo só por `testsPass` e
`checksPass` (comparar prosa já parou uma cadeia verde), e as `notes` de cada ticket seguem
alimentando os que dependem dele.

```js
export const meta = {
  name: 'leva-tickets',
  description: 'Implementa os tickets da spec em ondas, um por worktree, com portao, conciliacao e reparo',
  phases: [{ title: 'Implementacao' }, { title: 'Conciliacao' }, { title: 'Reparo' }],
}

// n: o id que o marco tickets deu ao ticket no painel; bloqueadoPor: os n dos tickets que a tabela
// do to-tickets poe antes deste
const TICKETS = [
  { n: '01', ticket: '<identificador do ticket no tracker>', dica: '...', bloqueadoPor: [] },
]

// Os comandos reais do projeto, um por linha. Se o repositorio nao tem um
// verificador alem do teste, esta lista tem uma linha so.
const VERIFICACAO = ['<comando de teste>', '<comando de tipos/lint/build>', '<e2e, bateria: o que leva minutos>']
// o portao do ticket: a VERIFICACAO sem o que leva minutos e ocupa a maquina (o e2e no navegador, as
// baterias e simulacoes), que os tickets paralelos rodariam juntos e que ficaria instavel com a
// carga; o pesado roda so na conciliacao, com a maquina livre. Sem nada pesado: repita a VERIFICACAO
const VERIFICACAO_TICKET = ['<comando de teste>', '<comando de tipos/lint/build>']
// o que a conciliacao roda depois de cada merge: os comandos de segundos (os tipos, os testes dos
// arquivos que o merge trouxe, um script rapido do projeto), nunca a suite que leva minutos, que
// entra na VERIFICACAO, uma vez, depois do ultimo merge da onda. Verificacao toda de segundos:
// repita a VERIFICACAO
const VERIFICACAO_RAPIDA = ['<comando de tipos>', '<testes dos arquivos que o merge trouxe>']

// a working tree principal, o branch da leva (a sessao o cria do HEAD), a worktree dele, e false
// sem git ou sem commit: a worktree nasce do HEAD
const RAIZ = '<caminho absoluto do repositorio>'
const BRANCH = 'leva/<slug>'
const LEVA_WT = '<scratchpad da sessao>/leva-<slug>'
const WORKTREES = true
const TDD = '<nome da tdd no localizador>'

// a falha que passa sozinha: uma repeticao, e o relato que o projeto usa para corrigi-la
const INSTAVEL = 'Parte da verificacao que falha (um teste, uma parte do e2e) roda de novo sozinha UMA vez: verde sozinha, ela conta como verde e vai em notes como instavel, com o texto literal da falha e o que rodava junto; vermelha sozinha, e falha de verdade. Nunca mais de uma repeticao.'
const SO_LOCAL = 'sem trailer de assistente; nada de push. Na working tree principal, nenhum git add, commit, stash, checkout nem reset.'
const GIT = WORKTREES
  ? `Commit so no branch do ticket, de dentro da worktree dele, ${SO_LOCAL}`
  : 'Nao faca git commit nem push; na working tree principal, tambem nao faca git add, stash, checkout nem reset.'
// cada comando na sua crase: ligados por &&, o agente cola a linha inteira, e a worktree isolada recusa o comando composto
const emLista = (comandos) => comandos.map((c) => `\`${c}\``).join(', ')
// o que o portao do ticket deixa de fora, para a conciliacao
const DE_FORA = VERIFICACAO.filter((c) => !VERIFICACAO_TICKET.includes(c))

const PREAMBULO = [
  'Voce implementa UM ticket. Leia-o no tracker, e leia a spec que ele referencia, antes de tocar no codigo.',
  `${GIT} Cirurgico: toda linha alterada rastreia ate o ticket.`,
  'Nao suba a versao do projeto: ela sobe uma vez, no fechamento da leva.',
  `Invoque a skill ${TDD} e construa o ticket por ela, nos seams da spec, que ja estao acordados: nao os confirme com ninguem. Servico externo e dublado, nunca chamado de verdade.`,
  `Portao obrigatorio antes de responder, um comando por chamada: ${emLista(WORKTREES ? VERIFICACAO_TICKET : VERIFICACAO)}. So responda depois de ver a saida verde.`,
  WORKTREES ? `Do que leva minutos (${emLista(DE_FORA) || 'nada'}), rode so a parte que cobre o que voce mudou (a parte do e2e da tela que tocou), nunca o conjunto: ele roda na conciliacao, com a maquina livre.` : '',
  // o conflito com o que ja pousou e de quem escreveu a mudanca: o ticket chega a conciliacao com a ponta do branch da leva
  WORKTREES ? `Com o portao verde e commitado, mescle a ponta do branch da leva no seu: \`git merge ${BRANCH}\` de dentro da sua worktree. O merge trouxe commits? Resolva voce mesmo os conflitos, que voce conhece a intencao da mudanca, conclua o merge, rode o portao de novo e commite; so responda com ele verde.` : '',
  INSTAVEL,
].filter(Boolean).join('\n')

const SCHEMA = {
  type: 'object',
  properties: {
    ticket: { type: 'string' },
    done: { type: 'boolean' },
    testsPass: { type: 'boolean' },
    checksPass: { type: 'boolean', description: 'os demais verificadores do projeto passaram; true tambem quando nao ha nenhum' },
    tests: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string', description: 'assinaturas criadas, decisoes e armadilhas — os seguintes leem isto —, e cada falha instavel com o texto literal' },
    blockers: { type: 'string' },
    worktree: { type: 'string', description: 'o caminho da worktree em que trabalhou; vazio na working tree principal' },
  },
  required: ['ticket', 'done', 'testsPass', 'checksPass', 'tests', 'files', 'notes', 'blockers', 'worktree'],
}

const CONCILIACAO = {
  type: 'object',
  properties: {
    conciliados: { type: 'array', items: { type: 'string' }, description: 'os n dos tickets cujo merge ficou no branch da leva, verde' },
    recusados: { type: 'array', items: { type: 'string' }, description: 'os n dos tickets cujo merge ficou vermelho depois dos dois reparos, ja desfeito' },
    testsPass: { type: 'boolean', description: 'a ponta do branch da leva no fim: false so com ela vermelha; true tambem quando nenhuma verificacao rodou (a onda de um pouso so, sem nada fora do portao) e quando o merge vermelho foi desfeito' },
    checksPass: { type: 'boolean', description: 'o mesmo, para os demais verificadores do projeto' },
    tests: { type: 'string' },
    ponta: { type: 'string', description: 'o hash da ponta do branch da leva no fim' },
    notes: { type: 'string', description: 'o que a conciliacao resolveu, e cada falha instavel com o texto literal' },
  },
  required: ['conciliados', 'recusados', 'testsPass', 'checksPass', 'tests', 'ponta', 'notes'],
}

const verde = (r) => r && r.done && r.testsPass && r.checksPass
const opcoes = (label, fase, isolado) => ({ label, phase: fase, schema: SCHEMA, ...(isolado && { isolation: 'worktree' }) })
const ramo = (t) => `${BRANCH}-${t.n}`
// o branch do ticket parado guarda o trabalho dele com outro prefixo, que a limpeza dos leva/* nao apaga
const PARADO = BRANCH.replace(/^leva\//, 'parado/')

const NA_PRINCIPAL = `Trabalhe direto na working tree principal, ${RAIZ}.`
// o ticket entra no branch da leva so pelo que commitou no branch dele
const commitar = (t, w) => `Com o portao verde, commite tudo em ${ramo(t)}: \`git -C "${w}" add -A\` e \`git -C "${w}" commit -m "<ticket ${t.n}: o que entregou>"\`; devolva o caminho de ${w} em worktree.`
// a worktree descartavel nasce do HEAD da principal: o agente a poe no branch do ticket
const naWorktree = (t) => [
  `Voce esta numa worktree descartavel, nao em ${RAIZ}; W abaixo e o caminho dela. Os comandos sao do bash (no Windows, o Git Bash da ferramenta Bash): rode um comando simples por chamada, de dentro de W, porque o isolamento da worktree recusa o comando composto.`,
  `Antes de tudo, ponha W no branch do ticket, a partir da ponta do branch da leva: \`git -C "W" switch -c ${ramo(t)} ${BRANCH}\`.`,
  `Se ${ramo(t)} ja existe, de uma tentativa que morreu, remova a worktree dela (\`git -C "W" worktree list\` e \`git -C "W" worktree remove --force <caminho>\`) e use \`switch -C\`.`,
  'Dependencia que o .gitignore deixa de fora (node_modules, venv) e que a verificacao pede: instale-a em W antes do portao.',
  `Implemente e passe o portao de dentro de W. ${commitar(t, 'W')}`,
].join('\n')
const naMesmaWorktree = (t, w) => [
  `Trabalhe so em ${w}, a worktree da tentativa anterior, no branch ${ramo(t)}; nao toque em ${RAIZ}.`,
  `Os comandos sao do bash (no Windows, o Git Bash da ferramenta Bash): rode todo git com -C "${w}" e o portao de dentro dela.`,
  commitar(t, w),
].join('\n')

// a recusa da faz_marco diz o campo errado: seguir sem ela apagaria os marcos do ticket no painel
const SEM_MARCO = 'Ferramenta ausente: siga sem ela; recusada: corrija o campo que a recusa aponta e chame de novo.'
// o painel da leva marca o tempo real do ticket so se o agente disser quando comecou e acabou:
// a sessao so ve o fim do workflow
const marcos = (t, reparos) => [
  `Painel da leva: carregue mcp__macrex-skills__faz_marco pelo ToolSearch e, como primeira acao, chame-a com { marco: 'ticket', ticket: '${t.n}' };`,
  `como ultima, antes de responder, com { marco: 'portao', ticket: '${t.n}', portao: 'verde' ou 'vermelho' (o seu portao), reparos: ${reparos}, testes, notas (ate 500 caracteres) }.`,
  SEM_MARCO,
].join('\n')

function prompt(t, onde) {
  // as notas so dos bloqueadores dele: o resto esta no git log do branch de que ele parte; sem worktrees nao ha commit, e vao todas
  const dele = (a) => !WORKTREES || t.bloqueadoPor.includes(a.n)
  const outros = entregues.filter((a) => !dele(a)).map((a) => a.n).join(', ')
  // o entregue semeado na retomada so traz o n e as notes
  const historico = entregues.filter(dele).map((a) => `Ticket ${a.ticket || a.n} — ${a.notes}${a.files ? `\nArquivos: ${a.files.join(', ')}` : ''}`).join('\n\n')
  return `${PREAMBULO}\n${onde}\n${marcos(t, 0)}\n\nSEU TICKET: "${t.ticket}".\nDICA: ${t.dica}\n\nJA ENTREGUE:\n${historico || '(nada de que ele dependa)'}${outros && `\nTambem ja no branch da leva, sem que ele dependa: ${outros} (git log ${BRANCH})`}`
}

function conciliar(onda, prontos, feitos) {
  return [
    `Voce concilia a onda ${onda} no branch da leva, ${BRANCH}, sem perguntar nada a ninguem. Commit so no branch da leva, ${SO_LOCAL}`,
    `Painel da leva: carregue mcp__macrex-skills__faz_marco pelo ToolSearch e, como primeira acao, chame-a com { marco: 'item', item: 'Conciliação ${onda}' }; se for esperar o ticket seguinte, antes chame-a com o mesmo item, espera true e detalhe 'esperando <n>', e de novo sem espera quando ele chegar; como ultima, de novo com o mesmo item, portao 'verde' ou 'vermelho' (a ultima verificacao do branch da leva) e detalhe '<conciliados>/${prontos.length}'. ${SEM_MARCO}`,
    `Trabalhe em ${LEVA_WT}, a worktree do branch da leva; se ela nao existe, crie-a com \`git -C "${RAIZ}" worktree add "${LEVA_WT}" ${BRANCH}\` e instale nela a dependencia que o .gitignore deixa de fora e a verificacao pede. Os comandos sao do bash: rode todo git com -C "${LEVA_WT}" e a verificacao de dentro dela.`,
    'A ponta atual do branch da leva ja passou pela verificacao (a inteira na conciliacao anterior; na primeira onda, o portao de cada ticket rodou sobre ela): nao a verifique antes dos merges.',
    `Para cada branch abaixo, nesta ordem, anote a ponta (\`git -C "${LEVA_WT}" rev-parse HEAD\`) e confira \`git -C "${LEVA_WT}" merge-base --is-ancestor HEAD <branch>\`. Saiu 0: a ponta e ancestral do branch, e a arvore do merge e a que o portao do ticket verificou; faca \`git -C "${LEVA_WT}" merge --no-ff <branch>\` e siga, sem verificacao rapida. Senao, faca \`git -C "${LEVA_WT}" -c rerere.enabled=true merge --no-ff <branch>\`, resolva os conflitos voce mesmo, juntando a intencao dos dois lados, conclua o merge e rode a verificacao rapida, um comando por vez: ${emLista(VERIFICACAO_RAPIDA)}, com os testes dos arquivos que aquele merge trouxe; a suite inteira fica para a verificacao inteira, depois do ultimo merge.`,
    `Rapida vermelha: ate dois reparos, cada um commitado no branch da leva. Vermelha depois deles: desfaca aquele merge com \`git -C "${LEVA_WT}" reset --hard <a ponta anotada>\`, ponha o ticket em recusados e siga para o seguinte.`,
    `${prontos.length === 1 ? `Com o unico ticket da onda pousado no caso do ancestral, rode so o que o portao dele deixou de fora (${emLista(DE_FORA) || 'nada: nenhuma verificacao'}); senao, depois` : 'Depois'} do ultimo merge, rode a verificacao inteira, uma vez, um comando por vez: ${emLista(VERIFICACAO)}. Vermelha: ache o merge que trouxe a falha pelo que ela toca; sem causa evidente, \`git -C "${LEVA_WT}" bisect start --first-parent HEAD <a primeira ponta anotada>\` com a inteira como teste. Ate dois reparos, cada um commitado; vermelha depois deles, desfaca o merge culpado (reset --hard para a ponta de antes dele), ponha o culpado em recusados, e tambem o branch seguinte que ja traz o merge dele (\`git -C "${LEVA_WT}" merge-base --is-ancestor <o merge do culpado> <branch>\`), refaca os outros que vinham depois como os pousos acima (o rerere repete os conflitos ja resolvidos) e rode a inteira de novo. Falha que nao toca nenhum ticket da onda: rode a inteira na primeira ponta anotada; vermelha la, o vermelho e de antes da onda: desfaca todos os merges (reset --hard para ela), nenhum conciliado, va direto a remocao e devolva o resultado dessa verificacao.`,
    `Uma verificacao vale para a arvore em que rodou: commitar o que acabou de passar nao pede outra, e o reparo se commita antes de ser verificado; as rodadas que confirmam um reparo contam como a verificacao dele. ${INSTAVEL}`,
    prontos.map((f) => `- ticket ${f.t.n}: ${ramo(f.t)}`).join('\n') || '(nenhum)',
    `Por fim remova estas worktrees com \`git -C "${RAIZ}" worktree remove --force <caminho>\`, o branch worktree-<pasta> que o harness criou com cada uma, se existe, e os branches dos tickets da onda com \`git -C "${RAIZ}" branch -D\`, menos os dos parados da onda e os que voce pos em recusados: esses guardam o trabalho para o usuario. Em cada um desses, antes de remover a worktree, desfaca nela o merge em curso, se ha um (\`git -C <worktree> merge --abort\`), e commite o que sobrou, se ha o que commitar (\`git -C <worktree> add -A\` e \`git -C <worktree> commit -m "WIP ticket <n>: parado"\`); removida a worktree, renomeie o branch com \`git -C "${RAIZ}" branch -m ${BRANCH}-<n> ${PARADO}-<n>\`. O que nao sair (arquivo preso no Windows) vai em notes. Nunca remova ${LEVA_WT} nem ${BRANCH}.`,
    feitos.flatMap((f) => f.worktrees).join('\n') || '(nenhuma worktree)',
    feitos.map((f) => ramo(f.t)).join('\n'),
    `Parados da onda: ${feitos.filter((f) => !verde(f.r)).map((f) => `ticket ${f.t.n} (${ramo(f.t)}${f.worktrees.length ? `, em ${f.worktrees.join(' e ')}` : ''})`).join('; ') || 'nenhum'}.`,
  ].join('\n')
}

phase('Implementacao')
const entregues = []
const parados = []
let ponta = ''
const fechado = (n) => entregues.some((r) => r.n === n)
const parado = (n) => parados.some((p) => p.n === n)
// o vermelho para ele e todo ticket que depende dele, direta ou indiretamente
function parar(n, motivo) {
  if (parado(n)) return
  parados.push({ n, motivo })
  TICKETS.filter((t) => t.bloqueadoPor.includes(n)).forEach((t) => parar(t.n, `depende de ${n}`))
}
function registrarVerde(t, r) {
  entregues.push({ ...r, n: t.n })
  log(`Ticket ${t.n} fechado — ${r.tests}`)
}
function pararVermelho(t, r) {
  parar(t.n, r ? `vermelho depois dos dois reparos: ${r.blockers}` : 'o agente nao devolveu resultado')
  log(`Ticket ${t.n} vermelho depois dos reparos: param ele e os que dependem dele (${parados.map((p) => p.n).join(', ')})`)
}
// o que nao fechou nem parou vai no retorno com o motivo, para a retomada; o branch da leva e a
// ponta dele vao para o squash da sessao
function fim(parou, motivo) {
  const pendentes = TICKETS.filter((t) => !fechado(t.n) && !parado(t.n)).map((t) => {
    const inexistentes = t.bloqueadoPor.filter((b) => !TICKETS.some((x) => x.n === b))
    const espera = t.bloqueadoPor.filter((b) => !fechado(b))
    return { n: t.n, motivo: motivo || (inexistentes.length ? `bloqueio inexistente: ${inexistentes.join(', ')}` : `espera ${espera.join(', ')}, que nunca fecha: ciclo em bloqueadoPor`) }
  })
  if (pendentes.length) log(`Ficaram de fora: ${pendentes.map((p) => `${p.n} (${p.motivo})`).join('; ')}`)
  return { entregues, parados, pendentes, parou, branch: WORKTREES ? BRANCH : '', ponta }
}

// onde a tentativa trabalha: a principal sem WORKTREES; senao a worktree da tentativa anterior,
// ou uma nova quando nao ha anterior ou o agente morreu sem dizer qual era
function lugar(t, worktrees) {
  const w = worktrees[worktrees.length - 1]
  if (!WORKTREES) return { onde: NA_PRINCIPAL, isolado: false }
  return w ? { onde: naMesmaWorktree(t, w), isolado: false } : { onde: naWorktree(t), isolado: true }
}

// o ticket com os dois reparos, no mesmo lugar
async function implementar(t) {
  const worktrees = []
  const anotar = (r) => {
    if (!r) log(`Ticket ${t.n}: o agente nao devolveu resultado; a worktree dele, se nasceu, fica no git worktree list`)
    else if (r.worktree && !worktrees.includes(r.worktree)) worktrees.push(r.worktree)
    return r
  }
  let l = lugar(t, worktrees)
  let r = anotar(await agent(prompt(t, l.onde), opcoes(`ticket ${t.n}`, 'Implementacao', l.isolado)))
  for (let i = 1; !verde(r) && i <= 2; i++) {
    log(`Ticket ${t.n} vermelho — reparo ${i}/2`)
    l = lugar(t, worktrees)
    r = anotar(await agent(`${PREAMBULO}\n${l.onde}\n${marcos(t, i)}\n\nSEU TICKET: "${t.ticket}". Uma tentativa anterior nao fechou o portao:\n${JSON.stringify(r, null, 2)}\nInspecione onde ela trabalhou, conserte e conclua.`,
      opcoes(`reparo ${t.n} (${i})`, 'Reparo', l.isolado)))
  }
  return { t, r, worktrees }
}

for (let onda = 1; ; onda++) {
  const daOnda = TICKETS.filter((t) => !fechado(t.n) && !parado(t.n) && t.bloqueadoPor.every(fechado))
  if (daOnda.length === 0) return fim(null)
  if (!WORKTREES) {
    // a principal e uma so: vermelho depois dos reparos para o workflow inteiro
    for (const t of daOnda) {
      const { r } = await implementar(t)
      if (!verde(r)) {
        pararVermelho(t, r)
        return fim({ ticket: t.n, estado: r }, `o workflow parou no ticket ${t.n}`)
      }
      registrarVerde(t, r)
    }
    continue
  }
  log(`Onda ${onda}: ${daOnda.map((t) => t.n).join(', ')} juntos, cada um na sua worktree`)
  const tentativas = await parallel(daOnda.map((t) => () => implementar(t)))
  const feitos = daOnda.map((t, i) => tentativas[i] || { t, r: null, worktrees: [] })
  for (const { t, r } of feitos) if (!verde(r)) pararVermelho(t, r)
  const prontos = feitos.filter((f) => verde(f.r))
  const conciliado = await agent(conciliar(onda, prontos, feitos), { label: `conciliacao ${onda}`, phase: 'Conciliacao', schema: CONCILIACAO })
  if (!(conciliado && conciliado.testsPass && conciliado.checksPass)) {
    return fim({ onda, conciliacao: conciliado }, conciliado ? `o branch da leva ficou vermelho na conciliacao da onda ${onda}` : `a conciliacao da onda ${onda} nao devolveu resultado`)
  }
  ponta = conciliado.ponta
  for (const { t, r } of prontos) {
    if (conciliado.conciliados.includes(t.n)) registrarVerde(t, r)
    else {
      parar(t.n, 'a conciliacao desfez o merge depois dos dois reparos')
      log(`Ticket ${t.n}: merge desfeito na conciliacao da onda ${onda}; param ele e os que dependem dele`)
    }
  }
}
```

O modelo do implement da seção `## Execução` do documento entra em `model` de cada
`agent()`, o da conciliação inclusive; o da sessão é `model` omitido.

Ao fim de todo workflow, confira
`git worktree list` e os branches `leva/<slug>-*`: ninguém mais cuida da worktree e do branch do
agente que morreu sem resultado, que você guarda como o `conciliar()` guarda os parados, nem dos
que o `worktree remove --force` não tirou no Windows, que você remove. Workflow interrompido com
ondas já conciliadas? O branch da leva guarda o que fechou: rode a verificação na ponta dele,
concilie nele, com o `conciliar()`, os tickets verdes que ficaram fora, remova as worktrees e os
branches do que já está na ponta, semeie `entregues` com as notas dos
tickets fechados (cada um com o seu `n`) e relance: as ondas recomeçam dos que faltam, da ponta do
branch da leva.
