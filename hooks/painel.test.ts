// Testes do painel da leva (hooks/register.js), pela porta da sessao: o comando, a ferramenta
// da leva e o desenho do Pane. Rode com `claude plugin test .` na raiz do repositorio.
import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { juntos, calibracao, medianas, previsaoDaLeva, comLeva } from './painel/dominio/tempos.ts'

const PANE = { plugin: 'macrex-skills', component: 'Pane', requestId: 'painel-macrex', props: {}, surface: 'terminal' } as const
const SURFACES = ['terminal', 'desktop'] as const
const MARCO = 'mcp__macrex-skills__faz_marco'

// O mundo sob o mod: o workspace `cwd` (a raiz do projeto), o store em memoria (com o que ja
// estiver gravado), o relogio parado e a tela que aceita toast; e os atalhos do teste: o marco da
// leva, uma sessao nova, o /clear e o cd do shell, que move o cwd da sessao e nao a raiz.
function mundo($: Engine, on: On, store: Record<string, unknown> = {}, cwd = 'D:/ws/a') {
  const toasts: string[] = []
  let shell = cwd
  mock.store(on, store)
  const relogio = mock.clock(on)
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.end', ($, e) => ({ sessionId: e.sessionId }))
  on('session.cwd', () => ({ value: shell }))
  on('session.root', () => ({ value: cwd }))
  on('command.register', () => ({ value: undefined }))
  on('tool.register', () => ({ value: undefined }))
  on('ui.toast', ($, e) => { toasts.push(e.text); return { value: undefined } })
  // o $.session.usage() da sessao: sem custo nem janela ate o teste dar um
  let uso: Record<string, unknown> = { startedAt: 0, context: { window: 200000 }, rateLimits: [] }
  on('session.usage', () => ({ value: uso }) as never)
  on('session.measure', ($, e) => ({ changed: e.changed }))
  return {
    toasts,
    relogio,
    usar: (u: Record<string, unknown>) => { uso = { ...uso, ...u } },
    marco: (input: Record<string, unknown>) => $.tool.call({ tool: MARCO, ...input } as never),
    sessao: () => $.session.start({ cwd, surface: 'terminal', isInteractive: true }),
    clear: () => $.session.end({ reason: 'clear', sessionId: 's', resume: { id: 's' } } as never),
    cd: (pasta: string) => { shell = pasta },
  }
}

const segundos = (n: number) => n * 1000

// O transcript da leva sob o mod: `resposta(tokens, agentId?)` grava uma resposta do modelo na hora do
// relogio, na sessao atual, do laco principal ou do sub-agente, e o script dos tokens responde as
// consultas do marco como o hooks/tokens-do-transcript.js; `pedidos` guarda o que o marco mandou,
// `sessao(id)` troca a sessao que marca e grava, e `falhar()` faz o script sair com erro.
type Consulta = { chave: string; agentes?: string[]; fora?: string[]; janelas?: [number, number][] }
function transcript(on: On, relogio: { now: () => number }) {
  let atual = 's1'
  let falha = false
  const respostas: { sessao: string; agente?: string; em: number; tokens: number }[] = []
  const pedidos: { sessoes: string[]; consultas: Consulta[] }[] = []
  const dela = (sessoes: string[], c: Consulta) => (r: (typeof respostas)[number]) =>
    sessoes.includes(r.sessao) &&
    (c.agentes ? r.agente != null && c.agentes.includes(r.agente) : r.agente == null || !c.fora?.includes(r.agente)) &&
    (!c.janelas || c.janelas.some(([a, b]) => r.em >= a && r.em <= b))
  on('session.id', () => ({ value: atual }))
  on('process.run', ($, e) => {
    const fim = { stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    if (!/tokens-do-transcript\.js$/.test(e.argv[1] ?? '')) return { value: { ...fim, exitCode: 1, stdout: '' } }
    const pedido = JSON.parse(e.init?.stdin ?? '') as (typeof pedidos)[number]
    pedidos.push(pedido)
    const medidos = Object.fromEntries(pedido.consultas.map(c => [c.chave, respostas.filter(dela(pedido.sessoes, c)).reduce((n, r) => n + r.tokens, 0)]))
    return { value: { ...fim, exitCode: falha ? 1 : 0, stdout: falha ? '' : JSON.stringify(medidos) } }
  })
  return {
    pedidos,
    sessao: (id: string) => { atual = id },
    falhar: () => { falha = true },
    resposta: (tokens: number, agentId?: string) => { respostas.push({ sessao: atual, ...(agentId && { agente: agentId }), em: relogio.now(), tokens }) },
  }
}

// O $.state do engine e da sessao, e o /clear abre outra com ele vazio, sem session.start. O kit
// guarda um $.state so; este responde por sessao, e a funcao devolvida faz o que o /clear faz.
// Enquanto `falha` diz que sim, o state.set nao grava e rejeita.
function estadoPorSessao(on: On, falha = () => false) {
  let sessao = 0
  const valores = new Map<string, { value: unknown; version: number }>()
  on('state.get', ($, e) => ({ value: valores.get(`${sessao}:${e.key}`) ?? { value: undefined, version: 0 } }) as never)
  on('state.set', ($, e) => {
    if (falha()) return { deny: 'state fora do ar' } as never
    const chave = `${sessao}:${e.key}`
    const versao = valores.get(chave)?.version ?? 0
    if (e.ifVersion != null && e.ifVersion !== versao) return { value: { isSet: false, version: versao } } as never
    valores.set(chave, { value: e.value, version: versao + 1 })
    return { value: { isSet: true, version: versao + 1 } } as never
  })
  return () => { sessao++ }
}

// O $.state de cada janela do Claude Code: `janela()` diz qual responde agora; o store segue um so.
function estadoPorJanela(on: On, janela: () => string) {
  const valores = new Map<string, { value: unknown; version: number }>()
  on('state.get', ($, e) => ({ value: valores.get(`${janela()}:${e.key}`) ?? { value: undefined, version: 0 } }) as never)
  on('state.set', ($, e) => {
    const chave = `${janela()}:${e.key}`
    const versao = valores.get(chave)?.version ?? 0
    if (e.ifVersion != null && e.ifVersion !== versao) return { value: { isSet: false, version: versao } } as never
    valores.set(chave, { value: e.value, version: versao + 1 })
    return { value: { isSet: true, version: versao + 1 } } as never
  })
}

// O pane montado como texto, para ler o desenho sem o terminal: Text inteiro numa linha, Button
// como [ rotulo ], Code linha a linha; a Box em coluna empilha, a em fila (o padrao) poe lado a
// lado. Um toMatch sobre ele mostra a aba inteira quando falha.
type No = string | { type: string; props?: Record<string, unknown>; children?: No[] }
async function quadro(ui: { drawn: () => Promise<unknown> }) {
  const texto = (n: No): string => (typeof n === 'string' ? n : (n.children ?? []).map(texto).join(''))
  const linhas = (n: No): string[] => {
    if (typeof n === 'string' || n.type === 'Text') return [texto(n)]
    if (n.type === 'Button') return [`[ ${n.props?.label} ]`]
    if (n.type === 'Code') return String(n.props?.source).split('\n')
    const filhos = (n.children ?? []).map(linhas)
    if (n.props?.flexDirection === 'column') return filhos.flat()
    return Array.from({ length: Math.max(0, ...filhos.map(f => f.length)) }, (_, i) => filhos.map(f => f[i] ?? '').filter(Boolean).join('  '))
  }
  return linhas((await ui.drawn()) as No).join('\n')
}

// a aba Changes na vista Arvore, a do diff da sessao e da arvore do projeto; na leva em curso ela ja
// abre nela, sem a troca de vista. O redraw serve ao estado simulado, que nao avisa quem le
async function naArvore(ui: { press: (p: { key: string }) => Promise<unknown>; find: (m: object) => Promise<unknown>; redraw: () => Promise<unknown> }) {
  await ui.press({ key: 'aba:codigo' })
  await ui.redraw()
  if (await ui.find({ key: 'changes:vista:arvore' })) await ui.press({ key: 'changes:vista:arvore' })
  await ui.redraw()
}

const TICKETS = [{ id: '01', titulo: 'Mod do painel' }, { id: '02', titulo: 'Ferramenta faz_marco' }]
// A Files (a arvore fora da leva) esta desativada, a pedido do usuario: os testes dela nao rodam, mas
// seguem conferidos pelo tsc. Para religa-los com ela: const testeDaFiles = test
const testeDaFiles = (..._: Parameters<typeof test>) => {}

describe('painel da leva', () => {
  test('o marco tickets reenviado no meio da leva, com tickets novos, guarda o estado e o tempo dos que ja andaram', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'ticket', ticket: '01' })
    await relogio.advance(segundos(60))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', testes: '3/3' })
    await marco({ marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(30))
    await marco({ marco: 'tickets', tickets: [...TICKETS, { id: '03', titulo: 'Ticket novo' }] })
    await relogio.advance(segundos(10))
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    const q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}3\/3 testes ✓\n1m00s\n/)
    expect(q).toMatch(/02 \] {2}Ferramenta faz_marco {2,}em curso ◐\n40s\n/)
    expect(q).toMatch(/03 \] {2}Ticket novo {2,}pendente$/)
  })
  test('o marco tickets com as previsoes as mostra ao lado do tempo real, e o fechamento devolve a tabela dos tempos para a nota de evolucao', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    expect((await marco({ marco: 'tickets', tickets: [{ id: '01', titulo: 'um', previsao: 0 }] })).deny).toMatch(/minutos/)
    expect((await marco({ marco: 'tickets', tickets: [{ id: '01', titulo: 'um', previsao: 10 }] })).deny).toMatch(/previsao vai com o perfil do ticket .*; falta no 01/)
    // a previsao vai com a onda do ticket e o modo da leva, de onde o painel a calcula
    expect((await marco({ marco: 'tickets', modo: 'inline', tickets: [{ id: '01', titulo: 'um', previsao: 10, perfil: 'unidade' }] })).deny).toMatch(/perfil e previsao vao com a onda do ticket .*; falta no 01/)
    expect((await marco({ marco: 'tickets', tickets: [{ id: '01', titulo: 'um', previsao: 10, perfil: 'unidade', onda: 1 }] })).deny).toMatch(/perfil e previsao vao com o modo da leva/)
    await marco({ marco: 'tickets', modo: 'inline', previsao: 90, tickets: [{ id: '01', titulo: 'Mod do painel', previsao: 10, perfil: 'unidade', onda: 1 }, { id: '02', titulo: 'Ferramenta faz_marco', previsao: 5, perfil: 'texto', onda: 2 }] })
    // o reenvio da previsao sem o perfil e a onda guarda o que ja veio
    expect((await marco({ marco: 'tickets', previsao: 90, tickets: [{ id: '01', titulo: 'Mod do painel', previsao: 10 }, { id: '02', titulo: 'Ferramenta faz_marco', previsao: 5 }] })).deny).toBeUndefined()
    // o reenvio sem as previsoes guarda as que ja vieram
    await marco({ marco: 'tickets', tickets: [...TICKETS, { id: '03', titulo: 'Ticket novo' }] })
    await marco({ marco: 'ticket', ticket: '01' })
    await relogio.advance(segundos(8 * 60))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    const ui = await $.ui.mount(PANE)
    // o Resumo: no bloco Fases, a previsao da leva inteira contra o tempo da maquina
    expect(await quadro(ui)).toMatch(/\n9% do previsto · 8m00s de ≈1h30m\n/)
    // a Execucao: no topo, a mesma previsao da leva; embaixo de cada ticket, o tempo contra o previsto
    // dele (o pendente, so o previsto; o que veio sem previsao, nada)
    await ui.press({ key: 'aba:execucao' })
    const t = await quadro(ui)
    expect(t).toMatch(/\n1 de 3 tickets verdes\n9% do previsto · 8m00s de ≈1h30m\n/)
    expect(t).toMatch(/01 \] {2}Mod do painel {2,}✓\n8m00s de ≈10m · 80%\n/)
    expect(t).toMatch(/02 \] {2}Ferramenta faz_marco {2,}pendente\n≈5m\n/)
    expect(t).toMatch(/03 \] {2}Ticket novo {2,}pendente$/)

    await relogio.advance(segundos(60))
    const r = await marco({ marco: 'fechamento' })
    expect(r.result).toContain(['| Ticket | Portão | Previsto | Real | Desvio |', '|---|---|---|---|---|', '| 01 Mod do painel | verde | 10m | 8m00s | -20% |', '| 02 Ferramenta faz_marco | pendente | 5m | — | — |', '| 03 Ticket novo | pendente | — | — | — |', '| Leva inteira | fechada | 1h30m | 9m00s | -90% |'].join('\n'))
  })
  test('o limite de uso pausa a leva do StopFailure de rate_limit ate o turno seguinte: o ticket em curso aguarda com o tempo parado, e nem ele nem a leva contam a noite', async ($, on) => {
    const store: Record<string, unknown> = {}
    const { relogio, marco, sessao, toasts } = mundo($, on, store)
    on('classic.StopFailure', () => ({}) as never)
    on('turn.start', ($, e) => ({ turnId: e.turnId }))
    on('turn.complete', () => ({ text: '' }))
    on('prompt.submit', ($, e) => ({ text: e.text }))
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'ticket', ticket: '01' })
    await relogio.advance(segundos(15 * 60))
    // 2h da manha: a janela de 5 h acaba no meio do ticket, e a sessao so volta 8 h depois
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'error' } as never)
    await $.classic.StopFailure({ error: 'rate_limit' } as never)
    await relogio.advance(segundos(8 * 3600))
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/01 \] {2}Mod do painel {2,}aguardando ◌\n15m00s\n/)
    expect(toasts.some(t => t.includes('limite de uso'))).toBe(true)
    // a sessao reaberta volta no primeiro turno, que fecha a pausa; a espera da sessao parada ate o
    // usuario digitar cobre a mesma noite, e as duas contam uma vez
    await sessao()
    await $.prompt.submit({ text: 'continua', origin: { kind: 'composer' } } as never)
    await $.turn.start({ text: 'continua', turnId: 't2' } as never)
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    const r = await marco({ marco: 'fechamento' })
    expect(r.result).toContain('| 01 Mod do painel | verde | — | 15m00s | — |')
    expect(r.result).toContain('| Leva inteira | fechada | — | 15m00s | — |')
  })

  test('a fase tickets devolve a calibracao do time.md; o fechamento grava nele a leva em tempo da maquina, sem a espera pelo usuario', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    // o time.md do projeto, na ferramenta tempos do vault-docs; nada vai ao repositorio
    let noVault = ''
    let vaultFora = false
    on('mcp.connect', () => ({ value: { isConnected: true, server: 'plugin:macrex-skills:vault-docs' } }))
    on('mcp.call', ($, e) => {
      expect([e.server, e.tool, e.args.pasta]).toEqual(['plugin:macrex-skills:vault-docs', 'tempos', 'D:/ws/a'])
      if (vaultFora && e.args.conteudo === undefined) return { value: { content: [{ type: 'text', text: 'vault indisponivel' }], isError: true } }
      if (typeof e.args.conteudo === 'string') noVault = e.args.conteudo
      return { value: { content: [{ type: 'text', text: typeof e.args.conteudo === 'string' ? 'gravado' : noVault }], isError: false } }
    })
    on('fs.write', () => { throw new Error('o time.md nunca vai ao repositorio') })
    on('classic.PermissionRequest', () => ({}) as never)
    on('turn.complete', () => ({ text: '' }))
    on('prompt.submit', ($, e) => ({ text: e.text }))
    await marco({ marco: 'inicio', documento: '2026-10-22 Modo Trio — entendimento do grill' })
    // sem time.md, a fase tickets diz que nao ha calibracao
    expect((await marco({ marco: 'fase', fase: 'tickets' })).result).toMatch(/Sem calibracao neste projeto/)
    expect((await marco({ marco: 'tickets', tickets: [{ id: '01', titulo: 'um', perfil: 'lento' }] })).deny).toMatch(/perfil e um de texto, unidade, tela, pesado/)
    // sem time.md, a previsao da leva e a que o agente deu
    expect((await marco({ marco: 'tickets', modo: 'inline', previsao: 60, tickets: [{ id: '01', titulo: 'Núcleo', previsao: 40, perfil: 'unidade', onda: 1 }, { id: '02', titulo: 'E2e', previsao: 10, perfil: 'pesado', onda: 2 }] })).result).not.toMatch(/calculada/)
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await marco({ marco: 'ticket', ticket: '01' })
    // 10 min de trabalho com 5 min de permissao pendente no meio: o ticket leva 5 min de maquina
    await relogio.advance(segundos(3 * 60))
    await $.classic.PermissionRequest({ tool_name: 'Bash' } as never)
    await relogio.advance(segundos(5 * 60))
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as never)
    // o principal parado 4 min ate o usuario digitar: outra espera
    await relogio.advance(segundos(4 * 60))
    await $.prompt.submit({ text: 'continua', origin: { kind: 'composer' } } as never)
    await relogio.advance(segundos(2 * 60))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 1 })
    await marco({ marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(20 * 60))
    await marco({ marco: 'portao', ticket: '02', portao: 'verde' })
    const r = await marco({ marco: 'fechamento' })
    expect(r.result).toContain('| 01 Núcleo | verde | 40m | 5m00s | -88% |')
    expect(r.result).toContain('| Leva inteira | fechada | 1h00m | 25m00s | -58% |')
    expect(r.result).toContain('| Espera do usuário | — | — | 9m00s | — |')
    expect(r.result).toMatch(/time\.md do vault atualizado/)
    const timeMd = () => noVault
    const md = timeMd()
    // a data e a do inicio da leva no relogio, sem a data do documento
    // no inline, um ticket por vez: Juntos 1
    expect(md).toMatch(/\n\| \d{4}-\d\d-\d\d \| Modo Trio \| 01 Núcleo \| unidade \| inline \| 1 \| 1 \| 40m \| 5m00s \| 9m00s \| 0,13× \| agente \| — \|\n/)
    expect(md).toContain('| Modo Trio | 02 E2e | pesado | inline | 1 | — | 10m | 20m00s | — | 2,00× |')
    expect(md).toContain('| Modo Trio | fase implement | — | inline | — | — | — | 25m00s | 9m00s | — |')
    expect(md).toMatch(/\| pesado \| inline \| 1 \| 1 \| 20m00s \| 20m00s a 20m00s \| 2,00× \| — \|\n\| unidade \| inline \| 1 \| 1 \| 5m00s \| 5m00s a 5m00s \| 0,13× \| — \|\n\| Leva inteira \| inline \| 1 \| — \| 25m00s \| 25m00s a 25m00s \| 0,42× \| — \|/)
    expect(md).toContain('| implement | inline | 1 | 25m00s |')

    // a leva seguinte ve a calibracao na entrada da fase tickets, e o fechamento dela guarda as linhas da anterior
    await marco({ marco: 'inicio', documento: 'Outra' })
    const calibracao = (await marco({ marco: 'fase', fase: 'tickets' })).result
    expect(calibracao).toMatch(/Calibracao deste projeto \(time\.md do vault\)[^]*\| unidade \| inline \| 1 \| 1 \| 5m00s \| 5m00s a 5m00s \| 0,13× \|/)
    // com a mediana do perfil no modo, o painel da a previsao do ticket; a do agente so vem com o motivo
    const recusa = (await marco({ marco: 'tickets', modo: 'inline', tickets: [{ id: '01', titulo: 'Só texto', previsao: 30, perfil: 'unidade', onda: 1 }] })).deny
    expect(recusa).toMatch(/previsao do 01 sem motivo: o painel da a previsao do ticket pela mediana do unidade em inline no time\.md \(5m00s\)/)
    // o texto da fase tickets ensina a regra que a recusa cobra, nas mesmas palavras
    expect(calibracao).toContain('mande a previsao so com o motivo, o fato do ticket que o tira dela')
    expect(recusa).toContain('mande a previsao so com o motivo, o fato do ticket que o tira dela')
    const preenchida = await marco({ marco: 'tickets', modo: 'inline', tickets: [{ id: '01', titulo: 'Só texto', previsao: 30, perfil: 'unidade', onda: 1, motivo: 'reescreve o núcleo' }, { id: '03', titulo: 'Sem previsão', perfil: 'unidade', onda: 2 }] })
    expect(preenchida.result).toMatch(/previsao dos tickets .*: 01 30m, 03 5m\n/)
    // dois tickets na mesma onda, no modo paralelo: dividem o relogio do implement, e a leva conta a onda pelo mais longo
    const calculada = await marco({ marco: 'tickets', modo: 'sub-agents', previsao: 500, tickets: [{ id: '01', titulo: 'Só texto', previsao: 10, perfil: 'unidade', onda: 1 }, { id: '02', titulo: 'Paralelo', previsao: 12, perfil: 'unidade', onda: 1 }] })
    expect(calculada.result).toMatch(/previsao da leva inteira calculada pelo painel .*: 12m;/)
    await marco({ marco: 'fase', fase: 'implement', modo: 'sub-agents' })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(15 * 60))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    // a conciliacao espera o 02 por 5 min, que o real dela nao conta
    await marco({ marco: 'item', item: 'Conciliação 1', espera: true, detalhe: 'esperando 02' })
    await relogio.advance(segundos(5 * 60))
    await marco({ marco: 'portao', ticket: '02', portao: 'verde' })
    await marco({ marco: 'item', item: 'Conciliação 1' })
    await relogio.advance(segundos(3 * 60))
    await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde', detalhe: '2/2' })
    // a entrada na fase fechamento grava o time.md; o fechamento depois do commit nao o regrava
    expect((await marco({ marco: 'fase', fase: 'fechamento' })).result).toMatch(/time\.md do vault gravado com as linhas desta leva; ele nunca vai ao repositorio/)
    const naFase = timeMd()
    expect(naFase).toContain('| Outra | Leva inteira | — | sub-agents | — | — | 12m | 23m00s |')
    await relogio.advance(segundos(60))
    expect((await marco({ marco: 'fechamento' })).result).toMatch(/time\.md do vault gravado na entrada da fase fechamento/)
    expect(timeMd()).toBe(naFase)
    const depois = timeMd()
    expect(depois).toContain('| Modo Trio | 01 Núcleo |')
    // a previsao sem base e sem motivo e o julgamento do agente
    expect(depois).toContain('| Outra | 01 Só texto | unidade | sub-agents | 2 | — | 10m | 15m00s | — | 1,50× | agente |')
    expect(depois).toContain('| Fonte da previsão | Modo | Tickets | Real/previsto (mediana) |\n|---|---|---|---|\n| agente | inline | 2 | 1,06× |\n| agente | sub-agents | 2 | 1,58× |')
    expect(depois).toContain('| Outra | 02 Paralelo | unidade | sub-agents | 2 | — | 12m | 20m00s |')
    expect(depois).toContain('| Outra | Conciliação 1 | — | sub-agents | — | — | — | 3m00s | — | — |')
    expect(depois).toMatch(/\n2 levas no Registro; a calibração usa todas\./)
    // a calibracao separa o modo: o inline e o paralelo nao se misturam
    expect(depois).toContain('| unidade | inline | 1 | 1 | 5m00s | 5m00s a 5m00s | 0,13× |')
    expect(depois).toContain('| unidade | sub-agents | 2 | 2 | 17m30s | 15m00s a 20m00s |')
    expect(depois).toContain('| conciliação (por onda) | sub-agents | 1 | 3m00s |')
    // a soma dos tickets sobre o implement saiu: ela induzia a somar os tickets do modo paralelo
    expect(depois).not.toMatch(/Tickets\/implement/)

    // o vault que falha na leitura: o fechamento nao grava, senao o Registro de antes se perderia
    await marco({ marco: 'inicio', documento: 'Terceira' })
    vaultFora = true
    expect((await marco({ marco: 'fase', fase: 'fechamento' })).result).toMatch(/time\.md nao gravado: Error: vault indisponivel/)
    expect(timeMd()).toBe(depois)
  })
  test('a calibracao usa as 5 levas mais recentes e deixa de fora o real acima de 3× ou abaixo de 1/3 da mediana do grupo', async () => {
    const linha = (dia: number, real: string) => `| 2026-10-0${dia} | Leva ${dia} | 01 Um | unidade | inline | 1 | 0 | 10m | ${real} | — | 1,00× |`
    const md = ['| Data | Leva | Ticket | Perfil | Modo | Juntos | Reparos | Previsto | Real | Espera | Real/previsto |', '|---|---|---|---|---|---|---|---|---|---|---|', linha(1, '1h40m'), linha(2, '10m'), linha(3, '12m'), linha(4, '11m'), linha(5, '3h20m'), linha(6, '9m')].join('\n')
    const c = calibracao(md)
    // a leva 1 saiu pela janela, a 5 pela mediana (11m): sobram 9, 10, 11 e 12
    expect(c).toMatch(/^6 levas no Registro; a calibração usa as 5 mais recentes e deixa de fora 1 real contaminado/)
    expect(c).toContain('| unidade | inline | 4 | 1 | 10m30s | 9m00s a 11m00s |')
    expect(medianas(md)('unidade', 'inline')).toBe(10.5)
  })
  test('o Registro guarda a fonte da previsao de cada ticket, e o antigo, sem ela, a ganha como julgamento do agente', async () => {
    const antigo = ['## Registro', '', '| Data | Leva | Ticket | Perfil | Modo | Juntos | Reparos | Previsto | Real | Espera | Real/previsto |', '|---|---|---|---|---|---|---|---|---|---|---|', '| 2026-10-01 | A | 01 Um | unidade | inline | 1 | 0 | 10m | 5m | — | 0,50× |', '| 2026-10-01 | A | fase spec | — | inline | — | — | — | 2m | — | — |'].join('\n')
    const t = (id: string, previsao: number, fonte: 'mediana' | 'motivo', real: number) => ({ id, titulo: id, estado: 'verde' as const, perfil: 'unidade' as const, previsao, fonte, inicioEm: 0, fimEm: real * 60000 })
    const md = comLeva(antigo, { documento: 'B', fase: 'fechamento', fases: [], tickets: [t('01', 6, 'mediana', 6), t('02', 20, 'motivo', 5)], modo: 'inline', inicio: 0, fim: 60000, fechada: true })
    expect(md).toContain('| 2026-10-01 | A | 01 Um | unidade | inline | 1 | 0 | 10m | 5m | — | 0,50× | agente |')
    expect(md).toContain('| 2026-10-01 | A | fase spec | — | inline | — | — | — | 2m | — | — | — |')
    expect(md).toContain('| B | 01 01 | unidade | inline | 2 | — | 6m | 6m00s | — | 1,00× | mediana |')
    // quanto cada fonte acerta: o motivo do 02 previu 4× o real
    expect(md).toContain('| agente | inline | 1 | 0,50× |\n| mediana | inline | 1 | 1,00× |\n| motivo | inline | 1 | 0,25× |')
  })
  test('o Registro leva o custo de cada linha onde o estado o tem, a Calibracao a mediana dele, e o time.md no cabecalho de antes do Custo nao perde linha', async ($, on) => {
    const { relogio, marco, usar } = mundo($, on)
    // o time.md no cabecalho de antes do Custo, com uma leva inteira
    const doCabecalhoAtual = ['| Data | Leva | Ticket | Perfil | Modo | Juntos | Reparos | Previsto | Real | Espera | Real/previsto | Fonte |', `|${'---|'.repeat(12)}`, '| 2026-10-01 | A | 01 Um | unidade | inline | 1 | 0 | 10m | 5m00s | — | 0,50× | agente |', '| 2026-10-01 | A | fase spec | — | inline | — | — | — | 2m00s | — | — | — |', '| 2026-10-01 | A | Leva inteira | — | inline | — | — | — | 9m00s | — | — | — |']
    let noVault = ['## Registro', '', ...doCabecalhoAtual].join('\n')
    on('mcp.connect', () => ({ value: { isConnected: true, server: 'plugin:macrex-skills:vault-docs' } }))
    on('mcp.call', ($, e) => {
      if (typeof e.args.conteudo === 'string') noVault = e.args.conteudo
      return { value: { content: [{ type: 'text', text: typeof e.args.conteudo === 'string' ? 'gravado' : noVault }], isError: false } }
    })
    const custo = async (usd: number, minutos: number) => { usar({ cost: { usd } }); await relogio.advance(segundos(minutos * 60)) }
    await custo(1, 0)
    await marco({ marco: 'inicio', documento: 'B' })
    await custo(1.5, 2)
    await marco({ marco: 'fase', fase: 'tickets' })
    await marco({ marco: 'tickets', modo: 'inline', tickets: [{ id: '01', titulo: 'Dois', perfil: 'unidade', onda: 1 }] })
    await custo(2, 1)
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await marco({ marco: 'ticket', ticket: '01' })
    await custo(2.8, 6)
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    await marco({ marco: 'item', item: 'Conciliação 1' })
    await custo(3, 1)
    await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde', detalhe: '1/1' })
    await custo(3.5, 1)
    await marco({ marco: 'fase', fase: 'fechamento' })
    // as linhas de antes, no cabecalho atual, ficam todas, com o Custo sem dado
    for (const l of doCabecalhoAtual.slice(2)) expect(noVault).toContain(`${l} — |`)
    expect(noVault).toContain('| Data | Leva | Ticket | Perfil | Modo | Juntos | Reparos | Previsto | Real | Espera | Real/previsto | Fonte | Custo |')
    // o ticket, a conciliacao, cada fase e a leva inteira, com o custo em dolares, como o painel o mostra
    expect(noVault).toMatch(/\| B \| 01 Dois \| unidade \| inline \| 1 \| — \| 5m \| 6m00s \| — \| 1,20× \| mediana \| US\$ 0,80 \|\n/)
    expect(noVault).toMatch(/\| B \| Conciliação 1 \| — \| inline \| — \| — \| — \| 1m00s \| — \| — \| — \| US\$ 0,20 \|\n/)
    expect(noVault).toMatch(/\| B \| fase spec \| — \| inline \| — \| — \| — \| 2m00s \| — \| — \| — \| US\$ 0,50 \|\n/)
    expect(noVault).toMatch(/\| B \| fase implement \| — \| inline \| — \| — \| — \| 8m00s \| — \| — \| — \| US\$ 1,50 \|\n/)
    expect(noVault).toMatch(/\| B \| Leva inteira \| — \| inline \| — \| — \| 7m \| 11m00s \| — \| 1,57× \| — \| US\$ 2,50 \|\n/)
    // a mediana do custo por perfil e por fase no modo; a linha sem a celula conta como sem dado, nunca como zero
    expect(noVault).toContain('| Perfil | Modo | Tickets | Juntos (mediana) | Real (mediana) | Real (faixa do meio) | Real/previsto (mediana) | Custo (mediana) |')
    expect(noVault).toContain('| unidade | inline | 2 | 1 | 5m30s | 5m00s a 6m00s | 0,85× | US$ 0,80 |')
    expect(noVault).toContain('| Fase | Modo | Levas | Real (mediana) | Custo (mediana) |')
    expect(noVault).toContain('| spec | inline | 2 | 2m00s | US$ 0,50 |')
    expect(noVault).toContain('| conciliação (por onda) | inline | 1 | 1m00s | US$ 0,20 |')
  })
  test('a previsao da leva soma as ondas pelo ticket mais longo (no inline, pela soma), a conciliacao de cada onda e as outras fases', async () => {
    const base: Record<string, number> = { 'conciliação\tsub-agents': 5, 'fase revisao\tinline': 4 }
    const med = (nome: string, modo: string) => base[`${nome}\t${modo}`]
    const t = (id: string, onda: number, previsao: number) => ({ id, titulo: id, estado: 'pendente' as const, onda, previsao })
    const tickets = [t('01', 1, 20), t('02', 1, 30), t('03', 2, 10)]
    // 30 + 5 e 10 + 5 nas ondas, e a revisao do inline, sem amostra no sub-agents
    expect(previsaoDaLeva(tickets, 'sub-agents', med)).toBe(54)
    // no inline os tickets da onda somam; a conciliacao do sub-agents nao entra, so a revisao
    expect(previsaoDaLeva(tickets, 'inline', med)).toBe(64)
    expect(previsaoDaLeva([{ ...tickets[0]!, onda: undefined }], 'inline', med)).toBeUndefined()
  })
  test('o Juntos de cada ticket e o pico de tickets rodando no intervalo dele, ele incluso', async () => {
    const t = (id: string, inicioEm: number, fimEm: number) => ({ id, titulo: id, estado: 'verde' as const, inicioEm, fimEm })
    // a de 0 a 10, b de 2 a 4, c de 5 a 12, d de 11 a 13: a cruza b e c, mas nunca os tres juntos
    const [a, b, c, d] = [t('a', 0, 10), t('b', 2, 4), t('c', 5, 12), t('d', 11, 13)]
    const todos = [a, b, c, d]
    expect([a, b, c, d].map(x => juntos(x, todos))).toEqual([2, 2, 2, 2])
    expect(juntos({ ...a, estado: 'em-curso' }, todos)).toBeUndefined()
  })
  test('/painel-macrex abre o pane e, aberto, fecha', async ($, on) => {
    const abertos = new Set<string>()
    on('ui.open', ($, e) => { abertos.add(e.id); return { value: { isPlaced: true } } })
    on('ui.close', ($, e) => { abertos.delete(e.id); return { value: undefined } })
    on('ui.panes', () => ({
      value: [...abertos].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })),
    }))
    // o pane que abre le a arvore do projeto, para o Resumo
    on('session.root', () => ({ value: 'D:/ws/a' }))

    await $.command.run({ command: 'painel-macrex' })
    expect([...abertos]).toEqual(['painel-macrex'])
    await $.command.run({ command: 'painel-macrex' })
    expect([...abertos]).toEqual([])
  })

  // a sessao num terminal do herdr-app: os arquivos da pasta que ela divide com o mod painel-macrex
  // de la, e os herdr-app do que ela pede; o `git` responde os comandos do git, quando o teste os conta
  function noHerdr(on: On, git: (comando: string) => string | Promise<string> = () => '', grillTela?: (args: string[], stdin?: string) => { exitCode?: number; stdout?: string }) {
    const arquivos: Record<string, string> = {}
    const pedidos: string[] = []
    let select = 0
    // o reparar.mjs do painel-faz-herdr: 3 quando repos o bloco ou o botao
    const reparos: string[] = []
    let reparo = 0
    const env: Record<string, string> = { HC_TERMINAL_ID: 't7', USERPROFILE: 'C:\\Users\\eu' }
    on('env.get', ($, e) => ({ value: env[e.name] ?? '' }))
    // o engine entrega o caminho com a barra do sistema e, fora do Windows, prefixa a pasta atual ao C:/ simulado
    const barra = (p: string) => p.replace(/\\/g, '/').replace(/^.*(?=[A-Z]:\/)/, '')
    // os arquivos que a sessao gravou, na ordem (a vista e os pedidos, o teste poe direto)
    const gravados: string[] = []
    on('fs.write', ($, e) => { gravados.push(barra(e.path)); arquivos[barra(e.path)] = e.text; return { value: undefined } })
    on('fs.read', ($, e) => (barra(e.path) in arquivos ? { value: arquivos[barra(e.path)] } : { deny: 'ENOENT' }) as never)
    on('process.run', async ($, e) => {
      if (grillTela && e.argv[0] === 'node' && /grill-tela\.js$/.test(e.argv[1])) return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...grillTela(e.argv.slice(2), e.init?.stdin) } }
      if (e.argv[0] === 'herdr-app') pedidos.push(`${e.argv[2]} ${e.argv[3]}`)
      if (e.argv[0] === 'node') reparos.push(e.argv[1])
      const exitCode = e.argv[0] === 'node' ? reparo : e.argv[2] === 'layout.select' ? select : 0
      return { value: { exitCode, stdout: e.argv[0] === 'git' ? await git(e.argv.join(' ')) : '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const dir = 'C:/Users/eu/.config/herdr-app/painel-macrex/t7'
    // o painel de la a vista: o mod grava a vista.json, e a sessao a le no tique seguinte
    const tique = async (relogio: ReturnType<typeof mock.clock>) => {
      arquivos[`${dir}/vista.json`] = JSON.stringify({ em: relogio.now(), colunas: 46, linhas: 40 })
      await relogio.advance(segundos(1))
    }
    return { arquivos, gravados, pedidos, reparos, dir, env, tique, semBloco: () => { select = 1 }, reparando: (codigo: number) => { reparo = codigo } }
  }

  test('no herdr-app, o reparar.mjs do Faz roda no inicio da sessao e no /painel-macrex, que espera o bloco reposto', async ($, on) => {
    const { relogio, sessao } = mundo($, on)
    const herdr = noHerdr(on)
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('ui.panes', () => ({ value: [] }))
    await sessao()
    const reparar = 'C:/Users/eu/.config/herdr-app/painel-macrex/reparar.mjs'
    expect(herdr.reparos).toEqual([reparar])
    // outro instalador tirou o bloco: o comando repara e so pede o select depois de o app aplicar
    herdr.reparando(3)
    let aberto = false
    const comando = Promise.resolve($.command.run({ command: 'painel-macrex' })).then(r => { aberto = true; return r })
    await relogio.advance(1000)
    expect(aberto).toBe(false)
    expect(herdr.pedidos).toEqual([])
    await relogio.advance(200)
    expect(((await comando) as { text: string }).text).toBe('Painel da leva aberto no herdr-app.')
    expect(herdr.reparos).toEqual([reparar, reparar])
    expect(herdr.pedidos[0]).toBe('layout.select {"stack":"panel-body","child":"painel-macrex"}')
  })

  test('no herdr-app, o /painel-macrex mostra o painel de la; sem o bloco no layout, o pane de sempre', async ($, on) => {
    const { relogio, sessao } = mundo($, on)
    const herdr = noHerdr(on)
    const abertos: string[] = []
    on('ui.open', ($, e) => { abertos.push(e.id); return { value: { isPlaced: true } } })
    on('ui.panes', () => ({ value: [] }))
    await sessao()
    expect(Object.keys(herdr.arquivos)).toEqual([`${herdr.dir}/sessao.json`])
    expect((await $.command.run({ command: 'painel-macrex' }) as { text: string }).text).toBe('Painel da leva aberto no herdr-app.')
    expect(herdr.pedidos).toEqual(['layout.select {"stack":"panel-body","child":"painel-macrex"}', 'layout.show {"id":"panel"}'])
    expect(abertos).toEqual([])
    // o painel a vista fecha pelo mesmo comando
    herdr.arquivos[`${herdr.dir}/vista.json`] = JSON.stringify({ em: relogio.now(), colunas: 46, linhas: 40 })
    await relogio.advance(segundos(1))
    expect((await $.command.run({ command: 'painel-macrex' }) as { text: string }).text).toBe('Painel da leva fechado no herdr-app.')
    expect(herdr.pedidos.at(-1)).toBe('layout.hide {"id":"panel"}')
    herdr.semBloco()
    await relogio.advance(segundos(5))
    await $.command.run({ command: 'painel-macrex' })
    expect(abertos).toEqual(['painel-macrex'])
  })

  test('no herdr-app, o /painel-macrex sem o session.start do mod (a sessao de antes da recarga) liga o painel de la', async ($, on) => {
    const { relogio } = mundo($, on)
    const herdr = noHerdr(on)
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('ui.panes', () => ({ value: [] }))
    expect((await $.command.run({ command: 'painel-macrex' }) as { text: string }).text).toBe('Painel da leva aberto no herdr-app.')
    expect(herdr.arquivos[`${herdr.dir}/sessao.json`]).toBeDefined()
    // e o espelho anda: com a vista, a arvore vai ao painel
    herdr.arquivos[`${herdr.dir}/vista.json`] = JSON.stringify({ em: relogio.now(), colunas: 46, linhas: 40 })
    await relogio.advance(segundos(1))
    expect(herdr.arquivos[`${herdr.dir}/arvore.json`]).toContain('Resumo')
  })

  test('no herdr-app, a visao vai ao painel de la tambem fechado e a arvore do pane so com ele a vista, cada arquivo so quando muda, e o clique dele volta como o do pane', async ($, on) => {
    const { relogio, sessao, marco } = mundo($, on)
    const herdr = noHerdr(on)
    const colados: string[] = []
    on('prompt.fill', ($, e) => { colados.push(e.text); return { isFilled: true } })
    await sessao()
    // o grill concluido, com o Prompt: o estado nao anda com o relogio
    await marco({ marco: 'grill', pedido: 'abas no painel' })
    await marco({ marco: 'entendimento', documento: 'doc das abas' })
    await marco({ marco: 'linha', linha: '/faz leva doc das abas até o fim' })
    const arvore = () => herdr.arquivos[`${herdr.dir}/arvore.json`]
    const dados = () => herdr.arquivos[`${herdr.dir}/dados.json`]
    await relogio.advance(segundos(1))
    // fechado, o painel ja recebe a visao, para abrir com ela e nao com o repouso; a arvore espera a vista
    expect(arvore()).toBeUndefined()
    expect(JSON.parse(dados()).aba).toBe('resumo')
    // o pedido que ja estava na fila quando a sessao comecou a ler nao roda de novo
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:uso', tipo: 'press' }] })
    await herdr.tique(relogio)
    expect(arvore()).toContain('"label":"Resumo"')
    // o dados.json e a propria visao, sem embrulho, do mesmo estado da arvore
    const visao = JSON.parse(dados())
    expect([visao.v, visao.aba, visao.barra.tipo, visao.corpo.tipo]).toEqual([1, 'resumo', 'prompt', 'resumo'])
    // com o estado parado, os dados nao sao gravados de novo (a arvore do kit muda a cada desenho: o
    // handle do press de cada botao e outro)
    const deDados = () => herdr.gravados.filter(c => c === `${herdr.dir}/dados.json`).length
    expect(deDados()).toBe(1)
    await herdr.tique(relogio)
    await herdr.tique(relogio)
    expect(deDados()).toBe(1)
    // a key de uma aba e a do Executar da barra de acao rodam o efeito, e os dois arquivos mudam
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:uso', tipo: 'press' }, { id: 2, key: 'aba:execucao', tipo: 'press' }, { id: 3, key: 'grill:colar', tipo: 'press' }] })
    await herdr.tique(relogio)
    expect(colados).toEqual(['/faz leva doc das abas até o fim'])
    expect(JSON.parse(dados()).aba).toBe('execucao')
    expect(arvore()).toContain('nenhuma leva neste workspace')
    expect(deDados()).toBe(2)
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Text', text: /^nenhuma leva neste workspace/ })).toBeDefined()
  })

  test('o entendimento e o fechamento levam o resumo do agente a aba Grill, com o Expandir para o completo', async ($, on) => {
    const { sessao, marco } = mundo($, on)
    await sessao()
    await marco({ marco: 'grill', pedido: 'abas no painel' })
    expect((await marco({ marco: 'entendimento', documento: 'doc', completo: 'tudo' })).deny).toMatch(/completo vai com o resumo/)
    expect((await marco({ marco: 'entendimento', documento: 'doc', resumo: 'x'.repeat(601) })).deny).toMatch(/ate 600 caracteres/)
    await marco({ marco: 'entendimento', documento: 'doc', resumo: 'O curto do grill.', completo: 'O completo do grill.' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    await ui.redraw()
    expect(await quadro(ui)).toContain('O curto do grill.')
    await ui.press({ key: 'grill:resumo' })
    await ui.redraw()
    expect(await quadro(ui)).toContain('O completo do grill.')
    expect(await quadro(ui)).not.toContain('O curto do grill.')
    // o fechamento da leva deste grill traz o resumo dela, que soma o que ela fez
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'fechamento', resumo: 'O curto da leva.' })
    await ui.redraw()
    expect(await quadro(ui)).toContain('Resumo do grill e da leva')
    expect(await quadro(ui)).toContain('O curto da leva.')
  })

  test('no herdr-app, o grafo do Historico vai num SVG ao lado do dados.json, gravado antes dele e uma vez por grafo, e o texto dele fica fora do dados.json', async ($, on) => {
    const { relogio, sessao } = mundo($, on)
    const [A, B] = ['a'.repeat(40), 'b'.repeat(40)]
    const herdr = noHerdr(on, comando =>
      /rev-parse --show-toplevel/.test(comando) ? 'D:/ws/a\n'
        : /status --porcelain=v2/.test(comando) ? '# branch.oid 1111111\0# branch.head main\0'
        : /log --graph/.test(comando) ? `*\x00aaaaaaa\x00${A}\x001700000000\x00Eu\x00HEAD -> main\x00${B}\x00Segundo\n*\x00bbbbbbb\x00${B}\x001690000000\x00Eu\x00\x00\x00Primeiro\n`
        : '')
    await sessao()
    await herdr.tique(relogio)
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:codigo', tipo: 'press' }] })
    await relogio.advance(100)
    await herdr.tique(relogio)
    const { corpo } = JSON.parse(herdr.arquivos[`${herdr.dir}/dados.json`]!)
    expect(corpo.vista).toBe('historico')
    expect(corpo.grafo).toEqual({ arquivo: expect.stringMatching(/^grafo-[0-9a-f]{8}\.svg$/), largura: 20, linha: 28 })
    const svg = `${herdr.dir}/${corpo.grafo.arquivo}`
    expect(herdr.arquivos[svg]).toMatch(/^<svg [^>]*width="20" height="56"[\s\S]*<circle cx="10" cy="14" r="5"[\s\S]*<circle cx="10" cy="42" r="4.5"[\s\S]*<\/svg>$/)
    // antes do dados.json que o cita, e uma vez so enquanto o grafo nao muda
    expect(herdr.gravados.indexOf(svg)).toBeLessThan(herdr.gravados.lastIndexOf(`${herdr.dir}/dados.json`))
    await herdr.tique(relogio)
    expect(herdr.gravados.filter(c => c === svg)).toHaveLength(1)
  })

  test('no herdr-app, abrir o painel e trocar de aba nao esperam o git: a aba nova vai ao painel com o git ainda rodando', async ($, on) => {
    const { relogio, sessao } = mundo($, on)
    // depois do inicio da sessao, todo git fica preso ate o fim do teste
    let prender = false
    let soltar = () => {}
    const preso = new Promise<string>(r => { soltar = () => r('') })
    const herdr = noHerdr(on, () => (prender ? preso : ''))
    await sessao()
    prender = true
    const pedidos = `${herdr.dir}/pedidos.json`
    const aba = () => JSON.parse(herdr.arquivos[`${herdr.dir}/dados.json`]!).aba
    herdr.arquivos[pedidos] = JSON.stringify({ fila: [{ id: 1, key: 'aba:resumo', tipo: 'press' }] })
    // o painel que passa a aparecer refaz o git sem segurar o tique
    await herdr.tique(relogio)
    // um tique so (100 ms) depois de cada clique: o que roda o efeito e o que grava a aba nova
    herdr.arquivos[pedidos] = JSON.stringify({ fila: [{ id: 1, key: 'aba:resumo', tipo: 'press' }, { id: 2, key: 'aba:uso', tipo: 'press' }] })
    await relogio.advance(100)
    expect(aba()).toBe('uso')
    herdr.arquivos[pedidos] = JSON.stringify({ fila: [{ id: 1, key: 'aba:resumo', tipo: 'press' }, { id: 2, key: 'aba:uso', tipo: 'press' }, { id: 3, key: 'aba:codigo', tipo: 'press' }] })
    await relogio.advance(100)
    expect(aba()).toBe('codigo')
    soltar()
  })

  test('no herdr-app, o clique no ticket volta pela key dele e abre as notas, na arvore e nos dados', async ($, on) => {
    const { relogio, sessao, marco } = mundo($, on)
    const herdr = noHerdr(on)
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', notas: 'Pane com abas.' })
    const ticket = () => JSON.parse(herdr.arquivos[`${herdr.dir}/dados.json`]!).corpo.ondas[0].tickets[0]
    await herdr.tique(relogio)
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:execucao', tipo: 'press' }] })
    await herdr.tique(relogio)
    expect([ticket().key, ticket().aberto, ticket().notas]).toEqual(['ticket:01', false, undefined])
    // o mod devolve so a key que a visao lhe deu: a arvore do pane tem o botao dela
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:execucao', tipo: 'press' }, { id: 2, key: ticket().key, tipo: 'press' }] })
    await herdr.tique(relogio)
    expect([ticket().aberto, ticket().notas]).toEqual([true, 'Pane com abas.'])
    expect(herdr.arquivos[`${herdr.dir}/arvore.json`]).toContain('Pane com abas.')
  })

  test('no herdr-app, o /clear com a aba Grill aberta nao manda o repouso ao painel de la: a arvore e os dados de antes ficam ate a sessao nova ter o estado de volta', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { relogio, sessao, marco, clear } = mundo($, on)
    const herdr = noHerdr(on)
    on('classic.SessionStart', () => ({}) as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'abas no painel' })
    await marco({ marco: 'entendimento', documento: 'doc das abas' })
    await marco({ marco: 'linha', linha: '/faz leva doc das abas até o fim' })
    const arvore = () => herdr.arquivos[`${herdr.dir}/arvore.json`]
    await herdr.tique(relogio)
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:grill', tipo: 'press' }] })
    await herdr.tique(relogio)
    const dados = () => herdr.arquivos[`${herdr.dir}/dados.json`]
    const antes = [arvore(), dados()]
    // a aba Grill, com o Prompt na barra de acao
    expect(antes[0]).toContain('grill:colar')
    expect([JSON.parse(antes[1]!).aba, JSON.parse(antes[1]!).barra.tipo]).toEqual(['grill', 'prompt'])
    await clear()
    novaSessao()
    await herdr.tique(relogio)
    expect([arvore(), dados()]).toEqual(antes)
    await $.classic.SessionStart({ source: 'clear' } as never)
    await herdr.tique(relogio)
    // a sessao nova tem o estado de volta: a mesma aba e o mesmo Prompt, e o espelho segue
    expect(arvore()).toContain('grill:colar')
    expect(dados()).toBe(antes[1])
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:grill', tipo: 'press' }, { id: 2, key: 'aba:uso', tipo: 'press' }] })
    await herdr.tique(relogio)
    expect(JSON.parse(dados()!).aba).toBe('uso')
    expect(arvore()).not.toBe(antes[0])
  })

  test('no herdr-app, o Clear clicado no painel de la nao manda o repouso: o tique que rodou o /clear nao grava depois dele', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { relogio, sessao, marco, clear } = mundo($, on)
    const herdr = noHerdr(on)
    on('classic.SessionStart', () => ({}) as never)
    // o /clear do Claude Code: a sessao acaba e a nova comeca com o $.state vazio; o SessionStart vem depois
    on('command.run', { command: 'clear' }, async () => { await clear(); novaSessao(); return { text: '' } })
    await sessao()
    await marco({ marco: 'grill', pedido: 'abas no painel' })
    await marco({ marco: 'entendimento', documento: 'doc das abas' })
    await marco({ marco: 'linha', linha: '/faz leva doc das abas até o fim' })
    await herdr.tique(relogio)
    const arquivos = () => [herdr.arquivos[`${herdr.dir}/arvore.json`], herdr.arquivos[`${herdr.dir}/dados.json`]]
    const antes = arquivos()
    expect(JSON.parse(antes[1]!).barra.tipo).toBe('prompt')
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'grill:clear', tipo: 'press' }] })
    await herdr.tique(relogio)
    expect(arquivos()).toEqual(antes)
    await $.classic.SessionStart({ source: 'clear' } as never)
    await herdr.tique(relogio)
    expect(arquivos()[1]).toBe(antes[1])
  })

  test('no herdr-app, o erro na troca de sessao nao para o espelho: a sessao nova segue mandando o que desenha ao painel de la', async ($, on) => {
    // o $.state que falha na volta do que a sessao de antes guardava
    let falha = false
    const novaSessao = estadoPorSessao(on, () => falha)
    const { relogio, sessao, clear } = mundo($, on)
    const herdr = noHerdr(on)
    on('classic.SessionStart', () => ({}) as never)
    await sessao()
    await herdr.tique(relogio)
    const dados = () => JSON.parse(herdr.arquivos[`${herdr.dir}/dados.json`]!)
    expect(dados().aba).toBe('resumo')
    await clear()
    novaSessao()
    falha = true
    await $.classic.SessionStart({ source: 'clear' } as never)
    falha = false
    herdr.arquivos[`${herdr.dir}/pedidos.json`] = JSON.stringify({ fila: [{ id: 1, key: 'aba:uso', tipo: 'press' }] })
    await herdr.tique(relogio)
    expect(dados().aba).toBe('uso')
  })

  test('no herdr-app, a sessao renova a marca dela no sessao.json, no maximo uma vez a cada 10 segundos, com o painel fora da vista e durante a troca de sessao', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { relogio, sessao, clear } = mundo($, on)
    const herdr = noHerdr(on)
    await sessao()
    const marca = () => JSON.parse(herdr.arquivos[`${herdr.dir}/sessao.json`]!)
    const gravadas = () => herdr.gravados.filter(c => c === `${herdr.dir}/sessao.json`).length
    const inicio = relogio.now()
    expect(marca()).toEqual({ em: inicio, renova: true })
    // sem a vista.json o painel esta fora da vista: a marca e de sessao viva, e segue renovada
    await relogio.advance(segundos(9.9))
    expect(gravadas()).toBe(1)
    await relogio.advance(segundos(0.6))
    expect(gravadas()).toBe(2)
    expect(marca()).toEqual({ em: inicio + segundos(10), renova: true })
    await relogio.advance(segundos(25))
    expect(gravadas()).toBe(4)
    // na troca de sessao (o /clear ainda sem o SessionStart) tambem
    await clear()
    novaSessao()
    await relogio.advance(segundos(10))
    expect(gravadas()).toBe(5)
    expect(marca()).toEqual({ em: inicio + segundos(40), renova: true })
  })

  test('o repouso cabe no pane: frase e boneco no grande, so o boneco no estreito, o boneco menor no baixo', async ($, on) => {
    mundo($, on)
    // o tamanho que vale e o do corpo do pane, nao o da tela inteira
    const ui = await $.ui.mount({ ...PANE, viewport: { columns: 200, rows: 60 }, props: { bodyColumns: 60, scroll: { bodyRows: 30 } } } as never)
    const FRASE = /^T U D O {3}Q U I E T O {3}P O R {3}A Q U I$/

    expect((await ui.find({ type: 'Text', text: FRASE }))?.props.bold).toBe(true)
    expect(await ui.find({ text: /▝▜█████▛▘/ })).toBeDefined()
    expect((await ui.find({ type: 'Box' }))?.props.minHeight).toBe(30)
    // sem leva nem grill, so o Claude dormindo; o rotulo da aba Grill e Button, nao Text
    expect(await ui.find({ type: 'Text', text: /leva|grill/i })).toBeUndefined()
    const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect(await desktop.find({ text: /▐▛███▜▌/ })).toBeDefined()
    await desktop.unmount()

    await ui.redraw({ bodyColumns: 30, scroll: { bodyRows: 30 } } as never)
    expect(await ui.find({ text: /T U D O|Tudo quieto/ })).toBeUndefined()
    expect(await ui.find({ text: /▝▜█████▛▘/ })).toBeDefined()

    await ui.redraw({ bodyColumns: 60, scroll: { bodyRows: 6 } } as never)
    expect(await ui.find({ text: /T U D O|Tudo quieto/ })).toBeUndefined()
    // o menor tira as pernas e guarda o corpo, que fecha os olhos por baixo
    expect(await ui.find({ text: /▘▘ ▝▝/ })).toBeUndefined()
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
    expect(await ui.find({ text: /▝▜█████▛▘/ })).toBeDefined()
  })

  test('o repouso com um alerta na barra de acao desconta a linha dela: no pane em que o boneco inteiro so cabe sem a barra, vem o menor', async ($, on) => {
    mundo($, on)
    on('classic.PermissionRequest', () => ({}) as never)
    // 13 linhas: as 6 da casca e as 7 do boneco inteiro com os z
    const props = { bodyColumns: 60, scroll: { bodyRows: 13 } }
    const ui = await $.ui.mount({ ...PANE, props } as never)
    expect(await ui.find({ text: /▘▘ ▝▝/ })).toBeDefined()
    await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: {} } as never)
    await ui.redraw(props as never)
    expect(await ui.find({ type: 'Text', text: /^permissão pendente: Bash$/ })).toBeDefined()
    expect(await ui.find({ text: /▘▘ ▝▝/ })).toBeUndefined()
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
  })

  test('o Claude dormindo ronca sozinho: so os z mudam com o tempo, o boneco fica parado', async ($, on) => {
    const { relogio, sessao } = mundo($, on)
    await sessao()
    const ui = await $.ui.mount(PANE)
    const vistos = new Set<string>()
    for (let i = 0; i < 4; i++) {
      expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
      vistos.add(await quadro(ui))
      await relogio.advance(700)
    }
    expect(vistos.size).toBe(4)
    const boneco = (q: string) => q.split('\n').slice(-3).join('\n')
    expect(new Set([...vistos].map(boneco)).size).toBe(1)
    expect([...vistos].some(q => /Z/.test(q))).toBe(true)
  })

  test('no Resumo o grill e a primeira fase do trilho, com o estado e o tempo, sem as perguntas; na leva que nasce dele, fica com ✓', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({
      result: { questions: e.questions, answers: { 'Onde guardar o estado?': '$.store' } },
    }) as never)
    const perguntar = (...temas: string[]) =>
      $.tool.call({
        tool: 'AskUserQuestion',
        questions: temas.map(t => ({ header: t, question: t === 'Estado' ? 'Onde guardar o estado?' : `${t}?`, multiSelect: false, options: [] })),
      } as never)

    // fora de um grill, o AskUserQuestion nao vai ao pane
    await perguntar('Solto')
    expect((await marco({ marco: 'grill', pedido: 'painel acompanha o grill' })).deny).toBeUndefined()
    await perguntar('Estado', 'Botão')
    await relogio.advance(segundos(80))

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      // o cabecalho e o do grill: o pedido, o tempo e a fase em curso
      expect(await quadro(ui)).toMatch(/^Grill {2}1m20s\npainel acompanha o grill {2}grill · em curso\n/)
      expect(await quadro(ui)).toMatch(/\n◐ grill 1m20s {2}· spec {2}· tickets {2}· implement {2}· revisão {2}· correções {2}· qualidade\n/)
      expect(await quadro(ui)).toMatch(/\n\[ Grill \] {2}2\/2 respondidas · em curso há 1m20s\n\[ Execução \] {2}sem leva\n/)
      expect(await ui.find({ text: /Estado|Botão|Solto/ })).toBeUndefined()
      await ui.unmount()
    }

    // concluido o grill, a fase fica com ✓ e o tempo que levou; o entendimento esta na aba Grill
    await marco({ marco: 'entendimento', documento: 'doc do grill' })
    await relogio.advance(segundos(30))
    const ui = await $.ui.mount(PANE)
    expect(await quadro(ui)).toMatch(/\n✓ grill 1m20s {2}· spec /)
    expect(await ui.find({ text: /doc do grill$/ })).toBeUndefined()

    // o bloco Grill do Resumo leva a aba Grill, com as perguntas dele e o entendimento; a solta fica fora
    await ui.press({ key: 'resumo:grill' })
    expect(await ui.find({ type: 'Text', text: /^painel acompanha o grill$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Onde guardar o estado\?$/ })).toBeDefined()
    expect(await ui.find({ text: /Solto/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^doc do grill$/ })).toBeDefined()
    await ui.press({ key: 'aba:resumo' })

    // a leva que nasce desse grill (o mesmo documento) mantem a fase dele; outra leva, nao
    await marco({ marco: 'inicio', documento: 'doc do grill' })
    expect(await quadro(ui)).toMatch(/\n✓ grill 1m20s {2}◐ spec /)
    await marco({ marco: 'inicio', documento: 'outro doc' })
    expect(await quadro(ui)).toMatch(/\n· grill {2}◐ spec /)
  })

  test('o grilling invocado pelo /faz abre o grill no painel mesmo sem o marco grill', async ($, on) => {
    const { marco } = mundo($, on)
    on('skill.prompt', ($, e) => ({ text: e.text }))
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    const grilling = (args: string) => $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args } as never)
    const ui = await $.ui.mount(PANE)

    // o grilling solto, fora do /faz, nao vai ao pane
    await grilling('um grill qualquer')
    expect(await ui.find({ text: /um grill qualquer/ })).toBeUndefined()

    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    await grilling('o datalake nao deve consultar sempre a delegacao de perfil, so se nao for usuario de servico')
    expect(await ui.find({ type: 'Text', text: /^o datalake nao deve consultar sempre a delegacao de perfil,…$/ })).toBeDefined()

    // o marco grill que chega na mesma leva de chamadas so troca o pedido
    await marco({ marco: 'grill', pedido: 'delegacao so para SPE e SPF' })
    expect(await ui.find({ type: 'Text', text: /^delegacao so para SPE e SPF$/ })).toBeDefined()
  })

  test('a aba Grill guarda cada pergunta com a resposta e a linha da leva num bloco de codigo, que o Executar leva exata a caixa de envio, mesmo depois do inicio', async ($, on) => {
    const { marco, sessao, toasts } = mundo($, on)
    const colados: string[] = []
    let caixa = true
    on('prompt.fill', ($, e) => { if (!caixa) return { isFilled: false }; colados.push(e.text); return { isFilled: true } })
    const comandos: string[] = []
    on('command.run', ($, e) => { comandos.push(e.command); return { text: '' } })
    let copiado = ''
    on('ui.copy', ($, e) => { copiado = e.text; return { value: { isCopied: true } } })
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({
      result: { questions: e.questions, answers: { 'Onde guardar o estado?': '$.store' } },
    }) as never)
    const pergunta = (header: string, question: string) => ({ header, question, multiSelect: false, options: [] })
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ type: 'Text', text: /^nenhum grill neste workspace: / })).toBeDefined()

    await marco({ marco: 'grill', pedido: 'abas no painel' })
    await $.tool.call({ tool: 'AskUserQuestion', questions: [pergunta('Estado', 'Onde guardar o estado?'), pergunta('Botão', 'Botão ou atalho?')] } as never)
    await marco({ marco: 'entendimento', documento: 'doc das abas' })
    expect((await marco({ marco: 'linha', linha: '/faz leva doc das abas até o fim\r\n— sem commitar nada.' })).deny).toBeUndefined()

    expect(await ui.find({ type: 'Text', text: /^abas no painel$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Onde guardar o estado\?$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^✓ \$\.store$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Botão ou atalho\?$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^· sem resposta$/ })).toBeDefined()
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe('/faz leva doc das abas até o fim\n— sem commitar nada.')
    expect(await quadro(ui)).toMatch(/^Prompt {2}\[ Clear \] {2}\[ Executar \]$/m)
    await ui.press({ key: 'grill:clear' })
    expect(comandos).toEqual(['clear'])
    await ui.press({ key: 'grill:colar' })
    expect(colados).toEqual(['/faz leva doc das abas até o fim\n— sem commitar nada.'])
    expect(toasts).not.toContain('Não deu para colar o prompt')
    caixa = false
    await ui.press({ key: 'grill:colar' })
    expect(toasts).toContain('Não deu para colar o prompt')

    // numa sessao nova sem /clear, o Resumo ainda mostra o grill
    await sessao()
    await ui.press({ key: 'aba:resumo' })
    expect(await ui.find({ text: /abas no painel/ })).toBeDefined()

    // o inicio da leva tira o grill do Resumo; a aba Grill o guarda, inclusive numa sessao nova
    await marco({ marco: 'inicio', documento: 'doc das abas' })
    await sessao()
    expect(await ui.find({ text: /abas no painel/ })).toBeUndefined()
    expect(await quadro(ui)).toMatch(/^Leva {2}0s\ndoc das abas {2}spec · em curso\n/)
    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ type: 'Text', text: /^Onde guardar o estado\?$/ })).toBeDefined()
    // executado pela leva, o Prompt sai da barra para um cartao recolhido, com o Ver, o Copiar e o Executar de novo
    expect(await quadro(ui)).not.toMatch(/^Prompt {2}\[ Clear \]/m)
    expect(await quadro(ui)).toMatch(/^Prompt da leva {2}executado · leva em curso {2}\[ Ver \] {2}\[ Copiar \] {2}\[ Executar de novo \]$/m)
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    await ui.press({ key: 'grill:prompt' })
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe('/faz leva doc das abas até o fim\n— sem commitar nada.')
    await ui.press({ key: 'grill:copiar-prompt' })
    expect(copiado).toBe('/faz leva doc das abas até o fim\n— sem commitar nada.')
    expect(toasts).toContain('Prompt copiado')
    caixa = true
    colados.length = 0
    await ui.press({ key: 'grill:colar' })
    expect(colados).toEqual(['/faz leva doc das abas até o fim\n— sem commitar nada.'])

    expect((await marco({ marco: 'linha' })).deny).toMatch(/linha/)
  })

  test('a rodada interrompida, recusada ou sem nenhuma resposta sai da aba Grill e do store; a reenviada aparece uma vez, respondida', async ($, on) => {
    // o caso da sessao de 2026-10-09: a rodada interrompida, a mesma recusada com "quero esclarecer",
    // uma que voltou vazia e por fim a respondida
    const { marco, sessao } = mundo($, on)
    const voltas: Record<string, unknown>[] = [
      { isError: true, result: 'The user interrupted the tool use' },
      { deny: 'quero esclarecer' },
      { result: { answers: {} } },
      { result: { answers: { 'Onde guardar o estado?': '$.store', 'Botão ou atalho?': 'Botão' } } },
    ]
    on('tool.call', { tool: 'AskUserQuestion' }, () => voltas.shift() as never)
    const pergunta = (header: string, question: string) => ({ header, question, multiSelect: false, options: [] })
    const rodada = () => $.tool.call({ tool: 'AskUserQuestion', questions: [pergunta('Estado', 'Onde guardar o estado?'), pergunta('Botão', 'Botão ou atalho?')] } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    await marco({ marco: 'grill', pedido: 'abas no painel' })

    for (let i = 0; i < 3; i++) {
      await rodada()
      expect(await ui.find({ type: 'Text', text: / · 0 de 0 respondidas$/ })).toBeDefined()
      // a sessao nova le o grill do store: a rodada tambem saiu de la
      await sessao()
      expect(await ui.find({ type: 'Text', text: / · 0 de 0 respondidas$/ })).toBeDefined()
    }
    await rodada()
    expect(await ui.find({ type: 'Text', text: / · 2 de 2 respondidas$/ })).toBeDefined()
    expect(await ui.findAll({ type: 'Text', text: /^Onde guardar o estado\?$/ })).toHaveLength(1)
    expect(await ui.find({ type: 'Text', text: /sem resposta/ })).toBeUndefined()
    await sessao()
    expect(await quadro(ui)).toMatch(/ · 2 de 2 respondidas\nPerguntas e respostas\nEstado\nOnde guardar o estado\?\n✓ \$\.store\nBotão\nBotão ou atalho\?\n✓ Botão/)
  })

  test('a sessao nova le do store o grill do workspace', async ($, on) => {
    const { sessao } = mundo($, on, { 'grill:D:/ws/a': { pedido: 'grill do store', inicio: 0, perguntas: [] } })
    await sessao()
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Text', text: /^grill do store$/ })).toBeDefined()
  })

  test('a sessao nova aberta numa subpasta carrega o grill, a leva e o historico gravados pela raiz', async ($, on) => {
    const fechada = { documento: 'antiga', fase: 'fechamento', fases: ['spec'], tickets: [], fechada: true, inicio: 0, fim: segundos(30), modelos: [] }
    const { cd } = mundo($, on, {
      'grill:D:/ws/a': { pedido: 'grill da raiz', inicio: 0, fim: 1000, documento: 'antiga', perguntas: [], fora: true },
      'leva:D:/ws/a': fechada,
      'levas:D:/ws/a': [fechada],
    })
    cd('D:/ws/a/src')
    await $.session.start({ cwd: 'D:/ws/a/src', surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount(PANE)
    expect((await ui.find({ type: 'Text', text: /^antiga · / }))?.text).toMatch(/total 30s/)
    expect(await ui.find({ type: 'Text', text: /^Hist/ })).toBeDefined()
    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ text: /grill da raiz/ })).toBeDefined()
  })

  test('o grill fechado pelo prompt do localizador para de redesenhar o painel a cada segundo', async ($, on) => {
    const { marco, relogio, sessao } = mundo($, on)
    let redesenhos = 0
    on('ui.invalidate', ($, e) => { if (e.event === 'ui.render') redesenhos++; return { value: undefined } })
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'rode /macrex-skills:faz leva doc até o fim.\n', stderr: '' } }) as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill' })
    await relogio.advance(segundos(3))
    expect(redesenhos).toBeGreaterThan(0)

    await $.tool.call({ tool: 'Bash', command: 'node "D:/ws/skills/faz/scripts/skills-do-matt.js" --linha "doc" "da sessão" "da sessão"' } as never)
    redesenhos = 0
    await relogio.advance(segundos(3))
    expect(redesenhos).toBe(0)
  })

  test('o /clear nao limpa o painel; so o Limpar painel do Resumo tira o grill de todas as abas', async ($, on) => {
    const { marco, clear, sessao } = mundo($, on)
    const ui = await $.ui.mount(PANE)
    await marco({ marco: 'grill', pedido: 'grill guardado' })
    await clear()
    await sessao()
    expect(await quadro(ui)).toMatch(/^Grill {2}0s\ngrill guardado {2}grill · em curso\n[\s\S]*\n\[ Limpar painel \]$/)
    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ type: 'Text', text: /^grill guardado$/ })).toBeDefined()
    expect(await ui.find({ type: 'Button', text: /Limpar/ })).toBeUndefined()

    await ui.press({ key: 'aba:resumo' })
    await ui.press({ key: 'painel:limpar' })
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ type: 'Text', text: /^nenhum grill neste workspace: / })).toBeDefined()
    // limpo tambem no store: a sessao nova nao o traz de volta
    await sessao()
    expect(await ui.find({ type: 'Text', text: /^nenhum grill neste workspace: / })).toBeDefined()
  })

  test('a aba Grill acompanha a grill-tela: a rodada publicada entra aguardando e a resposta chega pelo estado da pagina', async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    const RODADA = {
      rodada: 1,
      questoes: [
        { id: 'Q1', cabecalho: 'Transporte', titulo: 'Como o agente e a tela conversam?', opcoes: [] },
        { id: 'Q2', cabecalho: 'Momento', titulo: 'Quando a tela abre?', opcoes: [] },
      ],
    }
    let estado: Record<string, unknown> = { fase: 'rodada', rodada: RODADA, historico: [] }
    const consultas: string[] = []
    on('http.fetch', ($, e) => {
      consultas.push(e.url)
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }
    })
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'Rodada 1 na tela, 2 questões.', stderr: '' } }) as never)
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({ result: { questions: e.questions, answers: { 'Algo mais?': 'Não' } } }) as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill na tela' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })

    // o comando que publica a rodada leva a URL da pagina: a rodada entra, aguardando
    await $.tool.call({ tool: 'Bash', command: `node "C:/s/grill-tela/scripts/grill-tela.js" rodada ${URL} r1.json` } as never)
    expect(consultas.at(-1)).toBe('http://127.0.0.1:4321/g/a/20261009-142524/api/estado?t=abc123')
    expect(await quadro(ui)).toMatch(/Transporte\nComo o agente e a tela conversam\?\n▸ aguardando\n/)

    // respondida na pagina: o relogio do painel le o estado de novo, sem esperar o agente
    estado = {
      fase: 'aguarde',
      rodada: RODADA,
      historico: [{
        rodada: RODADA,
        respostas: [
          { id: 'Q1', marca: 'aceito', escolha: 'Servidor local', comentario: null },
          { id: 'Q2', marca: 'outra', escolha: 'Só no fim', comentario: 'e no meio também' },
        ],
      }],
    }
    await relogio.advance(segundos(1))
    expect(await ui.find({ type: 'Text', text: /^✓ Servidor local$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^✓ Só no fim \(e no meio também\)$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: / · 2 de 2 respondidas$/ })).toBeDefined()

    // o botao Voltar ao CLI da pagina encerra a consulta; o grill segue pelo AskUserQuestion, no fim da lista
    estado = { ...estado, fase: 'cli' }
    await relogio.advance(segundos(1))
    const feitas = consultas.length
    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Resto', question: 'Algo mais?', multiSelect: false, options: [] }] } as never)
    await relogio.advance(segundos(3))
    expect(consultas.length).toBe(feitas)
    expect(await quadro(ui)).toMatch(/Quando a tela abre\?\n✓ Só no fim \(e no meio também\)\nResto\nAlgo mais\?\n✓ Não/)
  })

  test('a resposta da grill-tela sem escolha (delegado, esclarecer, adiado) aparece pela marca', async ($, on) => {
    const { marco, sessao } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    const RODADA = { rodada: 1, questoes: ['Q1', 'Q2', 'Q3'].map(id => ({ id, cabecalho: `Tema ${id}`, titulo: `Pergunta ${id}?`, opcoes: [] })) }
    const estado = {
      fase: 'aguarde',
      rodada: RODADA,
      historico: [{
        rodada: RODADA,
        respostas: [
          { id: 'Q1', marca: 'delegado', escolha: null, comentario: null },
          { id: 'Q2', marca: 'esclarecer', escolha: null, comentario: 'o que e isso?' },
          { id: 'Q3', marca: 'adiado', escolha: null, comentario: null },
        ],
      }],
    }
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }))
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'Rodada 1 na tela, 3 questões.', stderr: '' } }) as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill na tela' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    await $.tool.call({ tool: 'Bash', command: `node "C:/s/grill-tela/scripts/grill-tela.js" rodada ${URL} r1.json` } as never)
    expect(await ui.find({ type: 'Text', text: /^✓ delegado$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^✓ esclarecer \(o que e isso\?\)$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^✓ adiado$/ })).toBeDefined()
  })

  test('no canal tela, o AskUserQuestion do grill publica a rodada na pagina e volta na hora com a URL; a resposta dada nela chega ao agente num prompt; o Voltar ao CLI devolve o dialogo nativo', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    const comandos: { args: string[]; stdin?: string }[] = []
    // o que o aguardar da pagina entrega, uma mensagem por consulta: sem nada, o prazo vence
    const voltas: string[] = []
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    on('http.fetch', ($, e) => {
      if (!e.url.includes('/api/aguardar')) return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }
      const msg = JSON.parse(voltas.shift() ?? '{"tipo":"pendente"}')
      if (msg.tipo === 'rodada') estado = { fase: 'aguarde', rodada: estado.rodada, historico: [...estado.historico, { rodada: estado.rodada, respostas: msg.respostas }] }
      if (msg.tipo === 'cli') estado = { ...estado, fase: 'cli' }
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(msg) } }
    })
    on('process.run', ($, e) => {
      if (e.argv[0] === 'git') return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      const [node, script, sub, ...args] = e.argv
      expect(node).toBe('node')
      expect(script).toMatch(/skills[\\/]grill-tela[\\/]scripts[\\/]grill-tela\.js$/)
      comandos.push({ args: [sub, ...args], stdin: e.init?.stdin })
      if (sub === 'rodada') estado = { ...estado, fase: 'rodada', rodada: JSON.parse(e.init?.stdin ?? '') }
      return { value: { exitCode: 0, stdout: sub === 'iniciar' ? `${URL}\n` : 'ok\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    const nativas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      nativas.push(...e.questions.map(q => q.question))
      return { result: { questions: e.questions, answers: { 'Algo mais?': 'Não' } } } as never
    })
    const perguntar = (questions: unknown[]) => $.tool.call({ tool: 'AskUserQuestion', questions } as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill pelo canal tela' })

    // a primeira rodada sobe a pagina com o nome da raiz, publica a rodada e volta sem esperar:
    // a recusa leva a URL e manda encerrar o turno
    const r1 = await perguntar([
      { header: 'Transporte', question: 'Como o agente e a tela conversam?', multiSelect: false,
        options: [{ label: 'Servidor local', description: 'Node, só stdlib' }, { label: 'Artifact (Recommended)', description: 'Página no claude.ai', preview: '+---+\n| A |\n+---+' }] },
      { header: 'Momento', question: 'Quando a tela abre?', multiSelect: false, options: [{ label: 'No início', description: 'logo' }, { label: 'No fim' }] },
    ])
    expect(nativas).toEqual([])
    expect(comandos.map(c => c.args)).toEqual([
      ['iniciar', '--projeto', 'a', '--pedido', 'grill pelo canal tela'],
      ['rodada', URL, '-'],
    ])
    // a recomendada e a do (Recommended), sem a marca no rotulo; sem nenhuma marcada, a primeira
    expect(JSON.parse(comandos[1].stdin ?? '')).toEqual({
      rodada: 1,
      questoes: [
        { id: 'Q1', cabecalho: 'Transporte', titulo: 'Como o agente e a tela conversam?', opcoes: [
          { rotulo: 'Servidor local', descricao: 'Node, só stdlib', recomendada: false },
          { rotulo: 'Artifact', descricao: 'Página no claude.ai', recomendada: true, previa: '+---+\n| A |\n+---+' },
        ] },
        { id: 'Q2', cabecalho: 'Momento', titulo: 'Quando a tela abre?', opcoes: [
          { rotulo: 'No início', descricao: 'logo', recomendada: true },
          { rotulo: 'No fim', recomendada: false },
        ] },
      ],
    })
    // a rodada publicada volta como resposta, e nao como recusa, que o terminal mostra como erro
    expect(r1.deny).toBeUndefined()
    expect(r1.context?.[0]).toContain(URL)
    expect(r1.context?.[0]).toMatch(/encerre o turno/)
    expect(toasts).toContain(`Grill na tela: ${URL}`)

    // o tique escuta a pagina: o prazo vence, a mensagem a parte fica guardada, e a resposta vai ao
    // agente num prompt, com as respostas pelo texto da pergunta e a URL para a tela final
    voltas.push(
      '{"tipo":"pendente"}',
      '{"tipo":"texto","texto":"e o prazo?"}',
      '{"tipo":"rodada","rodada":1,"respostas":[{"id":"Q1","marca":"aceito","escolha":"Artifact","comentario":"só no fim"},{"id":"Q2","marca":"delegado","escolha":null,"comentario":null}]}',
    )
    await relogio.advance(segundos(2))
    expect(prompts).toEqual([])
    await relogio.advance(segundos(1))
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain(URL)
    expect(prompts[0]).toContain('- Como o agente e a tela conversam? Resposta: Artifact (só no fim)')
    expect(prompts[0]).toContain('- Quando a tela abre? Resposta: Decida você')
    expect(prompts[0]).toContain('e o prazo?')
    // respondida, a rodada sai da escuta: nada vai de novo ao agente
    await relogio.advance(segundos(3))
    expect(prompts).toHaveLength(1)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    expect(await quadro(ui)).toMatch(/Transporte\nComo o agente e a tela conversam\?\n✓ Artifact \(só no fim\)\nMomento\nQuando a tela abre\?\n✓ delegado/)

    // a segunda vai a mesma pagina; o Voltar ao CLI avisa a pagina e manda o agente refazer a rodada,
    // que o dialogo nativo pergunta, sem a rodada aberta duplicada
    comandos.length = 0
    const r2 = await perguntar([{ header: 'Resto', question: 'Algo mais?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }])
    expect(r2.context?.[0]).toContain(URL)
    expect(JSON.parse(comandos[0].stdin ?? '').rodada).toBe(2)
    voltas.push('{"tipo":"cli"}')
    await relogio.advance(segundos(1))
    expect(comandos.map(c => c.args)).toEqual([['rodada', URL, '-'], ['cli', URL]])
    // a volta ao terminal avisa o usuario e o modelo do motivo
    expect(toasts).toContain('Grill de volta ao terminal: o usuário voltou ao terminal pela página')
    expect(prompts[1]).toMatch(/refaça a rodada 2 do grill pelo AskUserQuestion/)
    comandos.length = 0
    const r3 = await perguntar([{ header: 'Resto', question: 'Algo mais?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }])
    // a rodada respondida no dialogo vai ao historico de grills, no grill na tela
    expect(comandos.map(c => c.args)).toEqual([['registrar', URL, '-']])
    expect(nativas).toEqual(['Algo mais?'])
    expect(r3.result?.answers).toEqual({ 'Algo mais?': 'Não' })
    expect(await quadro(ui)).toMatch(/ · 3 de 3 respondidas\nPerguntas e respostas\n[\s\S]*Resto\nAlgo mais\?\n✓ Não/)

    // de volta ao CLI, o grill fica nele ate o fim: a pagina nao sobe de novo, so o historico grava
    comandos.length = 0
    await perguntar([{ header: 'Fim', question: 'Fechamos?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }])
    expect(comandos.map(c => c.args)).toEqual([['registrar', URL, '-']])
    expect(nativas).toEqual(['Algo mais?', 'Fechamos?'])
  })

  test('no canal tela, o AskUserQuestion com uma rodada ainda sem resposta na pagina nao publica outra: manda esperar e refazer as perguntas depois', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    const publicadas: number[] = []
    const voltas: string[] = []
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    on('http.fetch', ($, e) => {
      if (!e.url.includes('/api/aguardar')) return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }
      const msg = JSON.parse(voltas.shift() ?? '{"tipo":"pendente"}')
      if (msg.tipo === 'rodada') estado = { fase: 'aguarde', historico: [...estado.historico, { rodada: estado.rodada, respostas: msg.respostas }] }
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(msg) } }
    })
    on('process.run', ($, e) => {
      if (e.argv[0] === 'git') return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      const sub = e.argv[2]
      if (sub === 'rodada') {
        estado = { ...estado, fase: 'rodada', rodada: JSON.parse(e.init?.stdin ?? '') }
        publicadas.push(estado.rodada.rodada)
      }
      return { value: { exitCode: 0, stdout: sub === 'iniciar' ? `${URL}\n` : 'ok\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    on('tool.call', { tool: 'AskUserQuestion' }, () => { throw new Error('o dialogo nativo nao abre no canal tela') })
    const perguntar = (question: string) =>
      $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'T', question, multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill pelo canal tela' })

    // a fronteira grande em chamadas seguidas: so a primeira vai a pagina
    await perguntar('Um?')
    const r2 = await perguntar('Dois?')
    const r3 = await perguntar('Três?')
    expect(publicadas).toEqual([1])
    expect(r2.deny).toBeUndefined()
    expect(r2.context?.[0]).toMatch(/rodada 1 .*sem resposta/)
    expect(r2.context?.[0]).toMatch(/encerre o turno/i)
    expect(r3.context?.[0]).toMatch(/rodada 1 .*sem resposta/)

    // respondida a rodada 1, a seguinte vai a pagina
    voltas.push('{"tipo":"rodada","rodada":1,"respostas":[{"id":"Q1","marca":"aceito","escolha":"Sim","comentario":null}]}')
    await relogio.advance(segundos(1))
    expect(prompts).toHaveLength(1)
    await perguntar('Dois?')
    expect(publicadas).toEqual([1, 2])
  })

  test('no canal tela, o --retomar do grill que voltou ao CLI o devolve a pagina, na URL de agora; o de outro grill nao', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    const AGORA = 'http://127.0.0.1:4322/g/a/20261009-142524?t=abc123'
    const OUTRO = 'http://127.0.0.1:4321/g/a/20261009-150000?t=abc123'
    const comandos: string[][] = []
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    const voltas: string[] = []
    on('http.fetch', ($, e) => {
      if (!e.url.includes('/api/aguardar')) return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }
      const volta = voltas.shift() ?? '{"tipo":"pendente"}'
      if (volta === '{"tipo":"cli"}') estado = { ...estado, fase: 'cli' }
      return { value: { status: 200, ok: true, headers: {}, text: volta } }
    })
    on('process.run', ($, e) => {
      if (e.argv[0] === 'git') return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      const [, , sub, ...args] = e.argv
      comandos.push([sub, ...args])
      if (sub === 'rodada') estado = { ...estado, fase: 'rodada', rodada: JSON.parse(e.init?.stdin ?? '') }
      return { value: { exitCode: 0, stdout: sub === 'iniciar' ? `${URL}\n` : 'ok\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    const nativas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      nativas.push(...e.questions.map(q => q.question))
      return { result: { questions: e.questions, answers: { [e.questions[0].question]: 'Sim' } } } as never
    })
    let saida = ''
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: saida, stderr: '' } }) as never)
    const retomar = (id: string, stdout: string) => {
      saida = stdout
      return $.tool.call({ tool: 'Bash', command: `node "D:/ws/skills/grill-tela/scripts/grill-tela.js" iniciar --projeto a --retomar --id ${id}` } as never)
    }
    const perguntar = (question: string) =>
      $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'T', question, multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill que volta' })
    // o Seguir no terminal da rodada 1 leva o grill ao CLI, e o agente a refaz no dialogo
    await perguntar('Um?')
    voltas.push('{"tipo":"cli"}')
    await relogio.advance(segundos(1))
    await perguntar('Um?')
    expect(nativas).toEqual(['Um?'])

    // o --retomar de outro grill nao mexe neste
    await retomar('20261009-150000', `${OUTRO}\n`)
    comandos.length = 0
    await perguntar('Dois?')
    expect(comandos).toEqual([['registrar', URL, '-']])
    expect(nativas).toEqual(['Um?', 'Dois?'])

    // o deste grill o devolve a pagina, na porta de agora: a rodada seguinte vai a ela
    estado = { ...estado, fase: 'aguarde' }
    await retomar('20261009-142524', `Sessão 20261009-142524 retomada na fase cli, 1 rodada(s) respondida(s), de volta à tela.\n${AGORA}\n`)
    comandos.length = 0
    const r = await perguntar('Três?')
    expect(comandos[0]).toEqual(['rodada', AGORA, '-'])
    expect(r.context?.[0]).toContain(AGORA)
    voltas.push('{"tipo":"rodada","rodada":2,"respostas":[{"id":"Q1","marca":"aceito","escolha":"Sim","comentario":null}]}')
    await relogio.advance(segundos(1))
    expect(nativas).toEqual(['Um?', 'Dois?'])
    expect(prompts.at(-1)).toContain('- Três? Resposta: Sim')
  })

  test('o grill no terminal vai sozinho ao historico de grills: a primeira rodada cria a sessao, as seguintes e o sim vao a ela', async ($, on) => {
    const { marco } = mundo($, on)
    const URL = 'http://127.0.0.1:47110/g/a/20261009-160000?t=abc123'
    const comandos: { args: string[]; corpo?: any }[] = []
    let falha = false
    on('process.run', ($, e) => {
      comandos.push({ args: e.argv.slice(2), corpo: e.init?.stdin && JSON.parse(e.init.stdin) })
      return { value: { exitCode: falha ? 1 : 0, stdout: falha ? '' : `${URL}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    let resposta: Record<string, string> | null = {}
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => (resposta ? { result: { questions: e.questions, answers: resposta } } : { deny: 'recusou' }) as never)
    const opcoes = [{ label: 'Store (Recommended)', description: 'o do plugin' }, { label: 'Arquivo', description: '' }]
    const perguntar = (...perguntas: string[]) =>
      $.tool.call({ tool: 'AskUserQuestion', questions: perguntas.map(q => ({ header: `Tema ${q}`, question: q, multiSelect: false, options: opcoes })) } as never)

    // fora de um grill, nada vai ao historico
    await perguntar('Solta?')
    expect(comandos).toEqual([])

    await marco({ marco: 'grill', pedido: 'grill no terminal' })
    resposta = { 'Onde?': 'Store (Recommended)', 'Como?': 'Arquivo', 'Quando?': 'logo no início' }
    const r1 = await perguntar('Onde?', 'Como?', 'Quando?')
    expect(r1.result?.answers).toEqual(resposta)
    expect(comandos.map(c => c.args)).toEqual([['registrar', '--projeto', 'a', '--pedido', 'grill no terminal', '-']])
    expect(comandos[0].corpo).toEqual({
      tipo: 'terminal',
      questoes: [
        { id: 'Q1', cabecalho: 'Tema Onde?', titulo: 'Onde?', opcoes: [{ rotulo: 'Store', descricao: 'o do plugin', recomendada: true }, { rotulo: 'Arquivo', descricao: '', recomendada: false }] },
        { id: 'Q2', cabecalho: 'Tema Como?', titulo: 'Como?', opcoes: [{ rotulo: 'Store', descricao: 'o do plugin', recomendada: true }, { rotulo: 'Arquivo', descricao: '', recomendada: false }] },
        { id: 'Q3', cabecalho: 'Tema Quando?', titulo: 'Quando?', opcoes: [{ rotulo: 'Store', descricao: 'o do plugin', recomendada: true }, { rotulo: 'Arquivo', descricao: '', recomendada: false }] },
      ],
      respostas: [
        { id: 'Q1', marca: 'aceito', escolha: 'Store', comentario: null },
        { id: 'Q2', marca: 'outra', escolha: 'Arquivo', comentario: null },
        { id: 'Q3', marca: 'outra', escolha: 'logo no início', comentario: null },
      ],
    })

    // a rodada recusada ou sem resposta nao vai; a seguinte vai a sessao que a primeira criou
    comandos.length = 0
    resposta = null
    await perguntar('Recusada?')
    resposta = {}
    await perguntar('Vazia?')
    expect(comandos).toEqual([])
    resposta = { 'Mais?': 'Arquivo' }
    await perguntar('Mais?')
    expect(comandos.map(c => c.args)).toEqual([['registrar', URL, '-']])

    // o registrar que falha nao muda a resposta nem o grill
    falha = true
    resposta = { 'Falha?': 'Arquivo' }
    expect((await perguntar('Falha?')).result?.answers).toEqual({ 'Falha?': 'Arquivo' })
    falha = false

    // o entendimento grava o sim com o documento
    comandos.length = 0
    await marco({ marco: 'entendimento', documento: 'doc do terminal' })
    expect(comandos).toEqual([{ args: ['registrar', URL, '-'], corpo: { tipo: 'sim', documento: 'doc do terminal' } }])
  })

  test('no canal tela, a rodada do terminal gravada na sessao nao entra duas vezes na aba Grill, e a seguinte na pagina leva o numero depois dela', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    const q = (n: number) => ({ rodada: n, questoes: [{ id: 'Q1', cabecalho: `Tema ${n}`, titulo: `Pergunta ${n}?`, opcoes: [] }] })
    const resp = [{ id: 'Q1', marca: 'aceito', escolha: 'A', comentario: null }]
    // as rodadas 1 e 2 na pagina, a 3 no terminal; a pagina de volta espera a seguinte
    const estado = { fase: 'aguarde', historico: [{ rodada: q(1), respostas: resp }, { rodada: q(2), respostas: resp }, { rodada: q(3), respostas: resp, terminal: true }], rodada: q(2) }
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }))
    const publicadas: number[] = []
    on('process.run', ($, e) => {
      const sub = e.argv[2]
      if (sub === 'rodada') publicadas.push(JSON.parse(e.init?.stdin ?? '').rodada)
      const stdout = sub === 'iniciar' ? `${URL}\n` : sub === 'aguardar' ? `{"tipo":"rodada","rodada":${publicadas.at(-1)},"respostas":[{"id":"Q1","marca":"aceito","escolha":"Sim","comentario":null}]}\n` : 'ok\n'
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '' } }) as never)
    await marco({ marco: 'grill', pedido: 'grill que voltou' })
    await $.tool.call({ tool: 'Bash', command: `node "D:/ws/skills/grill-tela/scripts/grill-tela.js" aguardar ${URL}` } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    expect(await quadro(ui)).toMatch(/Pergunta 1\?[\s\S]*Pergunta 2\?/)
    expect(await quadro(ui)).not.toMatch(/Pergunta 3\?/)

    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'T', question: 'Quarta?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    expect(publicadas).toEqual([4])
  })

  test('o grill que o prompt do localizador fecha grava o sim e a linha no historico; sem nenhuma rodada, nada', async ($, on) => {
    const { marco } = mundo($, on)
    const comandos: { args: string[]; corpo?: any }[] = []
    on('process.run', ($, e) => {
      comandos.push({ args: e.argv.slice(2), corpo: e.init?.stdin && JSON.parse(e.init.stdin) })
      return { value: { exitCode: 0, stdout: 'http://127.0.0.1:47110/g/a/20261009-160000?t=abc123\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({ result: { questions: e.questions, answers: { 'Onde?': 'Sim' } } }) as never)
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'rode /macrex-skills:faz leva doc até o fim.\nO documento é o entendimento\n', stderr: '' } }) as never)
    const localizador = () => $.tool.call({ tool: 'Bash', command: 'node "D:/ws/skills/faz/scripts/skills-do-matt.js" --linha "doc" "da sessão" "da sessão"' } as never)

    await marco({ marco: 'grill', pedido: 'sem rodada' })
    await localizador()
    expect(comandos).toEqual([])

    await marco({ marco: 'grill', pedido: 'com rodada' })
    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'T', question: 'Onde?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    comandos.length = 0
    await localizador()
    expect(comandos).toEqual([
      { args: ['registrar', 'http://127.0.0.1:47110/g/a/20261009-160000?t=abc123', '-'], corpo: { tipo: 'sim', documento: 'doc' } },
      { args: ['registrar', 'http://127.0.0.1:47110/g/a/20261009-160000?t=abc123', '-'], corpo: { tipo: 'linha', linha: 'rode /macrex-skills:faz leva doc até o fim.\nO documento é o entendimento' } },
    ])
  })

  test('no canal tela, o sim do grill que a pagina conduz e dela: o entendimento nao roda o registrar, e a linha da leva vai a sessao da pagina', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }))
    const comandos: string[] = []
    const registrados: unknown[] = []
    on('process.run', ($, e) => {
      const sub = e.argv[2]
      comandos.push(sub)
      if (sub === 'registrar') registrados.push([e.argv[3], JSON.parse(e.init?.stdin ?? '')])
      const stdout = sub === 'iniciar' ? `${URL}\n` : sub === 'aguardar' ? '{"tipo":"rodada","rodada":1,"respostas":[{"id":"Q1","marca":"aceito","escolha":"Sim","comentario":null}]}\n' : 'ok\n'
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    await marco({ marco: 'grill', pedido: 'grill na pagina' })
    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'T', question: 'Um?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    expect(comandos).toEqual(['iniciar', 'rodada'])
    // a pagina fechou o grill com o sim, que ela mesma gravou
    estado = { fase: 'concluido', historico: [] }
    comandos.length = 0
    await marco({ marco: 'entendimento', documento: 'doc' })
    expect(comandos).toEqual([])
    // a linha da leva e o que o Copiar do historico de grills leva
    await marco({ marco: 'linha', linha: 'rode /macrex-skills:faz leva doc' })
    expect(registrados).toEqual([[URL, { tipo: 'linha', linha: 'rode /macrex-skills:faz leva doc' }]])
  })

  test('no canal tela, a pagina que nao sobe deixa o grill no dialogo nativo; fora do grill, nada vai a pagina', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco } = mundo($, on)
    const comandos: string[] = []
    on('process.run', ($, e) => {
      comandos.push(e.argv[2])
      return { value: { exitCode: 1, stdout: '', stderr: 'o servidor não subiu em 5 segundos', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({ result: { questions: e.questions, answers: { 'Algo mais?': 'Não' } } }) as never)
    const perguntar = () =>
      $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Resto', question: 'Algo mais?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)

    await perguntar()
    expect(comandos).toEqual([])
    await marco({ marco: 'grill', pedido: 'pagina fora do ar' })
    expect((await perguntar()).result?.answers).toEqual({ 'Algo mais?': 'Não' })
    await perguntar()
    expect(comandos.filter(c => c !== 'registrar')).toEqual(['iniciar'])
  })

  test('no canal tela, o Limpar apertado com a rodada na pagina nao perde a volta ao terminal: o agente refaz a rodada no dialogo', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    let volta = '{"tipo":"pendente"}'
    on('http.fetch', ($, e) => ({ value: { status: 200, ok: true, headers: {}, text: e.url.includes('/api/aguardar') ? volta : '{"fase":"rodada","historico":[]}' } }))
    on('process.run', ($, e) => {
      if (e.argv[0] === 'git') return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      return { value: { exitCode: 0, stdout: e.argv[2] === 'iniciar' ? `${URL}\n` : 'ok\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill limpo na espera' })
    const ui = await $.ui.mount(PANE)

    const r = await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Resto', question: 'Algo mais?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    expect(r.context?.[0]).toContain(URL)
    // o usuario aperta o Limpar com a rodada na pagina, e a pagina volta ao CLI
    await ui.press({ key: 'painel:limpar' })
    volta = '{"tipo":"cli"}'
    await relogio.advance(segundos(1))
    expect(toasts.at(-1)).toBe('Grill de volta ao terminal: o usuário voltou ao terminal pela página')
    expect(prompts).toEqual([expect.stringMatching(/refaça a rodada 1 do grill pelo AskUserQuestion/)])
  })

  test('no canal tela, a rodada avisa a URL ao publicar; a pagina guardada que morreu e retomada ou refeita, e sem pagina a rodada volta ao terminal com o motivo', { options: { grill_canal: 'tela' } }, async ($, on) => {
    // o caso da sessao de 2026-10-09: a rodada publicada numa pagina que o usuario nunca viu, sem a URL no terminal
    const { marco, toasts, relogio, sessao } = mundo($, on)
    const URL = (n: number) => `http://127.0.0.1:400${n}/g/a/2026100${n}-000000?t=abc${n}`
    const vivas = new Set<string>()
    const subidas: Record<string, string[]> = { novo: [URL(1)], retomar: [] }
    const comandos: string[][] = []
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    on('http.fetch', ($, e) => {
      // a rodada aberta e respondida na primeira consulta do tique
      if (e.url.includes('/api/aguardar') && estado.fase === 'rodada') {
        const rodada = estado.rodada.rodada
        estado = { fase: 'aguarde', historico: [...estado.historico, { rodada: estado.rodada, respostas: [] }] }
        return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ tipo: 'rodada', rodada, respostas: [] }) } }
      }
      const viva = [...vivas].some(u => e.url === u.replace('?t=', '/api/estado?t='))
      return { value: viva ? { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } : { status: 502, ok: false, headers: {}, text: '' } }
    })
    on('process.run', ($, e) => {
      if (e.argv[0] === 'git') return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      const [, , sub, ...args] = e.argv
      comandos.push([sub, ...args])
      let stdout = ''
      let ok = true
      if (sub === 'iniciar') {
        const url = subidas[args.includes('--retomar') ? 'retomar' : 'novo'].shift()
        if (url) vivas.add(url)
        stdout = url ? `${url}\n` : ''
        ok = Boolean(url)
      }
      if (sub === 'rodada') {
        ok = vivas.has(args[0])
        if (ok) estado = { ...estado, fase: 'rodada', rodada: JSON.parse(e.init?.stdin ?? '') }
      }
      return { value: { exitCode: ok ? 0 : 1, stdout, stderr: ok ? '' : 'falhou', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const nativas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      nativas.push(...e.questions.map(q => q.question))
      return { result: { questions: e.questions, answers: { [e.questions[0].question]: 'Não' } } } as never
    })
    const perguntar = (question: string) =>
      $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Tema', question, multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill sem silencio' })

    // a primeira sobe a pagina, e o toast e a recusa que volta ao agente levam a URL
    const r1 = await perguntar('Primeira?')
    expect(toasts).toContain(`Grill na tela: ${URL(1)}`)
    expect(r1.context?.[0]).toContain(URL(1))
    await relogio.advance(segundos(1))

    // a pagina guardada morreu: o --retomar a traz de volta antes da rodada, que vai a URL nova
    vivas.clear()
    subidas.retomar.push(URL(2))
    comandos.length = 0
    const r2 = await perguntar('Segunda?')
    expect(comandos.map(c => c.slice(0, 4))).toEqual([['iniciar', '--projeto', 'a', '--retomar'], ['rodada', URL(2), '-']])
    expect(r2.context?.[0]).toContain(URL(2))
    expect(toasts).toContain(`Grill na tela: ${URL(2)}`)
    await relogio.advance(segundos(1))

    // sem retomada, uma pagina nova
    vivas.clear()
    subidas.novo.push(URL(3))
    comandos.length = 0
    await perguntar('Terceira?')
    await relogio.advance(segundos(1))
    expect(comandos.map(c => c.slice(0, 4))).toEqual([['iniciar', '--projeto', 'a', '--retomar'], ['iniciar', '--projeto', 'a', '--pedido'], ['rodada', URL(3), '-']])
    expect(nativas).toEqual([])

    // nenhuma sobe: nada e publicado, o dialogo pergunta e o toast e o contexto dizem por que
    vivas.clear()
    comandos.length = 0
    const r4 = await perguntar('Quarta?')
    expect(comandos.map(c => c[0])).toEqual(['iniciar', 'iniciar', 'registrar'])
    expect(nativas).toEqual(['Quarta?'])
    expect(toasts.at(-1)).toBe('Grill de volta ao terminal: a página da grill-tela não subiu')
    expect(r4.context?.join('\n')).toMatch(/A rodada não ficou na grill-tela \(a página da grill-tela não subiu\)/)
  })

  // o grill no canal painel: a sessao no herdr-app (noHerdr), a grill-tela pelos comandos dela e pela
  // API (o estado, o aguardar e o que a sessao posta), e o mod de la, que marca a vista com o anuncio
  // de que desenha o grill
  function grillNoPainel(on: On) {
    const URL = 'http://127.0.0.1:4321/g/a/20261202-101500?t=abc123'
    const comandos: string[][] = []
    const posts: { rota: string; corpo: any }[] = []
    const voltas: string[] = []
    const tela: { estado: Record<string, any>; recusa: string | null } = { estado: { fase: 'inicio', versao: 0, historico: [] }, recusa: null }
    const herdr = noHerdr(on, () => '', (args, stdin) => {
      comandos.push(args)
      if (args[0] === 'rodada') tela.estado = { ...tela.estado, fase: 'rodada', rodada: JSON.parse(stdin ?? ''), final: null, versao: tela.estado.versao + 1 }
      if (args[0] === 'final') tela.estado = { ...tela.estado, fase: 'final', final: JSON.parse(stdin ?? ''), rodada: null, versao: tela.estado.versao + 1 }
      return { stdout: ['iniciar', 'abrir'].includes(args[0]) ? `${URL}\n` : 'ok\n' }
    })
    on('http.fetch', ($, e) => {
      const rota = /\/api\/([a-z]+)\?/.exec(e.url)?.[1] ?? ''
      const responde = (obj: unknown, status = 200) => ({ value: { status, ok: status === 200, headers: {}, text: JSON.stringify(obj) } })
      if (rota === 'aguardar') {
        const msg = JSON.parse(voltas.shift() ?? '{"tipo":"pendente"}')
        if (msg.tipo === 'rodada' && tela.estado.fase === 'rodada') tela.estado = { ...tela.estado, fase: 'aguarde', rodada: null, historico: [...tela.estado.historico, { rodada: tela.estado.rodada, respostas: msg.respostas }] }
        if (msg.tipo === 'cli') tela.estado = { ...tela.estado, fase: 'cli' }
        return responde(msg)
      }
      if (e.init?.method !== 'POST') return responde(tela.estado)
      const corpo = JSON.parse(e.init.body ?? 'null')
      posts.push({ rota, corpo })
      if (tela.recusa) return responde({ erro: tela.recusa }, 400)
      // o que o servidor faz com o envio aceito: a fase anda na hora, e a escuta recebe a mensagem
      if (rota === 'cli') {
        tela.estado = { ...tela.estado, fase: 'cli' }
        voltas.push('{"tipo":"cli"}')
      }
      if (rota === 'respostas' && corpo.tipo === 'texto') voltas.push(JSON.stringify(corpo))
      if (rota === 'respostas' && ['sim', 'ajuste'].includes(corpo.tipo)) tela.estado = { ...tela.estado, fase: corpo.tipo === 'sim' ? 'concluido' : 'aguarde', versao: tela.estado.versao + 1 }
      if (rota === 'respostas' && corpo.tipo === 'rodada') {
        const rodada = tela.estado.rodada
        const respostas = corpo.respostas.map((r: any) => {
          const opcao = rodada.questoes.find((q: any) => q.id === r.id).opcoes[r.opcao]
          return { id: r.id, marca: r.marca ?? (opcao?.recomendada ? 'aceito' : 'outra'), escolha: r.marca ? null : (opcao?.rotulo ?? r.propria), comentario: r.comentario || null }
        })
        tela.estado = { ...tela.estado, fase: 'aguarde', rodada: null, historico: [...tela.estado.historico, { rodada, respostas }] }
        voltas.push(JSON.stringify({ tipo: 'rodada', rodada: corpo.rodada, respostas }))
      }
      return responde({ ok: true })
    })
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    const vista = (relogio: ReturnType<typeof mock.clock>, anuncio: Record<string, unknown> = { grill: 1 }) => {
      herdr.arquivos[`${herdr.dir}/vista.json`] = JSON.stringify({ em: relogio.now(), colunas: 46, linhas: 40, ...anuncio })
    }
    const perguntar = ($: Engine, ...perguntas: string[]) =>
      $.tool.call({ tool: 'AskUserQuestion', questions: perguntas.map(question => ({ header: 'Tema', question, multiSelect: false, options: [{ label: 'Sim (Recommended)', description: 'segue' }, { label: 'Não', description: 'para' }] })) } as never)
    // a resposta que a grill-tela entrega a escuta, de qualquer face dela
    const responder = (rodada: number) => voltas.push(JSON.stringify({ tipo: 'rodada', rodada, respostas: [{ id: 'Q1', marca: 'aceito', escolha: 'Sim', comentario: null }] }))
    return { URL, herdr, comandos, posts, voltas, tela, prompts, vista, perguntar, responder }
  }
  const ABRIR_O_PAINEL = ['layout.select {"stack":"panel-body","child":"painel-macrex"}', 'layout.show {"id":"panel"}']

  test('no canal painel, a rodada vai a grill-tela sem navegador, o painel Faz abre na aba Grill a cada rodada e o agente e mandado encerrar o turno', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    const nativas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => { nativas.push(e.questions[0].question); return { result: { questions: e.questions, answers: {} } } as never })
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    g.vista(relogio)
    const r1 = await g.perguntar($, 'Primeira?')
    expect(nativas).toEqual([])
    expect(g.comandos).toEqual([['iniciar', '--projeto', 'a', '--pedido', 'grill no painel', '--sem-navegador'], ['rodada', g.URL, '-']])
    expect(g.herdr.pedidos).toEqual(ABRIR_O_PAINEL)
    expect(r1.deny).toBeUndefined()
    expect(r1.context?.[0]).toMatch(/no painel Faz do herdr-app, na aba Grill/)
    expect(r1.context?.[0]).toMatch(/encerre o turno/)
    expect(r1.context?.[0]).toContain(g.URL)
    expect(toasts.filter(t => /Grill na tela|indisponível/.test(t))).toEqual([])
    // a aba Grill a vista no painel de la
    g.vista(relogio)
    await relogio.advance(segundos(1))
    expect(JSON.parse(g.herdr.arquivos[`${g.herdr.dir}/dados.json`]).aba).toBe('grill')
    // a resposta dada na sessao chega ao agente num prompt, como no canal tela
    g.responder(1)
    await relogio.advance(segundos(1))
    expect(g.prompts[0]).toContain('- Primeira? Resposta: Sim')
    // a rodada seguinte abre o painel de novo: o usuario pode te-lo fechado ou ido a outra aba
    g.herdr.pedidos.length = 0
    g.comandos.length = 0
    g.vista(relogio)
    await g.perguntar($, 'Segunda?')
    expect(g.comandos.map(c => c[0])).toEqual(['rodada'])
    expect(g.herdr.pedidos).toEqual(ABRIR_O_PAINEL)
  })

  test('no canal painel, sem o painel a rodada cai na pagina, aberta uma vez, com o motivo no toast: o mod sem o anuncio, o painel que nao respondeu e o layout sem o bloco Faz', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    const quedas = () => toasts.filter(t => t.startsWith('Grill no painel indisponível'))
    // o mod antigo marca a vista sem o anuncio: a conferencia desiste na hora, e a pagina abre
    g.vista(relogio, {})
    const r1 = await g.perguntar($, 'Primeira?')
    expect(g.comandos.map(c => c[0])).toEqual(['iniciar', 'rodada', 'abrir'])
    expect(g.comandos[2]).toEqual(['abrir', g.URL])
    expect(quedas()).toEqual([`Grill no painel indisponível (o mod do painel Faz instalado não desenha o grill): o grill segue na página, em ${g.URL}`])
    // o agente recebe o que o canal tela diz
    expect(r1.context?.[0]).toMatch(/publicada na grill-tela, em /)
    expect(r1.context?.[0]).toMatch(/encerre o turno/)
    g.responder(1)
    await relogio.advance(segundos(1))
    expect(g.prompts).toHaveLength(1)

    // sem vista nenhuma, a conferencia espera por ela 2,5 s; a pagina ja aberta nao abre de novo
    delete g.herdr.arquivos[`${g.herdr.dir}/vista.json`]
    g.comandos.length = 0
    let voltou = false
    const r2 = Promise.resolve(g.perguntar($, 'Segunda?')).then(r => { voltou = true; return r })
    await relogio.advance(2000)
    expect(voltou).toBe(false)
    await relogio.advance(600)
    expect((await r2).context?.[0]).toMatch(/publicada na grill-tela, em /)
    expect(g.comandos.map(c => c[0])).toEqual(['rodada'])
    expect(quedas().at(-1)).toMatch(/\(o painel Faz não respondeu\)/)
    g.responder(2)
    await relogio.advance(segundos(1))

    // o layout sem o bloco Faz recusa o select: nem espera a vista
    g.herdr.semBloco()
    await g.perguntar($, 'Terceira?')
    expect(quedas().at(-1)).toMatch(/\(o layout do herdr-app não tem o bloco Faz\)/)
    expect(quedas()).toHaveLength(3)
  })

  test('no canal painel, fora do herdr-app a rodada cai na pagina', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, toasts, sessao } = mundo($, on)
    const g = grillNoPainel(on)
    delete g.herdr.env.HC_TERMINAL_ID
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    const r = await g.perguntar($, 'Primeira?')
    expect(g.comandos.map(c => c[0])).toEqual(['iniciar', 'rodada', 'abrir'])
    expect(g.herdr.pedidos).toEqual([])
    expect(toasts.at(-1)).toBe(`Grill no painel indisponível (a sessão não está num terminal do herdr-app): o grill segue na página, em ${g.URL}`)
    expect(r.context?.[0]).toMatch(/publicada na grill-tela, em /)
  })

  test('o marco grill com canal painel leva so este grill ao painel, com a opcao em cli; o grill seguinte volta ao terminal', async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    const nativas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => { nativas.push(e.questions[0].question); return { result: { questions: e.questions, answers: { [e.questions[0].question]: 'Sim' } } } as never })
    await sessao()
    const soEste = await marco({ marco: 'grill', pedido: 'so este no painel', canal: 'painel' })
    expect(soEste.deny).toBeUndefined()
    // o mod vai levar as rodadas deste grill ao painel: o marco o promove
    expect(soEste.result).toMatch(/O plugin publica as rodadas deste grill: faca cada uma pelo AskUserQuestion/)
    g.vista(relogio)
    const r = await g.perguntar($, 'Primeira?')
    expect(g.comandos).toEqual([['iniciar', '--projeto', 'a', '--pedido', 'so este no painel', '--sem-navegador'], ['rodada', g.URL, '-']])
    expect(g.herdr.pedidos).toEqual(ABRIR_O_PAINEL)
    expect(r.context?.[0]).toMatch(/no painel Faz do herdr-app, na aba Grill/)
    expect(nativas).toEqual([])
    // outro grill, sem o canal no marco: o configurado (cli) vale, sem promocao, e a rodada pergunta no dialogo
    expect((await marco({ marco: 'grill', pedido: 'o de sempre' })).result).toBe('marco registrado; grill')
    await g.perguntar($, 'Outra?')
    expect(nativas).toEqual(['Outra?'])
  })

  test('no canal painel, o grilling da /faz sem pedido nao promove o grill, que ainda nao existe; o marco grill que o cria o promove, e o mod cumpre: a rodada vai ao painel', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    const nativas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => { nativas.push(e.questions[0].question); return { result: { questions: e.questions, answers: {} } } as never })
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('skill.prompt', ($, e) => ({ text: e.text }))
    await sessao()
    g.vista(relogio)
    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    expect((await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: '' } as never)).context).toBeUndefined()
    expect((await marco({ marco: 'grill', pedido: 'o grill da faz' })).result).toMatch(/O plugin publica as rodadas deste grill: faca cada uma pelo AskUserQuestion/)
    const r = await g.perguntar($, 'Primeira?')
    expect(g.comandos).toEqual([['iniciar', '--projeto', 'a', '--pedido', 'o grill da faz', '--sem-navegador'], ['rodada', g.URL, '-']])
    expect(r.context?.[0]).toMatch(/no painel Faz do herdr-app, na aba Grill/)
    expect(nativas).toEqual([])
  })

  test('no canal painel, o grilling da /faz cria o grill na grill-tela sem navegador, abre o painel Faz e diz ao agente onde o grill esta', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('skill.prompt', ($, e) => ({ text: e.text }))
    await sessao()
    g.vista(relogio)
    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    const r = await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: 'grill no painel do herdr' } as never)
    expect(g.comandos).toEqual([['iniciar', '--projeto', 'a', '--pedido', 'grill no painel do herdr', '--sem-navegador']])
    expect(g.herdr.pedidos).toEqual(ABRIR_O_PAINEL)
    expect(r.context?.join('\n')).toMatch(/painel Faz do herdr-app, na aba Grill/)
    expect(r.context?.join('\n')).toMatch(/O plugin publica as rodadas deste grill no painel: faca cada uma pelo AskUserQuestion/)
    expect(r.context?.join('\n')).toContain(g.URL)
    // o marco grill da mesma leva de chamadas acha o grill ja promovido, com a pagina: nao repete
    expect((await marco({ marco: 'grill', pedido: 'o resumo' })).result).toBe('marco registrado; grill')
  })

  test('no canal painel, a aba Grill mostra a rodada uma questao por vez, com as marcas da pagina, e o Enviar manda as respostas a grill-tela', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    g.vista(relogio)
    await $.tool.call({ tool: 'AskUserQuestion', questions: [
      { header: 'Transporte', question: 'Como o agente e a tela conversam?', multiSelect: false,
        options: [{ label: 'Servidor local', description: 'Node, só stdlib' }, { label: 'Artifact (Recommended)', description: 'Página no claude.ai', preview: '+---+\n| A |\n+---+' }] },
      { header: 'Momento', question: 'Quando a tela abre?', multiSelect: false, options: [{ label: 'No início', description: 'logo' }, { label: 'No fim', description: 'depois' }] },
    ] } as never)
    // o painel ja esta na aba Grill: a primeira questao, com a recomendada marcada e a estrela, a
    // descricao e a previa, e na barra de acao o Seguir no terminal e o Proxima
    const ui = await $.ui.mount(PANE)
    const tela = async () => { await ui.redraw(); return quadro(ui) }
    let q = await tela()
    expect(q).toContain('rodada 1 · questão 1 de 2')
    expect(q).toMatch(/Transporte  questão 1 de 2\nComo o agente e a tela conversam\?\n\[ ○ Servidor local \]\nNode, só stdlib\n\[ ◉ Artifact ★ \]\nPágina no claude\.ai\n\+---\+\n\| A \|\n\+---\+/)
    expect(q).toContain('[ Seguir no terminal ]')
    expect(q).toContain('[ Próxima ]')
    expect(q).not.toContain('[ Anterior ]')
    expect(q).not.toContain('[ Enviar rodada 1 ]')
    // o clique na opcao so marca: a questao segue a vista
    await ui.press({ key: 'rodada:opcao:0' })
    q = await tela()
    expect(q).toContain('[ ◉ Servidor local ]')
    expect(q).toContain('questão 1 de 2')
    // a nota e independente; a resposta propria com texto desmarca a opcao, e vazia devolve a recomendada
    // os campos vem recolhidos: o botao abre, e o com texto fica aberto
    expect(await ui.find({ type: 'Input', key: 'rodada:nota' })).toBeUndefined()
    await ui.press({ key: 'rodada:abrir:nota' })
    await ui.input({ key: 'rodada:nota', text: 'só no fim', kind: 'change' })
    await ui.press({ key: 'rodada:abrir:propria' })
    await ui.input({ key: 'rodada:propria', text: 'Os dois', kind: 'change' })
    q = await tela()
    expect(q).toContain('[ ○ Servidor local ]')
    expect(q).toContain('[ ○ Artifact ★ ]')
    await ui.input({ key: 'rodada:propria', text: '', kind: 'change' })
    expect(await tela()).toContain('[ ◉ Artifact ★ ]')
    await ui.input({ key: 'rodada:propria', text: 'Os dois', kind: 'change' })

    // a ultima questao: o Anterior e, no lugar do Proxima, o Enviar; sem (Recommended), a primeira opcao e a recomendada
    await ui.press({ key: 'rodada:proxima' })
    q = await tela()
    expect(q).toContain('rodada 1 · questão 2 de 2')
    expect(q).toContain('[ Anterior ]')
    expect(q).toContain('[ Revisar antes de enviar ]')
    expect(q).not.toContain('[ Próxima ]')
    expect(q).not.toContain('[ Enviar tudo ao agente ]')
    expect(q).toContain('[ ◉ No início ★ ]')
    // a nao-resposta desmarca a opcao, e o segundo clique nela volta a recomendada
    await ui.press({ key: 'rodada:nao:adiado' })
    q = await tela()
    expect(q).toContain('[ ✓ Adiar ]')
    expect(q).toContain('[ ○ No início ★ ]')
    await ui.press({ key: 'rodada:nao:adiado' })
    expect(await tela()).toContain('[ ◉ No início ★ ]')
    await ui.press({ key: 'rodada:nao:delegado' })
    // ir e voltar nao perde as marcas
    await ui.press({ key: 'rodada:anterior' })
    expect(await tela()).toContain('questão 1 de 2')
    await ui.press({ key: 'rodada:proxima' })
    expect(await tela()).toContain('[ ✓ Decida você ]')

    // a mensagem a parte vai ao agente e a rodada segue aberta
    expect(await tela()).not.toContain('[ Enviar mensagem ]')
    await ui.press({ key: 'rodada:abrir:texto' })
    await ui.input({ key: 'rodada:texto', text: 'e o prazo?', kind: 'change' })
    await ui.press({ key: 'rodada:enviar-texto' })
    expect(g.posts).toEqual([{ rota: 'respostas', corpo: { tipo: 'texto', texto: 'e o prazo?' } }])
    q = await tela()
    expect(q).toContain('mensagem guardada: vai ao agente com as respostas desta rodada')
    expect(q).toContain('questão 2 de 2')

    // a revisao: cada questao com a resposta e o estado, e o Voltar e o Enviar na barra; o clique numa volta a ela
    await ui.press({ key: 'rodada:revisar' })
    q = await tela()
    expect(q).toContain('rodada 1 · revisão · 1 alterada por você')
    expect(q).toMatch(/\[ Voltar às perguntas \] {2}\[ Enviar tudo ao agente \]/)
    expect(q).toMatch(/Revise antes de enviar\n2 respostas, 1 alterada por você\. Clique numa para mudar: nada vai ao agente antes do Enviar\.\n\[ 1 Transporte \] {2}✎ alterada\nComo o agente e a tela conversam\?\nOs dois\n\[ 2 Momento \] {2}· Decida você\nQuando a tela abre\?\nDecida você/)
    await ui.press({ key: 'rodada:editar:0' })
    expect(await tela()).toContain('questão 1 de 2')
    await ui.press({ key: 'rodada:ir:1' })
    await ui.press({ key: 'rodada:revisar' })
    // a recusa do servidor aparece na aba, e a rodada segue aberta
    g.tela.recusa = 'Q2 sem marca: escolha uma opção ou escreva a sua resposta'
    await ui.press({ key: 'rodada:enviar' })
    expect(await tela()).toContain('Q2 sem marca: escolha uma opção ou escreva a sua resposta')
    g.tela.recusa = null
    g.posts.length = 0
    await ui.press({ key: 'rodada:enviar' })
    expect(g.posts).toEqual([{ rota: 'respostas', corpo: { tipo: 'rodada', rodada: 1, respostas: [
      { id: 'Q1', opcao: null, propria: 'Os dois', marca: null, comentario: 'só no fim' },
      { id: 'Q2', opcao: null, propria: '', marca: 'delegado', comentario: '' },
    ] } }])
    // enviada, a rodada sai da aba e a barra dela some; a resposta chega ao agente pela escuta, que
    // leva uma mensagem por volta: a mensagem a parte e depois as respostas
    q = await tela()
    expect(q).not.toContain('questão 2 de 2')
    expect(q).not.toContain('[ Seguir no terminal ]')
    await relogio.advance(segundos(2))
    expect(g.prompts[0]).toMatch(/^Rodada 1 do grill respondida no painel Faz do herdr-app, na aba Grill \(o endereco do grill e http/)
    expect(g.prompts[0]).toContain('O usuário escreveu à parte no painel Faz, antes de responder: e o prazo?')
    expect(g.prompts[0]).toMatch(/a tela final, pela skill grill-tela, a esta URL, que o plugin tambem leva ao painel\.$/)
    expect(g.prompts[0]).not.toContain('na grill-tela')
    expect(g.prompts[0]).toContain('- Como o agente e a tela conversam? Resposta: Os dois (só no fim)')
    expect(g.prompts[0]).toContain('- Quando a tela abre? Resposta: Decida você')
    // as perguntas respondidas seguem listadas
    expect(await tela()).toMatch(/Transporte\nComo o agente e a tela conversam\?\n✓ Os dois \(só no fim\)/)
  })

  test('no canal painel, a visao leva a rodada ao painel do herdr-app, o pedido que vem de la pela key roda o mesmo efeito, e o Seguir no terminal, confirmado, devolve a rodada ao dialogo', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    // o dialogo de confirmacao do Seguir no terminal ($.ui.ask): as rodadas do grill nunca chegam aqui, vao a grill-tela
    let escolha = 'Ficar no painel'
    const confirmacoes: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      confirmacoes.push(e.questions[0].question)
      return { result: { questions: e.questions, answers: { [e.questions[0].question]: escolha } } } as never
    })
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    g.vista(relogio)
    await g.perguntar($, 'Primeira?', 'Segunda?')
    const visao = async () => {
      g.vista(relogio)
      await relogio.advance(segundos(1))
      return JSON.parse(g.herdr.arquivos[`${g.herdr.dir}/dados.json`])
    }
    let v = await visao()
    expect(v.barra).toMatchObject({ tipo: 'rodada', texto: 'rodada 1 · questão 1 de 2', terminal: { key: 'rodada:terminal' }, proxima: { key: 'rodada:proxima', rotulo: 'Próxima' } })
    expect(v.corpo.grill.rodada).toMatchObject({
      n: 1, progresso: 'questão 1 de 2', tema: 'Tema', pergunta: 'Primeira?',
      opcoes: [{ key: 'rodada:opcao:0', rotulo: 'Sim', descricao: 'segue', recomendada: true, marcada: true }, { key: 'rodada:opcao:1', rotulo: 'Não', descricao: 'para', recomendada: false, marcada: false }],
      propria: { key: 'rodada:propria', valor: '', dono: '1:Q1:0' },
      nota: { key: 'rodada:nota', valor: '', dono: '1:Q1' },
      nao: [{ key: 'rodada:nao:delegado', rotulo: 'Decida você', ligada: false }, { key: 'rodada:nao:esclarecer', rotulo: 'Não entendi', ligada: false }, { key: 'rodada:nao:adiado', rotulo: 'Adiar', ligada: false }],
      aParte: { campo: { key: 'rodada:texto', valor: '', dono: '0' } },
    })
    // a digitacao e o clique do mod chegam pela pedidos.json, na ordem
    const pedir = (...fila: Record<string, unknown>[]) => { g.herdr.arquivos[`${g.herdr.dir}/pedidos.json`] = JSON.stringify({ fila }) }
    // o campo recolhido: o mod o abre, e a digitacao vem depois de ele aparecer
    pedir({ id: 4, key: 'rodada:abrir:nota', tipo: 'press' })
    await visao()
    pedir({ id: 5, key: 'rodada:nota', tipo: 'input', texto: 'nota do mod' }, { id: 6, key: 'rodada:opcao:1', tipo: 'press' }, { id: 7, key: 'rodada:proxima', tipo: 'press' })
    v = await visao()
    // o campo da nota passa a ser de outra questao: o dono muda, e o mod troca o texto dele na hora
    expect(v.corpo.grill.rodada).toMatchObject({ progresso: 'questão 2 de 2', pergunta: 'Segunda?', nota: { valor: '', dono: '1:Q2' } })
    expect(v.barra).toMatchObject({ tipo: 'rodada', anterior: { key: 'rodada:anterior' }, revisar: { key: 'rodada:revisar', rotulo: 'Revisar antes de enviar' } })
    expect(v.barra.proxima).toBeUndefined()
    pedir({ id: 8, key: 'rodada:anterior', tipo: 'press' })
    v = await visao()
    expect(v.corpo.grill.rodada).toMatchObject({ pergunta: 'Primeira?', nota: { valor: 'nota do mod' }, opcoes: [{ marcada: false }, { marcada: true }] })
    // a opcao clicada limpa a resposta propria que o usuario acabou de digitar: o dono desse campo muda,
    // e o mod troca o texto dele sem esperar o prazo da digitacao; o da nota, que a regra nao toca, fica
    pedir({ id: 9, key: 'rodada:abrir:propria', tipo: 'press' })
    await visao()
    pedir({ id: 10, key: 'rodada:propria', tipo: 'input', texto: 'outra coisa' })
    expect((await visao()).corpo.grill.rodada).toMatchObject({ propria: { valor: 'outra coisa', dono: '1:Q1:0' }, nota: { dono: '1:Q1' } })
    pedir({ id: 11, key: 'rodada:opcao:0', tipo: 'press' })
    expect((await visao()).corpo.grill.rodada).toMatchObject({ propria: { valor: '', dono: '1:Q1:1' }, nota: { valor: 'nota do mod', dono: '1:Q1' } })
    // a nao-resposta tambem; a que nao acha texto para limpar nao mexe no dono
    pedir({ id: 12, key: 'rodada:nao:adiado', tipo: 'press' })
    expect((await visao()).corpo.grill.rodada.propria.dono).toBe('1:Q1:1')
    // fora da aba Grill, a barra avisa do grill aguardando
    pedir({ id: 13, key: 'aba:resumo', tipo: 'press' })
    expect((await visao()).barra).toMatchObject({ tipo: 'grill' })
    pedir({ id: 14, key: 'aba:grill', tipo: 'press' })
    await visao()

    // o Seguir no terminal pede confirmacao, como a pagina: sem ela, nada vai a grill-tela e a rodada fica
    pedir({ id: 15, key: 'rodada:terminal', tipo: 'press' })
    v = await visao()
    expect(confirmacoes).toEqual(['Seguir no terminal? A próxima rodada vai ao terminal, e o painel para de receber perguntas.'])
    expect(g.posts).toEqual([])
    expect(v.barra).toMatchObject({ tipo: 'rodada' })
    // confirmado, ele avisa a grill-tela, e a escuta devolve a rodada ao dialogo
    escolha = 'Seguir no terminal'
    pedir({ id: 16, key: 'rodada:terminal', tipo: 'press' })
    await visao()
    v = await visao()
    expect(g.posts.at(-1)).toEqual({ rota: 'cli', corpo: {} })
    expect(toasts).toContain('Grill de volta ao terminal: o usuário voltou ao terminal pelo painel')
    expect(g.prompts.at(-1)).toMatch(/^O usuário deixou o painel Faz e voltou ao terminal: refaça a rodada 1 do grill pelo AskUserQuestion/)
    expect(v.corpo.grill.rodada).toBeUndefined()
    expect(v.barra?.tipo).not.toBe('rodada')
  })

  test('no canal painel, a tela final que o agente publica vai a aba Grill do painel: as ADRs duraveis ja marcadas, o ajuste pelo campo e o sim com os indices marcados', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    const FINAL = { tabela: [
      { decisao: 'Transporte', escolha: 'Servidor local', motivo: 'Só a stdlib do Node.', alternativas: ['Artifact', 'Extensão'], origem: 'aceitou', duravel: true },
      { decisao: 'Momento', escolha: 'No fim', origem: 'ditou' },
      { decisao: 'Modo', escolha: 'Inline', origem: 'agente', duravel: true },
    ] }
    // o agente publica a final pela skill grill-tela: o comando do shell e a sessao que passa a traze-la
    on('tool.call', { tool: 'Bash' }, () => {
      g.tela.estado = { ...g.tela.estado, fase: 'final', final: FINAL, rodada: null, versao: g.tela.estado.versao + 1 }
      return { result: { stdout: 'Tela final na tela, 3 decisões.\n', stderr: '' } } as never
    })
    const publicar = () => $.tool.call({ tool: 'Bash', command: `node "C:/s/grill-tela/scripts/grill-tela.js" final ${g.URL} final.json` } as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    g.vista(relogio)
    await g.perguntar($, 'Primeira?')
    g.responder(1)
    await relogio.advance(segundos(1))
    // o usuario foi a outra aba e fechou o painel: a final o abre de novo, na aba Grill
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:uso' })
    g.herdr.pedidos.length = 0
    g.vista(relogio)
    await publicar()
    expect(g.herdr.pedidos).toEqual(ABRIR_O_PAINEL)
    const tela = async () => { await ui.redraw(); return quadro(ui) }
    let q = await tela()
    expect(q).toContain('tela final · 3 decisões · 2 como ADR')
    expect(q).toContain('[ Confirmo o entendimento ]')
    expect(q).toContain('[ Ajustar ]')
    expect(q).toMatch(/O entendimento, fechado\n3 decisões\. Confirme o entendimento, ou diga o que mudar: o agente reabre uma rodada só com isso\.\n1\. Transporte\nServidor local\nrecomendada aceita\nMotivo: Só a stdlib do Node\.\nAlternativas: Artifact · Extensão\n\[ ☑ Registrar como ADR \]\n2\. Momento\nNo fim\nditada por você\n\[ ☐ Registrar como ADR \]\n3\. Modo\nInline\ndelegada ao agente\n\[ ☑ Registrar como ADR \]/)

    // o Ajustar abre o campo e troca a barra; o Cancelar fecha; o ajuste vazio o servidor recusa, e a recusa aparece
    await ui.press({ key: 'final:ajustar' })
    q = await tela()
    expect(q).toContain('O que precisa mudar?')
    expect(q).toContain('[ Enviar ajuste ]')
    expect(q).toContain('[ Cancelar ]')
    expect(q).not.toContain('[ Confirmo o entendimento ]')
    await ui.press({ key: 'final:cancelar' })
    expect(await tela()).toContain('[ Confirmo o entendimento ]')
    // o campo do ajuste e a recusa vao na barra de acao da visao, nao no corpo que rola; o Cancelar
    // limpou o texto sem digitacao, e o dono do campo mudou: o mod troca o texto dele na hora
    const naBarra = async () => {
      g.vista(relogio)
      await relogio.advance(segundos(1))
      const { barra, corpo } = JSON.parse(g.herdr.arquivos[`${g.herdr.dir}/dados.json`])
      return { barra, final: corpo.grill.final }
    }
    await ui.press({ key: 'final:ajustar' })
    await ui.input({ key: 'final:ajuste', text: 'rascunho que o Cancelar joga fora', kind: 'change' })
    const antes = (await naBarra()).barra.ajuste
    expect(antes).toMatchObject({ key: 'final:ajuste', valor: 'rascunho que o Cancelar joga fora' })
    await ui.press({ key: 'final:cancelar' })
    await ui.press({ key: 'final:ajustar' })
    const depois = await naBarra()
    expect(depois.barra.ajuste.valor).toBe('')
    expect(depois.barra.ajuste.dono).not.toBe(antes.dono)
    expect(Object.keys(depois.final)).toEqual(['texto', 'linhas'])
    g.tela.recusa = 'diga o que ajustar'
    await ui.press({ key: 'final:enviar-ajuste' })
    expect(g.posts.at(-1)).toEqual({ rota: 'respostas', corpo: { tipo: 'ajuste', texto: '' } })
    expect(await tela()).toContain('diga o que ajustar')
    expect((await naBarra()).barra.erro).toBe('diga o que ajustar')
    g.tela.recusa = null
    await ui.input({ key: 'final:ajuste', text: 'O modo é sub-agents', kind: 'change' })
    await ui.press({ key: 'final:enviar-ajuste' })
    expect(g.posts.at(-1)).toEqual({ rota: 'respostas', corpo: { tipo: 'ajuste', texto: 'O modo é sub-agents' } })
    // enviado o ajuste, a final sai da aba: o agente reabre uma rodada so com ele
    q = await tela()
    expect(q).not.toContain('O entendimento, fechado')
    expect(q).not.toContain('[ Enviar ajuste ]')

    // a final republicada recomeca as marcas e o campo do ajuste; a caixa alterna no clique, e o sim leva os indices marcados
    g.vista(relogio)
    await publicar()
    q = await tela()
    expect(q).toContain('tela final · 3 decisões · 2 como ADR')
    expect(q).not.toContain('O que precisa mudar?')
    await ui.press({ key: 'final:adr:0' })
    await ui.press({ key: 'final:adr:1' })
    q = await tela()
    expect(q).toMatch(/1\. Transporte[\s\S]*\[ ☐ Registrar como ADR \]\n2\. Momento[\s\S]*\[ ☑ Registrar como ADR \]\n3\. Modo[\s\S]*\[ ☑ Registrar como ADR \]/)
    await ui.press({ key: 'final:confirmar' })
    expect(g.posts.at(-1)).toEqual({ rota: 'respostas', corpo: { tipo: 'sim', adrs: [1, 2] } })
    // com o sim, o grill da sessao termina e a aba Grill volta a leitura
    q = await tela()
    expect(q).not.toContain('O entendimento, fechado')
    expect(q).not.toContain('[ Confirmo o entendimento ]')
    expect(toasts.filter(t => t.startsWith('Grill no painel indisponível'))).toEqual([])
  })

  test('no canal painel, sem o painel a tela final cai na pagina; o grill que o marco deixou no terminal nao leva a final ao painel', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    on('tool.call', { tool: 'Bash' }, () => {
      g.tela.estado = { ...g.tela.estado, fase: 'final', final: { tabela: [{ decisao: 'Modo', escolha: 'Inline' }] }, rodada: null, versao: g.tela.estado.versao + 1 }
      return { result: { stdout: 'Tela final na tela, 1 decisão.\n', stderr: '' } } as never
    })
    const publicar = () => $.tool.call({ tool: 'Bash', command: `node "C:/s/grill-tela/scripts/grill-tela.js" final ${g.URL} final.json` } as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    g.vista(relogio)
    await g.perguntar($, 'Primeira?')
    g.responder(1)
    await relogio.advance(segundos(1))
    // o mod antigo marca a vista sem o anuncio: a final abre na pagina, e a aba Grill fica de leitura
    g.comandos.length = 0
    g.vista(relogio, {})
    await publicar()
    expect(g.comandos).toEqual([['abrir', g.URL]])
    expect(toasts.at(-1)).toBe(`Grill no painel indisponível (o mod do painel Faz instalado não desenha o grill): o grill segue na página, em ${g.URL}`)
    const ui = await $.ui.mount(PANE)
    await ui.redraw()
    expect(await quadro(ui)).not.toContain('O entendimento, fechado')
    // este grill no terminal (o marco com canal cli): o final nao leva nada ao painel
    await marco({ marco: 'grill', pedido: 'outro, no terminal', canal: 'cli' })
    g.herdr.pedidos.length = 0
    g.comandos.length = 0
    await publicar()
    expect(g.herdr.pedidos).toEqual([])
    expect(g.comandos).toEqual([])
  })

  test('com a opcao em tela, o marco grill com canal painel leva so este grill ao painel; o grill seguinte volta a pagina', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco, toasts, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    await sessao()
    await marco({ marco: 'grill', pedido: 'so este no painel', canal: 'painel' })
    g.vista(relogio)
    const r = await g.perguntar($, 'Primeira?')
    expect(g.comandos).toEqual([['iniciar', '--projeto', 'a', '--pedido', 'so este no painel', '--sem-navegador'], ['rodada', g.URL, '-']])
    expect(g.herdr.pedidos).toEqual(ABRIR_O_PAINEL)
    expect(r.context?.[0]).toMatch(/no painel Faz do herdr-app, na aba Grill/)
    expect(toasts.filter(t => t.startsWith('Grill na tela'))).toEqual([])
    // outro grill, sem o canal no marco: o configurado (tela) vale, com o navegador e sem o painel
    await marco({ marco: 'grill', pedido: 'o de sempre' })
    g.herdr.pedidos.length = 0
    g.comandos.length = 0
    const r2 = await g.perguntar($, 'Outra?')
    expect(g.comandos[0]).toEqual(['iniciar', '--projeto', 'a', '--pedido', 'o de sempre'])
    expect(g.herdr.pedidos).toEqual([])
    expect(r2.context?.[0]).toMatch(/publicada na grill-tela, em /)
    expect(toasts.at(-1)).toBe(`Grill na tela: ${g.URL}`)
  })

  test('o grill no painel some da aba Grill com o entendimento registrado pelo terminal, que traz o Prompt a barra, e com o Limpar', { options: { grill_canal: 'painel' } }, async ($, on) => {
    const { marco, sessao, relogio } = mundo($, on)
    const g = grillNoPainel(on)
    on('tool.call', { tool: 'Bash' }, () => {
      g.tela.estado = { ...g.tela.estado, fase: 'final', final: { tabela: [{ decisao: 'Modo', escolha: 'Inline' }] }, rodada: null, versao: g.tela.estado.versao + 1 }
      return { result: { stdout: 'Tela final na tela, 1 decisão.\n', stderr: '' } } as never
    })
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill no painel' })
    g.vista(relogio)
    await g.perguntar($, 'Primeira?')
    const ui = await $.ui.mount(PANE)
    const tela = async () => { await ui.redraw(); return quadro(ui) }
    expect(await tela()).toContain('[ Seguir no terminal ]')
    g.responder(1)
    await relogio.advance(segundos(1))
    g.vista(relogio)
    await $.tool.call({ tool: 'Bash', command: `node "C:/s/grill-tela/scripts/grill-tela.js" final ${g.URL} final.json` } as never)
    expect(await tela()).toContain('[ Confirmo o entendimento ]')
    // o sim dado no terminal: o agente registra o entendimento sem passar pelo painel, e a tela final
    // sai da aba, que volta a leitura; a linha da leva traz o Prompt a barra, no lugar da barra da final
    await marco({ marco: 'entendimento', documento: 'doc do grill' })
    let q = await tela()
    expect(q).not.toContain('O entendimento, fechado')
    expect(q).not.toContain('[ Confirmo o entendimento ]')
    expect(q).toContain('doc do grill')
    await marco({ marco: 'linha', linha: '/faz leva doc do grill' })
    q = await tela()
    expect(q).toContain('[ Executar ]')
    expect(q).not.toContain('tela final ·')

    // outro grill, com a rodada aberta no painel: o Limpar a tira com o grill
    await marco({ marco: 'grill', pedido: 'outro grill' })
    g.vista(relogio)
    await g.perguntar($, 'Segunda?')
    expect(await tela()).toContain('[ Seguir no terminal ]')
    await ui.press({ key: 'aba:resumo' })
    await ui.press({ key: 'painel:limpar' })
    await ui.press({ key: 'aba:grill' })
    q = await tela()
    expect(q).toContain('nenhum grill neste workspace')
    expect(q).not.toContain('[ Seguir no terminal ]')
    expect(q).not.toContain('Segunda?')
  })

  test('no canal tela, o grilling da /faz cria o grill na grill-tela e entrega a URL ao agente antes da primeira pergunta', { options: { grill_canal: 'tela' } }, async ($, on) => {
    // o caso da sessao de 2026-10-09: o grill chegou a primeira espera sem a URL em lugar nenhum a vista
    const { marco } = mundo($, on)
    const URL = 'http://127.0.0.1:47110/g/a/20261009-142524?t=abc123'
    const comandos: string[][] = []
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }))
    on('process.run', ($, e) => {
      const [, , sub, ...args] = e.argv
      comandos.push([sub, ...args])
      let stdout = 'ok\n'
      if (sub === 'iniciar') stdout = `${URL}\n`
      if (sub === 'rodada') estado = { fase: 'rodada', rodada: JSON.parse(e.init?.stdin ?? ''), historico: [] }
      if (sub === 'aguardar') {
        const respostas = [{ id: 'Q1', marca: 'aceito', escolha: 'Sim', comentario: null }]
        estado = { fase: 'aguarde', historico: [{ rodada: estado.rodada, respostas }] }
        stdout = `${JSON.stringify({ tipo: 'rodada', rodada: 1, respostas })}\n`
      }
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('skill.prompt', ($, e) => ({ text: e.text }))

    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    const r = await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: 'historico de grills na tela' } as never)
    // a URL chega ao agente no resultado da skill, com a instrucao de escreve-la antes da primeira pergunta
    expect(r.context?.join('\n')).toContain(URL)
    expect(r.context?.join('\n')).toMatch(/antes da primeira pergunta/)
    expect(comandos).toEqual([['iniciar', '--projeto', 'a', '--pedido', 'historico de grills na tela']])

    // o marco grill da mesma leva de chamadas so troca o pedido: a URL fica
    await marco({ marco: 'grill', pedido: 'historico na tela' })
    comandos.length = 0
    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Tema', question: 'Primeira?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    // a primeira rodada vai a pagina que ja estava a vista, sem subir outra
    expect(comandos.map(c => c.slice(0, 2))).toEqual([['rodada', URL]])
  })

  test('no canal tela, o marco grill com canal cli deixa so este grill no terminal: antes do grilling a pagina nem sobe, depois dele ela volta ao CLI', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco } = mundo($, on)
    const URL = 'http://127.0.0.1:47110/g/a/20261020-100000?t=abc123'
    const comandos: string[][] = []
    const nativas: string[] = []
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ fase: 'inicio', historico: [] }) } }))
    on('process.run', ($, e) => {
      const [, , sub, ...args] = e.argv
      comandos.push([sub, ...args])
      return { value: { exitCode: 0, stdout: sub === 'iniciar' ? `${URL}\n` : 'ok\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      nativas.push(e.questions[0].question)
      return { result: { questions: e.questions, answers: { [e.questions[0].question]: 'Sim' } } } as never
    })
    on('skill.prompt', ($, e) => ({ text: e.text }))
    const perguntar = (question: string) => $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Tema', question, multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)

    // o marco antes do grilling: nenhuma pagina sobe, e a rodada pergunta no dialogo nativo
    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    await marco({ marco: 'grill', pedido: 'grill pelo celular', canal: 'cli' })
    const r = await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: 'grill pelo celular' } as never)
    expect(r.context).toBeUndefined()
    await perguntar('Primeira?')
    expect(comandos.filter(c => c[0] === 'iniciar' || c[0] === 'rodada')).toEqual([])
    expect(nativas).toEqual(['Primeira?'])

    // o marco depois do grilling, que ja subiu a pagina: ela volta ao CLI, e a rodada tambem vai ao dialogo
    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: 'outro grill' } as never)
    await marco({ marco: 'grill', pedido: 'outro grill', canal: 'cli' })
    expect(comandos.at(-1)).toEqual(['cli', URL])
    await perguntar('Segunda?')
    expect(comandos.filter(c => c[0] === 'rodada')).toEqual([])
    expect(nativas).toEqual(['Primeira?', 'Segunda?'])
  })

  test('no canal tela, a segunda /faz antes de qualquer pergunta cria outro grill na grill-tela, sem herdar a URL da primeira', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { marco } = mundo($, on)
    const URL = (n: number) => `http://127.0.0.1:47110/g/a/2026100${n}-000000?t=abc123`
    const urls = [URL(1), URL(2)]
    const comandos: string[][] = []
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ fase: 'inicio', historico: [] }) } }))
    on('process.run', ($, e) => {
      const [, , sub, ...args] = e.argv
      comandos.push([sub, ...args])
      const stdout = sub === 'iniciar' ? `${urls.shift()}\n` : sub === 'aguardar' ? '{"tipo":"cli"}\n' : 'ok\n'
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({ result: { questions: e.questions, answers: { 'Primeira?': 'Sim' } } }) as never)
    on('skill.prompt', ($, e) => ({ text: e.text }))
    for (const pedido of ['primeira faz', 'segunda faz']) {
      await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
      await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: pedido } as never)
      await marco({ marco: 'grill', pedido: `${pedido} resumida` })
    }
    expect(comandos.filter(c => c[0] === 'iniciar').map(c => c.at(-1))).toEqual(['primeira faz', 'segunda faz'])
    comandos.length = 0
    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Tema', question: 'Primeira?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    expect(comandos[0]).toEqual(['rodada', URL(2), '-'])
    const ui = await $.ui.mount(PANE)
    expect(await quadro(ui)).toMatch(/^Grill {2}[^\n]*\nsegunda faz resumida {2}grill · em curso\n/)
  })

  test('o Grill na tela abre a pagina do grill: durante o grill, ao lado do Historico na aba Grill; com o Prompt, na barra de acao; fica depois do sim e do CLI, e o Historico abre o historico', { options: { grill_canal: 'tela' } }, async ($, on) => {
    const { relogio, sessao, marco, toasts } = mundo($, on)
    const URL = 'http://127.0.0.1:47110/g/a/20261009-142524?t=abc123'
    const comandos: string[][] = []
    let consultas = 0
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    on('http.fetch', ($, e) => {
      consultas++
      if (!e.url.includes('/api/aguardar')) return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }
      estado = { ...estado, fase: 'cli' }
      return { value: { status: 200, ok: true, headers: {}, text: '{"tipo":"cli"}' } }
    })
    on('prompt.submit', ($, e) => ({ text: e.text }))
    on('process.run', ($, e) => {
      if (e.argv[0] === 'git') return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      const [, , sub, ...args] = e.argv
      comandos.push([sub, ...args])
      const stdout = sub === 'iniciar' || sub === 'abrir' ? `${URL}\n` : sub === 'historico' ? 'http://127.0.0.1:47110/?t=abc123\n' : 'ok\n'
      if (sub === 'rodada') estado = { fase: 'rodada', rodada: JSON.parse(e.init?.stdin ?? ''), historico: [] }
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({ result: { questions: e.questions, answers: { 'Primeira?': 'Sim' } } }) as never)
    on('skill.prompt', ($, e) => ({ text: e.text }))
    await sessao()
    const ui = await $.ui.mount(PANE)

    // sem grill, a aba Grill ja tem o Historico
    await ui.press({ key: 'aba:grill' })
    expect(await quadro(ui)).toMatch(/^nenhum grill neste workspace: o \/faz <pedido> abre um\n\[ Histórico \]/m)
    await ui.press({ key: 'grill:historico' })
    expect(comandos.at(-1)).toEqual(['historico'])
    expect(toasts.at(-1)).toBe('Histórico de grills: http://127.0.0.1:47110/?t=abc123')

    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: 'cartao da tela' } as never)
    // com o grill em curso, o Grill na tela fica no topo da aba Grill, ao lado do Historico, e abre a pagina
    expect(await quadro(ui)).toMatch(/\ncartao da tela {2}\[ Histórico \] {2}\[ Grill na tela \]\n/)
    await ui.press({ key: 'tela:abrir' })
    expect(comandos.at(-1)).toEqual(['abrir', URL])

    // o grill volta ao CLI pela pagina: o botao fica, e a consulta da pagina para
    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Tema', question: 'Primeira?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    await relogio.advance(segundos(1))
    expect(await quadro(ui)).toMatch(/\[ Histórico \] {2}\[ Grill na tela \]\n/)
    await relogio.advance(segundos(1))
    const feitas = consultas
    await relogio.advance(segundos(3))
    expect(consultas).toBe(feitas)

    // com o Prompt do fim do grill, o Grill na tela passa a barra de acao: a key entra uma vez so na arvore
    await marco({ marco: 'entendimento', documento: 'doc' })
    await marco({ marco: 'linha', linha: '/faz leva doc' })
    expect(await quadro(ui)).toMatch(/\nPrompt {2}\[ Clear \] {2}\[ Executar \] {2}\[ Grill na tela \]\n\/faz leva doc\ncartao da tela {2}\[ Histórico \]\n/)
    expect((await ui.findAll({ type: 'Button' })).filter(b => b.key === 'tela:abrir')).toHaveLength(1)
    await ui.press({ key: 'tela:abrir' })
    expect(comandos.at(-1)).toEqual(['abrir', URL])
    // e a barra o traz em qualquer aba
    await ui.press({ key: 'aba:resumo' })
    expect(await quadro(ui)).toMatch(/\[ Executar \] {2}\[ Grill na tela \]\n/)
  })

  test('o Grill na tela fica depois do sim, e a consulta da pagina para', async ($, on) => {
    const { marco, relogio, sessao } = mundo($, on)
    const URL = 'http://127.0.0.1:47110/g/a/20261009-142524?t=abc123'
    let consultas = 0
    let estado: Record<string, any> = { fase: 'final', historico: [] }
    on('http.fetch', () => { consultas++; return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } } })
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'Tela final na tela, 1 decisão.', stderr: '' } }) as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill do sim' })
    await $.tool.call({ tool: 'Bash', command: `node "C:/s/grill-tela/scripts/grill-tela.js" final ${URL} f.json` } as never)
    estado = { fase: 'concluido', historico: [] }
    await relogio.advance(segundos(1))
    const feitas = consultas
    await relogio.advance(segundos(3))
    expect(consultas).toBe(feitas)
    // a pagina segue no grill depois de concluida: o Grill na tela fica na aba Grill e, com o Prompt, na barra
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    expect(await quadro(ui)).toMatch(/\ngrill do sim {2}\[ Histórico \] {2}\[ Grill na tela \]\n/)
    await marco({ marco: 'entendimento', documento: 'doc' })
    await marco({ marco: 'linha', linha: '/faz leva doc' })
    expect(await quadro(ui)).toMatch(/\[ Executar \] {2}\[ Grill na tela \]\n\/faz leva doc\ngrill do sim {2}\[ Histórico \]\n/)
  })

  test('fora do canal tela, o grilling da /faz nao sobe a grill-tela', async ($, on) => {
    mundo($, on)
    const comandos: string[] = []
    on('process.run', ($, e) => { comandos.push(e.argv[2]); return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } })
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('skill.prompt', ($, e) => ({ text: e.text }))
    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    const r = await $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args: 'pedido' } as never)
    expect(r.context).toBeUndefined()
    expect(comandos.filter(c => c === 'iniciar')).toEqual([])
  })

  test('no canal tela, so o grill desta sessao vai a pagina, promovido pelo mod; o grilling de fora da /faz nao recebe aviso; o Seguir no terminal entre rodadas leva o grill ao CLI', { options: { grill_canal: 'tela' } }, async ($, on) => {
    // o grill abandonado de outra sessao, que o store traz de volta
    const { sessao, relogio } = mundo($, on, { 'grill:D:/ws/a': { pedido: 'grill velho', inicio: 0, perguntas: [] } })
    const URL = 'http://127.0.0.1:4321/g/a/20261009-142524?t=abc123'
    const comandos: string[] = []
    let estado: Record<string, any> = { fase: 'inicio', historico: [] }
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(estado) } }))
    on('process.run', ($, e) => {
      // o git da base do diff da sessao, no inicio dela, fica fora
      if (e.argv[0] === 'git') return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      const sub = e.argv[2]
      comandos.push(sub)
      let stdout = 'ok\n'
      if (sub === 'iniciar') stdout = `${URL}\n`
      if (sub === 'rodada') estado = { fase: 'rodada', rodada: JSON.parse(e.init?.stdin ?? ''), historico: [] }
      if (sub === 'aguardar') {
        const respostas = [{ id: 'Q1', marca: 'aceito', escolha: 'Sim', comentario: null }]
        estado = { fase: 'aguarde', historico: [{ rodada: estado.rodada, respostas }] }
        stdout = `${JSON.stringify({ tipo: 'rodada', rodada: estado.historico[0].rodada.rodada, respostas })}\n`
      }
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    const nativas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      nativas.push(...e.questions.map(q => q.question))
      return { result: { questions: e.questions, answers: {} } } as never
    })
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    on('skill.prompt', ($, e) => ({ text: e.text }))
    const grilling = (args = '') => $.tool.call({ tool: 'Skill', skill: 'mattpocock-skills:grilling', args } as never)
    const perguntar = () =>
      $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Resto', question: 'Algo mais?', multiSelect: false, options: [{ label: 'Sim', description: '' }, { label: 'Não', description: '' }] }] } as never)
    await sessao()

    // o grill velho nao sequestra a pergunta comum para a pagina
    await perguntar()
    expect(comandos).toEqual([])
    expect(nativas).toEqual(['Algo mais?'])

    // o grilling de fora da /faz nao abre grill no painel nem recebe aviso do mod: a instrucao do hook
    // do canal ja manda conduzi-lo pela grill-tela
    expect((await grilling('um grill qualquer')).context).toBeUndefined()
    // o da /faz abre o grill desta sessao, que vai a pagina, e o mod o promove: as rodadas pelo AskUserQuestion
    await $.skill.prompt({ skill: 'macrex-skills:faz', text: 'x' })
    const daFaz = (await grilling('pedido da faz')).context?.join('\n')
    expect(daFaz).toContain(URL)
    expect(daFaz).toMatch(/O plugin publica as rodadas deste grill nessa pagina: faca cada uma pelo AskUserQuestion/)
    await perguntar()
    expect(comandos).toEqual(['iniciar', 'rodada'])
    expect(nativas).toEqual(['Algo mais?'])

    // o Seguir no terminal apertado entre rodadas: a consulta da pagina leva o grill ao CLI
    estado = { ...estado, fase: 'cli' }
    await relogio.advance(segundos(1))
    comandos.length = 0
    await perguntar()
    expect(comandos).toEqual([])
    expect(nativas).toEqual(['Algo mais?', 'Algo mais?'])
  })

  test('cada janela tem o seu grill: a nova mostra o mais recente, o /clear mantem o da janela, o Limpar tira so o dela', async ($, on) => {
    // duas janelas do Claude Code no mesmo workspace: o $.state e de cada uma, o store e um so
    let janela = 'A'
    estadoPorJanela(on, () => janela)
    const { marco, sessao, clear, relogio } = mundo($, on)
    on('classic.SessionStart', () => ({}) as never)
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => ({ result: { questions: e.questions, answers: { [e.questions[0].question]: 'Sim' } } }) as never)
    const titulo = async () => { await ui.redraw(); return /^Grill {2}[^\n]*\n([^\n]+?) {2}grill · /.exec(await quadro(ui))?.[1] }
    const ui = await $.ui.mount(PANE)

    await sessao()
    await marco({ marco: 'grill', pedido: 'grill da A' })
    await $.tool.call({ tool: 'AskUserQuestion', questions: [{ header: 'Tema', question: 'Da A?', multiSelect: false, options: [] }] } as never)
    // a janela nova mostra o grill mais recente do workspace, e abre o seu
    janela = 'B'
    await sessao()
    expect(await titulo()).toBe('grill da A')
    await relogio.advance(segundos(5))
    await marco({ marco: 'grill', pedido: 'grill da B' })
    expect(await titulo()).toBe('grill da B')
    // a janela A segue com o seu, mesmo depois de uma escrita da B
    janela = 'A'
    expect(await titulo()).toBe('grill da A')
    await ui.press({ key: 'aba:grill' })
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/Da A\?\n✓ Sim/)
    await ui.press({ key: 'aba:resumo' })
    // o /clear na A traz o grill dela, nao o mais recente (o da B)
    await clear()
    janela = 'A2'
    await $.classic.SessionStart({ source: 'clear' } as never)
    expect(await titulo()).toBe('grill da A')
    // o Limpar na A tira so o grill dela: uma janela nova acha o da B
    await ui.press({ key: 'painel:limpar' })
    expect(await titulo()).toBeUndefined()
    janela = 'C'
    await sessao()
    expect(await titulo()).toBe('grill da B')
  })

  test('o grill gravado no formato antigo (um por workspace) aparece e passa a ser da janela', async ($, on) => {
    const { sessao } = mundo($, on, { 'grill:D:/ws/a': { pedido: 'grill antigo', inicio: 0, perguntas: [] } })
    await sessao()
    const ui = await $.ui.mount(PANE)
    expect(await quadro(ui)).toMatch(/^Grill {2}[^\n]*\ngrill antigo {2}grill · em curso\n/)
    // o Limpar o apaga de vez: a chave antiga nao o traz de volta
    await ui.press({ key: 'painel:limpar' })
    await sessao()
    expect(await ui.find({ text: /grill antigo/ })).toBeUndefined()
  })

  test('o workspace guarda os 10 grills mais recentes: o 11º apaga o mais antigo', async ($, on) => {
    // oito grills de outras janelas, entre o da janela A (o mais antigo) e o da B
    let janela = 'A'
    estadoPorJanela(on, () => janela)
    const outros = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`grill:D:/ws/a:g${i}`, { id: `g${i}`, pedido: `grill ${i}`, inicio: segundos(i + 1), perguntas: [] }]))
    const { marco, sessao, clear, relogio } = mundo($, on, outros)
    on('classic.SessionStart', () => ({}) as never)
    const ui = await $.ui.mount(PANE)
    const titulo = async () => { await ui.redraw(); return /^Grill {2}[^\n]*\n([^\n]+?) {2}grill · /.exec(await quadro(ui))?.[1] }
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill da A' })
    janela = 'B'
    await sessao()
    await relogio.advance(segundos(60))
    await marco({ marco: 'grill', pedido: 'o decimo' })
    // com dez, o da A segue no store: o /clear na A o traz
    janela = 'A'
    await clear()
    janela = 'A2'
    await $.classic.SessionStart({ source: 'clear' } as never)
    expect(await titulo()).toBe('grill da A')
    // o decimo primeiro apaga o mais antigo, o da A: o /clear seguinte cai no mais recente
    janela = 'C'
    await sessao()
    await relogio.advance(segundos(60))
    await marco({ marco: 'grill', pedido: 'o decimo primeiro' })
    janela = 'A2'
    await clear()
    janela = 'A3'
    await $.classic.SessionStart({ source: 'clear' } as never)
    expect(await titulo()).toBe('o decimo primeiro')
  })

  test('o /clear troca a sessao e o $.state recomeca vazio: o painel volta com tudo o que desenhava', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { marco, clear } = mundo($, on)
    on('turn.complete', () => ({ text: '' }))
    on('classic.SessionStart', () => ({}) as never)
    const ui = await $.ui.mount(PANE)
    await marco({ marco: 'grill', pedido: 'grill de antes' })
    await marco({ marco: 'entendimento', documento: 'doc' })
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.turn.complete({
      answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer',
      usage: { model: 'claude-opus-5-5', input_tokens: 1500, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    } as never)
    await ui.press({ key: 'aba:uso' })

    // o /clear: a sessao acaba, o processo segue com outro id e um $.state vazio, sem session.start
    await clear()
    novaSessao()
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/▐▛███▜▌/)
    await $.classic.SessionStart({ source: 'clear' } as never)
    await ui.redraw()

    // a sessao nova abre na mesma aba, com os tokens, a leva e o grill de antes (o estado simulado
    // nao avisa quem le, entao o teste redesenha depois de cada troca)
    expect(await quadro(ui)).toMatch(/\n━━━\nTokens desde o início da leva +1,5k\n/)
    await ui.press({ key: 'aba:resumo' })
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/^Leva {2}0s\ndoc {2}spec · em curso\n[\s\S]*\n✓ grill 0s {2}◐ spec 0s/)
    await ui.press({ key: 'aba:grill' })
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\ngrill de antes {2}\[ Histórico \]\nconcluído · 0s · 0 de 0 respondidas\n/)
  })

  test('o /clear depois de um cd no shell traz o grill e a leva de volta, e o Limpar os apaga: o store e da raiz do projeto', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { marco, clear, cd } = mundo($, on)
    on('classic.SessionStart', () => ({}) as never)
    const ui = await $.ui.mount(PANE)
    const depoisDoClear = async () => {
      await clear()
      novaSessao()
      await $.classic.SessionStart({ source: 'clear' } as never)
      await ui.redraw()
    }

    cd('D:/ws/a/src/main/java')
    await marco({ marco: 'grill', pedido: 'grill com cd' })
    cd('D:/ws/a')
    await depoisDoClear()
    expect(await quadro(ui)).toMatch(/\ngrill com cd {2}grill · em curso\n/)

    await marco({ marco: 'entendimento', documento: 'doc' })
    await marco({ marco: 'inicio', documento: 'doc' })
    cd('D:/ws/a/outra')
    await depoisDoClear()
    expect(await quadro(ui)).toMatch(/\ndoc {2}spec · em curso\n/)

    await ui.press({ key: 'painel:limpar' })
    cd('D:/ws/a')
    await depoisDoClear()
    expect(await quadro(ui)).toMatch(/▐▛███▜▌/)
  })

  test('a sessao nova do /clear sugere na caixa o prompt do grill que nenhuma leva aberta executou, sem envia-lo', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { marco, clear } = mundo($, on)
    on('classic.SessionStart', () => ({}) as never)
    const sugeridas: string[] = []
    on('prompt.suggest', ($, e) => { sugeridas.push(e.text); return { isShown: true } })
    on('prompt.submit', () => { throw new Error('o prompt da leva nunca e enviado pelo plugin') })
    const depoisDoClear = async () => {
      await clear()
      novaSessao()
      await $.classic.SessionStart({ source: 'clear' } as never)
    }
    const LINHA = 'rode /macrex-skills:faz leva doc até o fim.\n/mattpocock-skills:to-spec'

    // sem linha, nada a sugerir
    await marco({ marco: 'grill', pedido: 'grill' })
    await depoisDoClear()
    expect(sugeridas).toEqual([])

    await marco({ marco: 'entendimento', documento: 'doc' })
    await marco({ marco: 'linha', linha: LINHA })
    await depoisDoClear()
    expect(sugeridas).toEqual([LINHA])

    // a leva que nasceu do grill ja esta aberta: o /clear no meio dela nao sugere de novo
    await marco({ marco: 'inicio', documento: 'doc' })
    await depoisDoClear()
    expect(sugeridas).toEqual([LINHA])
    // nem depois de fechada: a leva do grill ja rodou
    await marco({ marco: 'fechamento' })
    await depoisDoClear()
    expect(sugeridas).toEqual([LINHA])
  })

  test('a retomada da leva aberta que nasceu do grill sugere o mesmo prompt, no inicio da sessao e no SessionStart de resume', async ($, on) => {
    const LINHA = 'rode /macrex-skills:faz leva doc até o fim.'
    const grill = { pedido: 'grill', inicio: 0, perguntas: [], documento: 'doc', fim: 1, linha: LINHA, fora: true }
    const aberta = { documento: 'doc', fase: 'implement', fases: ['spec', 'implement'], tickets: [], fechada: false }
    const { sessao } = mundo($, on, { 'grill:D:/ws/a': grill, 'leva:D:/ws/a': aberta })
    on('classic.SessionStart', () => ({}) as never)
    const sugeridas: string[] = []
    on('prompt.suggest', ($, e) => { sugeridas.push(e.text); return { isShown: true } })

    await sessao()
    expect(sugeridas).toEqual([LINHA])
    await $.classic.SessionStart({ source: 'resume' } as never)
    expect(sugeridas).toEqual([LINHA, LINHA])
  })

  test('sem leva aberta do grill, a retomada nao sugere: nem com a leva fechada, nem com a de outro documento', async ($, on) => {
    const grill = { pedido: 'grill', inicio: 0, perguntas: [], documento: 'doc', fim: 1, linha: 'rode /macrex-skills:faz leva doc até o fim.' }
    const { sessao, marco } = mundo($, on, {
      'grill:D:/ws/a': grill,
      'leva:D:/ws/a': { documento: 'doc', fase: 'fechamento', fases: ['spec'], tickets: [], fechada: true },
    })
    on('classic.SessionStart', () => ({}) as never)
    const sugeridas: string[] = []
    on('prompt.suggest', ($, e) => { sugeridas.push(e.text); return { isShown: true } })

    await sessao()
    await $.classic.SessionStart({ source: 'resume' } as never)
    await marco({ marco: 'inicio', documento: 'outro' })
    await $.classic.SessionStart({ source: 'resume' } as never)
    expect(sugeridas).toEqual([])
    // a leva do grill de novo aberta volta a sugerir
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.classic.SessionStart({ source: 'resume' } as never)
    expect(sugeridas).toEqual([grill.linha])
  })

  test('o Limpar painel fica sempre no Resumo e tira o grill e a leva, aberta ou fechada', async ($, on) => {
    const { marco, sessao } = mundo($, on)
    const ui = await $.ui.mount(PANE)

    await marco({ marco: 'grill', pedido: 'grill largado' })
    expect(await quadro(ui)).toMatch(/\ngrill largado {2}grill · em curso\n[\s\S]*\n\[ Limpar painel \]$/)
    await ui.press({ key: 'painel:limpar' })
    expect(await ui.find({ text: /grill largado/ })).toBeUndefined()
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()

    // a aberta tambem sai, do store inclusive: a sessao nova nao a traz e o inicio nao a retoma
    await marco({ marco: 'inicio', documento: 'aberta' })
    await marco({ marco: 'fase', fase: 'spec' })
    expect(await quadro(ui)).toMatch(/\naberta {2}spec · em curso\n[\s\S]*\n\[ Limpar painel \]$/)
    await ui.press({ key: 'painel:limpar' })
    expect(await ui.find({ text: /aberta/ })).toBeUndefined()
    await sessao()
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
    expect((await marco({ marco: 'inicio', documento: 'aberta' })).result).not.toMatch(/retomada/)

    await marco({ marco: 'fechamento' })
    expect(await quadro(ui)).toMatch(/\naberta {2}leva fechada\n[\s\S]*\n\[ Limpar painel \]$/)
    await ui.press({ key: 'painel:limpar' })
    expect(await ui.find({ text: /aberta/ })).toBeUndefined()
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
  })

  test('o Limpar zera a aba Uso junto com a leva', async ($, on) => {
    const { marco } = mundo($, on)
    on('turn.complete', () => ({ text: '' }))
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.turn.complete({
      answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer',
      usage: { model: 'claude-opus-5-5', input_tokens: 1500, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:uso' })
    expect(await ui.find({ type: 'Text', text: /^opus-5-5 / })).toBeDefined()

    await ui.press({ key: 'aba:resumo' })
    await ui.press({ key: 'painel:limpar' })
    await ui.press({ key: 'aba:uso' })
    expect(await ui.find({ type: 'Text', text: /^opus-5-5 / })).toBeUndefined()
  })

  test('o prompt que o localizador gera vai para a aba Grill mesmo sem o marco linha', async ($, on) => {
    const { marco } = mundo($, on)
    const PROMPT = 'rode /macrex-skills:faz leva doc até o fim.\n/mattpocock-skills:to-spec expandiu esse documento in-place;'
    on('tool.call', { tool: 'Bash' }, ($, e) => ({ result: { stdout: /--linha/.test(e.command) ? `${PROMPT}\n` : '', stderr: '' } }) as never)
    const comando = 'node "D:/ws/skills/faz/scripts/skills-do-matt.js" --linha "doc" "da sessão" "da sessão"'
    // sem grill, o comando nao mexe no painel
    await $.tool.call({ tool: 'Bash', command: comando } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ type: 'Code' })).toBeUndefined()

    await marco({ marco: 'grill', pedido: 'csv' })
    await marco({ marco: 'entendimento', documento: 'doc' })
    await $.tool.call({ tool: 'Bash', command: comando } as never)
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe(PROMPT)
  })

  // o kit nao implementa o ui.scroll (a chamada rejeita "no implementation", e um on('ui.scroll') do
  // teste nao a atende): o teste cobre a aba que nao muda e a barra, nao a rolagem que deixou de ser pedida
  test('o prompt que chega no fim do grill nao troca de aba: a barra de acao o mostra no Resumo e no Grill, com o Clear e o Executar, e nas outras abas nao; outro comando nao', async ($, on) => {
    const { marco } = mundo($, on)
    const PROMPT = 'rode /macrex-skills:faz leva doc até o fim.\n/mattpocock-skills:to-spec expandiu esse documento in-place;'
    on('tool.call', { tool: 'Bash' }, ($, e) => ({ result: { stdout: /--linha/.test(e.command) ? `${PROMPT}\n` : 'outro\n', stderr: '' } }) as never)
    const ui = await $.ui.mount(PANE)
    await marco({ marco: 'grill', pedido: 'csv' })
    await ui.press({ key: 'aba:uso' })
    await $.tool.call({ tool: 'Bash', command: 'git status' } as never)
    expect(await ui.find({ type: 'Code' })).toBeUndefined()

    const r = await $.tool.call({ tool: 'Bash', command: 'node "D:/ws/skills/faz/scripts/skills-do-matt.js" --linha "doc" "da sessão" "da sessão"' } as never)
    expect((r as any).result?.stdout).toBe(`${PROMPT}\n`)
    // a aba segue a Uso (o sublinhado da largura do nome dela), e ali a barra nao traz o prompt
    expect(await quadro(ui)).toMatch(/\[ Uso \]\n━━━\n/)
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    // no Resumo, a barra o traz logo abaixo das abas
    await ui.press({ key: 'aba:resumo' })
    expect(await quadro(ui)).toMatch(/\[ Uso \]\n━━━━━━\nPrompt {2}\[ Clear \] {2}\[ Executar \]\nrode \/macrex-skills:faz leva doc até o fim\.\n/)
    expect(await ui.find({ type: 'Box', key: 'grill:prompt' })).toBeUndefined()
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe(PROMPT)
  })

  test('so o prompt do grill na tela entra: o localizador rodado depois do inicio ou num comando composto nao troca o prompt', async ($, on) => {
    const { marco } = mundo($, on)
    const PROMPT = 'rode /macrex-skills:faz leva doc até o fim.\nO documento é o entendimento'
    const CODIGO = '// A linha da leva pronta, para o agente imprimir como\nfunction linhaDaLeva(harness, faz, nome, documento) {'
    let stdout = PROMPT
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: `${stdout}\n`, stderr: '' } }) as never)
    const localizador = 'node "D:/ws/skills/faz/scripts/skills-do-matt.js" --linha "doc" "da sessão" "da sessão"'
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })

    // no grill, o comando composto que imprime outra coisa antes do prompt nao e o prompt
    await marco({ marco: 'grill', pedido: 'csv' })
    await marco({ marco: 'entendimento', documento: 'doc' })
    stdout = `${CODIGO}\n${PROMPT}`
    await $.tool.call({ tool: 'Bash', command: `sed -n 126,150p skills-do-matt.js; ${localizador}` } as never)
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    stdout = PROMPT
    await $.tool.call({ tool: 'Bash', command: localizador } as never)
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe(PROMPT)

    // a leva comecou: o grill saiu do Resumo, e o localizador rodado de novo nao mexe nele
    await marco({ marco: 'inicio', documento: 'doc' })
    stdout = 'rode /macrex-skills:faz leva outro doc até o fim.'
    await $.tool.call({ tool: 'Bash', command: localizador } as never)
    await ui.press({ key: 'grill:prompt' })
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe(PROMPT)
  })

  test('o prompt do localizador fecha o grill que nao recebeu o marco entendimento: o tempo para e o documento vem do prompt', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    // o localizador imprime o documento que recebeu, ja expandido pelo shell; o \r\n e o do
    // PowerShell no Windows
    let expandido = ''
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: `rode /macrex-skills:faz leva ${expandido} até o fim.\r\nO documento é o entendimento\r\n`, stderr: '' } }) as never)
    const localizador = (argumento: string, documento = argumento.replace(/^["']|["']$/g, '')) => {
      expandido = documento
      return $.tool.call({ tool: 'Bash', command: `node "D:/ws/skills/faz/scripts/skills-do-matt.js" --linha ${argumento} "da sessão" "da sessão"` } as never)
    }
    const ui = await $.ui.mount(PANE)

    await marco({ marco: 'grill', pedido: 'grill sem entendimento' })
    await relogio.advance(segundos(80))
    await localizador('"doc do comando"')
    await relogio.advance(segundos(30))
    // o painel fica no Resumo, onde o grill ganha o ✓
    expect(await quadro(ui)).toMatch(/\n✓ grill 1m20s {2}· spec /)
    await ui.press({ key: 'aba:grill' })
    expect(await quadro(ui)).toMatch(/\ngrill sem entendimento {2}\[ Histórico \]\nconcluído · 1m20s · 0 de 0 respondidas\n/)
    expect(await ui.find({ type: 'Text', text: /^doc do comando$/ })).toBeDefined()

    // o documento entre aspas simples (PowerShell), sem aspas ou numa variavel do shell fecha igual
    for (const [argumento, documento] of [["'doc do PowerShell'"], ['doc-sem-aspas'], ['"$DOC"', 'doc da variavel']]) {
      await marco({ marco: 'grill', pedido: 'outro grill' })
      await localizador(argumento, documento)
      expect(await ui.find({ type: 'Text', text: new RegExp(`^${documento ?? argumento.replace(/'/g, '')}$`) })).toBeDefined()
    }

    // o documento em branco nao fecha o grill, e o prompt entra mesmo assim
    await marco({ marco: 'grill', pedido: 'grill em branco' })
    await localizador('" "')
    expect(await quadro(ui)).toMatch(/\ngrill em branco {2}\[ Histórico \]\nem curso · /)
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe('rode /macrex-skills:faz leva   até o fim.\nO documento é o entendimento')

    // o grill que a leva ja tirou do Resumo nao e fechado pelo comando
    await marco({ marco: 'grill', pedido: 'grill fora' })
    await marco({ marco: 'inicio', documento: 'leva sem entendimento' })
    await localizador('"doc fora"')
    expect(await ui.find({ type: 'Text', text: /^doc fora$/ })).toBeUndefined()

    // o entendimento que chegou antes fica: o comando nao troca o documento nem o fim
    await marco({ marco: 'grill', pedido: 'grill com entendimento' })
    await relogio.advance(segundos(10))
    await marco({ marco: 'entendimento', documento: 'doc do marco' })
    await relogio.advance(segundos(5))
    await localizador('"doc do comando"')
    expect(await quadro(ui)).toMatch(/\ngrill com entendimento {2}\[ Histórico \]\nconcluído · 10s · /)
    expect(await ui.find({ type: 'Text', text: /^doc do marco$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^doc do comando$/ })).toBeUndefined()
  })

  test('o prompt sem o "até o fim." da abertura fecha o grill com o documento dele, no \\n e no \\r\\n', async ($, on) => {
    const { marco } = mundo($, on)
    let stdout = ''
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout, stderr: '' } }) as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    for (const [fim, doc] of [['\n', 'doc lf'], ['\r\n', 'doc crlf']]) {
      await marco({ marco: 'grill', pedido: `grill ${doc}` })
      const prompt = [`rode /macrex-skills:faz leva ${doc}`, '/mattpocock-skills:to-spec', '/mattpocock-skills:to-tickets', '/mattpocock-skills:implement-spec']
      stdout = prompt.join(fim) + fim
      await $.tool.call({ tool: 'Bash', command: `node "D:/ws/skills/faz/scripts/skills-do-matt.js" --linha "${doc}"` } as never)
      expect(await ui.find({ type: 'Text', text: new RegExp(`^${doc}$`) })).toBeDefined()
      expect((await ui.find({ type: 'Code' }))?.props.source).toBe(prompt.join('\n'))
    }
  })

  test('depois do Limpar, os marcos da leva ou do grill que seguem rodando nao recriam o que saiu', async ($, on) => {
    const { marco } = mundo($, on)
    const ui = await $.ui.mount(PANE)
    await marco({ marco: 'grill', pedido: 'grill largado' })
    await ui.press({ key: 'painel:limpar' })
    const doGrill = await marco({ marco: 'entendimento', documento: 'doc' })
    expect(doGrill.deny).toBeUndefined()
    expect(doGrill.result).toMatch(/limpou o painel/)

    await marco({ marco: 'inicio', documento: 'aberta' })
    await marco({ marco: 'tickets', tickets: [{ id: '01', titulo: 'um' }] })
    await ui.press({ key: 'painel:limpar' })
    const daLeva = await marco({ marco: 'ticket', ticket: '01' })
    expect(daLeva.deny).toBeUndefined()
    expect(daLeva.result).toMatch(/limpou o painel/)
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()

    // um inicio novo volta a registrar
    expect((await marco({ marco: 'inicio', documento: 'nova' })).result).toMatch(/^marco registrado/)
    expect(await ui.find({ type: 'Text', text: /^nova$/ })).toBeDefined()
  })

  test('a consulta da grill-tela nao desfaz o entendimento que chega enquanto ela espera a pagina', async ($, on) => {
    const { marco, sessao } = mundo($, on)
    let durante: (() => Promise<unknown>) | null = null
    on('http.fetch', async () => {
      const agora = durante
      durante = null
      if (agora) await agora()
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ fase: 'concluido', historico: [] }) } }
    })
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'Rodada 1 na tela.', stderr: '' } }) as never)
    await sessao()
    await marco({ marco: 'grill', pedido: 'grill na tela' })
    durante = () => marco({ marco: 'entendimento', documento: 'doc da tela' })
    await $.tool.call({ tool: 'Bash', command: 'node "C:/s/grill-tela/scripts/grill-tela.js" rodada http://127.0.0.1:4321/g/a/20261009-142524?t=abc123 r1.json' } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ type: 'Text', text: /^doc da tela$/ })).toBeDefined()
    await sessao()
    expect(await ui.find({ type: 'Text', text: /^doc da tela$/ })).toBeDefined()
  })

  test('o grill que saiu do Resumo, sem leva, volta a ele, onde o Limpar painel o alcanca', async ($, on) => {
    const { sessao } = mundo($, on, { 'grill:D:/ws/a': { pedido: 'grill velho', inicio: 0, fim: 1000, documento: 'doc', perguntas: [], fora: true } })
    await sessao()
    const ui = await $.ui.mount(PANE)
    expect(await quadro(ui)).toMatch(/\ngrill velho {2}grill · [^\n]*\n[\s\S]*\n\[ Limpar painel \]$/)
    await ui.press({ key: 'painel:limpar' })
    await ui.press({ key: 'aba:grill' })
    expect(await ui.find({ type: 'Text', text: /^nenhum grill neste workspace: / })).toBeDefined()
  })

  test('o /clear deixa a leva fechada na tela; o Limpar a tira e guarda o historico', async ($, on) => {
    const { marco, clear, sessao } = mundo($, on)

    for (const surface of SURFACES) {
      await marco({ marco: 'inicio', documento: 'velha' })
      await marco({ marco: 'fechamento' })
      await clear()
      const ui = await $.ui.mount({ ...PANE, surface })
      expect(await ui.find({ type: 'Text', text: /^velha$/ })).toBeDefined()
      await ui.press({ key: 'painel:limpar' })
      expect(await ui.find({ text: /velha/ })).toBeUndefined()
      expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
      await ui.unmount()
    }

    // limpa vale para a sessao nova; a proxima leva fechada traz o historico de volta
    await sessao()
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeDefined()
    await marco({ marco: 'inicio', documento: 'nova' })
    await marco({ marco: 'fechamento' })
    expect(await ui.find({ type: 'Text', text: /^velha · / })).toBeDefined()
  })

  test('os marcos da leva aparecem no pane: documento, fase, tickets e portao', async ($, on) => {
    const { toasts, marco } = mundo($, on)

    expect((await marco({ marco: 'inicio', documento: '2026-10-03 Painel da leva' })).deny).toBeUndefined()
    expect(toasts).toEqual(['Leva registrada: /painel-macrex mostra o andamento'])
    await marco({ marco: 'fase', fase: 'tickets' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 1, testes: '3/4' })
    await marco({ marco: 'ticket', ticket: '02' })

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect(await ui.find({ text: /2026-10-03 Painel da leva/ })).toBeDefined()
      expect((await ui.find({ type: 'Text', text: /^. implement\b/ }))?.props.bold).toBe(true)
      expect((await ui.find({ type: 'Text', text: /^. tickets\b/ }))?.props.color).toBe('#9ece6a')
      expect((await ui.find({ type: 'Text', text: /^. revisão/ }))?.props.color).toBe('#8b93b8')
      await ui.press({ key: 'aba:execucao' })
      expect((await ui.find({ type: 'Text', text: /^Mod do painel / }))?.text).toMatch(/1 reparo {2}3\/4 testes ✓$/)
      expect((await ui.find({ type: 'Text', text: /^Ferramenta faz_marco / }))?.text).toMatch(/em curso ◐$/)
      await ui.press({ key: 'aba:resumo' })
      await ui.unmount()
    }
  })

  test('o trilho das fases: as cumpridas com ✓ verde, a em curso com ◐, as que faltam com ·; o fechamento nao entra', async ($, on) => {
    const { marco } = mundo($, on)

    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'fase', fase: 'tickets' })
    await marco({ marco: 'fase', fase: 'implement' })
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Text', text: /^Fases$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^fase 4 de 7 · implement há 0s$/ })).toBeDefined()
    const spec = await ui.find({ type: 'Text', text: /^. spec\b/ })
    expect(spec?.text).toMatch(/^✓ spec 0s( !)?$/)
    expect(spec?.props.color).toBe('#9ece6a')
    expect((await ui.find({ type: 'Text', text: /^. implement\b/ }))?.text).toMatch(/^◐ implement 0s( !)?$/)
    expect((await ui.find({ type: 'Text', text: /^. revisão/ }))?.text).toBe('· revisão')
    expect(await ui.find({ type: 'Text', text: /^. fechamento\b/ })).toBeUndefined()

    await marco({ marco: 'fechamento' })
    expect((await ui.find({ type: 'Text', text: /^. implement\b/ }))?.text).toMatch(/^✓ implement 0s/)
    expect((await ui.find({ type: 'Text', text: /^. revisão/ }))?.text).toBe('· revisão')
    expect(await ui.find({ type: 'Text', text: /^. fechamento\b/ })).toBeUndefined()
  })

  test('a largura do pane encolhe o titulo do ticket que nao cabe', async ($, on) => {
    const { marco } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: [{ id: 'T1', titulo: 'um titulo comprido demais para caber na linha do ticket' }] })
    // 80 colunas: 72 por dentro do cartao, e 66 ao lado do botao do ticket (▸ T1); 50: 42, e 36
    const ui = await $.ui.mount({ ...PANE, viewport: { columns: 200, rows: 60 }, props: { bodyColumns: 80, scroll: { bodyRows: 40 } } } as never)
    await ui.press({ key: 'aba:execucao' })
    expect((await ui.find({ type: 'Text', text: /^um titulo/ }))?.text).toMatch(/^um titulo comprido demais para caber na linha do ticket {3}pendente$/)
    await ui.redraw({ bodyColumns: 50, scroll: { bodyRows: 40 } } as never)
    const estreito = (await ui.find({ type: 'Text', text: /^um titulo/ }))?.text
    expect(estreito).toMatch(/^um titulo.*… pendente$/)
    expect(estreito?.length).toBe(36)
  })

  test('os itens da revisao, das correcoes e da qualidade aparecem num cartao por fase', async ($, on) => {
    const { relogio, marco } = mundo($, on)

    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'fase', fase: 'revisao' })
    await marco({ marco: 'item', item: 'Standards' })
    await marco({ marco: 'item', item: 'Spec' })
    await relogio.advance(segundos(80))
    await marco({ marco: 'item', item: 'Standards', portao: 'verde', detalhe: '1 achado' })
    await marco({ marco: 'fase', fase: 'qualidade' })
    await relogio.advance(segundos(30))
    // gravado uma vez so, ja com o portao: o tempo conta da entrada na fase
    await marco({ marco: 'item', item: 'claude plugin test .', portao: 'vermelho', detalhe: '15/16' })

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect((await ui.find({ type: 'Text', text: /^claude plugin test \./ }))?.text).toMatch(/15\/16 ✗\s+30s$/)
    expect(await ui.find({ type: 'Text', text: /^Revisão$/ })).toBeDefined()
    const standards = await ui.find({ type: 'Text', text: /Standards/ })
    expect(standards?.text).toMatch(/^Standards\s+1 achado ✓\s+1m20s$/)
    expect((await ui.find({ type: 'Text', text: /^1 achado ✓$/ }))?.props.color).toBe('#9ece6a')
    expect((await ui.find({ type: 'Text', text: /^Spec\b/ }))?.text).toMatch(/^Spec\s+em curso ◐/)
    expect(await ui.find({ type: 'Text', text: /^Correções$/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^Qualidade$/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^15\/16 ✗$/ }))?.props.color).toBe('#f7768e')

    expect((await marco({ marco: 'item' })).deny).toMatch(/item/)
    expect((await marco({ marco: 'item', item: 'x', fase: 'tickets' })).deny).toMatch(/fase/)
    expect((await marco({ marco: 'item', item: 'x', detalhe: 'y'.repeat(61) })).deny).toMatch(/detalhe/)
    expect((await marco({ marco: 'item', item: 'x', portao: 'amarelo' })).deny).toMatch(/portao/)
    // o item repetindo o titulo do cartao nao diz nada: a ferramenta pede o nome do passo
    expect((await marco({ marco: 'item', item: 'Qualidade', portao: 'verde' })).deny).toMatch(/titulo do cartao/)
  })

  test('o item Conciliacao da fase implement aparece embaixo dos tickets na aba Execucao, sem cartao proprio', async ($, on) => {
    const { marco } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    expect((await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde', detalhe: '2/2' })).deny).toBeUndefined()
    // o item com o nome do cartao e recusado como o das outras fases
    expect((await marco({ marco: 'item', item: 'Implementação' })).deny).toMatch(/titulo do cartao/)

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await ui.find({ type: 'Text', text: /^Implementação$/ })).toBeUndefined()
    expect(await quadro(ui)).toMatch(/Ferramenta faz_marco[\s\S]*\nConciliação 1\s+2\/2 ✓/)
  })

  test('o item em espera para o proprio relogio ate o marco seguinte, e o tempo dele e so o trabalhado', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'item', item: 'Conciliação 1' })
    await relogio.advance(segundos(60))
    await marco({ marco: 'item', item: 'Conciliação 1', espera: true, detalhe: 'esperando 02' })
    await relogio.advance(segundos(600))

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect((await ui.find({ type: 'Text', text: /^Conciliação 1\b/ }))?.text).toMatch(/esperando 02 aguardando ◌\s+1m00s$/)
    expect((await ui.find({ type: 'Text', text: /^esperando 02 aguardando ◌$/ }))?.props.color).toBe('#e0af68')

    await marco({ marco: 'item', item: 'Conciliação 1', detalhe: '1/2' })
    await relogio.advance(segundos(30))
    await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde', detalhe: '2/2' })
    expect((await ui.find({ type: 'Text', text: /^Conciliação 1\b/ }))?.text).toMatch(/2\/2 ✓\s+1m30s$/)
    expect((await marco({ marco: 'item', item: 'x', espera: 'sim' as never })).deny).toMatch(/espera/)
  })

  test('com a leva ativa, o tempo da fase anda sozinho no pane, sem marco novo', async ($, on) => {
    const { relogio, marco, sessao } = mundo($, on)
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    const ui = await $.ui.mount(PANE)
    expect((await ui.find({ type: 'Text', text: /^. spec\b/ }))?.text).toMatch(/^◐ spec 0s( !)?$/)
    await relogio.advance(segundos(1))
    expect((await ui.find({ type: 'Text', text: /^. spec\b/ }))?.text).toMatch(/^◐ spec 1s( !)?$/)
    await relogio.advance(segundos(29))
    expect((await ui.find({ type: 'Text', text: /^. spec\b/ }))?.text).toMatch(/^◐ spec 30s( !)?$/)
  })

  test('marco invalido volta como erro com o motivo e nao mexe no estado', async ($, on) => {
    const { marco } = mundo($, on)

    expect((await marco({ marco: 'fase', fase: 'spec' })).deny).toMatch(/nenhuma leva/)
    expect((await marco({ marco: 'inicio' })).deny).toMatch(/documento/)
    expect((await marco({ marco: 'inicio', documento: 'doc', sujos: 'CONTEXT.md' })).deny).toMatch(/sujos/)
    expect((await marco({ marco: 'inicio', documento: 'doc', sujos: [1] })).deny).toMatch(/sujos/)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    expect((await marco({ marco: 'sei-la' })).deny).toMatch(/marco/)
    expect((await marco({ marco: 'fase', fase: 'deploy' })).deny).toMatch(/fase/)
    expect((await marco({ marco: 'fase', fase: 'tickets', modo: 'inline' })).deny).toMatch(/modo/)
    expect((await marco({ marco: 'fase', fase: 'implement', modo: 'paralelo' })).deny).toMatch(/modo/)
    expect((await marco({ marco: 'ticket', ticket: '99' })).deny).toMatch(/99/)
    expect((await marco({ marco: 'portao', ticket: '01', portao: 'amarelo' })).deny).toMatch(/portao/)
    expect((await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 3 })).deny).toMatch(/reparos/)
    expect((await marco({ marco: 'portao', ticket: '01', portao: 'verde', testes: 'x'.repeat(21) })).deny).toMatch(/testes/)
    expect((await marco({ marco: 'portao', ticket: '01', portao: 'verde', notas: 'x'.repeat(501) })).deny).toMatch(/notas/)

    const ui = await $.ui.mount(PANE)
    expect((await ui.find({ type: 'Text', text: /^. spec\b/ }))?.props.bold).toBe(true)
    await ui.press({ key: 'aba:execucao' })
    expect((await ui.find({ type: 'Text', text: /^Mod do painel / }))?.text).toMatch(/pendente$/)

    // no limite, aceita: notas de 500 caracteres e o modo na fase implement
    expect((await marco({ marco: 'portao', ticket: '01', portao: 'verde', notas: 'x'.repeat(500) })).deny).toBeUndefined()
    expect((await marco({ marco: 'fase', fase: 'implement', modo: 'workflow' })).deny).toBeUndefined()
    // o grill: entendimento sem grill, grill sem pedido e entendimento sem documento
    expect((await marco({ marco: 'entendimento', documento: 'x' })).deny).toMatch(/grill/)
    expect((await marco({ marco: 'grill' })).deny).toMatch(/pedido/)
    await marco({ marco: 'grill', pedido: 'p' })
    expect((await marco({ marco: 'entendimento' })).deny).toMatch(/documento/)
  })

  test('fechada, o pane lembra o /cpv; um inicio novo substitui a leva', async ($, on) => {
    const { marco } = mundo($, on)

    await marco({ marco: 'inicio', documento: 'velha' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fechamento' })
    const ui = await $.ui.mount(PANE)
    // o aviso fica na barra de acao, em qualquer aba; os tickets, na Execucao
    await ui.press({ key: 'aba:execucao' })
    expect(await ui.find({ key: 'ticket:01' })).toBeDefined()
    expect(await ui.find({ text: /leva fechada, falta o \/cpv/ })).toBeDefined()

    // fechada, nem o mesmo documento retoma: comeca do zero
    expect((await marco({ marco: 'inicio', documento: 'velha' })).result).toMatch(/^marco registrado; fase spec\b/)
    expect(await ui.find({ key: 'ticket:01' })).toBeUndefined()

    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'inicio', documento: 'nova' })
    expect(await ui.find({ text: /velha/ })).toBeUndefined()
    expect(await ui.find({ key: 'ticket:01' })).toBeUndefined()
    expect(await ui.find({ text: /nova/ })).toBeDefined()
  })

  test('depois do /cpv, a leva fechada deixa de pedir o /cpv, e isso sobrevive ao store', async ($, on) => {
    const { marco, sessao } = mundo($, on)
    on('skill.prompt', ($, e) => ({ text: e.text }))

    await marco({ marco: 'inicio', documento: 'doc' })
    // o /cpv com a leva aberta nao conta: ela ainda nao fechou
    await $.skill.prompt({ skill: 'macrex-skills:cpv', text: 'x' })
    await marco({ marco: 'fechamento' })
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ text: /falta o \/cpv/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\ndoc {2}leva fechada\n/)

    await $.skill.prompt({ skill: 'macrex-skills:cpv', text: 'x' })
    // a barra some, e o cabecalho passa a dizer que o /cpv rodou
    expect(await ui.find({ text: /falta o \/cpv/ })).toBeUndefined()
    expect(await quadro(ui)).toMatch(/\ndoc {2}leva fechada · \/cpv rodou\n/)

    // uma sessao nova le a leva do store: o /cpv tem de estar gravado la
    await sessao()
    expect(await ui.find({ text: /falta o \/cpv/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^leva fechada · \/cpv rodou$/ })).toBeDefined()
  })

  test('o inicio com o "até o fim" da linha colado no documento guarda o tempo do grill e retoma a mesma leva', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    await marco({ marco: 'grill', pedido: 'csv' })
    await relogio.advance(segundos(80))
    await marco({ marco: 'entendimento', documento: 'doc do grill' })

    await marco({ marco: 'inicio', documento: 'doc do grill até o fim.' })
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Text', text: /^doc do grill$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\n✓ grill 1m20s {2}/)
    // com ou sem o ponto, e sem o trecho, e a mesma leva
    await marco({ marco: 'fase', fase: 'tickets' })
    expect(String((await marco({ marco: 'inicio', documento: 'doc do grill até o fim' })).result)).toMatch(/^marco registrado; retomada na fase tickets/)
    expect(String((await marco({ marco: 'inicio', documento: 'doc do grill' })).result)).toMatch(/^marco registrado; retomada na fase tickets/)
  })

  test('um inicio com o mesmo documento retoma a leva aberta e devolve fase, tickets com notas e sujos', async ($, on) => {
    const { relogio, marco } = mundo($, on)

    await marco({ marco: 'inicio', documento: 'doc', sujos: ['CONTEXT.md', 'tsconfig.json'] })
    await relogio.advance(segundos(60))
    await marco({ marco: 'fase', fase: 'tickets' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', notas: 'faz_marco aceita sujos' })
    await relogio.advance(segundos(30))

    const r = await marco({ marco: 'inicio', documento: 'doc', sujos: ['outro.md'] })
    const [cabeca, ...corpo] = String(r.result).split('\n')
    expect(cabeca).toBe('marco registrado; retomada na fase implement')
    expect(JSON.parse(corpo.join('\n'))).toEqual({
      fase: 'implement',
      tickets: [
        { id: '01', titulo: 'Mod do painel', estado: 'verde', notas: 'faz_marco aceita sujos' },
        { id: '02', titulo: 'Ferramenta faz_marco', estado: 'pendente' },
      ],
      sujos: ['CONTEXT.md', 'tsconfig.json'],
    })

    const ui = await $.ui.mount(PANE)
    expect((await ui.find({ type: 'Text', text: /^. implement\b/ }))?.props.bold).toBe(true)
    expect(await ui.find({ type: 'Text', text: /^✓ spec 1m00s/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^1m30s$/ })).toBeDefined()
    await ui.press({ key: 'aba:execucao' })
    expect((await ui.find({ type: 'Text', text: /^Mod do painel / }))?.text).toMatch(/✓$/)
  })

  test('o marco fase implement guarda o branch da leva e a retomada o devolve; o branch fora do implement e recusado', async ($, on) => {
    const { marco } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    expect((await marco({ marco: 'fase', fase: 'revisao', branch: 'leva/x' })).deny).toMatch(/branch vai so com fase implement/)
    expect((await marco({ marco: 'fase', fase: 'implement', modo: 'workflow', branch: 'leva/x' })).deny).toBeUndefined()
    // a fase reenviada sem o branch o guarda
    await marco({ marco: 'fase', fase: 'implement' })
    const r = await marco({ marco: 'inicio', documento: 'doc' })
    expect(JSON.parse(String(r.result).split('\n').slice(1).join('\n'))).toMatchObject({ fase: 'implement', branch: 'leva/x' })
  })

  test('a compactacao do loop principal com a leva aberta pede no resumo o estado da leva', async ($, on) => {
    const { marco } = mundo($, on)
    const vistas: Array<{ trigger: string; instructions?: string }> = []
    const messages = [{ role: 'user', text: 'oi', toolUses: [] }]
    on('session.compact', ($, e) => { vistas.push(e); return { messages } as never })
    const compactar = (e: Record<string, unknown>) => $.session.compact({ messages, ...e } as never)

    // sem leva, a compactacao passa intacta
    await compactar({ trigger: 'manual', instructions: 'o plano' })
    expect(vistas.pop()).toMatchObject({ trigger: 'manual', instructions: 'o plano' })

    await marco({ marco: 'inicio', documento: 'doc', sujos: ['CONTEXT.md'] })
    await marco({ marco: 'fase', fase: 'tickets' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'workflow' })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 1, notas: `faz_marco aceita sujos ${'x'.repeat(400)}` })
    await marco({ marco: 'ticket', ticket: '02' })
    await marco({ marco: 'portao', ticket: '02', portao: 'vermelho', reparos: 2, notas: 'segredo do vermelho' })

    // as instructions existentes ficam, e o bloco da leva vem depois delas, no teto
    const r = await compactar({ trigger: 'auto', instructions: 'o plano' })
    expect(r.skip).toBeUndefined()
    const { instructions = '' } = vistas.pop() ?? { trigger: '' }
    expect(instructions.startsWith('o plano\n\n')).toBe(true)
    expect(instructions).toMatch(/literalmente/)
    expect(instructions).toMatch(/documento: doc/)
    expect(instructions).toMatch(/fase: implement/)
    expect(instructions).toMatch(/modo: workflow/)
    expect(instructions).toMatch(/01 Mod do painel: verde, 1 reparo — faz_marco aceita sujos x+…/)
    expect(instructions).toMatch(/02 Ferramenta faz_marco: vermelho, 2 reparos$/m)
    expect(instructions).not.toMatch(/segredo do vermelho/)
    expect(instructions).toMatch(/sujos: CONTEXT\.md/)
    expect(instructions.length).toBeLessThan(2400)

    // sem instructions, so o bloco; o precompute, cujo resumo a compactacao seguinte reaproveitaria
    // sem o bloco, fica vetado; o sub-agente passa intacto
    await compactar({ trigger: 'plugin' })
    expect(vistas.pop()?.instructions).toMatch(/^Preserve/)
    expect((await compactar({ trigger: 'precompute', instructions: 'o plano' })).skip).toBeDefined()
    expect(vistas).toEqual([])
    await compactar({ trigger: 'auto', agentId: 'a1' })
    expect(vistas.pop()?.instructions).toBeUndefined()

    // a leva fechada nao entra mais
    await marco({ marco: 'fechamento' })
    await compactar({ trigger: 'manual' })
    expect(vistas.pop()?.instructions).toBeUndefined()
  })

  test('a fase declarada sem a sua skill aparece com ! e o marco avisa', async ($, on) => {
    const { marco } = mundo($, on)
    on('tool.call', { tool: 'Skill' }, () => ({ result: 'ok' }) as never)
    const skill = (nome: string) => $.tool.call({ tool: 'Skill', skill: nome } as never)

    // a leva invoca as reservadas logo depois do localizador, antes do inicio: contam assim mesmo
    await skill('mattpocock-skills:to-spec')
    await skill('to-tickets')
    await skill('mattpocock-skills:grilling')
    expect((await marco({ marco: 'inicio', documento: 'doc' })).result).toBe('marco registrado; fase spec')
    // a fase tickets traz a calibracao do time.md na linha seguinte
    expect((await marco({ marco: 'fase', fase: 'tickets' })).result).toMatch(/^marco registrado; fase tickets\n/)
    expect((await marco({ marco: 'fase', fase: 'implement' })).result).toBe('marco registrado; fase implement sem /implement-spec invocada')
    expect((await marco({ marco: 'fase', fase: 'revisao' })).result).toBe('marco registrado; fase revisao sem /code-review invocada')
    expect((await marco({ marco: 'fase', fase: 'correcoes' })).result).toBe('marco registrado; fase correcoes')

    const ui = await $.ui.mount(PANE)
    expect((await ui.find({ type: 'Text', text: /^. spec\b/ }))?.text).not.toMatch(/!/)
    expect((await ui.find({ type: 'Text', text: /^. tickets\b/ }))?.text).not.toMatch(/!/)
    expect((await ui.find({ type: 'Text', text: /^. implement\b/ }))?.text).toMatch(/!/)
    expect((await ui.find({ type: 'Text', text: /^. revisão/ }))?.text).toMatch(/!/)
    expect((await ui.find({ type: 'Text', text: /^. correções/ }))?.text).not.toMatch(/!/)
    expect((await ui.find({ type: 'Text', text: /^. qualidade\b/ }))?.text).not.toMatch(/!/)

    // skill fora das quatro nao conta: a fase implement segue sem a sua
    await skill('implementar')
    expect((await marco({ marco: 'fase', fase: 'implement' })).result).toBe('marco registrado; fase implement sem /implement-spec invocada')

    await skill('mattpocock-skills:code-review')
    expect((await ui.find({ type: 'Text', text: /^. revisão/ }))?.text).not.toMatch(/!/)

    // o fechamento nunca tem !, e zera as skills: a leva seguinte confere do zero
    expect((await marco({ marco: 'fechamento' })).result).toMatch(/^marco registrado; fase fechamento\n/)
    expect(await ui.find({ type: 'Text', text: /^. fechamento\b/ })).toBeUndefined()
    expect((await marco({ marco: 'inicio', documento: 'seguinte' })).result).toBe('marco registrado; fase spec sem /to-spec invocada')
    expect((await marco({ marco: 'fase', fase: 'revisao' })).result).toBe('marco registrado; fase revisao sem /code-review invocada')
    expect((await ui.find({ type: 'Text', text: /^. spec\b/ }))?.text).toMatch(/!/)
    expect((await ui.find({ type: 'Text', text: /^. revisão/ }))?.text).toMatch(/!/)
  })

  test('na retomada numa sessao nova as skills invocadas recomecam vazias', async ($, on) => {
    const { marco, sessao } = mundo($, on, {
      'leva:D:/ws/b': { documento: 'doc', fase: 'tickets', fases: ['spec', 'tickets'], tickets: [], fechada: false },
    }, 'D:/ws/b')
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    const ui = await $.ui.mount(PANE)
    expect((await ui.find({ type: 'Text', text: /^. spec\b/ }))?.text).toMatch(/!/)
    expect((await ui.find({ type: 'Text', text: /^. tickets\b/ }))?.text).toMatch(/!/)
  })

  test('o fechamento guarda a leva no historico, que fica com as 5 ultimas e aparece abaixo da fechada', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    on('tool.call', { tool: 'Agent' }, () => ({
      result: { status: 'completed', agentId: 'a1', resolvedModel: 'claude-opus-5-5', totalDurationMs: 1 },
    }) as never)

    for (let n = 1; n <= 11; n++) {
      await marco({ marco: 'inicio', documento: `leva ${String(n).padStart(2, '0')}` })
      await marco({ marco: 'tickets', tickets: TICKETS })
      await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
      await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 2 })
      await $.tool.call({ tool: 'Agent', name: 'opus-revisao', description: 'r', prompt: 'p' } as never)
      await relogio.advance(segundos(60))
      await marco({ marco: 'fechamento' })
    }
    await marco({ marco: 'fechamento' })

    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ text: /leva fechada, falta o \/cpv/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Hist/ })).toBeDefined()
    const linhas = (await ui.findAll({ type: 'Text', text: /^leva \d\d · / })).map(t => t.text)
    expect(linhas.length).toBe(5)
    expect(linhas[0]).toMatch(/^leva 11 · total 1m00s · inline · 1\/2 verdes · reparos 2 · claude-opus-5-5$/)
    expect(linhas.some(l => /^leva 06 /.test(l))).toBe(false)

    await marco({ marco: 'inicio', documento: 'aberta' })
    expect(await ui.find({ type: 'Text', text: /^Hist/ })).toBeUndefined()
  })

  test('o historico do workspace e carregado no inicio da sessao e aparece sob a leva fechada', async ($, on) => {
    const fechada = { documento: 'antiga', fase: 'fechamento', fases: ['spec'], tickets: [], fechada: true, inicio: 0, fim: segundos(30), modelos: [] }
    const { sessao } = mundo($, on, { 'leva:D:/ws/b': fechada, 'levas:D:/ws/a': [{ ...fechada, documento: 'de outro workspace' }], 'levas:D:/ws/b': [fechada] }, 'D:/ws/b')
    await sessao()
    const ui = await $.ui.mount(PANE)
    expect((await ui.find({ type: 'Text', text: /^antiga · / }))?.text).toMatch(/total 30s/)
    expect(await ui.find({ text: /de outro workspace/ })).toBeUndefined()
  })

  test('o estado e por workspace e o inicio da sessao o carrega do store', async ($, on) => {
    const { sessao } = mundo($, on, {
      'leva:D:/ws/a': { documento: 'de outro workspace', fase: 'spec', fases: ['spec'], tickets: [], fechada: false },
      'leva:D:/ws/b': { documento: 'gravada antes', fase: 'revisao', fases: ['spec', 'revisao'], tickets: [], fechada: false },
    }, 'D:/ws/b')
    await sessao()
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ text: /gravada antes/ })).toBeDefined()
    expect(await ui.find({ text: /de outro workspace/ })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /^. revisão/ }))?.props.bold).toBe(true)
  })

  test('o pane mostra o tempo de cada fase, de cada ticket e o total', async ($, on) => {
    const { relogio, marco } = mundo($, on)

    await marco({ marco: 'inicio', documento: 'doc' })
    await relogio.advance(segundos(90))
    await marco({ marco: 'fase', fase: 'tickets' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await relogio.advance(segundos(30))
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'ticket', ticket: '01' })
    await relogio.advance(segundos(65))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    await marco({ marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(10))

    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Text', text: /^✓ spec 1m30s/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^✓ tickets 30s/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^◐ implement 1m15s/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^3m15s$/ })).toBeDefined()
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/Mod do painel {2,}✓\n1m05s\n/)
    expect(await quadro(ui)).toMatch(/Ferramenta faz_marco {2,}em curso ◐\n10s$/)

    // fechada, o total para no fim: desenhado de novo dez minutos depois, segue o mesmo
    await marco({ marco: 'fechamento' })
    await relogio.advance(segundos(600))
    await ui.redraw()
    expect(await ui.find({ type: 'Text', text: /^3m15s$/ })).toBeDefined()
  })

  test('os agentes e workflows da leva aparecem com nome, modelo, estado e duracao', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    on('tool.call', { tool: 'Agent' }, ($, e) => ({
      result: e.name === 'opus-sincrono'
        ? { status: 'completed', agentId: 'a1', resolvedModel: 'claude-opus-5-5', totalDurationMs: segundos(125) }
        : { status: 'async_launched', agentId: 'a2' },
    }) as never)
    on('tool.call', { tool: 'Workflow' }, () => ({ result: { status: 'async_launched', taskId: 'w1', workflowName: 'tickets' } }) as never)
    on('turn.complete', () => ({ text: '' }))
    const agente = (name: string, model?: string) =>
      $.tool.call({ tool: 'Agent', name, description: 'revisao', prompt: 'p', model } as never)

    await agente('fora-da-leva')
    await marco({ marco: 'inicio', documento: 'doc' })
    await agente('opus-sincrono')
    await agente('sonnet-fundo', 'sonnet')
    await $.tool.call({ tool: 'Workflow', script: 'x' } as never)
    await relogio.advance(segundos(40))

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await ui.find({ type: 'Text', text: /fora-da-leva/ })).toBeUndefined()
    // o modelo sem o prefixo claude-, como na aba Uso
    expect((await ui.find({ type: 'Text', text: /opus-sincrono/ }))?.text).toMatch(/ {2}opus-5-5 {2}concluído\s+2m05s$/)
    expect((await ui.find({ type: 'Text', text: /sonnet-fundo/ }))?.text).toMatch(/sonnet\s+rodando\s+40s$/)
    expect((await ui.find({ type: 'Text', text: /workflow tickets/ }))?.text).toMatch(/rodando\s+40s$/)

    await $.turn.complete({
      answer: 'ok', durationMs: segundos(40), isAborted: false, turnId: 't1', agentId: 'a2', reason: 'answer',
      usage: { model: 'claude-sonnet-5-5' },
    } as never)
    // o fim do workflow chega pela notificacao da tarefa (session.append), que o kit nao deixa
    // um teste responder: esse caminho so se verifica numa sessao real
    expect((await ui.find({ type: 'Text', text: /sonnet-fundo/ }))?.text).toMatch(/ {2}sonnet-5-5 {2}concluído\s+40s$/)
    expect(await ui.find({ type: 'Text', text: /Read|Bash/ })).toBeUndefined()
  })

  test('o teammate que fica ocioso sai de rodando para concluido', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    // o Agent de um teammate so responde que o spawn deu certo: nao ha agentId nem status de fim
    on('tool.call', { tool: 'Agent' }, () => ({ result: 'Spawned successfully.' }) as never)
    on('classic.TeammateIdle', () => ({}) as never)
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.tool.call({ tool: 'Agent', name: 'haiku-conta-hooks', description: 'conta', prompt: 'p', model: 'haiku' } as never)
    await relogio.advance(segundos(25))
    await $.classic.TeammateIdle({ teammate_name: 'haiku-conta-hooks', team_name: '' } as never)
    await relogio.advance(segundos(60))

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect((await ui.find({ type: 'Text', text: /haiku-conta-hooks/ }))?.text).toMatch(/concluído\s+25s$/)
  })

  test('a lista oficial acerta os agentes no tique do relogio: waiting e idle aguardam, completed, failed e killed fecham com a duracao', async ($, on) => {
    const { relogio, marco, sessao } = mundo($, on)
    const ids: Record<string, string> = { 'sonnet-espera': 'a1', 'sonnet-feito': 'a2', 'sonnet-roda': 'a3', 'sonnet-falha': 'a4', 'sonnet-morto': 'a5' }
    // o teammate nao tem agentId no Agent: casa pelo nome
    on('tool.call', { tool: 'Agent' }, ($, e) => ({ result: e.name === 'haiku-time' ? 'Spawned successfully.' : { status: 'async_launched', agentId: ids[e.name] } }) as never)
    on('tool.call', { tool: 'Workflow' }, () => ({ result: { status: 'async_launched', taskId: 'w1', workflowName: 'tickets' } }) as never)
    let lista: { id: string; description: string; type: string; status: string; name?: string }[] = []
    on('agent.list', () => ({ value: lista }))
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    for (const name of [...Object.keys(ids), 'haiku-time']) await $.tool.call({ tool: 'Agent', name, description: 'd', prompt: 'p' } as never)
    await $.tool.call({ tool: 'Workflow', script: 'x' } as never)
    const info = (id: string, status: string, name?: string) => ({ id, description: 'd', type: 'general-purpose', status, name })
    // a cada segundo a lista e lida: o que ela ainda nao conhece segue como esta
    await relogio.advance(segundos(29))
    lista = [info('a1', 'waiting'), info('a2', 'completed'), info('a3', 'running'), info('a4', 'failed'), info('a5', 'killed'), info('t1', 'idle', 'haiku-time')]
    await relogio.advance(segundos(1))

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    // a linha do agente no cartao, que fecha com o tempo; o alerta dele na barra de acao nao
    const linha = async (nome: string) => (await ui.find({ type: 'Text', text: new RegExp(`${nome}.*\\ds$`) }))?.text
    expect(await linha('sonnet-espera')).toMatch(/aguardando\s+30s$/)
    expect(await linha('haiku-time')).toMatch(/aguardando\s+30s$/)
    expect(await linha('sonnet-feito')).toMatch(/concluído\s+30s$/)
    expect(await linha('sonnet-falha')).toMatch(/falhou\s+30s$/)
    expect(await linha('sonnet-morto')).toMatch(/parado\s+30s$/)
    expect(await linha('sonnet-roda')).toMatch(/rodando\s+30s$/)
    // o workflow nao esta na lista: segue com os hooks
    expect(await linha('workflow tickets')).toMatch(/rodando\s+30s$/)
    // o que fechou nao anda mais; o que aguarda fecha quando a lista diz
    await relogio.advance(segundos(9))
    lista = [info('a1', 'completed'), info('t1', 'idle', 'haiku-time')]
    await relogio.advance(segundos(1))
    expect(await linha('sonnet-espera')).toMatch(/concluído\s+40s$/)
    expect(await linha('sonnet-feito')).toMatch(/concluído\s+30s$/)
    // o que a lista ainda nao conhece, nesta sessao, segue rodando
    expect(await linha('sonnet-roda')).toMatch(/rodando\s+40s$/)
  })

  test('depois do /clear, o agente rodando herdado que a lista nao conhece mais vira parado', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { relogio, marco, sessao, clear } = mundo($, on)
    on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'velho' } }) as never)
    on('classic.SessionStart', () => ({}) as never)
    on('agent.list', () => ({ value: [] }))
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.tool.call({ tool: 'Agent', name: 'opus-herdado', description: 'd', prompt: 'p' } as never)
    await relogio.advance(segundos(5))
    await clear()
    novaSessao()
    await relogio.advance(segundos(4))
    await $.classic.SessionStart({ source: 'clear' } as never)
    await relogio.advance(segundos(1))

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    await ui.redraw()
    expect((await ui.find({ type: 'Text', text: /opus-herdado/ }))?.text).toMatch(/parado\s+10s$/)
    expect(await quadro(ui)).not.toMatch(/\[ Parar \]/)
  })

  test('o agente rodando mostra ha quanto tempo nao tem saida, passados 10 min da ultima ferramenta dele, e a leva pergunta a ele o motivo uma vez', { timeoutMs: 30000 }, async ($, on) => {
    const { relogio, marco, sessao } = mundo($, on)
    on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'a1' } }) as never)
    on('tool.call', { tool: 'Read' }, () => ({ result: {} }) as never)
    on('tool.call', { tool: 'Workflow' }, () => ({ result: { status: 'async_launched', taskId: 'w1', workflowName: 'tickets' } }) as never)
    on('agent.list', () => ({ value: [{ id: 'a1', description: 'd', type: 'general-purpose', status: 'running' }] }))
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.tool.call({ tool: 'Agent', name: 'sonnet-lento', description: 'd', prompt: 'p' } as never)
    // o workflow nao ganha o aviso: as ferramentas dele trazem o agentId dos sub-agentes de dentro
    await $.tool.call({ tool: 'Workflow', script: 'x' } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    await relogio.advance(segundos(100))
    // a ferramenta chamada dentro do sub-agente traz o agentId dele
    await $.tool.call({ tool: 'Read', file_path: 'a.md', agentId: 'a1' } as never)
    await relogio.advance(segundos(590))
    expect(await ui.find({ text: /sem saída/ })).toBeUndefined()
    expect(prompts).toEqual([])
    await relogio.advance(segundos(70))
    expect(await ui.find({ type: 'Text', text: /^sem saída há 11 min$/ })).toBeDefined()
    // o alerta vai tambem a barra de acao, com o Parar dele: a key entra uma vez so na arvore, e o
    // cartao fica com o tempo sem saida, sem o botao
    expect(await quadro(ui)).toMatch(/\nsonnet-lento sem saída há 11 min {2}\[ Parar \]\n/)
    expect((await quadro(ui)).match(/sem saída/g)).toHaveLength(2)
    expect((await ui.findAll({ type: 'Button' })).filter(b => b.key === 'agente:parar:a1')).toHaveLength(1)
    // a pergunta vai ao laco da leva uma vez por silencio, com o name para o SendMessage
    await relogio.advance(segundos(60))
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toMatch(/^O painel da leva avisa: sonnet-lento sem saída há 10 min\. Pergunte a ele pelo SendMessage/)
  })

  test('o Parar de um agente rodando confirma e encerra pela TaskStop; recusado, o agente segue', async ($, on) => {
    const { relogio, marco, sessao, toasts } = mundo($, on)
    on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'a1' } }) as never)
    on('tool.call', { tool: 'Workflow' }, () => ({ result: { status: 'async_launched', taskId: 'w1', workflowName: 'tickets' } }) as never)
    on('agent.list', () => ({ value: [{ id: 'a1', description: 'd', type: 'general-purpose', status: 'running' }] }))
    let escolha = 'Deixar rodando'
    const perguntas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      perguntas.push(e.questions[0].question)
      return { result: { questions: e.questions, answers: { [e.questions[0].question]: escolha } } } as never
    })
    const parados: unknown[] = []
    let falha = false
    on('tool.call', { tool: 'TaskStop' }, ($, e) => {
      if (falha) return { deny: 'nao' } as never
      parados.push(e.task_id)
      return { result: { message: 'ok', task_id: e.task_id, task_type: 'local_agent' } } as never
    })
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.tool.call({ tool: 'Agent', name: 'sonnet-parar', description: 'd', prompt: 'p' } as never)
    await $.tool.call({ tool: 'Workflow', script: 'x' } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    await relogio.advance(segundos(20))

    await ui.press({ key: 'agente:parar:a1' } as never)
    expect(perguntas).toEqual(['Parar o agente sonnet-parar?'])
    expect(parados).toEqual([])
    expect((await ui.find({ type: 'Text', text: /sonnet-parar/ }))?.text).toMatch(/rodando\s+20s$/)

    escolha = 'Parar'
    falha = true
    await ui.press({ key: 'agente:parar:a1' } as never)
    expect(toasts).toContain('Não deu para parar sonnet-parar')
    expect((await ui.find({ type: 'Text', text: /sonnet-parar/ }))?.text).toMatch(/rodando\s+20s$/)

    falha = false
    await ui.press({ key: 'agente:parar:a1' } as never)
    expect(parados).toEqual(['a1'])
    expect((await ui.find({ type: 'Text', text: /sonnet-parar/ }))?.text).toMatch(/parado\s+20s$/)
    // o workflow para pelo id da tarefa
    await ui.press({ key: 'agente:parar:w1' } as never)
    expect(parados).toEqual(['a1', 'w1'])
    expect(await quadro(ui)).not.toMatch(/\[ Parar \]/)
  })

  test('toda aba abre com o cabecalho, acima da barra de abas: a linha de cima em laranja e o titulo embaixo, o da sessao sem leva e o da leva com ela', async ($, on) => {
    const { marco } = mundo($, on)
    const ui = await $.ui.mount(PANE)
    const conferir = async (sobre: string, titulo: string) => {
      // as abas saem dos botoes desenhados
      const abas = (await ui.findAll({ type: 'Button' })).filter(b => String(b.key).startsWith('aba:'))
      expect(abas.map(b => b.key)).toEqual(['aba:resumo', 'aba:grill', 'aba:execucao', 'aba:codigo', 'aba:uso'])
      for (const aba of abas) {
        await ui.press({ key: String(aba.key) })
        // as linhas 1 e 2 sao as do cabecalho, a 3 a das abas e a 4 o sublinhado da ativa; a marca do
        // repositorio fica so na pagina da grill-tela
        expect(await quadro(ui)).toMatch(new RegExp(`^${sobre}(  .*)?\\n${titulo}(  .*)?\\n\\[ Resumo \\]  \\[ Grill \\].*\\n━+\\n`))
        expect(await quadro(ui)).not.toMatch(/❯▁/)
        expect((await ui.find({ type: 'Text', text: new RegExp(`^${sobre}$`) }))?.props.color).toBe('#d77757')
      }
    }
    // sem leva nem grill, o cabecalho e o da sessao, com o nome do projeto, tambem no repouso
    await conferir('Sessão', 'a')
    await marco({ marco: 'inicio', documento: 'doc' })
    await conferir('Leva', 'doc')
    expect(await quadro(ui)).toMatch(/^Leva {2}0s\ndoc {2}spec · em curso\n/)
  })

  test('a barra de abas: os nomes sem moldura e sem numero, as inativas apagadas e a ativa sublinhada em laranja, com os selos da Execucao e da Codigo', async ($, on) => {
    const { sessao, marco } = mundo($, on)
    on('process.run', ($, e) => {
      const a = e.argv.join(' ')
      const stdout = /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n'
        : /stash create/.test(a) ? 'abc123\n'
        : /diff --no-color --no-ext-diff abc123/.test(a)
          ? ['a.md', 'b.md', 'c.md'].map(c => `diff --git a/${c} b/${c}\n--- a/${c}\n+++ b/${c}\n@@ -1,1 +1,1 @@\n-a\n+b\n`).join('')
          : ''
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    await sessao()
    const ui = await $.ui.mount(PANE)
    const sublinhado = async () => (await ui.findAll({ type: 'Text', text: /^━+$/ }))
    const conferir = async (ativa: string, rotulo: string) => {
      const abas = (await ui.findAll({ type: 'Button' })).filter(b => String(b.key).startsWith('aba:'))
      expect(abas.every(b => b.props.plain === true && b.props.hotkey === undefined)).toBe(true)
      expect(abas.filter(b => !b.props.dimColor).map(b => b.key)).toEqual([`aba:${ativa}`])
      // um traco so, embaixo da ativa e da largura do nome
      const linhas = await sublinhado()
      expect(linhas.length).toBe(1)
      expect(linhas[0].props.color).toBe('#d77757')
      expect(linhas[0].text.length).toBe(rotulo.length)
    }
    await conferir('resumo', 'Resumo')
    // a aba Codigo aberta le o que a sessao mudou: a contagem vai ao lado do nome
    await naArvore(ui)
    await conferir('codigo', 'Git 3')
    // os verdes de total da leva, ao lado da Execucao
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    expect(await quadro(ui)).toMatch(/\n\[ Resumo \] {2}\[ Grill \] {2}\[ Execução 1\/2 \] {2}\[ Git 3 \] {2}\[ Uso \]\n/)
    await ui.press({ key: 'aba:grill' })
    await conferir('grill', 'Grill')
  })

  test('a barra de acao fica logo abaixo das abas: o grill aguardando leva a aba Grill, o alerta conta os demais e, sem nada a pedir, ela nao ocupa linha', async ($, on) => {
    const { marco, sessao } = mundo($, on, { 'grill:D:/ws/a:g1': { id: 'g1', pedido: 'grill parado', inicio: 0, perguntas: [{ id: 'q1', pergunta: 'Onde guardar o estado?', tema: 'Estado' }] } })
    on('classic.PermissionRequest', () => ({}) as never)
    await sessao()
    const ui = await $.ui.mount(PANE)
    // a linha logo abaixo do sublinhado da aba ativa
    const abaixoDasAbas = async () => /\n━+\n([^\n]*)/.exec(await quadro(ui))?.[1]
    // o grill com pergunta aguardando, fora da aba Grill: a barra diz o tema e leva a ela, onde nao aparece
    expect(await abaixoDasAbas()).toBe('o grill aguarda a sua resposta · Estado  [ Abrir Grill ]')
    await ui.press({ key: 'barra:grill' })
    expect(await abaixoDasAbas()).toBe('grill parado  [ Histórico ]')
    // a leva tira o grill da tela: sem nada a pedir, as abas dao direto no corpo
    await marco({ marco: 'inicio', documento: 'doc' })
    await ui.press({ key: 'aba:resumo' })
    expect(await abaixoDasAbas()).toBe('Fases')
    // o primeiro alerta, em vermelho, e quantos mais ha
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho' })
    await $.classic.PermissionRequest({ tool_name: 'Bash' } as never)
    expect(await abaixoDasAbas()).toBe('ticket 01 com portão vermelho · mais 1')
    expect((await ui.find({ type: 'Text', text: /^ticket 01 com portão vermelho/ }))?.props.color).toBe('#f7768e')
  })

  test('a aba que o estado guarda de antes das cinco (a tickets, a arquivos, a painel) cai na Resumo', async ($, on) => {
    // o $.state com a aba que a sessao de antes da atualizacao deixou
    let antiga = ''
    const valores = new Map<string, { value: unknown; version: number }>()
    on('state.get', ($, e) => ({ value: e.key === 'aba' ? { value: antiga, version: 1 } : (valores.get(e.key) ?? { value: undefined, version: 0 }) }) as never)
    on('state.set', ($, e) => {
      const version = (valores.get(e.key)?.version ?? 0) + 1
      valores.set(e.key, { value: e.value, version })
      return { value: { isSet: true, version } } as never
    })
    const { marco } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    const ui = await $.ui.mount(PANE)
    for (antiga of ['tickets', 'arquivos', 'painel']) {
      await ui.redraw()
      expect((await ui.findAll({ type: 'Button' })).filter(b => String(b.key).startsWith('aba:') && !b.props.dimColor).map(b => b.key)).toEqual(['aba:resumo'])
      expect(await ui.find({ type: 'Text', text: /^Fases$/ })).toBeDefined()
    }
  })

  test('a aba Execucao mostra cada ticket com o portao, os testes e os reparos; o ticket abre e fecha no clique e, aberto, mostra as notas do que entregou', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await ui.find({ type: 'Text', text: /^nenhuma leva neste workspace: os tickets aparecem quando o to-tickets publica$/ })).toBeDefined()

    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'ticket', ticket: '01' })
    await relogio.advance(segundos(30))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 1, testes: '3/4', notas: 'Pane com abas; o Code desenha o diff.' })
    await marco({ marco: 'ticket', ticket: '02' })

    expect(await ui.find({ type: 'Text', text: /^1 de 2 tickets verdes$/ })).toBeDefined()
    // sem onda nos tickets, um grupo so
    expect(await ui.find({ type: 'Text', text: /^Tickets$/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^Mod do painel / }))?.text).toMatch(/^Mod do painel {2,}1 reparo {2}3\/4 testes ✓$/)
    expect((await ui.find({ type: 'Text', text: /^1 reparo$/ }))?.props.color).toBe('#e0af68')
    expect((await ui.find({ type: 'Text', text: /^3\/4 testes ✓$/ }))?.props.color).toBe('#9ece6a')
    expect((await ui.find({ type: 'Text', text: /^Ferramenta faz_marco / }))?.text).toMatch(/^Ferramenta faz_marco {2,}em curso ◐$/)
    // fechado, o ticket nao mostra as notas: o botao dele, com a marca e o id, o abre e o fecha
    expect((await ui.find({ key: 'ticket:01' }))?.props.label).toBe('▸ 01')
    expect(await ui.find({ text: /Pane com abas/ })).toBeUndefined()
    await ui.press({ key: 'ticket:01' })
    expect((await ui.find({ key: 'ticket:01' }))?.props.label).toBe('▾ 01')
    expect(await quadro(ui)).toMatch(/Mod do painel {2,}1 reparo {2}3\/4 testes ✓\n30s\nPane com abas; o Code desenha o diff\.\n/)
    // dois abertos de uma vez, e o que ainda nao tem notas o diz
    await ui.press({ key: 'ticket:02' })
    expect(await ui.find({ type: 'Text', text: /^sem notas ainda$/ })).toBeDefined()
    await ui.press({ key: 'ticket:01' })
    expect((await ui.find({ key: 'ticket:01' }))?.props.label).toBe('▸ 01')
    expect(await ui.find({ text: /Pane com abas/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^sem notas ainda$/ })).toBeDefined()
  })

  test('a aba Execucao junta os tickets por onda, cada um com o agente dele (o modelo e, vivo, o estado e o Parar), o tempo contra o previsto, o custo e os tokens, e a conciliacao embaixo dos tickets da onda', async ($, on) => {
    const { relogio, marco } = mundo($, on)
    const { resposta } = transcript(on, relogio)
    const ids: Record<string, string> = { 'sonnet-01': 'a1', 'sonnet-02': 'a2' }
    on('tool.call', { tool: 'Agent' }, ($, e) => ({ result: { status: 'async_launched', agentId: ids[e.name] } }) as never)
    on('turn.complete', () => ({ text: '' }))
    const agente = (name: string) => $.tool.call({ tool: 'Agent', name, description: 'd', prompt: 'p', model: 'sonnet' } as never)
    // o agente de cada ticket marca o proprio ticket, de dentro dele
    const doAgente = (agentId: string, input: Record<string, unknown>) => $.tool.call({ tool: MARCO, agentId, ...input } as never)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', modo: 'sub-agents', previsao: 30, tickets: [{ id: '01', titulo: 'Mod do painel', previsao: 2, perfil: 'unidade', onda: 1 }, { id: '02', titulo: 'Ferramenta faz_marco', previsao: 1, perfil: 'unidade', onda: 2 }] })
    await marco({ marco: 'fase', fase: 'implement', modo: 'sub-agents' })
    await agente('sonnet-01')
    await doAgente('a1', { marco: 'ticket', ticket: '01' })
    resposta(560_000, 'a1')
    await relogio.advance(segundos(90))
    await doAgente('a1', { marco: 'portao', ticket: '01', portao: 'verde', testes: '3/3' })
    // Sonnet 5.5: 20k de saida a US$ 10, 0,5M lido a US$ 0,20 e 40k escritos no cache a 1,25 x US$ 2
    await $.turn.complete({
      answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', agentId: 'a1',
      usage: { model: 'claude-sonnet-5-5', input_tokens: 0, output_tokens: 20_000, cache_read_input_tokens: 500_000, cache_creation_input_tokens: 40_000 },
    } as never)
    await marco({ marco: 'item', item: 'Conciliação 1' })
    await relogio.advance(segundos(20))
    await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde', detalhe: '1/1' })
    await agente('sonnet-02')
    await doAgente('a2', { marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(90))

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    const q = await quadro(ui)
    // o topo: os verdes e a previsao da leva
    expect(q).toMatch(/\n1 de 2 tickets verdes\n11% do previsto · 3m20s de ≈30m\n/)
    // a onda 1: o ticket verde, com o modelo do agente que o fechou, o tempo contra o previsto, o custo e os tokens do turno dele; a conciliacao dela embaixo
    expect(q).toMatch(/\nOnda 1\n\[ ▸ 01 \] {2}Mod do painel {2,}3\/3 testes ✓\nsonnet-5-5 {2}1m30s de ≈2m · 75% {2}US\$ 0,40 {2}560,0k tokens\nConciliação 1 {2,}1\/1 ✓ {2,}20s\nOnda 2\n/)
    // a onda 2: o ticket em curso, com o agente vivo dele: o estado, o tempo que ja passou do previsto, em amarelo, e o Parar
    expect(q).toMatch(/\nOnda 2\n\[ ▸ 02 \] {2}Ferramenta faz_marco {2,}em curso ◐\nsonnet {2}rodando {2}1m30s de ≈1m · 150% {2}\[ Parar \]$/)
    expect((await ui.find({ type: 'Text', text: /^1m30s de ≈1m · 150%$/ }))?.props.color).toBe('#e0af68')
    expect((await ui.find({ type: 'Text', text: /^1m30s de ≈2m · 75%$/ }))?.props.color).toBe('#c0caf5')
    expect((await ui.findAll({ type: 'Button' })).filter(b => b.key === 'agente:parar:a2')).toHaveLength(1)
    // os agentes dos tickets nao se repetem fora deles
    expect(await ui.find({ type: 'Text', text: /^Fora dos tickets$/ })).toBeUndefined()
  })

  test('a aba Execucao mostra os tokens do ticket do inline e de cada item: os do transcript da sessao entre o marco que abre e o do portao, com os sub-agentes fora dos tickets', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta, pedidos } = transcript(on, relogio)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    // a resposta de antes do ticket nao e de nenhum
    resposta(5000)
    await relogio.advance(segundos(1))
    const comeco = relogio.now()
    await marco({ marco: 'ticket', ticket: '01' })
    resposta(1200)
    // o sub-agente que nao marcou ticket trabalha para o que esta aberto
    resposta(300, 'explorador')
    await relogio.advance(segundos(5))
    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho' })
    // o reparo logo em seguida abre outro trecho, e o ticket mede a uniao dos dois
    await marco({ marco: 'ticket', ticket: '01' })
    resposta(500)
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 1 })
    expect(pedidos.at(-1)!.consultas).toEqual([{ chave: 'ticket:01', fora: [], janelas: [[comeco, comeco + segundos(5)], [comeco + segundos(5), comeco + segundos(5)]] }])
    await relogio.advance(segundos(1))
    // sem resposta nenhuma entre os dois marcos, o ticket fica sem a contagem
    await marco({ marco: 'ticket', ticket: '02' })
    await marco({ marco: 'portao', ticket: '02', portao: 'verde' })
    await relogio.advance(segundos(1))
    resposta(700)
    await relogio.advance(segundos(1))
    await marco({ marco: 'fase', fase: 'revisao' })
    await marco({ marco: 'item', item: 'Standards' })
    resposta(40_000, 'revisor')
    resposta(2500)
    await relogio.advance(segundos(9))
    await marco({ marco: 'item', item: 'Standards', portao: 'verde', detalhe: '2 achados' })
    // o item que chega ja com o portao, sem resposta no tempo dele, fica sem a contagem
    await marco({ marco: 'item', fase: 'correcoes', item: 'Ajustes', portao: 'verde' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    const q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}1 reparo {2}✓\n5s {2}2,0k tokens\n/)
    expect(q).toMatch(/02 \] {2}Ferramenta faz_marco {2,}✓\n0s\n/)
    expect(q).toMatch(/\nRevisão · 42,5k tokens\nStandards {2,}2 achados ✓ {2}42,5k tokens {2,}9s\n/)
    expect(q).toMatch(/\nAjustes {2,}✓ {2,}0s$/)
  })

  test('os tokens do ticket que um sub-agente marca sao os do transcript dele, mesmo no inline, e o fechamento refaz a medida com os de depois do portao; as respostas dele ficam fora do item aberto ao mesmo tempo', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta, pedidos } = transcript(on, relogio)
    on('turn.complete', () => ({ text: '' }))
    const doAgente = (agentId: string, input: Record<string, unknown>) => $.tool.call({ tool: MARCO, agentId, ...input } as never)
    const turno = (agentId: string, model: string, saida: number) =>
      $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', agentId, usage: { model, input_tokens: 0, output_tokens: saida, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await doAgente('a1', { marco: 'ticket', ticket: '01' })
    await doAgente('a2', { marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(1))
    // a conciliacao aberta enquanto os agentes dos tickets trabalham: as respostas deles sao dos tickets
    await marco({ marco: 'item', item: 'Conciliação 1' })
    resposta(8000, 'a2')
    resposta(1500)
    resposta(20_000, 'a1')
    await relogio.advance(segundos(1))
    await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde' })
    await doAgente('a1', { marco: 'portao', ticket: '01', portao: 'verde' })
    // o ticket do agente e o arquivo dele, sem janela: a primeira resposta vem antes do marco ticket
    expect(pedidos.at(-1)!.consultas).toEqual([{ chave: 'ticket:01', agentes: ['a1'] }])
    // o turno que termina depois do portao: o custo soma na hora, os tokens so no fechamento; o modelo
    // fora da tabela de precos nao soma custo
    resposta(4000, 'a1')
    await turno('a1', 'claude-sonnet-5-5', 20_000)
    await turno('a1', 'claude-sonnet-5-5', 4_000)
    await turno('a2', 'modelo-novo', 8_000)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    let q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}✓\n2s {2}US\$ 0,24 {2}20,0k tokens\n/)
    // o ticket em curso fica sem contagem ao vivo
    expect(q).toMatch(/02 \] {2}Ferramenta faz_marco {2,}em curso ◐\n2s\n/)
    expect(q).toMatch(/\nConciliação 1 {2,}✓ {2}1,5k tokens {2,}1s$/)
    await marco({ marco: 'fechamento' })
    await ui.redraw()
    q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}✓\n2s {2}US\$ 0,24 {2}24,0k tokens\n/)
    expect(pedidos.at(-1)!.consultas.map(c => c.chave)).toEqual(['ticket:01', 'item:implement:Conciliação 1', 'fase:implement'])
    // o fechamento de novo, com a leva fechada, so refaz os tokens: o tempo da leva nao anda
    const fechada = q.match(/Leva · inline  (\S+)/)?.[1]
    resposta(6000, 'a1')
    await relogio.advance(segundos(30))
    await marco({ marco: 'fechamento' })
    await ui.redraw()
    q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}✓\n2s {2}US\$ 0,24 {2}30,0k tokens\n/)
    expect(q.match(/Leva · inline  (\S+)/)?.[1]).toBe(fechada)
  })

  test('no inline, o ticket que o sub-agente abre e a sessao fecha guarda os tokens do agente, sem os do laco principal', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta } = transcript(on, relogio)
    on('turn.complete', () => ({ text: '' }))
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await $.tool.call({ tool: MARCO, agentId: 'a1', marco: 'ticket', ticket: '01' } as never)
    // o que o laco principal gasta enquanto o agente roda nao e do ticket
    resposta(9000)
    resposta(20_000, 'a1')
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', agentId: 'a1', usage: { model: 'claude-sonnet-5-5', input_tokens: 0, output_tokens: 20_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never)
    // o agente parou sem marcar: a sessao marca o portao vermelho dele
    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/01 \] {2}Mod do painel {2,}✗\n0s {2}US\$ 0,20 {2}20,0k tokens\n/)
  })

  test('os itens que rodam juntos na fase ficam sem os tokens de cada um, e o titulo do cartao mostra o total da fase, sem contar dobrado o que os dois dividiram', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta, pedidos } = transcript(on, relogio)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await marco({ marco: 'fase', fase: 'revisao' })
    await relogio.advance(segundos(1))
    const comeco = relogio.now()
    // os dois eixos da revisao abrem juntos, cada um no sub-agente dele
    await marco({ marco: 'item', item: 'Standards' })
    resposta(1000)
    await marco({ marco: 'item', item: 'Spec' })
    resposta(40_000, 'r1')
    resposta(30_000, 'r2')
    await relogio.advance(segundos(60))
    await marco({ marco: 'item', item: 'Standards', portao: 'verde', detalhe: '6 achados' })
    resposta(6500, 'r2')
    await relogio.advance(segundos(30))
    await marco({ marco: 'item', item: 'Spec', portao: 'verde', detalhe: '2 achados' })
    // o total da fase e a uniao das janelas dos itens fechados: o que os dois dividiram conta uma vez
    expect(pedidos.at(-1)!.consultas).toEqual([
      { chave: 'item:revisao:Spec', fora: [], janelas: [[comeco, comeco + segundos(90)]] },
      { chave: 'fase:revisao', fora: [], janelas: [[comeco, comeco + segundos(60)], [comeco, comeco + segundos(90)]] },
    ])
    await relogio.advance(segundos(1))
    // o que vem depois do ultimo portao nao e da fase
    resposta(5000)
    await relogio.advance(segundos(1))
    // as correcoes, com um item so: o total da fase e o dele
    await marco({ marco: 'fase', fase: 'correcoes' })
    await marco({ marco: 'item', item: 'Ajustes' })
    resposta(2500)
    await marco({ marco: 'item', item: 'Ajustes', portao: 'verde' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    const q = await quadro(ui)
    expect(q).toMatch(/\nRevisão · 77,5k tokens\nStandards {2,}6 achados ✓ {2,}1m00s\nSpec {2,}2 achados ✓ {2,}1m30s\n/)
    expect(q).toMatch(/\nCorreções · 2,5k tokens\nAjustes {2,}✓ {2}2,5k tokens {2,}0s$/)
  })

  test('no inline, o reparo que vem depois de outro ticket mede so os trechos em que o ticket esteve aberto: o ticket do meio fica fora da conta do primeiro', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta, pedidos } = transcript(on, relogio)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await relogio.advance(segundos(1))
    const t0 = relogio.now()
    await marco({ marco: 'ticket', ticket: '01' })
    resposta(1000)
    await relogio.advance(segundos(2))
    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho' })
    await relogio.advance(segundos(1))
    await marco({ marco: 'ticket', ticket: '02' })
    resposta(7000)
    await relogio.advance(segundos(3))
    await marco({ marco: 'portao', ticket: '02', portao: 'verde' })
    await relogio.advance(segundos(1))
    await marco({ marco: 'ticket', ticket: '01' })
    resposta(500)
    await relogio.advance(segundos(2))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 1 })
    expect(pedidos.at(-1)!.consultas).toEqual([{ chave: 'ticket:01', fora: [], janelas: [[t0, t0 + segundos(2)], [t0 + segundos(7), t0 + segundos(9)]] }])
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    const q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}1 reparo {2}✓\n9s {2}1,5k tokens\n/)
    expect(q).toMatch(/02 \] {2}Ferramenta faz_marco {2,}✓\n3s {2}7,0k tokens(\n|$)/)
  })

  test('o item que a sessao poe em espera fecha o trecho dele, e a volta abre outro: o que o laco principal gasta na espera fica fora; o marco repetido com o trecho aberto nao abre outro', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta, pedidos } = transcript(on, relogio)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'sub-agents' })
    await relogio.advance(segundos(1))
    const t0 = relogio.now()
    await marco({ marco: 'item', item: 'Conciliação 1' })
    resposta(1000)
    await relogio.advance(segundos(4))
    await marco({ marco: 'item', item: 'Conciliação 1', detalhe: '1/2' })
    await relogio.advance(segundos(6))
    // a conciliacao espera o ticket seguinte: o que o laco principal gasta ate ele pousar nao e dela
    await marco({ marco: 'item', item: 'Conciliação 1', espera: true, detalhe: 'esperando 02' })
    await relogio.advance(segundos(1))
    resposta(90_000)
    await relogio.advance(segundos(300))
    await marco({ marco: 'item', item: 'Conciliação 1' })
    resposta(1500)
    await relogio.advance(segundos(5))
    await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde', detalhe: '2/2' })
    const janelas = [[t0, t0 + segundos(10)], [t0 + segundos(311), t0 + segundos(316)]]
    expect(pedidos.at(-1)!.consultas).toEqual([{ chave: 'item:implement:Conciliação 1', fora: [], janelas }, { chave: 'fase:implement', fora: [], janelas }])
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/\nConciliação 1 {2,}2\/2 ✓ {2}2,5k tokens {2,}15s$/)
  })

  test('a leva gravada sem os trechos mede o ticket e o item como antes, do inicio ao fim, e o trecho novo soma a eles', async ($, on) => {
    // o ticket 01 fechado, o 02 em curso e a conciliacao em espera desde 5 s, todos sem trechos
    const tickets = [
      { id: '01', titulo: 'Mod do painel', estado: 'verde', inicioEm: 0, fimEm: segundos(1) },
      { id: '02', titulo: 'Ferramenta faz_marco', estado: 'em-curso', inicioEm: segundos(2) },
    ]
    const itens = [{ fase: 'implement', titulo: 'Conciliação 1', estado: 'em-curso', inicioEm: segundos(2), esperaDesde: segundos(5) }]
    const leva = { documento: 'doc', fase: 'implement', fases: ['spec', 'implement'], entradas: {}, inicio: 0, tickets, itens, sujos: [], fechada: false, modo: 'inline' }
    const { marco, sessao, relogio } = mundo($, on, { 'leva:D:/ws/a': leva })
    const { pedidos } = transcript(on, relogio)
    await relogio.advance(segundos(60))
    await sessao()
    await marco({ marco: 'portao', ticket: '02', portao: 'verde' })
    expect(pedidos.at(-1)!.consultas).toEqual([{ chave: 'ticket:02', fora: [], janelas: [[segundos(2), segundos(60)]] }])
    await marco({ marco: 'item', item: 'Conciliação 1' })
    await relogio.advance(segundos(1))
    await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde' })
    expect(pedidos.at(-1)!.consultas[0]).toEqual({ chave: 'item:implement:Conciliação 1', fora: [], janelas: [[segundos(2), segundos(5)], [segundos(60), segundos(61)]] })
    await marco({ marco: 'fechamento' })
    expect(pedidos.at(-1)!.consultas[0]).toEqual({ chave: 'ticket:01', fora: [], janelas: [[0, segundos(1)]] })
  })

  test('o script dos tokens que falha deixa o ticket e o item sem tokens, e o marco segue sem erro', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta, falhar } = transcript(on, relogio)
    falhar()
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await marco({ marco: 'ticket', ticket: '01' })
    resposta(4000)
    await relogio.advance(segundos(2))
    expect(JSON.stringify(await marco({ marco: 'portao', ticket: '01', portao: 'verde' }))).toContain('marco registrado')
    await marco({ marco: 'item', item: 'Conciliação 1' })
    resposta(1000)
    expect(JSON.stringify(await marco({ marco: 'item', item: 'Conciliação 1', portao: 'verde' }))).toContain('marco registrado')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    const q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}✓\n2s\n/)
    expect(q).not.toMatch(/tokens/)
  })

  test('a leva que atravessa a troca de sessao mede os tokens nos transcripts das duas: o ticket que andou nas duas soma o de cada uma', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { marco, sessao, relogio } = mundo($, on)
    const t = transcript(on, relogio)
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await marco({ marco: 'ticket', ticket: '01' })
    t.resposta(4000)
    await relogio.advance(segundos(1))
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    await relogio.advance(segundos(1))
    await marco({ marco: 'ticket', ticket: '02' })
    t.resposta(9000)
    await relogio.advance(segundos(1))
    // a sessao nova, pelo /clear ou pela retomada, grava noutro transcript
    novaSessao()
    t.sessao('s2')
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    t.resposta(500)
    await relogio.advance(segundos(1))
    await marco({ marco: 'portao', ticket: '02', portao: 'verde' })
    expect(t.pedidos.at(-1)!.sessoes).toEqual(['s1', 's2'])
    await marco({ marco: 'fase', fase: 'revisao' })
    await marco({ marco: 'item', item: 'Standards' })
    t.resposta(700)
    await relogio.advance(segundos(3))
    await marco({ marco: 'item', item: 'Standards', portao: 'verde' })
    const ui = await $.ui.mount(PANE)
    // o estado simulado nao avisa quem le: o teste redesenha depois da troca
    await ui.press({ key: 'aba:execucao' })
    await ui.redraw()
    const q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}✓\n1s {2}4,0k tokens\n/)
    expect(q).toMatch(/02 \] {2}Ferramenta faz_marco {2,}✓\n2s {2}9,5k tokens\n/)
    expect(q).toMatch(/\nStandards {2,}✓ {2}700 tokens {2,}3s$/)
  })

  test('a leva gravada pelo plugin 1.25.0, sem as sessoes, guarda no fechamento os tokens que o transcript desta sessao nao alcanca, e a medida cortada (null) segue sem tokens', async ($, on) => {
    const tickets = [
      { id: '01', titulo: 'Mod do painel', estado: 'verde', inicioEm: 0, fimEm: segundos(1), tokens: 4000, tokensInicio: undefined },
      { id: '02', titulo: 'Ferramenta faz_marco', estado: 'verde', inicioEm: segundos(1), fimEm: segundos(2), tokens: null },
    ]
    const leva = { documento: 'doc', fase: 'qualidade', fases: ['spec', 'implement', 'qualidade'], entradas: {}, inicio: 0, tickets, sujos: [], fechada: false, modo: 'inline' }
    const { marco, sessao, relogio } = mundo($, on, { 'leva:D:/ws/a': leva })
    const { resposta, pedidos } = transcript(on, relogio)
    await relogio.advance(segundos(60))
    await sessao()
    resposta(900)
    await marco({ marco: 'fechamento' })
    expect(pedidos.at(-1)!.sessoes).toEqual(['s1'])
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    const q = await quadro(ui)
    expect(q).toMatch(/01 \] {2}Mod do painel {2,}✓\n1s {2}4,0k tokens\n/)
    expect(q).toMatch(/02 \] {2}Ferramenta faz_marco {2,}✓\n1s$/)
  })

  test('os tickets abertos na aba Execucao atravessam o /clear e o /resume', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { marco, sessao, clear } = mundo($, on)
    on('classic.SessionStart', () => ({}) as never)
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', notas: 'Pane com abas.' })
    const ui = await $.ui.mount(PANE)
    // o estado simulado nao avisa quem le: o teste redesenha depois de cada troca
    await ui.press({ key: 'aba:execucao' })
    await ui.redraw()
    await ui.press({ key: 'ticket:01' })
    await ui.redraw()
    const antes = await quadro(ui)
    expect(antes).toMatch(/\[ ▾ 01 \][\s\S]*\nPane com abas\.\n\[ ▸ 02 \]/)

    await clear()
    novaSessao()
    await $.classic.SessionStart({ source: 'clear' } as never)
    await ui.redraw()
    expect(await quadro(ui)).toBe(antes)

    await $.session.end({ reason: 'resume', sessionId: 's', resume: { id: 's' } } as never)
    novaSessao()
    await $.classic.SessionStart({ source: 'resume' } as never)
    await ui.redraw()
    expect(await quadro(ui)).toBe(antes)
  })

  test('a aba Uso soma os tokens de cada turno por modelo e por agente, desde o inicio da leva', async ($, on) => {
    const { marco } = mundo($, on)
    on('turn.complete', () => ({ text: '' }))
    on('tool.call', { tool: 'Agent' }, () => ({
      result: { status: 'completed', agentId: 'ag1', resolvedModel: 'claude-sonnet-5-5', totalDurationMs: 1000 },
    }) as never)
    const turno = (model: string, entrada: number, saida: number, lido: number, criado: number, agentId?: string) =>
      $.turn.complete({
        answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', ...(agentId ? { agentId } : {}),
        usage: { model, input_tokens: entrada, output_tokens: saida, cache_read_input_tokens: lido, cache_creation_input_tokens: criado },
      } as never)

    // o turno de antes da leva fica fora: o inicio zera a conta
    await turno('claude-opus-5-5', 999, 1, 0, 0)
    await marco({ marco: 'inicio', documento: 'doc' })
    await turno('claude-opus-5-5', 1000, 200, 30000, 0)
    await turno('claude-opus-5-5', 500, 300, 0, 1500)
    await $.tool.call({ tool: 'Agent', name: 'sonnet-review', description: 'r', prompt: 'p', model: 'sonnet' } as never)
    await turno('claude-sonnet-5-5', 2500, 1000, 0, 0, 'ag1')

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:uso' })
    expect(await ui.find({ type: 'Text', text: /^doc$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^37,0k$/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^opus-5-5 / }))?.text).toMatch(/^opus-5-5\s+91%\s+1,5k\s+500\s+31,5k$/)
    expect((await ui.find({ type: 'Text', text: /^sonnet-5-5 / }))?.text).toMatch(/^sonnet-5-5\s+9%\s+2,5k\s+1,0k\s+0$/)
    expect((await ui.find({ type: 'Text', text: /^sessão principal/ }))?.text).toMatch(/\sopus-5-5\s+33,5k$/)
    expect((await ui.find({ type: 'Text', text: /^sonnet-review/ }))?.text).toMatch(/\ssonnet-5-5\s+3,5k$/)
  })

  test('o bloco Uso do Resumo mostra, depois do custo, o total de tokens e a parte em cache, e a aba Uso os em cache embaixo do total', async ($, on) => {
    const { marco, usar } = mundo($, on)
    on('turn.complete', () => ({ text: '' }))
    const turno = (saida: number, lido: number, criado: number, agentId?: string) =>
      $.turn.complete({
        answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', ...(agentId ? { agentId } : {}),
        usage: { model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: saida, cache_read_input_tokens: lido, cache_creation_input_tokens: criado },
      } as never)
    usar({ cost: { usd: 1.5 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.session.measure({ context: { window: 200000 }, rateLimits: [], cost: { usd: 2.75 }, changed: ['cost'] } as never)
    const ui = await $.ui.mount(PANE)
    // sem turno medido ainda, so o custo
    expect(await quadro(ui)).toMatch(/\n\[ Uso \] {2}US\$ 1,25/)
    expect(await quadro(ui)).not.toMatch(/em cache/)
    // o cache soma o lido e o escrito, como a coluna cache da tabela por modelo
    await turno(200, 30000, 0)
    await turno(1300, 0, 1500, 'ag1')
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\n\[ Uso \] {2}US\$ 1,25 · 35,0k tokens · 90% em cache/)
    await ui.press({ key: 'aba:uso' })
    expect(await quadro(ui)).toMatch(/\nTokens desde o início da leva +35,0k\n +31,5k em cache · 90%\nCusto da leva 1 modelo · 2 agentes +US\$ 1,25\n/)
  })

  test('sem custo medido, a aba Uso mostra os em cache embaixo do total de tokens', async ($, on) => {
    const { marco } = mundo($, on)
    on('turn.complete', () => ({ text: '' }))
    // a sessao nao mede custo: a leva fica sem ele
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.turn.complete({
      answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer',
      usage: { model: 'claude-opus-5-5', input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 30000, cache_creation_input_tokens: 0 },
    } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:uso' })
    const q = await quadro(ui)
    expect(q).not.toContain('Custo da leva')
    expect(q).toMatch(/\nTokens desde o início da leva +31,2k\n +30,0k em cache · 96%\n/)
  })

  test('a aba Uso mostra o custo medido da leva, a janela de 5 h e o contexto; o historico guarda o custo', async ($, on) => {
    const { marco, usar, relogio } = mundo($, on)
    const medir = (usd: number, rateLimits: unknown[], percent = 45) =>
      $.session.measure({ context: { window: 200000, tokens: 90000, percent }, rateLimits, cost: { usd }, changed: ['cost'] } as never)
    const cincoHoras = (percentUsed: number) => ({ kind: 'five_hour', percentUsed, resetsAt: new Date(relogio.now() + 100 * 60000).toISOString() })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:uso' })

    // o custo da leva e o da sessao menos o que ela tinha no inicio
    usar({ cost: { usd: 1.5 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    await medir(2.75, [cincoHoras(62), { kind: 'seven_day', percentUsed: 10 }])
    expect((await ui.find({ type: 'Text', text: /^Custo da leva / }))?.text).toMatch(/^Custo da leva 0 modelos · 0 agentes\s+US\$ 1,25$/)
    expect(await ui.find({ type: 'Text', text: /^Janela de 5 h 62% · reseta em 1h40 · Contexto 45%$/ })).toBeDefined()

    // chave de API: sem janela, so o contexto
    await medir(2.75, [], 50)
    expect(await ui.find({ type: 'Text', text: /^Contexto 50%$/ })).toBeDefined()
    expect(await ui.find({ text: /5 h/ })).toBeUndefined()

    // o fechamento le o custo de agora e a linha do historico o mostra
    usar({ cost: { usd: 3 } })
    await marco({ marco: 'fechamento' })
    await ui.press({ key: 'aba:resumo' })
    expect((await ui.find({ type: 'Text', text: /^doc · / }))?.text).toMatch(/ · US\$ 1,50 · /)
  })

  test('o portao repetido com o mesmo estado guarda o fim do primeiro: o reenvio da sessao no fim do workflow nao estica o tempo', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'workflow' })
    // o agente do workflow marca o proprio ticket, de dentro dele
    const doAgente = (input: Record<string, unknown>) => $.tool.call({ tool: MARCO, agentId: 'a1', ...input } as never)
    await doAgente({ marco: 'ticket', ticket: '01' })
    await relogio.advance(segundos(60))
    await doAgente({ marco: 'portao', ticket: '01', portao: 'verde' })
    await relogio.advance(segundos(300))
    // a sessao reenvia no fim: o fim fica o do agente, e o que veio novo entra
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', testes: '4/4', notas: 'do relatorio' })
    // o vermelho que vira verde e um fim novo
    await doAgente({ marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(30))
    await doAgente({ marco: 'portao', ticket: '02', portao: 'vermelho' })
    await relogio.advance(segundos(30))
    await marco({ marco: 'portao', ticket: '02', portao: 'verde', reparos: 1 })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/01 \] {2}Mod do painel {2,}4\/4 testes ✓\n1m00s\n/)
    expect(await quadro(ui)).toMatch(/02 \] {2}Ferramenta faz_marco {2,}1 reparo {2}✓\n1m00s$/)
  })

  test('no inline, o ticket mostra ao lado do tempo o custo da sessao entre o marco ticket e o portao; nos modos paralelos, nada', async ($, on) => {
    const { marco, usar, relogio } = mundo($, on)
    usar({ cost: { usd: 1 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    usar({ cost: { usd: 1.1 } })
    await marco({ marco: 'ticket', ticket: '01' })
    await relogio.advance(segundos(60))
    usar({ cost: { usd: 1.3 } })
    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho' })
    // o reparo soma desde o primeiro inicio do ticket, como o tempo
    usar({ cost: { usd: 1.5 } })
    await marco({ marco: 'ticket', ticket: '01' })
    usar({ cost: { usd: 1.52 } })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 1 })
    await marco({ marco: 'ticket', ticket: '02' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/01 \] {2}Mod do painel {2,}1 reparo {2}✓\n1m00s {2}US\$ 0,42\n/)
    expect(await quadro(ui)).toMatch(/02 \] {2}Ferramenta faz_marco {2,}em curso ◐\n0s$/)

    // nos modos paralelos os tickets correm juntos: nenhum custo
    await marco({ marco: 'inicio', documento: 'outra' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'sub-agents' })
    await marco({ marco: 'ticket', ticket: '01' })
    usar({ cost: { usd: 2 } })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    expect(await ui.find({ text: /US\$/ })).toBeUndefined()
  })

  test('no workflow, o ticket mostra o custo dos turnos do agente que o marcou, pelos tokens e o preco do modelo, e os tokens do transcript dele; o laco principal fica fora, e o modelo sem preco nao soma custo', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const { resposta } = transcript(on, relogio)
    on('turn.complete', () => ({ text: '' }))
    const turno = (model: string, entrada: number, saida: number, lido: number, criado: number, agentId?: string) =>
      $.turn.complete({
        answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', ...(agentId ? { agentId } : {}),
        usage: { model, input_tokens: entrada, output_tokens: saida, cache_read_input_tokens: lido, cache_creation_input_tokens: criado },
      } as never)
    const doAgente = (agentId: string, input: Record<string, unknown>) => $.tool.call({ tool: MARCO, agentId, ...input } as never)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'workflow' })
    await doAgente('a1', { marco: 'ticket', ticket: '01' })
    await doAgente('a2', { marco: 'ticket', ticket: '02' })
    resposta(1_110_000, 'a1')
    resposta(1_000_000, 'a1')
    resposta(560_000, 'a2')
    resposta(1_000_000)
    await relogio.advance(segundos(60))
    await doAgente('a1', { marco: 'portao', ticket: '01', portao: 'verde' })
    await doAgente('a2', { marco: 'portao', ticket: '02', portao: 'verde' })
    // Opus 5.5: 0,1M de entrada a US$ 4, 10k de saida a US$ 20 e 1M lido do cache a US$ 0,20
    await turno('claude-opus-5-5', 100_000, 10_000, 1_000_000, 0, 'a1')
    // Sonnet 5.5: 20k de saida a US$ 10, 0,5M lido a US$ 0,20 e 40k escritos no cache a 1,25 x US$ 2
    await turno('claude-sonnet-5-5', 0, 20_000, 500_000, 40_000, 'a2')
    // o laco principal nao entra no ticket; o agente de modelo sem preco entra so nos tokens
    await turno('claude-opus-5-5', 1_000_000, 0, 0, 0)
    await turno('modelo-sem-preco', 1_000_000, 0, 0, 0, 'a1')
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/01 \] {2}Mod do painel {2,}✓\n1m00s {2}US\$ 0,80 {2}2,1M tokens\n/)
    expect(await quadro(ui)).toMatch(/02 \] {2}Ferramenta faz_marco {2,}✓\n1m00s {2}US\$ 0,40 {2}560,0k tokens$/)
  })

  test('o item da revisao, das correcoes e da qualidade que rodou sozinho mostra o custo antes do tempo, e o titulo do cartao o total da fase; os que se cruzam, so o total', async ($, on) => {
    const { marco, usar, relogio } = mundo($, on)
    usar({ cost: { usd: 1 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    // em qualquer modo: os eixos da revisao rodam juntos, e o custo da sessao mede os dois
    await marco({ marco: 'fase', fase: 'implement', modo: 'sub-agents' })
    await marco({ marco: 'fase', fase: 'revisao' })
    usar({ cost: { usd: 1.1 } })
    await marco({ marco: 'item', item: 'Standards' })
    await marco({ marco: 'item', item: 'Spec' })
    await relogio.advance(segundos(60))
    usar({ cost: { usd: 1.5 } })
    await marco({ marco: 'item', item: 'Standards', portao: 'verde', detalhe: '6 achados' })
    usar({ cost: { usd: 1.9 } })
    await marco({ marco: 'item', item: 'Spec', portao: 'verde', detalhe: '2 achados' })
    await marco({ marco: 'fase', fase: 'correcoes' })
    await marco({ marco: 'item', item: 'Achados da revisão' })
    await relogio.advance(segundos(30))
    usar({ cost: { usd: 3.15 } })
    await marco({ marco: 'item', item: 'Achados da revisão', portao: 'verde', detalhe: '7 aplicados' })
    await marco({ marco: 'fase', fase: 'qualidade' })
    // o que chega ja com o portao nao abriu: nao tem de onde contar
    await marco({ marco: 'item', item: 'Testes', portao: 'verde', detalhe: '111/111' })
    // o que chegou com o portao e reabriu em curso conta da reabertura
    await marco({ marco: 'item', item: 'Build', portao: 'vermelho' })
    await marco({ marco: 'item', item: 'Build' })
    usar({ cost: { usd: 3.4 } })
    await marco({ marco: 'item', item: 'Build', portao: 'verde' })

    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await ui.find({ type: 'Text', text: /^Revisão · US\$ 0,80$/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^Standards/ }))?.text).toMatch(/^Standards\s+6 achados ✓\s+1m00s$/)
    expect((await ui.find({ type: 'Text', text: /^Spec\b/ }))?.text).toMatch(/^Spec\s+2 achados ✓\s+1m00s$/)
    expect(await ui.find({ type: 'Text', text: /^Correções · US\$ 1,25$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/Achados da revisão {2,}7 aplicados ✓ {2}US\$ 1,25 {2,}30s/)
    expect(await ui.find({ type: 'Text', text: /^Qualidade · US\$ 0,25$/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^Testes/ }))?.text).not.toMatch(/US\$/)
    expect(await quadro(ui)).toMatch(/Build {2,}✓ {2}US\$ 0,25/)
  })

  test('a retomada numa sessao nova tira o custo do ticket em curso, que nao sai errado nem negativo', async ($, on) => {
    const { marco, usar, sessao } = mundo($, on)
    const medir = (usd: number) => $.session.measure({ context: { window: 200000 }, rateLimits: [], cost: { usd }, changed: ['cost'] } as never)
    usar({ cost: { usd: 1 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await medir(1.5)
    // o marco ticket le um custo depois da ultima medida, e a sessao morre sem medir de novo
    usar({ cost: { usd: 1.6 } })
    await marco({ marco: 'ticket', ticket: '01' })
    // a sessao nova recomeca o custo dela: o portao do ticket em curso sai sem custo
    usar({ cost: { usd: 0 } })
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    usar({ cost: { usd: 0.05 } })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).toMatch(/01 \] {2}Mod do painel {2,}✓\n\d+s\n/)
    expect(await quadro(ui)).not.toMatch(/US\$/)
  })

  test('a retomada numa sessao nova leva o custo dos itens para a base nova: o fechado guarda o dele, o em curso nao sai negativo', async ($, on) => {
    const { marco, usar, sessao, relogio } = mundo($, on)
    const medir = (usd: number) => $.session.measure({ context: { window: 200000 }, rateLimits: [], cost: { usd }, changed: ['cost'] } as never)
    usar({ cost: { usd: 1 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    await marco({ marco: 'fase', fase: 'revisao' })
    usar({ cost: { usd: 1.2 } })
    await marco({ marco: 'item', item: 'Standards' })
    usar({ cost: { usd: 1.5 } })
    await marco({ marco: 'item', item: 'Standards', portao: 'verde' })
    await relogio.advance(segundos(10))
    usar({ cost: { usd: 1.6 } })
    await marco({ marco: 'item', item: 'Spec' })
    await medir(1.7)
    // a sessao nova recomeca o custo dela: o Spec abriu a 1,60 da velha e fecha a 0,05 da nova
    usar({ cost: { usd: 0 } })
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    usar({ cost: { usd: 0.05 } })
    await marco({ marco: 'item', item: 'Spec', portao: 'verde' })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await quadro(ui)).not.toMatch(/US\$ -/)
    expect(await quadro(ui)).toMatch(/Standards {2,}✓ {2}US\$ 0,30/)
    expect(await quadro(ui)).toMatch(/Spec {2,}✓ {2}US\$ 0,15/)
    expect(await ui.find({ type: 'Text', text: /^Revisão · US\$ 0,55$/ })).toBeDefined()
  })

  test('a retomada numa sessao nova soma o custo das duas sessoes', async ($, on) => {
    const { marco, usar, sessao } = mundo($, on)
    const medir = (usd: number) => $.session.measure({ context: { window: 200000 }, rateLimits: [], cost: { usd }, changed: ['cost'] } as never)
    usar({ cost: { usd: 1 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    await medir(2)
    // a sessao nova recomeca o custo dela; o turno antes da retomada ja soma ao que a leva custou
    usar({ cost: { usd: 0 } })
    await sessao()
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:uso' })
    await medir(0.05)
    expect((await ui.find({ type: 'Text', text: /^Custo da leva / }))?.text).toMatch(/US\$ 1,05$/)
    usar({ cost: { usd: 0.2 } })
    await marco({ marco: 'inicio', documento: 'doc' })
    await medir(0.5)
    expect((await ui.find({ type: 'Text', text: /^Custo da leva / }))?.text).toMatch(/US\$ 1,50$/)
  })

  test('com a janela de 5 h em 90% ou mais, o implement com sub-agentes, a revisao ou as correcoes avisam uma vez por leva', async ($, on) => {
    const { marco, toasts } = mundo($, on)
    const janela = (percentUsed: number) =>
      $.session.measure({ context: { window: 200000 }, rateLimits: [{ kind: 'five_hour', percentUsed }], changed: ['rateLimits'] } as never)
    const avisos = () => toasts.filter(t => /sub-agentes dividem o limite/.test(t)).length

    await marco({ marco: 'inicio', documento: 'doc' })
    await janela(92)
    await marco({ marco: 'fase', fase: 'implement', modo: 'inline' })
    expect(avisos()).toBe(0)
    await marco({ marco: 'fase', fase: 'implement', modo: 'workflow' })
    expect(avisos()).toBe(1)
    await marco({ marco: 'fase', fase: 'revisao' })
    await marco({ marco: 'fase', fase: 'correcoes' })
    expect(avisos()).toBe(1)

    // a leva seguinte avisa de novo; abaixo de 90%, nao
    await marco({ marco: 'inicio', documento: 'outra' })
    await marco({ marco: 'fase', fase: 'revisao' })
    expect(avisos()).toBe(2)
    await marco({ marco: 'inicio', documento: 'terceira' })
    await janela(89)
    await marco({ marco: 'fase', fase: 'correcoes' })
    expect(avisos()).toBe(2)
  })

  testeDaFiles('a aba Codigo abre mostrando o que a sessao mudou desde o inicio: o topo com o repositorio, alterados de total e as linhas, o So alterados ligado e um diff aberto por vez, embaixo do arquivo', async ($, on) => {
    const { sessao } = mundo($, on)
    // o git do repositorio: o velho.txt ja estava solto no inicio e fica fora dos alterados
    const git = {
      diff: [
        'diff --git a/hooks/register.js b/hooks/register.js',
        'index 1111111..2222222 100644',
        '--- a/hooks/register.js',
        '+++ b/hooks/register.js',
        '@@ -10,3 +10,4 @@ export function register(on) {',
        ' const a = 1',
        '-const b = 2',
        '+const b = 3',
        '+const c = 4',
        ' const d = 5',
        '',
      ].join('\n'),
      soltos: ['velho.txt'],
    }
    const novo = (n: number) => ['diff --git a/novo.md b/novo.md', 'new file mode 100644', '--- /dev/null', '+++ b/novo.md', `@@ -0,0 +1,${n} @@`, ...Array.from({ length: n }, (_, i) => `+linha ${i}`), ''].join('\n')
    let linhasDoNovo = 0
    on('process.run', ($, e) => {
      const a = e.argv.join(' ')
      const saida = /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n'
        : /stash create/.test(a) ? 'abc123\n'
        : /ls-files --cached/.test(a) ? 'hooks/register.js\0'
        : /ls-files --others/.test(a) ? [...git.soltos, ...(linhasDoNovo ? ['novo.md'] : [])].map(c => `${c}\0`).join('')
        : /--no-index/.test(a) ? novo(linhasDoNovo)
        : /diff --name-only -z abc123/.test(a) ? 'hooks/register.js\0'
        : /diff .*abc123/.test(a) ? git.diff
        : ''
      return { value: { exitCode: /--no-index/.test(a) ? 1 : 0, stdout: saida, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'Write' }, () => ({ result: {} }) as never)
    const copias: string[] = []
    on('ui.copy', ($, e) => { copias.push(e.text); return { value: { isCopied: true } } as never })
    await sessao()

    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Button', text: /^Resumo$/ })).toBeDefined()
    await naArvore(ui)
    expect(await ui.find({ text: /▐▛███▜▌/ })).toBeUndefined()
    // o selo da aba e o topo contam o arquivo mudado, com as linhas dele; a sessao ja mudou um
    // arquivo, entao o So alterados vem ligado: so ele, na pasta aberta, com as linhas e a marca M
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\na {2}1 alterado de 2 arquivos {2}\+2 -1\n\[ ✓ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}\[ › register\.js \] {2}\+2 -1 {2}M$/)
    // ali a pasta vem aberta, e o clique a fecha
    expect(await ui.find({ type: 'Button', key: 'no:hooks/' })).toBeDefined()
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    // o velho.txt, solto desde antes, nao e alterado: so a arvore inteira o mostra, sem marca
    await ui.press({ key: 'arvore:alterados' })
    expect(await quadro(ui)).toMatch(/\n\[ Só alterados \]\n\[ {3}▸ hooks\/ \] {2}•\n {4}velho\.txt$/)
    expect(await ui.find({ key: 'no:hooks/' })).toBeDefined()
    await ui.press({ key: 'arvore:alterados' })
    expect(await ui.find({ text: /velho/ })).toBeUndefined()

    // clicar no arquivo abre o diff dele embaixo, no Code de diff, com o cabecalho do hunk, e a barra de acao fala dele
    await ui.press({ key: 'no:hooks/register.js' })
    expect(await quadro(ui)).toMatch(/\nhooks\/register\.js {2}\+2 -1 {2}\[ Copiar diff \] {2}\[ Descartar \]\n/)
    const code = await ui.find({ type: 'Code' })
    expect(code?.props.format).toBe('diff')
    expect(code?.props.source).toMatch(/^@@ -10,3 \+10,4 @@ export function register/)
    expect(await quadro(ui)).toMatch(/\[ ⌄ register\.js \] {2}\+2 -1 {2}M\n@@ -10,3 \+10,4 @@/)

    // a ferramenta que muda arquivo refaz a aba: o topo soma o novo; abrir o novo fecha o diff de
    // antes, e o arquivo novo e grande vira varios Code, cada um no limite do Code e com o
    // cabecalho recontado
    linhasDoNovo = 2000
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/novo.md', content: 'x' } as never)
    expect(await ui.find({ type: 'Button', text: /^Git 2$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\na {2}2 alterados de 3 arquivos {2}\+2002 -1\n/)
    await ui.press({ key: 'no:novo.md' })
    expect(await ui.find({ type: 'Button', text: /› register\.js/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\nnovo\.md {2}\+2000 -0 {2}\[ Copiar diff \] {2}\[ Descartar \]\n[\s\S]*\[ ⌄ novo\.md \] {2}\+2000 -0 {2}N\n@@ -0,0 /)
    const doNovo = await ui.findAll({ type: 'Code' })
    expect(doNovo.length).toBeGreaterThan(1)
    expect(doNovo.every(c => String(c.props.source).length <= 10000)).toBe(true)
    expect(doNovo[0].props.source).toMatch(/^@@ -0,0 \+1,\d+ @@\n\+linha 0\n/)
    const [, n] = /^@@ -0,0 \+1,(\d+) @@/.exec(String(doNovo[0].props.source)) ?? []
    expect(doNovo[1].props.source).toMatch(new RegExp(`^@@ -0,0 \\+${Number(n) + 1},\\d+ @@\\n\\+linha ${n}\\n`))
    // o diff para no teto de 1000 linhas, somadas nos Code, com o aviso embaixo deles; o Copiar diff leva o patch inteiro
    expect(doNovo.flatMap(c => String(c.props.source).split('\n')).length).toBe(1000)
    expect(await quadro(ui)).toMatch(/\n\+linha \d+\n {2}diff cortado em 1000 linhas, \d+ linhas ficaram de fora: o Copiar diff leva o patch inteiro$/)
    await ui.press({ key: 'diff:copiar:novo.md' })
    expect(copias).toEqual([novo(2000)])
  })

  // O git da arvore do projeto: os rastreados, os soltos (o que o .gitignore nao ignora) e os
  // apagados do working tree, cada um pelo seu ls-files, e os mudados desde a base da sessao (o
  // diff contra o abc123); o velho.txt ja estava solto no inicio. Com a ponta (def456) do branch da
  // leva, o rev-parse --verify o acha, e a arvore e o diff dele vem do `branch`.
  function repo(on: On, git = { rastreados: ['README.md', 'hooks/register.js', 'hooks/painel.test.ts', 'skills/faz/SKILL.md'], soltos: ['velho.txt'], apagados: [] as string[], mudados: [] as string[], diff: '', novos: {} as Record<string, string>, rodados: [] as string[], falha: false, ponta: '', branch: { arvore: [] as string[], novos: [] as string[], mudados: [] as string[], diff: '' } }) {
    on('process.run', ($, e) => {
      const a = e.argv.join(' ')
      // o Descartar: o clean e o restore ficam registrados, e falham com a falha ligada
      if (/ (clean|restore) /.test(a)) {
        git.rodados.push(a)
        return { value: { exitCode: git.falha ? 1 : 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
      }
      const lista = (l: string[]) => l.map(c => `${c}\0`).join('')
      const stdout = /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n'
        : /stash create/.test(a) ? 'abc123\n'
        : /ls-files --cached/.test(a) ? lista(git.rastreados)
        : /ls-files --others/.test(a) ? lista(git.soltos)
        : /ls-files --deleted/.test(a) ? lista(git.apagados)
        : /rev-parse --verify --quiet refs\/heads\/leva\/x$/.test(a) ? git.ponta
        : /ls-tree -r --name-only -z def456$/.test(a) ? lista(git.branch.arvore)
        : /diff --name-only -z --diff-filter=A abc123 def456$/.test(a) ? lista(git.branch.novos)
        : /diff --name-only -z abc123 def456$/.test(a) ? lista(git.branch.mudados)
        : /diff --no-color --no-ext-diff abc123 def456$/.test(a) ? git.branch.diff
        : /diff --name-only -z abc123/.test(a) ? lista(git.mudados)
        : /diff --no-color --no-ext-diff abc123/.test(a) ? git.diff
        : /--no-index/.test(a) ? (git.novos[e.argv.at(-1) ?? ''] ?? '')
        : ''
      const exitCode = /rev-parse --verify/.test(a) && !git.ponta ? 1 : 0
      return { value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    for (const tool of ['Write', 'Edit', 'Bash']) on('tool.call', { tool }, () => ({ result: {} }) as never)
    return { git }
  }

  // as cores: o nome do arquivo, a marca M do alterado e a N do novo
  const COR = { igual: '#c0caf5', mudado: '#e0af68', novo: '#9ece6a' }
  const corDe = async (ui: { find: (m: object) => Promise<{ props: Record<string, unknown> } | undefined> }, nome: RegExp) =>
    (await ui.find({ type: 'Text', text: nome }))?.props.color
  // as marcas da arvore, na ordem, cada uma com a cor
  const marcasDe = async (ui: { findAll: (m: object) => Promise<{ text: string; props: Record<string, unknown> }[]> }) =>
    (await ui.findAll({ type: 'Text', text: /^[NM✓]$/ })).map(m => [m.text, m.props.color])

  testeDaFiles('a aba Codigo mostra a arvore do projeto e abre e fecha as pastas; o arquivo sem mudanca e so texto, o novo leva a marca N e o alterado a M', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    await sessao()
    const ui = await $.ui.mount(PANE)

    // sem nada mudado, o So alterados vem desligado: o topo com o repositorio e o total, e a arvore
    // inteira, as pastas fechadas antes dos arquivos
    await naArvore(ui)
    expect(await quadro(ui)).toMatch(/\na {2}0 alterados de 5 arquivos {2}\+0 -0\n\[ Só alterados \]\n\[ {3}▸ hooks\/ \]\n\[ {3}▸ skills\/ \]\n {4}README\.md\n {4}velho\.txt$/)
    // o arquivo nao e botao, e nada manda caminho ao prompt
    expect(await ui.find({ type: 'Button', text: /README/ })).toBeUndefined()
    expect(await ui.find({ text: /Enviar/ })).toBeUndefined()

    await ui.press({ key: 'no:hooks/' })
    expect(await quadro(ui)).toMatch(/\[ {3}▾ hooks\/ \]\n {6}painel\.test\.ts\n {6}register\.js\n\[ {3}▸ skills\/ \]/)

    // o arquivo criado na sessao aparece depois da ferramenta, com a marca N em verde
    git.soltos = [...git.soltos, 'docs/novo.md']
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/docs/novo.md', content: 'x' } as never)
    await ui.press({ key: 'no:docs/' })
    expect(await quadro(ui)).toMatch(/\[ {3}▾ docs\/ \]\n {6}novo\.md {2}N\n/)
    expect(await marcasDe(ui)).toEqual([['N', COR.novo]])

    // o editado so ganha a marca M, em amarelo: a arvore em si nao mexe, e o nome segue na cor do texto
    const antes = await quadro(ui)
    git.mudados = ['README.md']
    await $.tool.call({ tool: 'Edit', file_path: 'D:/ws/a/README.md', old_string: 'a', new_string: 'b' } as never)
    expect(await quadro(ui)).toBe(antes.replace(/\n( {4}README\.md)\n/, '\n$1  M\n'))
    expect(await marcasDe(ui)).toEqual([['N', COR.novo], ['M', COR.mudado]])
    expect(await corDe(ui, /README\.md$/)).toBe(COR.igual)

    // o apagado do working tree sai; clicar de novo na pasta a fecha
    git.apagados = ['README.md']
    await $.tool.call({ tool: 'Bash', command: 'rm README.md' } as never)
    expect(await ui.find({ text: /README\.md/ })).toBeUndefined()
    await ui.press({ key: 'no:hooks/' })
    expect(await ui.find({ text: /register\.js/ })).toBeUndefined()
  })

  testeDaFiles('o arquivo alterado leva a marca M em amarelo e o novo a N em verde, a direita; a pasta fechada com algum deles leva o ponto', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.mudados = ['hooks/register.js']
    await sessao()
    git.soltos = [...git.soltos, 'docs/novo.md']
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    expect(await quadro(ui)).toMatch(/\[ {3}▸ docs\/ \] {2}•\n\[ {3}▸ hooks\/ \] {2}•\n\[ {3}▸ skills\/ \]\n/)
    expect(await marcasDe(ui)).toEqual([])

    // aberta, a pasta perde o ponto: a marca esta nos filhos
    await ui.press({ key: 'no:hooks/' })
    await ui.press({ key: 'no:docs/' })
    expect(await quadro(ui)).toMatch(/\[ {3}▾ docs\/ \]\n {6}novo\.md {2}N\n\[ {3}▾ hooks\/ \]\n {6}painel\.test\.ts\n {6}register\.js {2}M\n/)
    expect(await marcasDe(ui)).toEqual([['N', COR.novo], ['M', COR.mudado]])
    expect(await corDe(ui, /painel\.test\.ts$/)).toBe(COR.igual)
  })

  testeDaFiles('no So alterados, as pastas vem abertas, e o clique nelas fecha e abre de novo; a fechada leva o ponto, e a arvore inteira guarda as suas', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.mudados = ['hooks/register.js']
    git.diff = 'diff --git a/hooks/register.js b/hooks/register.js\n--- a/hooks/register.js\n+++ b/hooks/register.js\n@@ -1,1 +1,1 @@\n-a\n+b\n'
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    expect(await quadro(ui)).toMatch(/\n\[ ✓ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}\[ › register\.js \] {2}\+1 -1 {2}M$/)
    await ui.press({ key: 'no:hooks/' })
    expect(await quadro(ui)).toMatch(/\n\[ ✓ Só alterados \]\n\[ {3}▸ hooks\/ \] {2}•$/)
    await ui.press({ key: 'no:hooks/' })
    expect(await quadro(ui)).toMatch(/\n\[ ✓ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}\[ › register\.js \]/)
    // a arvore inteira tem as pastas dela: a hooks/ segue fechada ali
    await ui.press({ key: 'arvore:alterados' })
    expect(await quadro(ui)).toMatch(/\n\[ Só alterados \]\n\[ {3}▸ hooks\/ \] {2}•\n/)
  })

  testeDaFiles('o clique no nome do arquivo alterado abre embaixo o diff dele, e a barra de acao fala dele; as linhas e a marca N ou M ficam a direita; abrir outro fecha o anterior; o arquivo sem mudanca nao abre nada', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.mudados = ['hooks/register.js']
    git.diff = [
      'diff --git a/hooks/register.js b/hooks/register.js',
      '--- a/hooks/register.js',
      '+++ b/hooks/register.js',
      // o hunk tem de bater com as contagens do cabecalho: o Code descarta o format de diff invalido
      '@@ -10,1 +10,1 @@ export function register(on) {',
      '-const b = 2',
      '+const b = 3',
      '',
    ].join('\n')
    await sessao()
    // o novo da sessao tem diff inteiro, do --no-index
    git.soltos = [...git.soltos, 'hooks/novo.js']
    git.novos['hooks/novo.js'] = ['diff --git a/hooks/novo.js b/hooks/novo.js', 'new file mode 100644', '--- /dev/null', '+++ b/hooks/novo.js', '@@ -0,0 +1,1 @@', '+x', ''].join('\n')
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    // a arvore inteira, para o arquivo sem mudanca aparecer ao lado dos dois
    await ui.press({ key: 'arvore:alterados' })
    await ui.press({ key: 'no:hooks/' })
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    // o arquivo com diff e o proprio botao, com o nome; a direita, as linhas somadas e tiradas e a
    // marca, N verde no novo e M amarela no alterado; o sem mudanca segue texto
    expect(await quadro(ui)).toMatch(/\n {6}\[ › novo\.js \] {2}\+1 -0 {2}N\n {6}painel\.test\.ts\n {6}\[ › register\.js \] {2}\+1 -1 {2}M\n/)
    expect(await marcasDe(ui)).toEqual([['N', COR.novo], ['M', COR.mudado]])
    expect(await corDe(ui, /painel\.test\.ts$/)).toBe(COR.igual)

    await ui.press({ key: 'no:hooks/register.js' })
    const code = await ui.find({ type: 'Code' })
    expect(code?.props.format).toBe('diff')
    expect(code?.props.source).toBe('@@ -10,1 +10,1 @@ export function register(on) {\n-const b = 2\n+const b = 3')
    // o Copiar diff e o Descartar ficam so na barra de acao, logo abaixo das abas, com o caminho e as linhas
    expect(await quadro(ui)).toMatch(/\[ ⌄ register\.js \] {2}\+1 -1 {2}M\n@@ -10,1/)
    expect(await quadro(ui)).toMatch(/\n━+\nhooks\/register\.js {2}\+1 -1 {2}\[ Copiar diff \] {2}\[ Descartar \]\n/)

    // um diff aberto por vez: abrir o novo fecha o do register.js, e a barra passa a falar do novo
    await ui.press({ key: 'no:hooks/novo.js' })
    expect((await ui.findAll({ type: 'Code' })).map(c => c.props.source)).toEqual(['@@ -0,0 +1,1 @@\n+x'])
    expect(await quadro(ui)).toMatch(/\n━+\nhooks\/novo\.js {2}\+1 -0 {2}\[ Copiar diff \] {2}\[ Descartar \]\n[\s\S]*\[ ⌄ novo\.js \] {2}\+1 -0 {2}N\n@@ -0,0[\s\S]*\[ › register\.js \]/)

    await ui.press({ key: 'no:hooks/novo.js' })
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    expect(await ui.find({ type: 'Button', text: /Copiar diff|Descartar/ })).toBeUndefined()
  })

  testeDaFiles('na raiz da arvore, o nome do arquivo com diff alinha com o do irmao sem diff', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.mudados = ['README.md']
    git.diff = ['diff --git a/README.md b/README.md', '--- a/README.md', '+++ b/README.md', '@@ -1,1 +1,1 @@', '-a', '+b', ''].join('\n')
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    await ui.press({ key: 'arvore:alterados' })
    // o recuo (2) e o › (2) ocupam o recuo de 4 do irmao; no quadro, a fila junta o recuo e o botao com mais 2
    expect(await quadro(ui)).toMatch(/\n {4}\[ › README\.md \] {2}\+1 -1 {2}M\n {4}velho\.txt$/)
    expect((await ui.find({ type: 'Button', text: /README/ }))?.props.label).toBe('› README.md')
    expect(await ui.find({ type: 'Text', text: /^ {2}$/ })).toBeDefined()
  })

  testeDaFiles('o arquivo com o diff aberto tem o Copiar diff e o Descartar na barra de acao, so na aba Codigo; o Descartar confirma e volta o arquivo a base da sessao', async ($, on) => {
    const { sessao, toasts } = mundo($, on)
    const { git } = repo(on)
    git.mudados = ['hooks/register.js']
    git.diff = ['diff --git a/hooks/register.js b/hooks/register.js', '--- a/hooks/register.js', '+++ b/hooks/register.js', '@@ -10,1 +10,1 @@', '-const b = 2', '+const b = 3', ''].join('\n')
    const copias: string[] = []
    let copiou = true
    on('ui.copy', ($, e) => { copias.push(e.text); return { value: copiou ? { isCopied: true } : { isCopied: false, reason: 'sem area' } } as never })
    let escolha = 'Manter'
    const perguntas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
      perguntas.push(e.questions[0].question)
      return { result: { questions: e.questions, answers: { [e.questions[0].question]: escolha } } } as never
    })
    await sessao()
    git.soltos = [...git.soltos, 'hooks/novo.js']
    git.novos['hooks/novo.js'] = ['diff --git a/hooks/novo.js b/hooks/novo.js', 'new file mode 100644', '--- /dev/null', '+++ b/hooks/novo.js', '@@ -0,0 +1,1 @@', '+x', ''].join('\n')
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    // so o diff aberto tem as acoes, e so na aba Codigo
    expect(await ui.find({ type: 'Button', text: /Copiar diff|Descartar/ })).toBeUndefined()
    await ui.press({ key: 'no:hooks/register.js' })
    expect(await quadro(ui)).toMatch(/\nhooks\/register\.js {2}\+1 -1 {2}\[ Copiar diff \] {2}\[ Descartar \]\n[\s\S]*\[ ⌄ register\.js \] {2}\+1 -1 {2}M\n@@ -10,1/)
    await ui.press({ key: 'aba:uso' })
    expect(await ui.find({ type: 'Button', text: /Copiar diff|Descartar/ })).toBeUndefined()
    await naArvore(ui)

    // o Copiar leva o patch inteiro do arquivo; a copia que nao pega avisa
    await ui.press({ key: 'diff:copiar:hooks/register.js' })
    expect(copias).toEqual([git.diff])
    copiou = false
    await ui.press({ key: 'diff:copiar:hooks/register.js' })
    expect(toasts).toContain('Não deu para copiar o diff de hooks/register.js')

    // o Descartar pergunta; Manter nao roda git nenhum
    await ui.press({ key: 'diff:descartar:hooks/register.js' })
    expect(perguntas).toEqual(['Descartar a mudança em hooks/register.js?'])
    expect(git.rodados).toEqual([])
    // Descartar volta o alterado ao commit da base, so no working tree, e a aba se refaz sem ele: o
    // topo e o selo ficam com o novo, e a barra de acao sai com o diff
    escolha = 'Descartar'
    git.diff = ''
    git.mudados = []
    await ui.press({ key: 'diff:descartar:hooks/register.js' })
    expect(git.rodados).toEqual(['git -c core.quotePath=false restore --source=abc123 --worktree -- hooks/register.js'])
    expect(await ui.find({ text: /register\.js/ })).toBeUndefined()
    expect(await ui.find({ type: 'Button', text: /Copiar diff|Descartar/ })).toBeUndefined()
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\na {2}1 alterado de 6 arquivos {2}\+1 -0\n/)

    // o novo da sessao sai pelo clean, e a falha avisa
    await ui.press({ key: 'no:hooks/novo.js' })
    expect(await quadro(ui)).toMatch(/\nhooks\/novo\.js {2}\+1 -0 {2}\[ Copiar diff \] {2}\[ Descartar \]\n[\s\S]*\[ ⌄ novo\.js \] {2}\+1 -0 {2}N\n@@ -0,0/)
    git.falha = true
    await ui.press({ key: 'diff:descartar:hooks/novo.js' })
    expect(git.rodados.at(-1)).toBe('git -c core.quotePath=false clean -f -- hooks/novo.js')
    expect(toasts).toContain('Não deu para descartar hooks/novo.js')
  })

  test('com o branch da leva no git, na fase implement, a aba Codigo segue a ponta dele, sem o Descartar; com o branch sumido ou depois do implement, volta a working tree', async ($, on) => {
    const { sessao, marco, toasts } = mundo($, on)
    const { git } = repo(on)
    git.mudados = ['README.md']
    git.diff = ['diff --git a/README.md b/README.md', '--- a/README.md', '+++ b/README.md', '@@ -1,1 +1,1 @@', '-a', '+b', ''].join('\n')
    git.branch = {
      arvore: ['README.md', 'hooks/conciliado.js', 'hooks/register.js'],
      novos: ['hooks/conciliado.js'],
      mudados: ['hooks/conciliado.js', 'hooks/register.js'],
      diff: [
        'diff --git a/hooks/register.js b/hooks/register.js', '--- a/hooks/register.js', '+++ b/hooks/register.js', '@@ -10,1 +10,1 @@', '-const b = 2', '+const b = 3',
        'diff --git a/hooks/conciliado.js b/hooks/conciliado.js', 'new file mode 100644', '--- /dev/null', '+++ b/hooks/conciliado.js', '@@ -0,0 +1,1 @@', '+x', '',
      ].join('\n'),
    }
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'fase', fase: 'implement', branch: 'leva/x' })
    git.ponta = 'def456\n'
    const ui = await $.ui.mount(PANE)

    // a arvore e a do branch e o diff e o da base contra a ponta dele, com o novo e o mudado contra
    // a base: o README da working tree fica fora do diff
    await naArvore(ui)
    expect(await ui.find({ type: 'Button', text: /^Git 2$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\na {2}2 alterados de 3 arquivos {2}\+2 -1\n\[ ✓ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}\[ › conciliado\.js \] {2}\+1 -0 {2}N\n {6}\[ › register\.js \] {2}\+1 -1 {2}M$/)
    expect(await marcasDe(ui)).toEqual([['N', COR.novo], ['M', COR.mudado]])
    // na arvore inteira, a do branch, o README sem mudanca e so texto
    await ui.press({ key: 'arvore:alterados' })
    expect(await quadro(ui)).toMatch(/\[ {3}▸ hooks\/ \] {2}•\n {4}README\.md$/)
    expect(await ui.find({ type: 'Button', text: /README/ })).toBeUndefined()
    await ui.press({ key: 'arvore:alterados' })
    await ui.press({ key: 'no:hooks/register.js' })
    await ui.press({ key: 'diff:descartar:hooks/register.js' })
    expect(git.rodados).toEqual([])
    expect(toasts).toContain('O Descartar não age sobre o branch da leva')

    // o branch apagado depois do squash: a aba volta a working tree, com o alterado dela
    const daWorkingTree = /\na {2}1 alterado de 5 arquivos {2}\+1 -1\n\[ ✓ Só alterados \]\n {4}\[ › README\.md \] {2}\+1 -1 {2}M$/
    git.ponta = ''
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/README.md', content: 'x' } as never)
    expect(await quadro(ui)).toMatch(daWorkingTree)
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()

    // depois do implement o squash pos a leva na working tree: com o branch vivo, a aba segue nela
    git.ponta = 'def456\n'
    await marco({ marco: 'fase', fase: 'revisao' })
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/README.md', content: 'x' } as never)
    expect(await quadro(ui)).toMatch(daWorkingTree)
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()
  })

  testeDaFiles('o Copiar diff de um arquivo CRLF leva o patch cru, com o \\r que o git apply pede; o diff desenhado segue sem ele', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.rastreados = [...git.rastreados, 'win.txt']
    git.mudados = ['win.txt']
    git.diff = ['diff --git a/win.txt b/win.txt', '--- a/win.txt', '+++ b/win.txt', '@@ -1,1 +1,1 @@', '-a\r', '+b\r', ''].join('\n')
    const copias: string[] = []
    on('ui.copy', ($, e) => { copias.push(e.text); return { value: { isCopied: true } } as never })
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    await ui.press({ key: 'no:win.txt' })
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe('@@ -1,1 +1,1 @@\n-a\n+b')
    await ui.press({ key: 'diff:copiar:win.txt' })
    expect(copias).toEqual([git.diff])
  })

  testeDaFiles('o arquivo binario alterado abre sem diff de texto, com o aviso no lugar dele', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.rastreados = [...git.rastreados, 'logo.png']
    git.mudados = ['logo.png']
    git.diff = ['diff --git a/logo.png b/logo.png', 'index 1111111..2222222 100644', 'Binary files a/logo.png and b/logo.png differ', ''].join('\n')
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    await ui.press({ key: 'no:logo.png' })
    expect(await quadro(ui)).toMatch(/\nlogo\.png {2}\+0 -0 {2}\[ Copiar diff \] {2}\[ Descartar \]\n[\s\S]*\[ ⌄ logo\.png \] {2}\+0 -0 {2}M\n {2}binário, sem diff de texto$/)
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
  })

  testeDaFiles('o arquivo que a sessao apagou saiu do projeto, mas tem diff: o So alterados e a arvore inteira o listam, e o diff dele abre', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.apagados = ['README.md']
    git.mudados = ['README.md']
    git.diff = ['diff --git a/README.md b/README.md', 'deleted file mode 100644', '--- a/README.md', '+++ /dev/null', '@@ -1,1 +0,0 @@', '-a', ''].join('\n')
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    expect(await quadro(ui)).toMatch(/\na {2}1 alterado de 4 arquivos {2}\+0 -1\n\[ ✓ Só alterados \]\n {4}\[ › README\.md \] {2}\+0 -1 {2}M$/)
    await ui.press({ key: 'no:README.md' })
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe('@@ -1,1 +0,0 @@\n-a')
    // a arvore inteira e a do projeto, onde ele nao esta mais (o topo conta 4), e leva junto o apagado, que segue aberto
    await ui.press({ key: 'arvore:alterados' })
    expect(await quadro(ui)).toMatch(/\na {2}1 alterado de 4 arquivos {2}\+0 -1\n[\s\S]*\n {4}\[ ⌄ README\.md \] {2}\+0 -1 {2}M\n@@ -1,1 \+0,0 @@\n-a\n {4}velho\.txt$/)
  })

  testeDaFiles('o filtro da aba Codigo casa trecho do caminho sem diferenciar maiusculas e, vazio, volta a arvore', async ($, on) => {
    const { sessao } = mundo($, on)
    const { git } = repo(on)
    git.mudados = ['hooks/register.js']
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    await ui.press({ key: 'no:hooks/' })
    const arvore = await quadro(ui)

    // com texto, a lista plana dos caminhos que casam, com a mesma marca da arvore
    await ui.input({ key: 'arvore:filtro', text: 'REGISTER', kind: 'change' })
    expect(await quadro(ui)).toMatch(/\n {4}hooks\/register\.js {2}M$/)
    expect(await ui.find({ text: /README|painel\.test/ })).toBeUndefined()
    expect(await marcasDe(ui)).toEqual([['M', COR.mudado]])

    // sem caso, o aviso; vazio, a arvore volta com as pastas abertas de antes
    await ui.input({ key: 'arvore:filtro', text: 'zzz', kind: 'change' })
    expect(await ui.find({ type: 'Text', text: /^nenhum caminho casa com o filtro$/ })).toBeDefined()
    await ui.input({ key: 'arvore:filtro', text: '', kind: 'change' })
    expect(await quadro(ui)).toBe(arvore)
  })

  testeDaFiles('a aba Codigo fora de um repositorio git diz que nao ha com o que comparar, sem o topo, o filtro nem a arvore', async ($, on) => {
    const { sessao } = mundo($, on)
    on('process.run', () => ({ value: { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository', isStdoutTruncated: false, isStderrTruncated: false } }))
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    expect(await quadro(ui)).toMatch(/\n━+\n\[ History \] {2}\[ File Status \] {2}\[ Files \] {2}\[ Worktrees 0 \]\na sessão não está num repositório git, ou o git não rodou: não há com o que comparar$/)
    expect(await ui.find({ type: 'Input' })).toBeUndefined()
  })

  test('a aba Codigo sem o git instalado diz que o git nao rodou, em vez de ler para sempre', async ($, on) => {
    const { sessao } = mundo($, on)
    on('process.run', () => { throw new Error('spawn git ENOENT') })
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    expect(await ui.find({ type: 'Text', text: /lendo a árvore/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /o git não rodou/ })).toBeDefined()
  })

  testeDaFiles('o /clear guarda a aba Codigo com as pastas abertas', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { sessao, clear } = mundo($, on)
    repo(on)
    on('classic.SessionStart', () => ({}) as never)
    await sessao()
    const ui = await $.ui.mount(PANE)
    // o estado simulado nao avisa quem le: o teste redesenha depois de cada troca
    await naArvore(ui)
    await ui.redraw()
    await ui.press({ key: 'no:hooks/' })
    await ui.redraw()
    const antes = await quadro(ui)
    expect(antes).toMatch(/\[ {3}▾ hooks\/ \]\n {6}painel\.test\.ts\n/)

    await clear()
    novaSessao()
    await $.classic.SessionStart({ source: 'clear' } as never)
    await ui.redraw()
    expect(await quadro(ui)).toBe(antes)
  })

  // O git de um repositorio para a aba Changes: o status em porcelain v2 (um arquivo dentro do commit,
  // um alterado e um novo fora), as contas, os branches e o log; cada git que muda o repositorio fica
  // registrado sem o -c, e o que casa com `falha` sai com erro
  function repoDoChanges(on: On) {
    const g = {
      status: ['# branch.oid 1111111', '# branch.head main', '# branch.upstream origin/main', '# branch.ab +1 -0', '1 M. N... 100644 100644 100644 1 1 hooks/a.ts', '1 .M N... 100644 100644 100644 1 1 README.md', '? novo.md'],
      rodados: [] as string[],
      falha: '',
      // o git worktree list --porcelain -z; vazio, o git que nao listou
      worktrees: '',
      // os arquivos sujos de cada worktree, pela pasta
      sujos: {} as Record<string, string[]>,
      // os arquivos em conflito do git diff --diff-filter=U
      conflito: '',
      // os git log --graph pedidos, sem o -c
      logs: [] as string[],
    }
    const HEAD = 'a'.repeat(40)
    on('process.run', ($, e) => {
      const a = e.argv.join(' ')
      const ok = (stdout = '', exitCode = 0, stderr = '') => ({ value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false } })
      if (/worktree list --porcelain -z/.test(a)) return ok(g.worktrees)
      if (/status --porcelain -z/.test(a)) return ok((g.sujos[e.init?.cwd ?? ''] ?? []).map(c => ` M ${c}\0`).join(''))
      if (/ (add|restore|rm|commit|switch|push|fetch|pull|merge|reset|clean|check-ref-format|worktree)( |$)/.test(a)) {
        const comando = a.replace('git -c core.quotePath=false ', '')
        g.rodados.push(comando)
        return g.falha && comando.startsWith(g.falha) ? ok('', 1, 'fatal: deu ruim\nmais detalhe') : ok()
      }
      if (/rev-parse --show-toplevel/.test(a)) return ok('D:/ws/a\n')
      if (/status --porcelain=v2/.test(a)) return ok(g.status.map(l => `${l}\0`).join(''))
      if (/diff --cached --numstat/.test(a)) return ok('3\t1\thooks/a.ts\0')
      if (/diff --numstat -z/.test(a)) return ok('2\t0\tREADME.md\0')
      if (/--no-index --numstat/.test(a)) return ok('5\t0\tnovo.md\n', 1)
      // o \x00 explicito: \0 seguido de digito e escape octal
      if (/diff --name-only --diff-filter=U/.test(a)) return ok(g.conflito)
      if (/for-each-ref .*refs\/tags/.test(a)) return ok('1.0.0\n')
      if (/for-each-ref .*refs\/remotes/.test(a)) return ok('origin\norigin/main\n')
      if (/for-each-ref/.test(a)) return ok('main\x00*\x00ahead 1\x001700000000\noutra\x00 \x00behind 4\x001700000000\n')
      if (/log --graph/.test(a)) g.logs.push(a.replace('git -c core.quotePath=false ', ''))
      if (/log --graph/.test(a)) return ok(`*\x00abc1234\x00${HEAD}\x001700000000\x00Guilherme\x00HEAD -> main\x00${'d'.repeat(40)}\x00Commit por enviar\n|/\n* \x00def5678\x00${'d'.repeat(40)}\x001690000000\x00Outra Pessoa\x00origin/main, tag: 1.0.0\x00\x00Commit enviado\n`)
      // o git show do commit aberto: o -s, o --name-status, o --numstat e o diff de um arquivo
      if (/show -s .*abc1234/.test(a)) return ok(`${HEAD}\x00${'d'.repeat(40)}\x00Guilherme <g@x>\x001700000000\x00Commit por enviar\n`)
      if (/show -s/.test(a)) return ok(`${'d'.repeat(40)}\x00${'e'.repeat(40)}\x00Outra Pessoa <outra@x>\x001690000000\x00Commit enviado\n\nO corpo dele.\n`)
      if (/show --format= --name-status/.test(a)) return ok('M\tREADME.md\nA\tdocs/novo.md\n')
      if (/show --format= --numstat/.test(a)) return ok('2\t1\tREADME.md\n9\t0\tdocs/novo.md\n')
      if (/show --format= --no-color/.test(a)) return ok(['diff --git a/README.md b/README.md', '--- a/README.md', '+++ b/README.md', '@@ -1,1 +1,2 @@', '-a', '+b', '+c', ''].join('\n'))
      if (/rev-list @\{u\}\.\.HEAD/.test(a)) return ok(`${HEAD}\n`)
      if (/log -n 6/.test(a)) return ok('Commit anterior\n\0')
      if (/log -1 --format=%B/.test(a)) return ok('Commit por enviar\n')
      if (/diff --cached --no-color --no-ext-diff --stat --patch/.test(a)) return ok('o diff do commit')
      if (/diff --no-color --no-ext-diff -- README\.md/.test(a)) return ok(['diff --git a/README.md b/README.md', '--- a/README.md', '+++ b/README.md', '@@ -1,1 +1,2 @@', ' a', '+b', ''].join('\n'))
      return ok()
    })
    for (const tool of ['Write', 'Edit', 'Bash']) on('tool.call', { tool }, () => ({ result: {} }) as never)
    return g
  }

  test('a aba Git sem leva: o topo com a barra de acoes e os selos, as abas, e nos Arquivos os dois lados do commit com a caixa e a mensagem com a IA e o Commit na barra', async ($, on) => {
    const { sessao } = mundo($, on)
    repoDoChanges(on)
    await sessao()
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:codigo' })
    let q = await quadro(ui)
    // de inicio, o Historico; o selo do Commit conta os por commitar e o do Push os por enviar
    expect(q).toMatch(/\n⎇ main {2}origin\/main {2}↑1 ↓0\n\[ Commit 3 \] {2}\[ Pull \] {2}\[ Push 1 \] {2}\[ Fetch \] {2}\[ Branch \] {2}\[ Merge \]\n\[ History ↑1 \] {2}\[ File Status 3 \] {2}\[ Worktrees 0 \]\n\[ ⎇ Branches 2 ▾ \] {2}\[ ◆ Tags 1 ▾ \] {2}\[ ☁ Remotes 1 ▾ \]\n/)
    await ui.press({ key: 'changes:ir-commit' })
    await ui.redraw()
    q = await quadro(ui)
    expect(q).toMatch(/\n━+\n\[ Escrever com IA \] {2}\[ \(squash\) Emendar o último commit \] {2}\[ Push logo em seguida para origin\/main \] {2}escreva a mensagem do commit\n/)
    expect(q).toMatch(/\nNo commit 1 {2}\+3 -1 {2}\[ Remove all \]\n\[ Tirar \] {2}\[ › hooks\/a\.ts \] {2}\+3 -1 {2}M {2}\[ Descartar \]\n/)
    expect(q).toMatch(/\nFora do commit 2 {2}\+7 -0 {2}\[ Add all \]\n\[ Pôr \] {2}\[ › README\.md \] {2}\+2 -0 {2}M {2}\[ Descartar \]\n\[ Pôr \] {2}\[ › novo\.md \] {2}\+5 -0 {2}N {2}\[ Descartar \]$/)
    expect(await ui.find({ type: 'Input', key: 'changes:mensagem' })).toBeDefined()
  })

  test('a aba Git recarrega o git em segundo plano a cada abertura e troca de vista; a vista Worktrees lista as do repositorio com o estado, o Copiar caminho, o Remover da limpa e o Limpar registro da que sumiu', async ($, on) => {
    const { sessao, toasts } = mundo($, on)
    const g = repoDoChanges(on)
    const wt = (caminho: string, branch: string | null, ...resto: string[]) => [`worktree ${caminho}`, 'HEAD ' + 'b'.repeat(40), branch ? `branch refs/heads/${branch}` : 'detached', ...resto, ''].map(c => `${c}\0`).join('')
    g.worktrees = wt('D:/ws/a', 'main') + wt('D:/ws/a/.claude/worktrees/t1', 'leva/t1') + wt('D:/ws/a/.claude/worktrees/t2', 'leva/t2') + wt('D:/ws/a/.claude/worktrees/t0', null, 'prunable gitdir file points to non-existent location')
    g.sujos['D:/ws/a/.claude/worktrees/t1'] = ['x.ts', 'y.ts']
    let copiado = ''
    on('ui.copy', ($, e) => { copiado = e.text; return { value: { isCopied: true } } })
    const perguntas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => { perguntas.push(e.questions[0].question); return { result: { questions: e.questions, answers: { [e.questions[0].question]: e.questions[0].question.startsWith('Trazer') ? 'Trazer' : 'Remover' } } } as never })
    await sessao()
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:codigo' })
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\n\[ History ↑1 \] {2}\[ File Status 3 \] {2}\[ Worktrees 3 \]\n/)

    await ui.press({ key: 'changes:vista:worktrees' })
    await ui.redraw()
    const q = await quadro(ui)
    expect(q).toMatch(/\n4 worktrees deste repositório\n✓ principal {2}main {2}3 alterados\nD:\/ws\/a\n\[ Copiar caminho \]\n/)
    expect(q).toMatch(/\nt1 {2}leva\/t1 {2}2 alterados\nD:\/ws\/a\/\.claude\/worktrees\/t1\n\[ Copiar caminho \] {2}\[ Remover \]\n/)
    expect(q).toMatch(/\nt2 {2}leva\/t2 {2}limpa\nD:\/ws\/a\/\.claude\/worktrees\/t2\n\[ Copiar caminho \] {2}\[ Checkout de leva\/t2 \] {2}\[ Remover \]\n/)
    expect(q).toMatch(/\nt0 {2}HEAD destacado {2}a pasta saiu do disco\nD:\/ws\/a\/\.claude\/worktrees\/t0\n\[ Copiar caminho \] {2}\[ Limpar registro \]/)
    // nas Worktrees, a barra nao pede commit
    expect(await ui.find({ type: 'Input', key: 'changes:mensagem' })).toBeUndefined()

    await ui.press({ key: 'changes:wt-copiar:D:/ws/a/.claude/worktrees/t1' })
    await ui.press({ key: 'changes:wt-remover:D:/ws/a/.claude/worktrees/t2' })
    // a com alteracoes sai com o --force, e o dialogo diz quantas se perdem
    await ui.press({ key: 'changes:wt-remover:D:/ws/a/.claude/worktrees/t1' })
    await ui.press({ key: 'changes:wt-prune' })
    expect(copiado).toBe('D:/ws/a/.claude/worktrees/t1')
    expect(g.rodados).toEqual(['worktree remove D:/ws/a/.claude/worktrees/t2', 'worktree remove --force D:/ws/a/.claude/worktrees/t1', 'worktree prune'])
    expect(perguntas[1]).toBe('Remover a worktree D:/ws/a/.claude/worktrees/t1? As 2 alterações por commitar dela se perdem; a pasta sai do disco e o branch dela fica.')
    expect(toasts).toEqual(['Caminho copiado', 'Worktree removida', 'Worktree removida', 'Registro das worktrees sumidas limpo'])
    // o Checkout traz o branch da worktree: ela sai do disco e a da sessao faz o checkout dele
    await ui.press({ key: 'changes:wt-checkout:D:/ws/a/.claude/worktrees/t2' })
    expect(perguntas.at(-1)).toBe('Trazer leva/t2 para a? A worktree D:/ws/a/.claude/worktrees/t2 sai do disco (o branch fica), e a faz o checkout dele.')
    expect(g.rodados.slice(-2)).toEqual(['worktree remove D:/ws/a/.claude/worktrees/t2', 'switch leva/t2'])
    expect(await quadro(ui)).toMatch(/\nCheckout feito\nleva\/t2 é a branch atual agora\n/)
  })

  test('a aba Git roda o git na raiz: por e tirar do commit, a mensagem pela IA, o Commit, o (squash) Emendar e o Push logo em seguida, o Descartar e o Desfazer', async ($, on) => {
    const { sessao, toasts } = mundo($, on)
    const g = repoDoChanges(on)
    const pedidos: { model: string; system?: string; prompt: string }[] = []
    let resposta = '"Ajusta o a.ts"'
    on('model.complete', ($, e) => { pedidos.push(e); return { value: { isAnswered: true, text: resposta, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } } as never })
    let escolha = 'Manter'
    const perguntas: string[] = []
    on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => { perguntas.push(e.questions[0].question); return { result: { questions: e.questions, answers: { [e.questions[0].question]: escolha } } } as never })
    await sessao()
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:codigo' })
    await ui.press({ key: 'changes:vista:arquivos' })

    await ui.press({ key: 'changes:por:README.md' })
    await ui.press({ key: 'changes:tirar:hooks/a.ts' })
    await ui.press({ key: 'changes:por-todos' })
    await ui.press({ key: 'changes:tirar-todos' })
    expect(g.rodados).toEqual(['add -A -- README.md', 'restore --staged -- hooks/a.ts', 'add -A', 'restore --staged .'])

    // a IA le o diff do que vai no commit e os ultimos commits, e a resposta perde as aspas
    await ui.press({ key: 'changes:ia' })
    expect(pedidos[0]).toMatchObject({ model: 'sonnet', prompt: expect.stringContaining('o diff do commit') })
    expect(pedidos[0]!.prompt).toContain('Commit anterior')
    expect(pedidos[0]!.system).toMatch(/sem trailers/)
    expect(await quadro(ui)).toMatch(/\nescrita pela IA a partir do diff do que vai no commit, no padrão dos últimos commits\n\[ Refazer \] {2}\[ Mais curta \] {2}\[ \(squash\) Emendar o último commit \] {2}\[ Push logo em seguida para origin\/main \] {2}\[ Commit de 1 arquivo em main \]\n/)
    expect((await ui.find({ type: 'Input', key: 'changes:mensagem' }))?.props.value).toBe('Ajusta o a.ts')
    resposta = 'Curta'
    await ui.press({ key: 'changes:ia:curta' })
    expect(pedidos[1]!.prompt).toMatch(/^Encurte esta mensagem de commit[\s\S]*Ajusta o a\.ts$/)

    // o Commit leva a mensagem, sem trailer, e limpa a barra; com o Push logo em seguida, o push vem depois
    await ui.press({ key: 'changes:push-depois' })
    expect(await ui.find({ type: 'Button', text: '✓ Push logo em seguida para origin/main' })).toBeDefined()
    await ui.press({ key: 'changes:commit' })
    expect(g.rodados.slice(-2)).toEqual(['commit -m Curta', 'push'])
    expect(toasts).toContain('Commit feito em main')
    expect(await quadro(ui)).toMatch(/\nPush feito\nmain enviado para origin\/main\n\[ Fechar \]\n/)
    await ui.press({ key: 'changes:push-depois' })
    expect((await ui.find({ type: 'Input', key: 'changes:mensagem' }))?.props.value).toBe('')
    // a mensagem digitada deixa de ser da IA; o Emendar com ela vira --amend -m, e sem ela, --no-edit
    await ui.input({ key: 'changes:mensagem', text: 'Minha mensagem', kind: 'change' })
    await ui.press({ key: 'changes:emendar' })
    expect(await ui.find({ type: 'Button', text: '✓ (squash) Emendar o último commit' })).toBeDefined()
    expect(await ui.find({ text: /escrita pela IA/ })).toBeUndefined()
    await ui.press({ key: 'changes:commit' })
    expect(g.rodados.at(-1)).toBe('commit --amend -m Minha mensagem')
    await ui.press({ key: 'changes:emendar' })
    await ui.press({ key: 'changes:commit' })
    expect(g.rodados.at(-1)).toBe('commit --amend --no-edit')

    // o diff do de fora abre embaixo dele
    await ui.press({ key: 'changes:abrir:fora:README.md' })
    expect((await ui.find({ type: 'Code' }))?.props.source).toBe('@@ -1,1 +1,2 @@\n a\n+b')
    await ui.press({ key: 'changes:abrir:fora:README.md' })
    // o Descartar em cada arquivo, sem abrir o diff: confirma antes; o de fora volta ao index, o novo de
    // fora sai do disco, e o de dentro volta ao ultimo commit, dentro e fora do commit
    const antes = g.rodados.length
    await ui.press({ key: 'changes:descartar:fora:README.md' })
    expect(g.rodados.length).toBe(antes)
    escolha = 'Descartar'
    await ui.press({ key: 'changes:descartar:fora:README.md' })
    await ui.press({ key: 'changes:descartar:fora:novo.md' })
    await ui.press({ key: 'changes:descartar:dentro:hooks/a.ts' })
    expect(g.rodados.slice(-3)).toEqual(['restore --worktree -- README.md', 'clean -f -- novo.md', 'restore --source=HEAD --staged --worktree -- hooks/a.ts'])
    expect(perguntas.slice(-3)).toEqual([
      'Descartar o que está fora do commit em README.md?',
      'Descartar o que está fora do commit em novo.md? O arquivo novo sai do disco.',
      'Descartar hooks/a.ts? Ele volta ao último commit, dentro e fora do commit.',
    ])

    // o Historico: o grafo, com os refs e o por enviar em laranja; aberto o commit enviado, o detalhe, sem o Desfazer, e os arquivos
    await ui.press({ key: 'changes:vista:historico' })
    expect(await quadro(ui)).toMatch(/\n\* {2}\(main\) {2}\[ Commit por enviar \] {2}agora {2}abc1234\n\|\/\n\* {2}\(origin\/main\) {2}\(tag: 1\.0\.0\) {2}\[ Commit enviado \] /)
    await ui.press({ key: 'changes:ver:def5678' })
    let q = await quadro(ui)
    expect(q).toMatch(/\nCommit {2}d{40}\npai eeeeeee {2}Outra Pessoa <outra@x> {2}.+ {2}origin\/main · tag: 1\.0\.0\nCommit enviado\nO corpo dele\.\n\[ Copiar hash \]\n\[ › README\.md \] {2}\+2 -1 {2}M\n\[ › docs\/novo\.md \] {2}\+9 -0 {2}N/)
    expect(q).not.toContain('[ Desfazer o commit ]')
    expect(await ui.find({ type: 'Input', key: 'changes:mensagem' })).toBeUndefined()
    await ui.press({ key: 'changes:ver-arquivo:README.md' })
    expect((await ui.find({ type: 'Code' }))?.props.source).toMatch(/^@@ -1,1 \+1,2 @@\n-a\n\+b\n\+c/)
    await ui.press({ key: 'changes:ver-arquivo:README.md' })
    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    await ui.press({ key: 'changes:copiar-hash' })
    expect(toasts.at(-1)).toMatch(/^(Hash copiado|Não deu para copiar o hash)$/)
    // sem o Todas as branches, o grafo do HEAD e do upstream, que traz o que o Fetch baixou; o upstream
    // apagado no remoto fica de fora pelo --ignore-missing
    expect(g.logs.at(-1)).toMatch(/ --ignore-missing HEAD @\{u\}$/)
    // o Todas as branches pede o log dos locais, dos remotos e das tags
    await ui.press({ key: 'changes:todas' })
    await ui.redraw()
    expect(await quadro(ui)).toContain('[ ✓ Todas as branches ]')
    expect(g.logs.at(-1)).toMatch(/ --branches --remotes --tags$/)

    // o Desfazer, no commit do HEAD por enviar, volta as mudancas para dentro do commit, com a mensagem dele na barra dos Arquivos
    await ui.press({ key: 'changes:ver:abc1234' })
    expect(await quadro(ui)).toContain('[ Desfazer o commit ]')
    escolha = 'Desfazer'
    await ui.press({ key: 'changes:desfazer' })
    expect(g.rodados.at(-1)).toBe('reset --soft HEAD~1')
    await ui.press({ key: 'changes:vista:arquivos' })
    q = await quadro(ui)
    expect((await ui.find({ type: 'Input', key: 'changes:mensagem' }))?.props.value).toBe('Commit por enviar')
  })

  test('o topo do Git: o Fetch, o Pull e o Push deixam o aviso embaixo da barra, verde ou com o erro do git; as Branches mostram o que cada uma tem por baixar e enviar, e o menu do ref faz o checkout, a branch nova a partir dele e o merge', async ($, on) => {
    const { sessao } = mundo($, on)
    const g = repoDoChanges(on)
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    await sessao()
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:codigo' })

    // o Fetch busca todos os remotos; a falha do Pull mostra o erro do git
    await ui.press({ key: 'changes:fetch' })
    expect(g.rodados.at(-1)).toBe('fetch --all --prune')
    expect(await quadro(ui)).toMatch(/\nFetch feito\nnada novo nos remotos\n\[ Fechar \]\n/)
    g.falha = 'pull'
    await ui.press({ key: 'changes:pull' })
    expect(await quadro(ui)).toMatch(/\nO pull falhou\nfatal: deu ruim\nmais detalhe\n\[ Fechar \]\n/)
    g.falha = ''
    await ui.press({ key: 'changes:aviso' })
    expect(await quadro(ui)).not.toContain('O pull falhou')

    // as Branches, com o que cada uma tem por baixar e enviar; o menu da outra: checkout, merge e branch nova
    await ui.press({ key: 'changes:grupo:branches' })
    expect(await quadro(ui)).toMatch(/\n\[ ● main \] {2}1↑\n\[ outra \] {2}4↓\n/)
    await ui.press({ key: 'changes:ref:branch:outra' })
    expect(await quadro(ui)).toMatch(/\n\[ outra \] {2}4↓\n\[ Checkout de outra \] {2}\[ Merge de outra em main \] {2}\[ Nova branch a partir de outra \]/)
    await ui.press({ key: 'changes:checkout:branch:outra' })
    expect(g.rodados.at(-1)).toBe('switch outra')
    await ui.press({ key: 'changes:grupo:tags' })
    await ui.press({ key: 'changes:ref:tag:1.0.0' })
    await ui.press({ key: 'changes:checkout:tag:1.0.0' })
    expect(g.rodados.at(-1)).toBe('switch --detach 1.0.0')
    await ui.press({ key: 'changes:grupo:remotos' })
    await ui.press({ key: 'changes:ref:remoto:origin/main' })
    await ui.press({ key: 'changes:checkout:remoto:origin/main' })
    expect(g.rodados.at(-1)).toBe('switch --track origin/main')

    // a branch nova a partir de um ref: o nome invalido para no check-ref-format; o valido cria dele e troca
    await ui.press({ key: 'changes:ref:remoto:origin/main' })
    await ui.press({ key: 'changes:nova-de:origin/main' })
    expect(await quadro(ui)).toContain('a partir de origin/main')
    await ui.input({ key: 'changes:nova:nome', text: 'feature' })
    expect(g.rodados.slice(-2)).toEqual(['check-ref-format --branch feature', 'switch -c feature origin/main'])
    expect(await ui.find({ key: 'changes:nova:nome' })).toBeUndefined()
    expect(await quadro(ui)).toMatch(/\nBranch criada\nfeature criada a partir de origin\/main, e é a atual agora\n/)

    // o Merge da barra escolhe o que entra na atual
    await ui.press({ key: 'changes:merge' })
    expect(await quadro(ui)).toMatch(/\nMerge em main de {2}\[ outra \] {2}\[ origin\/main \] {2}\[ Cancelar \]\n/)
    await ui.press({ key: 'changes:merge-de:outra' })
    expect(g.rodados.at(-1)).toBe('merge --no-edit outra')
    expect(await quadro(ui)).toMatch(/\nMerge feito\noutra entrou em main\n/)

    // o Push sem upstream publica o branch
    g.status = g.status.filter(l => !l.startsWith('# branch.upstream') && !l.startsWith('# branch.ab'))
    await ui.press({ key: 'changes:fetch' })
    await ui.press({ key: 'changes:push' })
    expect(g.rodados.at(-1)).toBe('push -u origin refs/heads/main')
    expect(prompts).toEqual([])
  })

  test('o merge que para em conflito leva os arquivos ao aviso, e o Resolver com IA manda ao agente, direto no terminal, o pedido de resolver sem commitar o merge', async ($, on) => {
    const { sessao } = mundo($, on)
    const g = repoDoChanges(on)
    const prompts: string[] = []
    on('prompt.submit', ($, e) => { prompts.push(e.text); return { text: e.text } })
    await sessao()
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:codigo' })
    g.falha = 'merge'
    g.conflito = 'src/Pen.java\n'
    await ui.press({ key: 'changes:merge' })
    await ui.press({ key: 'changes:merge-de:outra' })
    expect(await quadro(ui)).toMatch(/\nMerge com conflito\nCONFLITO em src\/Pen\.java\nResolva o conflito no arquivo e faça o commit, ou desfaça com git merge --abort\.\n\[ ✦ Resolver com IA \] {2}\[ Fechar \]\n/)
    await ui.press({ key: 'changes:ia-conflito' })
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toMatch(/^Resolva o conflito do merge de outra em main no repositório a\.\nO git parou com conflito em: src\/Pen\.java\.\n[\s\S]*\nNão faça o commit do merge: me mostre os arquivos resolvidos e o porquê de cada escolha antes\.$/)
    const q = await quadro(ui)
    expect(q).toMatch(/\n\[ Fechar \]\n✦ Enviado ao terminal\no agente já está resolvendo o conflito; ele mostra os arquivos resolvidos antes do commit do merge\nResolva o conflito/)
    expect(q).not.toContain('[ ✦ Resolver com IA ]')
    // o pedido vai uma vez so
    await ui.press({ key: 'changes:ia-conflito' }).catch(() => {})
    expect(prompts).toHaveLength(1)
  })

  // o diff do register.js com uma linha trocada
  const REGISTER =['diff --git a/hooks/register.js b/hooks/register.js', '--- a/hooks/register.js', '+++ b/hooks/register.js', '@@ -10,1 +10,1 @@', '-const b = 2', '+const b = 3', ''].join('\n')

  testeDaFiles('sem escolha, o So alterados liga sozinho quando a sessao muda um arquivo; a escolha do usuario e da sessao e atravessa o /clear e o /resume, com o diff aberto', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { sessao, clear } = mundo($, on)
    const { git } = repo(on)
    on('classic.SessionStart', () => ({}) as never)
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    await ui.redraw()
    // sem nada mudado, desligado: a arvore inteira
    expect(await quadro(ui)).toMatch(/\n\[ Só alterados \]\n\[ {3}▸ hooks\/ \]\n/)
    // a sessao muda um arquivo: ele liga sozinho, e a arvore fica so com o alterado, na pasta aberta
    git.mudados = ['hooks/register.js']
    git.diff = REGISTER
    await $.tool.call({ tool: 'Edit', file_path: 'D:/ws/a/hooks/register.js', old_string: 'a', new_string: 'b' } as never)
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\n\[ ✓ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}\[ › register\.js \] {2}\+1 -1 {2}M$/)

    // desligado a mao, com o diff aberto na arvore inteira: a escolha e o aberto atravessam o /clear e o /resume
    await ui.press({ key: 'no:hooks/register.js' })
    await ui.redraw()
    await ui.press({ key: 'arvore:alterados' })
    await ui.redraw()
    await ui.press({ key: 'no:hooks/' })
    await ui.redraw()
    const antes = await quadro(ui)
    expect(antes).toMatch(/\nhooks\/register\.js {2}\+1 -1 {2}\[ Copiar diff \] {2}\[ Descartar \]\n[\s\S]*\n\[ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}painel\.test\.ts\n {6}\[ ⌄ register\.js \] {2}\+1 -1 {2}M\n@@ -10,1 \+10,1 @@\n[\s\S]*\n {4}velho\.txt$/)
    await clear()
    novaSessao()
    await $.classic.SessionStart({ source: 'clear' } as never)
    await ui.redraw()
    expect(await quadro(ui)).toBe(antes)
    await $.session.end({ reason: 'resume', sessionId: 's', resume: { id: 's' } } as never)
    novaSessao()
    await $.classic.SessionStart({ source: 'resume' } as never)
    await ui.redraw()
    expect(await quadro(ui)).toBe(antes)

    // ligado a mao, segue ligado mesmo sem nada mudado, e a arvore diz que nao ha alterado
    await ui.press({ key: 'arvore:alterados' })
    await ui.redraw()
    git.mudados = []
    git.diff = ''
    await clear()
    novaSessao()
    await $.classic.SessionStart({ source: 'clear' } as never)
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\na {2}0 alterados de 5 arquivos {2}\+0 -0\n\[ ✓ Só alterados \]\nnenhum arquivo alterado nesta sessão$/)
  })

  testeDaFiles('o /clear depois do commit tira a base de novo: a aba Codigo volta limpa', async ($, on) => {
    const novaSessao = estadoPorSessao(on)
    const { sessao, clear } = mundo($, on)
    // antes do commit, a base abc123 e o register.js mudado; depois, o tree limpo no HEAD def456
    let commitado = false
    on('process.run', ($, e) => {
      const a = e.argv.join(' ')
      const stdout = /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n'
        : /stash create/.test(a) ? (commitado ? '' : 'abc123\n')
        : /rev-parse HEAD/.test(a) ? 'def456\n'
        : /ls-files --cached/.test(a) ? 'README.md\0hooks/register.js\0'
        : /diff --name-only -z abc123/.test(a) ? 'hooks/register.js\0'
        : /diff --no-color --no-ext-diff abc123/.test(a)
          ? 'diff --git a/hooks/register.js b/hooks/register.js\n--- a/hooks/register.js\n+++ b/hooks/register.js\n@@ -1,1 +1,1 @@\n-a\n+b\n'
          : ''
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('classic.SessionStart', () => ({}) as never)
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    await ui.redraw()
    // com diff, o nome e o botao, e a marca M amarela diz que e alterado
    expect(await quadro(ui)).toMatch(/\na {2}1 alterado de 2 arquivos {2}\+1 -1\n\[ ✓ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}\[ › register\.js \] {2}\+1 -1 {2}M$/)
    expect(await marcasDe(ui)).toEqual([['M', COR.mudado]])

    commitado = true
    await clear()
    novaSessao()
    await $.classic.SessionStart({ source: 'clear' } as never)
    await ui.redraw()
    // sem diff depois do commit: o So alterados se desliga sozinho e a arvore inteira volta, com a
    // pasta fechada, que ali abre no clique; o arquivo e so texto, sem marca, e a aba fica sem o selo
    expect(await quadro(ui)).toMatch(/\na {2}0 alterados de 2 arquivos {2}\+0 -0\n\[ Só alterados \]\n\[ {3}▸ hooks\/ \]\n {4}README\.md$/)
    await ui.press({ key: 'no:hooks/' })
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\n\[ Só alterados \]\n\[ {3}▾ hooks\/ \]\n {6}register\.js\n {4}README\.md$/)
    expect(await marcasDe(ui)).toEqual([])
    expect(await corDe(ui, /register\.js$/)).toBe(COR.igual)
    expect(await ui.find({ type: 'Button', text: /register\.js/ })).toBeUndefined()
    expect(await ui.find({ type: 'Button', text: /^Git$/ })).toBeDefined()
    // ligado a mao, ele diz que a sessao nao alterou nada
    await ui.press({ key: 'arvore:alterados' })
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\n\[ ✓ Só alterados \]\nnenhum arquivo alterado nesta sessão$/)
  })

  testeDaFiles('o commit sem /clear: o arquivo que a sessao mudou e ja commitou leva a marca ✓ verde no lugar do M, o topo conta os commitados e o selo da aba conta so o que falta commitar', async ($, on) => {
    const { sessao } = mundo($, on)
    // a sessao comeca no HEAD aaa111 com o register.js por commitar; o commit leva o HEAD a bbb222 e limpa o status
    let commitado = false
    on('process.run', ($, e) => {
      const a = e.argv.join(' ')
      const stdout = /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n'
        : /stash create/.test(a) ? 'abc123\n'
        : /rev-parse HEAD/.test(a) ? 'aaa111\n'
        : /status --porcelain=v2/.test(a) ? (commitado ? '# branch.oid bbb222\0# branch.head main\0' : '# branch.oid aaa111\0# branch.head main\x001 .M N... 100644 100644 100644 1 1 hooks/register.js\0')
        : /ls-files --cached/.test(a) ? 'README.md\0hooks/register.js\0'
        : /diff --name-only -z abc123/.test(a) ? 'hooks/register.js\0'
        : /diff --no-color --no-ext-diff abc123/.test(a)
          ? 'diff --git a/hooks/register.js b/hooks/register.js\n--- a/hooks/register.js\n+++ b/hooks/register.js\n@@ -1,1 +1,1 @@\n-a\n+b\n'
          : ''
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    for (const tool of ['Write', 'Edit', 'Bash']) on('tool.call', { tool }, () => ({ result: {} }) as never)
    await sessao()
    const ui = await $.ui.mount(PANE)
    await naArvore(ui)
    await ui.redraw()
    expect(await marcasDe(ui)).toEqual([['M', COR.mudado]])
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()

    commitado = true
    await $.tool.call({ tool: 'Bash', input: { command: 'git commit -m x' } } as never)
    await ui.redraw()
    expect(await quadro(ui)).toMatch(/\na {2}1 alterado de 2 arquivos · 1 já commitado {2}\+1 -1\n/)
    expect(await marcasDe(ui)).toEqual([['✓', COR.novo]])
    expect(await ui.find({ type: 'Button', text: /^Git$/ })).toBeDefined()
  })

  // O Resumo conta o diff e a arvore no bloco Codigo e no selo da aba, sem a aba Codigo ter sido
  // aberta, mas so com o painel a vista. O pane aberto e o que o ui.open pos na lista do ui.panes.
  function comPane(on: On) {
    const abertos = new Set<string>()
    on('ui.open', ($, e) => { abertos.add(e.id); return { value: { isPlaced: true } } })
    on('ui.panes', () => ({ value: [...abertos].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }))
    return abertos
  }

  test('com o pane aberto e a aba Resumo, o bloco Codigo e o selo da aba contam o que a sessao mudou sem a aba Codigo ter sido aberta: quando o comando abre o pane e depois da ferramenta que muda arquivo, que refaz o selo tambem com outra aba aberta', async ($, on) => {
    const { sessao, marco } = mundo($, on)
    const { git } = repo(on)
    comPane(on)
    git.mudados = ['hooks/register.js']
    git.diff = REGISTER
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    // o comando abre o pane: o Resumo, a aba inicial, ja conta o alterado e o total do projeto
    await $.command.run({ command: 'painel-macrex' })
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\n\[ Git \] {2}1 arquivo alterado \+1 -1 · de 5 no projeto\n/)

    // a ferramenta que muda arquivo refaz os dois, com a aba Resumo aberta
    git.soltos = [...git.soltos, 'docs/novo.md']
    git.novos['docs/novo.md'] = ['diff --git a/docs/novo.md b/docs/novo.md', 'new file mode 100644', '--- /dev/null', '+++ b/docs/novo.md', '@@ -0,0 +1,1 @@', '+x', ''].join('\n')
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/docs/novo.md', content: 'x' } as never)
    expect(await ui.find({ type: 'Button', text: /^Git 2$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\n\[ Git \] {2}2 arquivos alterados \+2 -1 · de 6 no projeto\n/)

    // o selo da aba Codigo aparece em toda aba: com outra aberta e o pane a vista, a ferramenta o refaz
    await ui.press({ key: 'aba:execucao' })
    git.mudados = []
    git.diff = ''
    await $.tool.call({ tool: 'Bash', command: 'git restore hooks/register.js' } as never)
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()
    await ui.press({ key: 'aba:resumo' })
    expect(await quadro(ui)).toMatch(/\n\[ Git \] {2}1 arquivo alterado \+1 -0 · de 6 no projeto\n/)
  })

  test('o Abrir painel da faixa tambem abre o pane com o bloco Codigo do Resumo e o selo ja contados', async ($, on) => {
    const { sessao, marco } = mundo($, on)
    const { git } = repo(on)
    const abertos = comPane(on)
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => h($.ui.resolve(e).Box, {}))
    git.mudados = ['hooks/register.js']
    git.diff = REGISTER
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    const faixa = await $.ui.mount({ plugin: 'macrex-skills', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} } } as never)
    await faixa.press({ key: 'faixa:abrir' })
    expect([...abertos]).toEqual(['painel-macrex'])
    const ui = await $.ui.mount(PANE)
    expect(await ui.find({ type: 'Button', text: /^Git 1$/ })).toBeDefined()
    expect(await quadro(ui)).toMatch(/\n\[ Git \] {2}1 arquivo alterado \+1 -1 · de 5 no projeto\n/)
  })

  test('com o pane fechado e a aba Resumo, a ferramenta que muda arquivo nao roda git nenhum; com ele aberto, roda', async ($, on) => {
    const { relogio, sessao, marco } = mundo($, on)
    const rodados: string[] = []
    on('process.run', ($, e) => {
      const a = e.argv.join(' ')
      rodados.push(a)
      const stdout = /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n' : /stash create/.test(a) ? 'abc123\n' : ''
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    for (const tool of ['Write', 'Bash']) on('tool.call', { tool }, () => ({ result: {} }) as never)
    let aberto = false
    on('ui.panes', () => ({ value: aberto ? [{ id: 'painel-macrex', title: 'Leva', isShown: true, isFocused: false, isPlaced: true }] : [] }))
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    // o inicio da sessao tirou a base pelo git; dai em diante, com o pane fechado, nenhum comando
    expect(rodados.length).toBeGreaterThan(0)
    rodados.length = 0
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/novo.md', content: 'x' } as never)
    await $.tool.call({ tool: 'Bash', command: 'rm velho.txt' } as never)
    // fora da aba Codigo a ferramenta nao espera o refazer: o settle deixa o que ela largou rodando chegar ao fim
    await relogio.settle()
    expect(rodados).toEqual([])
    // a guarda e so o painel a vista: aberto, a mesma ferramenta refaz o diff e a arvore
    aberto = true
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/novo.md', content: 'x' } as never)
    await relogio.settle()
    expect(rodados.some(a => / diff --no-color --no-ext-diff abc123$/.test(a))).toBe(true)
    expect(rodados.some(a => / ls-files --cached -z$/.test(a))).toBe(true)
  })

  test('fora da aba Codigo, a ferramenta que muda arquivo nao espera o git do painel, e as que chegam com um refazer em curso nao empilham processos: uma rodada em curso e, no maximo, uma pendente; na aba Codigo, ela espera como antes', async ($, on) => {
    const { relogio, sessao } = mundo($, on)
    on('ui.panes', () => ({ value: [{ id: 'painel-macrex', title: 'Leva', isShown: true, isFocused: false, isPlaced: true }] }))
    // o diff da sessao contra a base: com o lento ligado, o git dele demora um segundo
    const diffs: string[] = []
    let lento = false
    let mudados = 1
    const DIFF = (n: number) => Array.from({ length: n }, (_, i) => `diff --git a/a${i}.txt b/a${i}.txt\n--- a/a${i}.txt\n+++ b/a${i}.txt\n@@ -1,1 +1,1 @@\n-a\n+b\n`).join('')
    on('process.run', async ($, e) => {
      const a = e.argv.join(' ')
      const doDiff = / diff --no-color --no-ext-diff abc123$/.test(a)
      const stdout = /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n' : /stash create/.test(a) ? 'abc123\n' : doDiff ? DIFF(mudados) : ''
      if (doDiff) diffs.push(a)
      if (doDiff && lento) await relogio.sleep(segundos(1))
      return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    })
    on('tool.call', { tool: 'Write' }, () => ({ result: {} }) as never)
    await sessao()
    const ui = await $.ui.mount(PANE)
    let devolvidas = 0
    const escrever = () => void Promise.resolve($.tool.call({ tool: 'Write', file_path: 'D:/ws/a/a0.txt', content: 'x' } as never)).then(() => { devolvidas++ })

    // na aba Resumo, com o pane a vista: a ferramenta devolve com o git do painel ainda rodando
    lento = true
    escrever()
    await relogio.settle()
    expect([devolvidas, diffs.length]).toEqual([1, 1])
    // mais tres com a rodada em curso: nenhum git a mais agora, e depois dela uma rodada so, que ve o que mudou por ultimo
    mudados = 2
    for (let i = 0; i < 3; i++) escrever()
    await relogio.settle()
    expect([devolvidas, diffs.length]).toEqual([4, 1])
    await relogio.advance(segundos(1))
    expect(diffs.length).toBe(2)
    await relogio.advance(segundos(5))
    expect(diffs.length).toBe(2)
    expect(await ui.find({ type: 'Button', text: /^Git 2$/ })).toBeDefined()

    // na aba Codigo, o resultado da ferramenta espera o diff e a arvore
    lento = false
    await naArvore(ui)
    lento = true
    diffs.length = 0
    escrever()
    await relogio.settle()
    expect([devolvidas, diffs.length]).toEqual([4, 1])
    await relogio.advance(segundos(1))
    expect(devolvidas).toBe(5)
  })

  test('no herdr-app, o painel de la que passa a aparecer refaz o diff e a arvore para o Resumo, e a ferramenta que muda arquivo tambem; fora da vista, nenhum git roda', async ($, on) => {
    const { relogio, sessao, marco } = mundo($, on)
    const rodados: string[] = []
    let diff = REGISTER
    const herdr = noHerdr(on, a => {
      rodados.push(a)
      return /rev-parse --show-toplevel/.test(a) ? 'D:/ws/a\n'
        : /stash create/.test(a) ? 'abc123\n'
        : /ls-files --cached/.test(a) ? 'hooks/outro.js\0hooks/register.js\0'
        : /diff --no-color --no-ext-diff abc123/.test(a) ? diff
        : ''
    })
    on('tool.call', { tool: 'Write' }, () => ({ result: {} }) as never)
    await sessao()
    await marco({ marco: 'inicio', documento: 'doc' })
    const dados = () => JSON.parse(herdr.arquivos[`${herdr.dir}/dados.json`]!)
    // fora da vista, a ferramenta que muda arquivo nao roda git nenhum
    rodados.length = 0
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/hooks/register.js', content: 'x' } as never)
    await relogio.advance(segundos(1))
    expect(rodados).toEqual([])

    // o painel aparece: o Resumo ja traz o selo e o bloco Codigo, sem a aba Codigo
    await herdr.tique(relogio)
    expect([dados().aba, dados().abas.find((a: { id: string }) => a.id === 'codigo').selo, dados().corpo.codigo.numero, dados().corpo.codigo.rotulo]).toEqual(['resumo', '1', '1', 'arquivo alterado'])
    // so na passagem: a vista e sem nada mudar, o git nao roda de novo
    rodados.length = 0
    await herdr.tique(relogio)
    expect(rodados).toEqual([])

    // a ferramenta que muda arquivo, com o painel a vista
    diff = `${REGISTER}${REGISTER.replaceAll('register.js', 'outro.js')}`
    await $.tool.call({ tool: 'Write', file_path: 'D:/ws/a/hooks/outro.js', content: 'x' } as never)
    await herdr.tique(relogio)
    expect([dados().abas.find((a: { id: string }) => a.id === 'codigo').selo, dados().corpo.codigo.numero, dados().corpo.codigo.rotulo]).toEqual(['2', '2', 'arquivos alterados'])
  })
})

// A leva viva fora do pane: a faixa acima do prompt, o sufixo do spinner e a linha do marco.
const FAIXA = { plugin: 'macrex-skills', component: 'AbovePrompt', surface: 'terminal' } as const
const PROPS_DA_FAIXA = { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} }

describe('faixa da leva', () => {
  test('no workflow a faixa conta os tickets que os agentes marcam de dentro dele, os paralelos juntos', async ($, on) => {
    const { marco } = mundo($, on)
    on('ui.panes', () => ({ value: [] }))
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return h(Text, {}, 'outro mod')
    })
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: [...TICKETS, { id: '03', titulo: 'Tres' }, { id: '04', titulo: 'Quatro' }] })
    await marco({ marco: 'fase', fase: 'implement', modo: 'workflow' })
    const ui = await $.ui.mount({ ...FAIXA, props: PROPS_DA_FAIXA } as never)
    const linha = async () => {
      await ui.redraw(PROPS_DA_FAIXA as never)
      return (await ui.find({ type: 'Text', text: /^Leva/ }))?.text
    }
    const doAgente = (agentId: string, input: Record<string, unknown>) => $.tool.call({ tool: MARCO, agentId, ...input } as never)
    expect(await linha()).toMatch(/^Leva · implement · ticket 0\/4 · /)
    await doAgente('a1', { marco: 'ticket', ticket: '01' })
    expect(await linha()).toMatch(/^Leva · implement · ticket 1\/4 · /)
    await doAgente('a1', { marco: 'portao', ticket: '01', portao: 'verde' })
    // a onda seguinte roda dois juntos: a faixa diz os dois
    await doAgente('a2', { marco: 'ticket', ticket: '02' })
    await doAgente('a3', { marco: 'ticket', ticket: '03' })
    expect(await linha()).toMatch(/^Leva · implement · tickets 2 e 3\/4 · /)
    await doAgente('a2', { marco: 'portao', ticket: '02', portao: 'verde' })
    expect(await linha()).toMatch(/^Leva · implement · ticket 3\/4 · /)
    await doAgente('a3', { marco: 'portao', ticket: '03', portao: 'verde' })
    expect(await linha()).toMatch(/^Leva · implement · ticket 3\/4 · /)
  })

  test('a faixa mostra a leva aberta numa linha com o Abrir painel, estreita da direita para a esquerda e some com survey, sem leva ou fechada', async ($, on) => {
    const { marco, relogio } = mundo($, on)
    const abertos = new Set<string>()
    on('ui.open', ($, e) => { abertos.add(e.id); return { value: { isPlaced: true } } })
    on('ui.panes', () => ({ value: [...abertos].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })) }))
    // o que outro mod desenha na faixa fica embaixo da linha da leva
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return h(Text, {}, 'outro mod')
    })

    const ui = await $.ui.mount({ ...FAIXA, props: PROPS_DA_FAIXA } as never)
    expect(await ui.find({ text: /^Leva/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^outro mod$/ })).toBeDefined()

    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'ticket', ticket: '01' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    await marco({ marco: 'ticket', ticket: '02' })
    await relogio.advance(segundos(80))
    await ui.redraw(PROPS_DA_FAIXA as never)
    // uma contagem so, a do ticket em curso: sem os verdes, que o painel mostra
    expect(await quadro(ui)).toMatch(/^Leva · implement · ticket 2\/2 · 1m20s {2}\[ Abrir painel \]\noutro mod$/)

    // estreita: sai o tempo, depois o ticket, depois a fase
    const larg = (n: number) => ui.redraw({ ...PROPS_DA_FAIXA, bodyColumns: n } as never)
    await larg(46)
    expect((await ui.find({ type: 'Text', text: /^Leva/ }))?.text).toBe('Leva · implement · ticket 2/2')
    await larg(40)
    expect((await ui.find({ type: 'Text', text: /^Leva/ }))?.text).toBe('Leva · implement')
    await larg(30)
    expect((await ui.find({ type: 'Text', text: /^Leva/ }))?.text).toBe('Leva')

    // o Abrir painel abre o pane e some
    await larg(120)
    await ui.press({ key: 'faixa:abrir' })
    expect([...abertos]).toEqual(['painel-macrex'])
    expect(await ui.find({ type: 'Button', text: /Abrir painel/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^Leva · implement/ })).toBeDefined()

    await ui.redraw({ ...PROPS_DA_FAIXA, hasSurvey: true } as never)
    expect(await ui.find({ text: /^Leva/ })).toBeUndefined()
    await marco({ marco: 'fechamento' })
    await ui.redraw(PROPS_DA_FAIXA as never)
    expect(await ui.find({ text: /^Leva/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^outro mod$/ })).toBeDefined()
  })

  test('o portao vermelho acende o alerta na faixa e num toast, uma vez; o ticket que recomeca, o verde e o fechamento o apagam', async ($, on) => {
    const { marco, relogio, sessao, toasts } = mundo($, on)
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => h($.ui.resolve(e).Box, {}))
    on('ui.panes', () => ({ value: [] }))
    await sessao()
    const ui = await $.ui.mount({ ...FAIXA, props: PROPS_DA_FAIXA } as never)
    const alertas = () => toasts.filter(t => t.startsWith('Alerta:'))
    const linhaDoAlerta = async () => {
      await ui.redraw(PROPS_DA_FAIXA as never)
      return ui.find({ type: 'Text', text: /portão vermelho/ })
    }
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'ticket', ticket: '01' })
    expect(await linhaDoAlerta()).toBeUndefined()

    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho' })
    const alerta = await linhaDoAlerta()
    expect(alerta?.text).toBe('ticket 01 com portão vermelho')
    expect(alerta?.props.color).toBe('#f7768e')
    // a linha do alerta fica embaixo da linha da leva
    expect(await quadro(ui)).toMatch(/^.*implement · ticket 1\/2.*\nticket 01 com portão vermelho\n?$/)
    // o toast sai uma vez, nao a cada tique
    await relogio.advance(segundos(3))
    expect(alertas()).toEqual(['Alerta: ticket 01 com portão vermelho'])

    // o reparo recomeca o ticket e apaga o alerta; vermelho de novo e um alerta novo
    await marco({ marco: 'ticket', ticket: '01' })
    expect(await linhaDoAlerta()).toBeUndefined()
    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho', reparos: 1 })
    expect(alertas()).toHaveLength(2)

    // dois ao mesmo tempo dividem a linha; o verde apaga o dele
    await marco({ marco: 'ticket', ticket: '02' })
    await marco({ marco: 'portao', ticket: '02', portao: 'vermelho' })
    expect((await linhaDoAlerta())?.text).toBe('ticket 01 com portão vermelho · ticket 02 com portão vermelho')
    await marco({ marco: 'portao', ticket: '01', portao: 'verde', reparos: 2 })
    expect((await linhaDoAlerta())?.text).toBe('ticket 02 com portão vermelho')

    // o fechamento apaga o alerta e a faixa fica vazia
    await marco({ marco: 'fechamento' })
    expect(await linhaDoAlerta()).toBeUndefined()
    expect(await quadro(ui)).toBe('')
    expect(alertas()).toHaveLength(3)
    expect(await ui.find({ text: /Leva/ })).toBeUndefined()
  })

  test('durante o turno a faixa tira a linha da leva, que o spinner ja mostra, e guarda a do alerta', async ($, on) => {
    const { marco } = mundo($, on)
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => h($.ui.resolve(e).Box, {}))
    on('ui.panes', () => ({ value: [] }))
    const ui = await $.ui.mount({ ...FAIXA, props: PROPS_DA_FAIXA } as never)
    await marco({ marco: 'inicio', documento: 'doc' })
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'ticket', ticket: '01' })
    await ui.redraw({ ...PROPS_DA_FAIXA, isWorking: true } as never)
    expect(await quadro(ui)).toBe('')
    await marco({ marco: 'portao', ticket: '01', portao: 'vermelho' })
    await ui.redraw({ ...PROPS_DA_FAIXA, isWorking: true } as never)
    expect(await quadro(ui)).toMatch(/^ticket 01 com portão vermelho\n?$/)
    // parada, a linha da leva volta com o Abrir painel
    await ui.redraw(PROPS_DA_FAIXA as never)
    expect(await quadro(ui)).toMatch(/^Leva · implement · ticket 1\/2 · 0s {2}\[ Abrir painel \]\nticket 01 com portão vermelho/)
  })

  test('sem leva, o agente aguardando e o sem saida acendem o alerta na faixa e num toast, e somem com a causa; o Resumo segue no repouso', { timeoutMs: 30000 }, async ($, on) => {
    const { relogio, sessao, toasts } = mundo($, on)
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => h($.ui.resolve(e).Box, {}))
    on('ui.panes', () => ({ value: [] }))
    on('tool.call', { tool: 'Agent' }, ($, e) => ({ result: { status: 'async_launched', agentId: e.name === 'sonnet-espera' ? 'a1' : 'a2' } }) as never)
    on('tool.call', { tool: 'Read' }, () => ({ result: {} }) as never)
    const info = (id: string, status: string) => ({ id, description: 'd', type: 'general-purpose', status })
    let lista = [info('a1', 'running'), info('a2', 'running')]
    on('agent.list', () => ({ value: lista }))
    await sessao()
    const faixa = await $.ui.mount({ ...FAIXA, props: PROPS_DA_FAIXA } as never)
    const alerta = async () => {
      await faixa.redraw(PROPS_DA_FAIXA as never)
      return faixa.find({ type: 'Text', text: /aguardando|sem saída/ })
    }
    const alertas = () => toasts.filter(t => t.startsWith('Alerta:'))
    for (const name of ['sonnet-espera', 'sonnet-lento']) await $.tool.call({ tool: 'Agent', name, description: 'd', prompt: 'p' } as never)
    await relogio.advance(segundos(1))
    expect(await alerta()).toBeUndefined()

    // a lista oficial diz que o agente aguarda: alerta amarelo, so a linha dele, sem leva
    lista = [info('a1', 'waiting'), info('a2', 'running')]
    await relogio.advance(segundos(1))
    const aguardando = await alerta()
    expect(aguardando?.text).toBe('sonnet-espera aguardando')
    expect(aguardando?.props.color).toBe('#e0af68')
    expect(await faixa.find({ text: /Leva/ })).toBeUndefined()
    expect(alertas()).toEqual(['Alerta: sonnet-espera aguardando'])
    // de volta a rodar, o alerta some
    lista = [info('a1', 'running'), info('a2', 'running')]
    await relogio.advance(segundos(1))
    expect(await alerta()).toBeUndefined()

    // o que chama ferramenta segue quieto do alerta; o outro passa de 10 min sem saida
    await relogio.advance(segundos(60))
    await $.tool.call({ tool: 'Read', file_path: 'a.md', agentId: 'a1' } as never)
    await relogio.advance(segundos(541))
    expect((await alerta())?.text).toBe('sonnet-lento sem saída há 10 min')
    await relogio.advance(segundos(5))
    expect(alertas()).toEqual(['Alerta: sonnet-espera aguardando', 'Alerta: sonnet-lento sem saída há 10 min'])
    // a proxima ferramenta dele apaga o alerta
    await $.tool.call({ tool: 'Read', file_path: 'b.md', agentId: 'a2' } as never)
    await relogio.advance(segundos(1))
    expect(await alerta()).toBeUndefined()

    // sem leva, o Resumo segue no repouso, sem os agentes
    const pane = await $.ui.mount(PANE)
    expect(await pane.find({ text: /sonnet/ })).toBeUndefined()
    expect(await pane.find({ text: /▐▛███▜▌/ })).toBeDefined()
  })

  test('o inicio da leva guarda o agente vivo de fora dela: o alerta dele segue, e o cartao Fora dos tickets nao o mostra', async ($, on) => {
    const { marco, relogio, sessao } = mundo($, on)
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => h($.ui.resolve(e).Box, {}))
    on('ui.panes', () => ({ value: [] }))
    on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'a1' } }) as never)
    on('agent.list', () => ({ value: [{ id: 'a1', description: 'd', type: 'general-purpose', status: 'waiting' }] }))
    await sessao()
    const faixa = await $.ui.mount({ ...FAIXA, props: PROPS_DA_FAIXA } as never)
    await $.tool.call({ tool: 'Agent', name: 'sonnet-antes', description: 'd', prompt: 'p' } as never)
    await relogio.advance(segundos(1))
    await marco({ marco: 'inicio', documento: 'doc' })
    await relogio.advance(segundos(1))
    await faixa.redraw(PROPS_DA_FAIXA as never)
    expect((await faixa.find({ type: 'Text', text: /aguardando/ }))?.text).toBe('sonnet-antes aguardando')
    // no pane, o alerta dele vai a barra de acao, com o Parar; a Execucao nao ganha o cartao
    const pane = await $.ui.mount(PANE)
    await pane.press({ key: 'aba:execucao' })
    expect(await quadro(pane)).toMatch(/\nsonnet-antes aguardando {2}\[ Parar \]\n/)
    expect(await pane.find({ type: 'Text', text: /^Fora dos tickets$/ })).toBeUndefined()
    expect(await pane.findAll({ type: 'Text', text: /sonnet-antes/ })).toHaveLength(1)
  })

  test('a permissao pendente acende o alerta, sem decidir nada; o fim da ferramenta ou do turno o apaga', async ($, on) => {
    const { sessao, toasts } = mundo($, on)
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => h($.ui.resolve(e).Box, {}))
    on('ui.panes', () => ({ value: [] }))
    on('classic.PermissionRequest', () => ({}) as never)
    on('tool.call', { tool: 'Bash' }, () => ({ result: {} }) as never)
    on('tool.call', { tool: 'Read' }, () => ({ result: {} }) as never)
    on('turn.complete', () => ({ text: '' }))
    await sessao()
    const faixa = await $.ui.mount({ ...FAIXA, props: PROPS_DA_FAIXA } as never)
    const alerta = async () => {
      await faixa.redraw(PROPS_DA_FAIXA as never)
      return faixa.find({ type: 'Text', text: /permissão/ })
    }
    const r = await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm x' } } as never)
    // so observa: a decisao fica com o Claude Code
    expect((r as { decision?: unknown })?.decision).toBeUndefined()
    const pendente = await alerta()
    expect(pendente?.text).toBe('permissão pendente: Bash')
    expect(pendente?.props.color).toBe('#e0af68')
    expect(toasts).toEqual(['Alerta: permissão pendente: Bash'])

    // a ferramenta de um sub-agente nao responde a permissao do loop principal
    await $.tool.call({ tool: 'Read', file_path: 'a.md', agentId: 'a1' } as never)
    expect((await alerta())?.text).toBe('permissão pendente: Bash')
    await $.tool.call({ tool: 'Bash', command: 'rm x' } as never)
    expect(await alerta()).toBeUndefined()

    await $.classic.PermissionRequest({ tool_name: 'Write', tool_input: {} } as never)
    expect((await alerta())?.text).toBe('permissão pendente: Write')
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as never)
    expect(await alerta()).toBeUndefined()

    // a do sub-agente so se apaga com o loop dele: o fim do turno principal nao a toca
    await $.classic.PermissionRequest({ tool_name: 'Edit', tool_input: {}, agent_id: 'a1' } as never)
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as never)
    expect((await alerta())?.text).toBe('permissão pendente: Edit')
    await $.tool.call({ tool: 'Read', file_path: 'b.md', agentId: 'a1' } as never)
    expect(await alerta()).toBeUndefined()
    expect(toasts).toHaveLength(3)
  })

  test('o session.start de novo (o hot reload) troca os tiques do relogio, sem somar outro por segundo', async ($, on) => {
    const { relogio, sessao } = mundo($, on)
    on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'a1' } }) as never)
    let leituras = 0
    on('agent.list', () => { leituras++; return { value: [{ id: 'a1', description: 'd', type: 'general-purpose', status: 'running' }] } })
    await sessao()
    await sessao()
    await sessao()
    await $.tool.call({ tool: 'Agent', name: 'sonnet-vivo', description: 'd', prompt: 'p' } as never)
    await relogio.advance(segundos(3))
    expect(leituras).toBe(3)
  })

  test('o agente aberto depois do fechamento nao entra no cartao da leva fechada', async ($, on) => {
    const { marco } = mundo($, on)
    on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched', agentId: 'x' } }) as never)
    await marco({ marco: 'inicio', documento: 'doc' })
    await $.tool.call({ tool: 'Agent', name: 'opus-da-leva', description: 'd', prompt: 'p' } as never)
    await marco({ marco: 'fechamento' })
    await $.tool.call({ tool: 'Agent', name: 'opus-depois', description: 'd', prompt: 'p' } as never)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'aba:execucao' })
    expect(await ui.find({ type: 'Text', text: /opus-da-leva/ })).toBeDefined()
    expect(await ui.find({ text: /opus-depois/ })).toBeUndefined()
  })

  test('o spinner leva a fase e o ticket da leva ativa antes da reticencia, a mesma contagem da faixa', async ($, on) => {
    const { marco } = mundo($, on)
    const sufixos: string[] = []
    on('ui.render', { component: 'Spinner' }, ($, e) => {
      sufixos.push(e.props.suffix)
      const { Text } = $.ui.resolve(e)
      return h(Text, {}, `${e.props.word}${e.props.suffix}`)
    })
    const SPINNER = { plugin: 'macrex-skills', component: 'Spinner', props: { word: 'Sauteing', message: null, suffix: '…', mode: 'responding' } } as const
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...SPINNER, surface } as never)
      expect(sufixos.at(-1)).toBe('…')
      await ui.unmount()
    }
    await marco({ marco: 'inicio', documento: 'doc' })
    let ui = await $.ui.mount({ ...SPINNER, surface: 'terminal' } as never)
    expect(sufixos.at(-1)).toBe(' · to-spec…')
    await ui.unmount()
    await marco({ marco: 'tickets', tickets: TICKETS })
    await marco({ marco: 'fase', fase: 'implement' })
    await marco({ marco: 'portao', ticket: '01', portao: 'verde' })
    for (const surface of SURFACES) {
      ui = await $.ui.mount({ ...SPINNER, surface } as never)
      expect(await ui.find({ type: 'Text', text: /^Sauteing · implement · ticket 1\/2…$/ })).toBeDefined()
      await ui.unmount()
    }
    await marco({ marco: 'fechamento' })
    ui = await $.ui.mount({ ...SPINNER, surface: 'terminal' } as never)
    expect(sufixos.at(-1)).toBe('…')
  })

  test('a chamada do faz_marco na conversa e uma linha apagada com o marco e o resumo', async ($, on) => {
    on('ui.render', { component: 'ToolUse' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return h(Text, {}, `generica ${e.props.tool}`)
    })
    const linha = async (input: Record<string, unknown>, isErrored = false) => {
      const ui = await $.ui.mount({
        plugin: 'macrex-skills',
        surface: 'terminal',
        component: 'ToolUse',
        props: { tool_use_id: 't', tool: MARCO, input, isRunning: false, isErrored, isInterrupted: false },
      } as never)
      const texto = await ui.find({ type: 'Text', text: /^◆/ })
      await ui.unmount()
      return texto
    }
    expect((await linha({ marco: 'portao', ticket: '01', portao: 'verde', testes: '3/4' }))?.text).toBe('◆ marco portao · ticket 01 · verde')
    expect((await linha({ marco: 'fase', fase: 'implement', modo: 'inline' }))?.text).toBe('◆ marco fase · implement')
    const inicio = await linha({ marco: 'inicio', documento: 'doc' })
    expect(inicio?.text).toBe('◆ marco inicio')
    expect(inicio?.props.dimColor).toBe(true)
    expect((await linha({ marco: 'ticket', ticket: '9' }, true))?.props.color).toBe('#f7768e')
    // as outras ferramentas ficam com a linha delas
    const bash = await $.ui.mount({ plugin: 'macrex-skills', surface: 'terminal', component: 'ToolUse', props: { tool_use_id: 'b', tool: 'Bash', input: { command: 'ls' }, isRunning: false, isErrored: false, isInterrupted: false } } as never)
    expect(await bash.find({ text: /◆/ })).toBeUndefined()
    expect(await bash.find({ type: 'Text', text: /^generica Bash$/ })).toBeDefined()
  })
})
