// Testes da visao do painel (hooks/painel/dominio/visao.ts): o estado entra, o objeto sai. Rode com
// `claude plugin test .` na raiz do repositorio.
import { describe, expect, test } from 'claude-code/testing'
import { visao } from './painel/dominio/visao.ts'
import type { Changes, Codigo, EntradaDaVisao, Execucao, Resumo, GrillDaVisao, Uso } from './painel/dominio/visao.ts'
import { pedacos } from './painel/dominio/diff.ts'
import { grafoEmSvg } from './painel/dominio/grafo.ts'
import { EXEMPLOS } from './visao.exemplos.ts'

const base = EXEMPLOS.resumo!
const com = (mudar: Partial<EntradaDaVisao>): EntradaDaVisao => ({ ...base, ...mudar })
const leva = base.leva!
const grill = base.grill!
// a base sem o alerta do agente sem saida
const quietos = base.agentes.map(a => ({ ...a, estado: 'concluido' as const, duracao: 60000 }))
const corpo = <T>(e: EntradaDaVisao) => visao(e).corpo as T

describe('visao do painel', () => {
  test('a aba Grill traz o Prompt do grill ainda nao executado na barra, com o Grill na tela so com a pagina aberta; executado pela leva, aberta ou fechada, ele sai da barra para o cartao do corpo', async () => {
    const semLeva = visao(com({ aba: 'grill', leva: null }))
    expect(semLeva.barra).toEqual({ tipo: 'prompt', texto: grill.linha, clear: { key: 'grill:clear', rotulo: 'Clear' }, executar: { key: 'grill:colar', rotulo: 'Executar' } })
    expect((semLeva.corpo as GrillDaVisao).grill?.prompt).toBeUndefined()
    const comTela = visao(com({ aba: 'grill', leva: null, grill: { ...grill, tela: 'http://127.0.0.1:1/g/x/20261128-000000?t=ab' } })).barra
    expect(comTela?.tipo === 'prompt' && comTela.tela).toEqual({ key: 'tela:abrir', rotulo: 'Grill na tela' })
    // a leva velha do mesmo documento, de antes do grill, nao o executou
    expect(visao(com({ aba: 'grill', leva: { ...leva, inicio: grill.inicio - 1 } })).barra?.tipo).toBe('prompt')

    // a leva em curso do documento do grill o executou: o cartao, recolhido, com o Ver, o Copiar e o Executar de novo
    const executado = visao(com({ aba: 'grill' }))
    expect(executado.barra?.tipo).not.toBe('prompt')
    expect((executado.corpo as GrillDaVisao).grill?.prompt).toEqual({
      texto: grill.linha,
      estadoTexto: 'executado · leva em curso',
      aberto: false,
      alternar: { key: 'grill:prompt', rotulo: 'Ver' },
      copiar: { key: 'grill:copiar-prompt', rotulo: 'Copiar' },
      executar: { key: 'grill:colar', rotulo: 'Executar de novo' },
    })
    const fechada = corpo<GrillDaVisao>(com({ aba: 'grill', leva: { ...leva, fechada: true }, promptAberto: true })).grill?.prompt
    expect(fechada).toMatchObject({ estadoTexto: 'executado · leva fechada', aberto: true, alternar: { rotulo: 'Recolher' } })
    // o grill sem Prompt nao tem a acao da aba: vale a regra das outras
    expect(visao(com({ aba: 'grill', grill: { ...grill, linha: undefined } })).barra?.tipo).toBe('alerta')
  })

  test('a aba Codigo traz o arquivo aberto na barra, com o Copiar diff e o Descartar dele', async () => {
    const c = 'hooks/painel/features/nucleo.ts'
    expect(visao(com({ aba: 'codigo', aberto: c })).barra).toEqual({
      tipo: 'diff',
      caminho: c,
      nome: 'nucleo.ts',
      mais: 3,
      menos: 1,
      copiar: { key: `diff:copiar:${c}`, rotulo: 'Copiar diff' },
      descartar: { key: `diff:descartar:${c}`, rotulo: 'Descartar' },
    })
    // sem arquivo aberto, ou aberto um que saiu do diff, a regra das outras abas
    expect(visao(com({ aba: 'codigo' })).barra?.tipo).toBe('alerta')
    expect(visao(com({ aba: 'codigo', aberto: 'sumiu.ts' })).barra?.tipo).toBe('alerta')
    // o aberto que a aba nao mostra (o filtro o tirou, a pasta dele esta fechada) tambem nao tem barra
    expect(visao(com({ aba: 'codigo', aberto: c, filtro: 'estado' })).barra?.tipo).toBe('alerta')
    expect(visao(com({ aba: 'codigo', aberto: c, soAlterados: false })).barra?.tipo).toBe('alerta')
    expect(visao(com({ aba: 'codigo', aberto: c, soAlterados: false, pastas: ['hooks/', 'hooks/painel/', 'hooks/painel/features/'] })).barra?.tipo).toBe('diff')
  })

  test('o Prompt que a leva ainda nao tirou da tela vem na barra do Resumo, antes dos alertas, e nao nas outras abas fora da Grill', async () => {
    const naTela = { ...grill, fora: undefined }
    expect(visao(com({ aba: 'resumo', grill: naTela, permissao: { ferramenta: 'Bash' } })).barra?.tipo).toBe('prompt')
    for (const aba of ['execucao', 'uso', 'codigo']) expect(visao(com({ aba, vistaChanges: 'arvore', grill: naTela, permissao: { ferramenta: 'Bash' } })).barra?.tipo).toBe('alerta')
    // o grill tirado da tela pela leva nao pede mais nada fora da aba Grill
    expect(visao(com({ aba: 'uso', agentes: quietos })).barra).toBeNull()
  })

  test('o grill aguardando resposta vem na barra fora da aba Grill, com o caminho para ela', async () => {
    const aguardando = { ...grill, fora: undefined, documento: undefined, linha: undefined, fim: undefined, perguntas: [{ id: 'p', tema: 'Modo', pergunta: 'Qual?' }] }
    expect(visao(com({ leva: null, grill: aguardando })).barra).toEqual({ tipo: 'grill', texto: 'o grill aguarda a sua resposta · Modo', abrir: { key: 'barra:grill', rotulo: 'Abrir Grill' } })
    // na aba Grill a pergunta ja esta a vista: a barra passa a regra adiante
    expect(visao(com({ leva: null, agentes: [], grill: aguardando, aba: 'grill' })).barra).toBeNull()
  })

  test('o primeiro alerta vem na barra com a contagem dos outros, e o Parar quando ele e de um agente vivo', async () => {
    const vermelho = { ...leva, tickets: leva.tickets.map(t => (t.id === 'T3' ? { ...t, estado: 'vermelho' as const } : t)) }
    expect(visao(com({ leva: vermelho, permissao: { ferramenta: 'Bash' } })).barra).toEqual({ tipo: 'alerta', texto: 'ticket T3 com portão vermelho', vermelho: true, mais: 2 })
    expect(visao(com({})).barra).toEqual({ tipo: 'alerta', texto: 'Explore · API do herdr-app sem saída há 11 min', vermelho: false, mais: 0, parar: { key: 'agente:parar:a5', rotulo: 'Parar' } })
    const aguardando = quietos.map(a => (a.id === 'a4' ? { ...a, estado: 'aguardando' as const, taskId: 'tk4' } : a))
    expect(visao(com({ agentes: aguardando })).barra).toMatchObject({ tipo: 'alerta', texto: 'T4 · queda para o pane aguardando', parar: { key: 'agente:parar:tk4' } })
    // a permissao pedida por um sub-agente vivo e um alerta dele; a da sessao principal nao tem Parar
    expect(visao(com({ agentes: base.agentes.filter(a => a.id !== 'a5'), permissao: { ferramenta: 'Bash', agentId: 'a4' } })).barra).toMatchObject({ tipo: 'alerta', texto: 'permissão pendente: Bash', parar: { key: 'agente:parar:a4' } })
    expect(visao(com({ agentes: quietos, permissao: { ferramenta: 'Bash' } })).barra).toEqual({ tipo: 'alerta', texto: 'permissão pendente: Bash', vermelho: false, mais: 0 })
  })

  test('a leva fechada sem o /cpv so avisa na barra; com o /cpv, ou sem nada a pedir, a barra some', async () => {
    const fechada = { ...leva, fechada: true, fase: 'fechamento', fim: base.agora }
    expect(visao(com({ leva: fechada, agentes: quietos })).barra).toEqual({ tipo: 'cpv', texto: 'leva fechada, falta o /cpv' })
    expect(visao(com({ leva: { ...fechada, cpv: base.agora }, agentes: quietos })).barra).toBeNull()
    expect(visao(com({ agentes: quietos })).barra).toBeNull()
  })

  test('a ordem da barra: a acao da aba, o Prompt, o grill aguardando, o alerta, o /cpv', async () => {
    const fechada = { ...leva, fechada: true, fim: base.agora }
    const prompt = { ...grill, fora: undefined }
    const aguardando = { ...grill, fora: undefined, documento: undefined, linha: undefined, perguntas: [{ id: 'p', tema: 'T', pergunta: 'Q?' }] }
    const alerta = { permissao: { ferramenta: 'Bash' } }
    const tipo = (e: Partial<EntradaDaVisao>) => visao(com({ agentes: quietos, leva: fechada, ...e })).barra?.tipo
    // o diff aberto na arvore, que so a leva em curso mostra (a Files esta desativada)
    expect(tipo({ aba: 'codigo', leva, aberto: 'hooks/painel/estado.ts', grill: prompt, ...alerta })).toBe('diff')
    expect(tipo({ aba: 'codigo', leva, grill: prompt, ...alerta })).toBe('alerta')
    expect(tipo({ grill: prompt, ...alerta })).toBe('prompt')
    expect(tipo({ grill: aguardando, ...alerta })).toBe('grill')
    expect(tipo({ ...alerta })).toBe('alerta')
    expect(tipo({})).toBe('cpv')
  })

  test('a aba de antes da atualizacao cai na Resumo, e sem leva nem grill a Resumo e o repouso', async () => {
    for (const aba of ['painel', 'tickets', 'arquivos']) expect(visao(com({ aba })).aba).toBe('resumo')
    const repouso = visao(com({ leva: null, grill: null, agentes: [] }))
    expect(repouso).toMatchObject({ v: 1, aba: 'resumo', repouso: true, corpo: null, barra: null, cabecalho: { sobre: 'Sessão', titulo: 'skills-publico' } })
    // as outras abas seguem desenhando sem leva
    expect(visao(com({ leva: null, grill: null, aba: 'uso' })).corpo?.tipo).toBe('uso')
  })

  test('o cabecalho e a barra de abas: o documento, o modo e o branch, o tempo, a fase em curso, e os selos da Execucao e da Codigo', async () => {
    const v = visao(base)
    expect(v.cabecalho).toEqual({ sobre: 'Leva · sub-agents · leva/painel-herdr-app', titulo: leva.documento, tempo: '14m00s', fase: { texto: 'implement · em curso', estado: 'em-curso' } })
    expect(v.abas).toEqual([
      { id: 'resumo', nome: 'Resumo', key: 'aba:resumo' },
      { id: 'grill', nome: 'Grill', key: 'aba:grill' },
      { id: 'execucao', nome: 'Execução', key: 'aba:execucao', selo: '3/5' },
      { id: 'codigo', nome: 'Git', key: 'aba:codigo', selo: '6' },
      { id: 'uso', nome: 'Uso', key: 'aba:uso' },
    ])
    expect(visao(com({ leva: { ...leva, fechada: true } })).cabecalho.fase).toEqual({ texto: 'leva fechada', estado: 'fechada' })
  })

  test('o grill comecado depois da leva fechada tira a leva do painel: a Execucao, o selo e o Resumo ficam sem ela', async () => {
    const fechada = { ...leva, fechada: true, fase: 'fechamento', fim: base.agora - 120000 }
    const novo = { ...grill, fora: undefined, documento: undefined, fim: undefined, linha: undefined, inicio: base.agora - 60000 }
    const v = visao(com({ aba: 'execucao', leva: fechada, grill: novo, agentes: quietos }))
    expect(v.cabecalho).toMatchObject({ sobre: 'Grill', titulo: novo.pedido })
    expect((v.corpo as Execucao).ondas).toEqual([])
    expect(v.abas.find(a => a.id === 'execucao')?.selo).toBeUndefined()
    expect(corpo<Resumo>(com({ leva: fechada, grill: novo, agentes: quietos })).execucao).toMatchObject({ vazio: true, rotulo: 'sem leva' })
    // o grill de antes da leva segue com ela
    expect((visao(com({ aba: 'execucao', leva: fechada, agentes: quietos })).corpo as Execucao).ondas.length).toBeGreaterThan(0)
  })

  test('o cabecalho da leva fechada diz se o /cpv ja rodou; sem ele, quem avisa que falta e a barra', async () => {
    const fechada = { ...leva, fechada: true, fase: 'fechamento', fim: base.agora }
    const semCpv = visao(com({ leva: fechada, agentes: quietos }))
    expect(semCpv.cabecalho.fase).toEqual({ texto: 'leva fechada', estado: 'fechada' })
    expect(semCpv.barra?.tipo).toBe('cpv')
    const comCpv = visao(com({ leva: { ...fechada, cpv: base.agora }, agentes: quietos }))
    expect(comCpv.cabecalho.fase).toEqual({ texto: 'leva fechada · /cpv rodou', estado: 'fechada' })
    expect(comCpv.barra).toBeNull()
  })

  test('o Resumo: o trilho das sete fases com a cumprida, a em curso, a que falta e a marca sem a skill, e a previsao', async () => {
    const r = corpo<Resumo>(base)
    expect(r.fases.trilho.map(f => [f.id, f.estado, f.tempo, f.semSkill])).toEqual([
      ['grill', 'cumprida', '3m00s', undefined],
      ['spec', 'cumprida', '2m00s', undefined],
      ['tickets', 'cumprida', '2m00s', undefined],
      ['implement', 'em-curso', '10m00s', 'implement-spec'],
      ['revisao', 'falta', undefined, undefined],
      ['correcoes', 'falta', undefined, undefined],
      ['qualidade', 'falta', undefined, undefined],
    ])
    expect(r.fases.trilho.map(f => f.nome)).toEqual(['grill', 'spec', 'tickets', 'implement', 'revisão', 'correções', 'qualidade'])
    expect(r.fases.texto).toBe('fase 4 de 7 · implement há 10m00s')
    // a parte em destaque da previsao vem separada do tempo da maquina contra o previsto
    expect(r.fases.previsao).toEqual({ destaque: '56% do previsto', texto: '14m00s de ≈25m', fracao: 0.56, acima: false })
    // a espera pelo usuario sai do tempo da maquina; passar do previsto enche a barra e a marca
    const esperou = corpo<Resumo>(com({ leva: { ...leva, esperas: [[base.agora - 240000, base.agora]] } })).fases.previsao
    expect(esperou).toMatchObject({ destaque: '40% do previsto', texto: '10m00s de ≈25m' })
    expect(corpo<Resumo>(com({ leva: { ...leva, previsao: 10 } })).fases.previsao).toEqual({ destaque: '140% do previsto', texto: '14m00s de ≈10m', fracao: 1, acima: true })
    expect(corpo<Resumo>(com({ leva: { ...leva, previsao: undefined } })).fases.previsao).toBeUndefined()
    // a fase fechamento, que a /faz marca antes do marco fechamento, nao esta no trilho: o texto a diz em curso
    const fechando = { ...leva, fase: 'fechamento', fases: [...leva.fases, 'revisao', 'correcoes', 'qualidade', 'fechamento'], entradas: { ...leva.entradas, fechamento: base.agora - 30000 } }
    expect(corpo<Resumo>(com({ leva: fechando })).fases.texto).toBe('fechamento há 30s')
  })

  test('o Resumo: os quatro blocos levam cada um a sua aba, com o numero separado do rotulo, e o Historico so vem com a leva fechada', async () => {
    const r = corpo<Resumo>(base)
    expect(r.grill).toEqual({ key: 'resumo:grill', vazio: false, numero: '5/5', rotulo: 'respondidas', estado: 'concluido', texto: 'concluído em 3m00s' })
    expect(r.execucao).toEqual({ key: 'resumo:execucao', vazio: false, numero: '3/5', rotulo: 'tickets verdes', segmentos: ['verde', 'verde', 'verde', 'em-curso', 'pendente'], texto: 'T4 em curso · 2 agentes vivos' })
    expect(r.codigo).toEqual({ key: 'resumo:codigo', vazio: false, numero: '6', rotulo: 'arquivos alterados', mais: 184, menos: 34, texto: 'de 214 no projeto' })
    // no Uso o numero e o custo, sem rotulo; depois dele, o total de tokens de todos os loops e os em
    // cache (lidos e escritos), com a parte deles; a janela e o contexto trazem o nome separado da porcentagem
    const tokens = { total: '1,9M', cache: '1,8M', parteCache: '94%' }
    expect(r.uso).toEqual({ key: 'resumo:uso', vazio: false, numero: 'US$ 4,12', tokens, janela: { nome: '5 h', texto: '62%', fracao: 0.62 }, contexto: { nome: 'contexto', texto: '41%', fracao: 0.41 } })
    expect(r.uso.rotulo).toBeUndefined()
    expect(corpo<Resumo>(com({ codigo: base.codigo.slice(0, 1) })).codigo).toMatchObject({ numero: '1', rotulo: 'arquivo alterado' })
    // sem numero, o rotulo diz o porque: o custo que ninguem mediu, e o bloco vazio do Resumo que o grill tomou
    const semCusto = corpo<Resumo>(com({ leva: { ...leva, custo: undefined }, medida: null })).uso
    expect(semCusto).toEqual({ key: 'resumo:uso', vazio: false, rotulo: 'sem custo medido', tokens })
    expect(semCusto.numero).toBeUndefined()
    // sem turno medido ainda, os tokens nao vem
    expect(corpo<Resumo>(com({ uso: {}, medida: null })).uso).toEqual({ key: 'resumo:uso', vazio: false, numero: 'US$ 4,12' })
    // o custo e so o da leva: o da sessao inteira (a medida) nao passa por ele
    expect(corpo<Resumo>(com({ leva: { ...leva, custo: undefined } })).uso).toEqual({ key: 'resumo:uso', vazio: false, rotulo: 'sem custo medido', tokens, janela: { nome: '5 h', texto: '62%', fracao: 0.62 }, contexto: { nome: 'contexto', texto: '41%', fracao: 0.41 } })
    const tomado = corpo<Resumo>(com({ grill: { ...grill, fora: undefined } }))
    expect([tomado.execucao, tomado.codigo, tomado.uso].map(b => [b.vazio, b.numero, b.rotulo])).toEqual([[true, undefined, 'sem leva'], [true, undefined, 'sem leva'], [true, undefined, 'sem leva']])
    expect(corpo<Resumo>(com({ grill: null })).grill).toEqual({ key: 'resumo:grill', vazio: true, rotulo: 'sem grill' })
    expect(r.limpar).toEqual({ key: 'painel:limpar', rotulo: 'Limpar painel' })
    const historico = [{ ...leva, documento: 'Antes', fechada: true, inicio: 0, fim: 60000, custo: 1, modelos: ['claude-sonnet-5-5'] }]
    expect(corpo<Resumo>(com({ historico })).historico).toBeUndefined()
    const fechada = corpo<Resumo>(com({ historico, leva: { ...leva, fechada: true, fim: base.agora } }))
    expect(fechada.historico).toEqual(['Antes · total 1m00s · US$ 1,00 · sub-agents · 3/5 verdes · reparos 1 · claude-sonnet-5-5'])
    expect(fechada.fases.texto).toBe('leva fechada')
    expect(fechada.fases.trilho.find(f => f.id === 'implement')?.estado).toBe('cumprida')
  })

  test('o Resumo do grill sem leva: o grill e a fase em curso, e os outros blocos vazios', async () => {
    const aguardando = { ...grill, fora: undefined, documento: undefined, fim: undefined, linha: undefined, perguntas: [...grill.perguntas.slice(0, 2), { id: 'p', tema: 'T', pergunta: 'Q?' }] }
    const v = visao(com({ leva: null, grill: aguardando }))
    expect(v.cabecalho).toEqual({ sobre: 'Grill', titulo: grill.pedido, tempo: '17m00s', fase: { texto: 'grill · em curso', estado: 'em-curso' } })
    const r = v.corpo as Resumo
    expect(r.fases.trilho.map(f => f.estado)).toEqual(['em-curso', 'falta', 'falta', 'falta', 'falta', 'falta', 'falta'])
    expect(r.fases.texto).toBe('fase 1 de 7 · grill há 17m00s')
    expect(r.grill).toMatchObject({ vazio: false, numero: '2/3', rotulo: 'respondidas', estado: 'em-curso' })
    expect([r.execucao.vazio, r.codigo.vazio, r.uso.vazio]).toEqual([true, true, true])
    // o grill novo na tela, sobre uma leva, toma o Resumo do mesmo jeito
    expect((visao(com({ grill: aguardando })).corpo as Resumo).execucao.vazio).toBe(true)
  })

  test('a aba Grill traz o resumo curto do entendimento com o Expandir para o completo; com a leva deste grill fechada, o resumo dela', async () => {
    const doGrill = (e: Partial<EntradaDaVisao>) => corpo<GrillDaVisao>(com({ aba: 'grill', ...e })).grill!.resumo
    expect(doGrill({})).toEqual({ daLeva: false, texto: grill.resumo, expandido: false, alternar: { key: 'grill:resumo', rotulo: 'Expandir' } })
    expect(doGrill({ resumoAberto: true })).toEqual({ daLeva: false, texto: grill.resumoCompleto, expandido: true, alternar: { key: 'grill:resumo', rotulo: 'Recolher' } })
    // sem o completo, nada a expandir; sem o resumo, o bloco some
    expect(doGrill({ resumoAberto: true, grill: { ...grill, resumoCompleto: undefined } })).toEqual({ daLeva: false, texto: grill.resumo, expandido: false })
    expect(doGrill({ grill: { ...grill, resumo: undefined, resumoCompleto: undefined } })).toBeUndefined()
    // o fechamento da leva do mesmo documento traz o resumo do grill com o que ela fez, no lugar do do entendimento
    const fechada = { ...leva, fechada: true, resumo: 'Painel no herdr-app entregue em 4 tickets.', resumoCompleto: 'Tudo o que a leva fez.' }
    expect(doGrill({ leva: fechada })).toMatchObject({ daLeva: true, texto: 'Painel no herdr-app entregue em 4 tickets.' })
    expect(doGrill({ leva: { ...fechada, documento: 'outra leva' } })).toMatchObject({ daLeva: false, texto: grill.resumo })
  })

  test('a aba Grill: o pedido, o estado, o tempo, as respondidas, cada pergunta com o tema e a resposta, e o entendimento', async () => {
    const perguntas = [
      { id: '1', tema: 'A', pergunta: 'Um?', resposta: 'sim' },
      { id: '2', tema: 'B', pergunta: 'Dois?', resposta: 'sem resposta' },
      { id: '3', tema: 'C', pergunta: 'Tres?' },
    ]
    const g = corpo<GrillDaVisao>(com({ aba: 'grill', leva: null, grill: { ...grill, perguntas, resumo: undefined, resumoCompleto: undefined } }))
    expect(g.historico).toEqual({ key: 'grill:historico', rotulo: 'Histórico' })
    expect(g.grill).toEqual({
      pedido: grill.pedido,
      estado: 'concluido',
      estadoTexto: 'concluído',
      tempo: '3m00s',
      respondidasTexto: '2 de 3 respondidas',
      // o texto do estado da pergunta vem pronto, como o do ticket
      perguntas: [
        { tema: 'A', pergunta: 'Um?', estado: 'respondida', estadoTexto: 'respondida', resposta: 'sim' },
        { tema: 'B', pergunta: 'Dois?', estado: 'sem-resposta', estadoTexto: 'sem resposta', resposta: 'sem resposta' },
        { tema: 'C', pergunta: 'Tres?', estado: 'aguardando', estadoTexto: 'aguardando' },
      ],
      entendimento: grill.documento,
    })
    expect(g.vazio).toBeUndefined()
    expect(corpo<GrillDaVisao>(com({ aba: 'grill', grill: { ...grill, documento: undefined, fim: undefined } })).grill).toMatchObject({ estado: 'em-curso', estadoTexto: 'em curso', tempo: '17m00s' })
    // sem grill, e com o grill ainda sem pergunta, o texto do vazio vem pronto
    const semGrill = corpo<GrillDaVisao>(com({ aba: 'grill', grill: null }))
    expect(semGrill.grill).toBeNull()
    expect(semGrill.vazio).toBe('nenhum grill neste workspace: o /faz <pedido> abre um')
    expect(corpo<GrillDaVisao>(com({ aba: 'grill', grill: { ...grill, perguntas: [] } })).vazio).toBe('nenhuma pergunta ainda')
  })

  test('a aba Grill traz o Grill na tela enquanto o grill tem a pagina e ainda nao tem o Prompt; com o Prompt, so a barra o traz', async () => {
    const tela = 'http://127.0.0.1:1/g/x/20261128-000000?t=ab'
    // em curso, com a rodada na pagina: o botao vem no corpo da aba
    const emCurso = visao(com({ aba: 'grill', grill: { ...grill, tela, linha: undefined, documento: undefined, fim: undefined } }))
    expect((emCurso.corpo as GrillDaVisao).grill?.tela).toEqual({ key: 'tela:abrir', rotulo: 'Grill na tela' })
    expect(emCurso.barra?.tipo).not.toBe('prompt')
    // sem a pagina, nao vem
    expect(corpo<GrillDaVisao>(com({ aba: 'grill', grill: { ...grill, linha: undefined } })).grill?.tela).toBeUndefined()
    // com o Prompt na barra, a key fica so nela: nunca duas vezes na mesma arvore
    const comPrompt = visao(com({ aba: 'grill', leva: null, grill: { ...grill, tela } }))
    expect((comPrompt.corpo as GrillDaVisao).grill?.tela).toBeUndefined()
    expect(comPrompt.barra?.tipo === 'prompt' && comPrompt.barra.tela).toEqual({ key: 'tela:abrir', rotulo: 'Grill na tela' })
    // o Prompt executado foi para o cartao: o Grill na tela volta ao corpo
    expect(corpo<GrillDaVisao>(com({ aba: 'grill', grill: { ...grill, tela } })).grill?.tela).toEqual({ key: 'tela:abrir', rotulo: 'Grill na tela' })
  })

  test('a aba Execucao: os verdes e a previsao, os tickets por onda com o portao, o agente, o tempo contra o previsto, o custo, os tokens e as notas do aberto', async () => {
    const x = corpo<Execucao>(com({ aba: 'execucao', ticketsAbertos: ['T2'] }))
    expect(x.verdes).toBe('3 de 5 tickets verdes')
    expect(x.previsao?.texto).toBe('56% do previsto · 14m00s de ≈25m')
    expect(x.ondas.map(o => [o.nome, o.tickets.map(t => t.id)])).toEqual([['Onda 1', ['T1', 'T2', 'T3']], ['Onda 2', ['T4']], ['Onda 3', ['T5']]])
    const [t1, t2] = x.ondas[0]!.tickets
    // o modelo do agente vem curto, sem o claude-
    expect(t1).toMatchObject({ key: 'ticket:T1', aberto: false, estado: 'verde', testes: '14/14 testes', tempo: '3m12s', previsto: '≈4m', contra: { texto: '3m12s de ≈4m · 80%', fracao: 0.8, acima: false }, custo: 'US$ 0,38', tokens: '412,0k tokens', agente: { modelo: 'sonnet-5-5', estadoTexto: 'concluído' } })
    expect(t1!.notas).toBeUndefined()
    expect(t2).toMatchObject({ aberto: true, reparos: '1 reparo', contra: { acima: true, fracao: 1 }, notas: leva.tickets[1]!.notas })
    expect(t2!.semNotas).toBeUndefined()
    const t4 = x.ondas[1]!.tickets[0]!
    expect(t4).toMatchObject({ estado: 'em-curso', estadoTexto: 'em curso', tempo: '2m48s', agente: { estado: 'rodando', parar: { key: 'agente:parar:a4', rotulo: 'Parar' } } })
    expect(x.ondas[2]!.tickets[0]).toMatchObject({ estado: 'pendente', previsto: '≈6m' })
    expect(x.ondas[2]!.tickets[0]!.tempo).toBeUndefined()
    // os tokens do ticket vem prontos, no total; o ticket sem medida, e o de medida zero (nenhuma resposta contada), fica sem eles
    expect([t2!.tokens, t4.tokens, x.ondas[2]!.tickets[0]!.tokens]).toEqual(['1,3M tokens', undefined, undefined])
    const emCurso = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, tickets: leva.tickets.map(t => (t.id === 'T4' ? { ...t, tokens: 120_500 } : t.id === 'T5' ? { ...t, tokens: 0 } : t)) } }))
    expect([emCurso.ondas[1]!.tickets[0]!.tokens, emCurso.ondas[2]!.tickets[0]!.tokens]).toEqual(['120,5k tokens', undefined])
    // o aberto sem notas ainda: o texto do vazio no lugar delas
    const semNotas = corpo<Execucao>(com({ aba: 'execucao', ticketsAbertos: ['T3'] })).ondas[0]!.tickets[2]!
    expect(semNotas.notas).toBeUndefined()
    expect(semNotas.semNotas).toBe('sem notas ainda')
    // o ticket que recomeca (o reparo) guarda os testes e os reparos do portao de antes, e a visao so os manda com o portao fechado
    const recomecou = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, tickets: leva.tickets.map(t => (t.id === 'T2' ? { ...t, estado: 'em-curso' as const, fimEm: undefined } : t)) } })).ondas[0]!.tickets[1]!
    expect(recomecou.estadoTexto).toBe('em curso')
    expect(recomecou.testes).toBeUndefined()
    expect(recomecou.reparos).toBeUndefined()
    // a leva sem tickets publicados o diz, e as ondas vem vazias
    expect(x.semTickets).toBeUndefined()
    expect(corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, tickets: [], itens: [] } }))).toMatchObject({ verdes: '0 de 0 tickets verdes', semTickets: 'nenhum ticket publicado ainda', ondas: [] })
  })

  test('a aba Execucao: a conciliacao de cada onda, os agentes fora dos tickets com o sem saida, e os itens das fases com o texto do estado, o custo e os tokens', async () => {
    const itens = [
      { fase: 'implement' as const, titulo: 'Conciliação 1', estado: 'verde' as const, detalhe: '3/3', inicioEm: base.agora - 60000, fimEm: base.agora - 12000 },
      { fase: 'implement' as const, titulo: 'Conciliação 2', estado: 'em-curso' as const, detalhe: 'esperando 5', inicioEm: base.agora - 60000, esperaDesde: base.agora - 30000 },
      { fase: 'revisao' as const, titulo: 'Achados', estado: 'verde' as const, inicioEm: base.agora - 60000, fimEm: base.agora, custoInicio: 1, custoFim: 1.5 },
    ]
    const x = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens } }))
    expect(x.ondas[0]!.conciliacao).toEqual({ titulo: 'Conciliação 1', estado: 'verde', estadoTexto: 'verde', detalhe: '3/3', tempo: '48s' })
    expect(x.ondas[1]!.conciliacao).toEqual({ titulo: 'Conciliação 2', estado: 'aguardando', estadoTexto: 'aguardando', detalhe: 'esperando 5', tempo: '30s' })
    // o texto do estado do item vem pronto, como o do ticket: o desenho nao o monta do id
    const passos = [{ ...itens[2]!, estado: 'em-curso' as const, fimEm: undefined }, { ...itens[2]!, titulo: 'Ajustes', estado: 'vermelho' as const }]
    expect(corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens: passos } })).fases[0]!.itens.map(i => [i.estado, i.estadoTexto])).toEqual([['em-curso', 'em curso'], ['vermelho', 'vermelho']])
    expect(x.ondas[2]!.conciliacao).toBeUndefined()
    // os tokens do item fechado, no total; o que reabriu (sem fim), o que rodou junto com outro da fase e o de medida zero ficam sem eles
    const medido = { ...itens[2]!, tokens: 42_500 }
    const tokensDe = (daLeva: NonNullable<typeof leva.itens>) => corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens: daLeva } })).fases[0]!.itens.map(i => i.tokens)
    expect(tokensDe([medido])).toEqual(['42,5k tokens'])
    expect(tokensDe([{ ...medido, estado: 'em-curso' as const, fimEm: undefined }])).toEqual([undefined])
    expect(tokensDe([medido, { ...medido, titulo: 'Spec' }])).toEqual([undefined, undefined])
    // fechar um item e abrir o seguinte na mesma resposta os sobrepoe por menos de 2 s: nao e rodar junto
    const seguinte = { ...medido, titulo: 'Spec', inicioEm: medido.fimEm! - 1500, fimEm: medido.fimEm! + 60_000 }
    expect(tokensDe([medido, seguinte])).toEqual(['42,5k tokens', '42,5k tokens'])
    expect(tokensDe([medido, { ...seguinte, inicioEm: medido.fimEm! - 3000 }])).toEqual([undefined, undefined])
    expect(tokensDe([{ ...medido, tokens: 0 }])).toEqual([undefined])
    expect(corpo<Execucao>(com({ aba: 'execucao' })).ondas[0]!.conciliacao).toMatchObject({ titulo: 'Conciliação 1', tokens: '84,3k tokens' })
    // o total da fase e o que o transcript mediu nela (tokensDasFases), os que rodaram juntos inclusive,
    // e nao a soma dos itens; sem a medida, ou com zero, fica sem. A medida cortada (null) que o plugin
    // 1.25.0 gravou tira o do item e o do ticket
    const tokensDaFase = (tokensDasFases?: Record<string, number>) => corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens: [medido], ...(tokensDasFases && { tokensDasFases }) } })).fases[0]!.tokens
    expect(tokensDaFase({ revisao: 47_500 })).toBe('47,5k tokens')
    expect(tokensDaFase()).toBeUndefined()
    expect(tokensDaFase({ revisao: 0, correcoes: 5000 })).toBeUndefined()
    expect(tokensDe([{ ...medido, tokens: null }])).toEqual([undefined])
    expect(corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, tickets: leva.tickets.map(t => ({ ...t, tokens: null })) } })).ondas[0]!.tickets[0]!.tokens).toBeUndefined()
    const fases = corpo<Execucao>(EXEMPLOS['execucao-fases']!).fases
    expect(fases.map(f => [f.nome, f.custo, f.tokens])).toEqual([['Revisão', 'US$ 0,35', '460,5k tokens'], ['Correções', undefined, '96,0k tokens'], ['Qualidade', undefined, '940 tokens']])
    expect(fases[0]!.itens.map(i => i.tokens)).toEqual([undefined, undefined])
    // a conciliacao de uma onda que nenhum ticket tem (os tickets sem onda) nao some: vai a ultima
    const semOnda = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens: [itens[0]!], tickets: leva.tickets.map(({ onda, ...t }) => t) } }))
    expect(semOnda.ondas.map(o => [o.nome, o.conciliacao?.titulo])).toEqual([['Tickets', 'Conciliação 1']])
    // o Parar do agente cujo alerta esta na barra vem so nela: a key entra uma vez na arvore
    expect(visao(com({ aba: 'execucao', leva: { ...leva, itens } })).barra).toMatchObject({ tipo: 'alerta', parar: { key: 'agente:parar:a5' } })
    expect(x.fora).toEqual([{ nome: 'Explore · API do herdr-app', modelo: 'haiku-5-5', estado: 'rodando', estadoTexto: 'rodando', tempo: '12m00s', semSaida: 'sem saída há 11 min' }])
    expect(x.fora[0]!.parar).toBeUndefined()
    // com outro alerta na frente (a permissao), o Parar dele volta ao corpo
    expect(corpo<Execucao>(com({ aba: 'execucao', permissao: { ferramenta: 'Bash' } })).fora[0]!.parar).toEqual({ key: 'agente:parar:a5', rotulo: 'Parar' })
    expect(x.fases).toEqual([{ fase: 'revisao', nome: 'Revisão', custo: 'US$ 0,50', itens: [{ titulo: 'Achados', estado: 'verde', estadoTexto: 'verde', tempo: '1m00s', custo: 'US$ 0,50' }] }])
    // o item do implement que nenhuma onda mostra (o segundo da mesma onda, ou o da leva sem tickets) nao some: vai ao cartao Implementacao
    const segundo = { ...itens[0]!, titulo: 'Reconciliação 1', detalhe: '1/1' }
    const sobra = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens: [itens[0]!, segundo] } }))
    expect(sobra.ondas[0]!.conciliacao?.titulo).toBe('Conciliação 1')
    expect(sobra.fases).toEqual([{ fase: 'implement', nome: 'Implementação', itens: [{ titulo: 'Reconciliação 1', estado: 'verde', estadoTexto: 'verde', detalhe: '1/1', tempo: '48s' }] }])
    const semTickets = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, tickets: [], itens: [itens[0]!] } }))
    expect([semTickets.ondas.length, semTickets.fases.map(f => [f.fase, f.itens.map(i => i.titulo)])]).toEqual([0, [['implement', ['Conciliação 1']]]])
    // o agente vivo que marcou um ticket e nao e o ultimo dele (o do reparo veio depois) vai aos de fora; o que ja parou, nao
    const dois = corpo<Execucao>(com({ aba: 'execucao', permissao: { ferramenta: 'Bash' }, leva: { ...leva, tickets: leva.tickets.map(t => (t.id === 'T4' ? { ...t, agentes: ['a5', 'a4'] } : t.id === 'T1' ? { ...t, agentes: ['a1', 'a2'] } : t)) } }))
    expect(dois.ondas[1]!.tickets[0]!.agente?.nome).toBe('T4 · queda para o pane')
    expect(dois.fora.map(a => [a.nome, a.parar?.key])).toEqual([['Explore · API do herdr-app', 'agente:parar:a5']])
    // o agente vivo que e o ultimo de dois tickets aparece nos dois, com o Parar so no primeiro: a key entra uma vez na visao
    const emDois = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, tickets: leva.tickets.map(t => (t.id === 'T5' ? { ...t, agentes: ['a4'] } : t)) } }))
    expect(emDois.ondas.flatMap(o => o.tickets).filter(t => t.agente?.nome === 'T4 · queda para o pane').map(t => [t.id, t.agente?.parar?.key])).toEqual([['T4', 'agente:parar:a4'], ['T5', undefined]])
    // e fora dos tickets: dois teammates de mesmo nome, ainda sem id, tem a mesma key de Parar
    const gemeos = ['g1', 'g2'].map(id => ({ id, tipo: 'agente' as const, nome: 'revisor', modelo: '', estado: 'rodando' as const, inicio: base.agora - 60000 }))
    expect(corpo<Execucao>(com({ aba: 'execucao', agentes: [...quietos, ...gemeos] })).fora.filter(a => a.nome === 'revisor').map(a => a.parar?.key)).toEqual(['agente:parar:revisor', undefined])
    // o item sem numero listado antes nao toma o lugar da Conciliacao <n> da ultima onda: o numerado tem a vez, e o outro vai ao cartao Implementacao
    const semNumero = { ...itens[0]!, titulo: 'Conciliação' }
    const comNumero = corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens: [semNumero, { ...itens[0]!, titulo: 'Conciliação 3' }] } }))
    expect(comNumero.ondas.map(o => o.conciliacao?.titulo)).toEqual([undefined, undefined, 'Conciliação 3'])
    expect(comNumero.fases.map(f => [f.fase, f.itens.map(i => i.titulo)])).toEqual([['implement', ['Conciliação']]])
    // sem um numerado, o sem numero segue na ultima onda
    expect(corpo<Execucao>(com({ aba: 'execucao', leva: { ...leva, itens: [semNumero] } })).ondas.map(o => o.conciliacao?.titulo)).toEqual([undefined, undefined, 'Conciliação'])
    // o agente aberto sem leva so alimenta o alerta; sem leva, a aba fica vazia
    expect(corpo<Execucao>(com({ aba: 'execucao', agentes: base.agentes.map(a => ({ ...a, foraDaLeva: true })) })).fora).toEqual([])
    expect(corpo<Execucao>(com({ aba: 'execucao', leva: null })).vazio).toBe('nenhuma leva neste workspace: os tickets aparecem quando o to-tickets publica')
  })

  test('a aba Codigo: o repositorio, alterados de total, as linhas, e o So alterados ligado sozinho quando a sessao ja mudou arquivo', async () => {
    const c = corpo<Codigo>(com({ aba: 'codigo' }))
    expect(c).toMatchObject({ repositorio: 'skills-publico', semGit: false, alteradosTexto: '6 alterados de 214 arquivos', mais: 184, menos: 34 })
    expect(c.filtro).toEqual({ key: 'arvore:filtro', valor: '', placeholder: 'filtrar pelo caminho' })
    expect(c.soAlterados).toEqual({ key: 'arvore:alterados', rotulo: 'Só alterados', ligado: true })
    // so os alterados, com as pastas deles abertas, N no novo e M no alterado, as linhas de cada um
    expect(c.linhas.filter(l => !l.pasta).map(l => `${l.nome} ${l.marca} +${l.mais} -${l.menos}`)).toEqual([
      'plugin.json M +1 -1',
      'espelho.ts N +86 -0',
      'fora-do-pane.ts M +41 -12',
      'nucleo.ts M +3 -1',
      'estado.ts M +9 -2',
      'painel.test.ts M +44 -18',
    ])
    // no So alterados a pasta vem aberta, e o clique a fecha: a fechada some com os filhos e leva o ponto
    expect(c.linhas.filter(l => l.pasta).map(l => [l.aberta, l.key])).toEqual([[true, 'no:.claude-plugin/'], [true, 'no:hooks/'], [true, 'no:hooks/painel/'], [true, 'no:hooks/painel/desenho/'], [true, 'no:hooks/painel/features/']])
    const fechada = (visao({ ...EXEMPLOS.codigo!, aberto: null, fechadas: ['hooks/painel/'] }).corpo as Codigo).linhas
    expect(fechada.find(l => l.caminho === 'hooks/painel/')).toMatchObject({ aberta: false, mexida: true })
    expect(fechada.some(l => l.caminho.startsWith('hooks/painel/desenho/'))).toBe(false)
    // sem nada mudado o So alterados comeca desligado; escolhido, vale a escolha
    expect(corpo<Codigo>(com({ aba: 'codigo', codigo: [] })).soAlterados.ligado).toBe(false)
    const todos = corpo<Codigo>(com({ aba: 'codigo', soAlterados: false }))
    expect(todos.soAlterados.ligado).toBe(false)
    expect(todos.linhas.map(l => l.nome)).toEqual(['.claude-plugin/', 'hooks/', 'skills/'])
    // na arvore inteira a pasta abre e fecha pela key
    expect(todos.linhas.find(l => l.nome === 'hooks/')).toMatchObject({ key: 'no:hooks/', aberta: false, mexida: true })
    expect(todos.linhas.find(l => l.nome === 'skills/')?.mexida).toBeUndefined()
  })

  test('a aba Codigo: a arvore com as pastas abertas, o filtro, o diff do arquivo aberto em pedacos e a sessao fora do git', async () => {
    const aberta = corpo<Codigo>(com({ aba: 'codigo', soAlterados: false, pastas: ['skills/', 'skills/exemplo/'] }))
    const arquivo = aberta.linhas.find(l => l.nome === 'arquivo-000.md')
    expect(arquivo).toEqual({ caminho: 'skills/exemplo/arquivo-000.md', nome: 'arquivo-000.md', nivel: 2, pasta: false })
    const filtrado = corpo<Codigo>(com({ aba: 'codigo', filtro: 'NUCLEO' }))
    expect(filtrado.linhas.map(l => [l.nome, l.nivel])).toEqual([['hooks/painel/features/nucleo.ts', 0]])
    expect(corpo<Codigo>(com({ aba: 'codigo', filtro: 'nada-casa' })).vazio).toBe('nenhum caminho casa com o filtro')
    const c = 'hooks/painel/features/nucleo.ts'
    const comDiff = corpo<Codigo>(com({ aba: 'codigo', aberto: c })).linhas.find(l => l.caminho === c)!
    expect(comDiff.aberto).toBe(true)
    expect(comDiff.diff).toEqual([base.codigo[3]!.diff])
    expect(comDiff.semDiff).toBeUndefined()
    // o binario abre sem pedacos, com o texto que o diz; os outros arquivos com diff ficam fechados
    const binario = corpo<Codigo>(com({ aba: 'codigo', aberto: c, codigo: base.codigo.map(a => (a.caminho === c ? { ...a, diff: '' } : a)) })).linhas
    expect(binario.find(l => l.caminho === c)?.diff).toEqual([])
    expect(binario.find(l => l.caminho === c)?.semDiff).toBe('binário, sem diff de texto')
    expect(binario.filter(l => l.aberto).length).toBe(1)
    const fora = corpo<Codigo>(com({ aba: 'codigo', base: null, codigo: [], arvore: { arquivos: [], novos: [], mudados: [], semGit: true } }))
    expect(fora).toMatchObject({ semGit: true, linhas: [], vazio: 'a sessão não está num repositório git, ou o git não rodou: não há com o que comparar' })
    expect(corpo<Codigo>(com({ aba: 'codigo', arvore: null, codigo: [] })).vazio).toBe('lendo a árvore…')
    // o arquivo que a sessao apagou saiu do projeto, mas tem diff: a arvore inteira o mostra, e ele abre
    const apagado = { ...base.codigo[0]!, caminho: 'LEIA.md', mais: 0, menos: 3 }
    const comApagado = corpo<Codigo>(com({ aba: 'codigo', soAlterados: false, aberto: 'LEIA.md', codigo: [...base.codigo, apagado] }))
    expect(comApagado.alteradosTexto).toBe('7 alterados de 214 arquivos')
    expect(comApagado.linhas.map(l => l.nome)).toEqual(['.claude-plugin/', 'hooks/', 'skills/', 'LEIA.md'])
    expect(comApagado.linhas.at(-1)).toMatchObject({ key: 'no:LEIA.md', marca: 'M', mais: 0, menos: 3, aberto: true })
    // sem a base do diff (a sessao que comecou fora do git), o topo e o So alterados dizem o porque
    const semBase = { aba: 'codigo', base: null, codigo: [], arvore: { ...base.arvore!, novos: [], mudados: [] } }
    expect(corpo<Codigo>(com(semBase))).toMatchObject({ semGit: false, alteradosTexto: '214 arquivos · a sessão não começou num repositório git: não há com o que comparar' })
    expect(corpo<Codigo>(com(semBase)).linhas.map(l => l.nome)).toEqual(['.claude-plugin/', 'hooks/', 'skills/'])
    expect(corpo<Codigo>(com({ ...semBase, soAlterados: true })).vazio).toBe('a sessão não começou num repositório git: não há com o que comparar')
    // com a arvore ainda por ler, a base pode estar a caminho: nada de motivo antes da hora
    expect(corpo<Codigo>(com({ ...semBase, arvore: null }))).toMatchObject({ alteradosTexto: '0 alterados de 0 arquivos', vazio: 'lendo a árvore…' })
  })

  test('a aba Codigo corta o diff do arquivo aberto em 1000 linhas, somadas nos pedacos, e diz quantas ficaram de fora; ate o teto, vem inteiro e sem o aviso', async () => {
    const c = 'hooks/painel/features/nucleo.ts'
    const hunk = (n: number, linha = (i: number) => `+linha ${i}`) => [`@@ -0,0 +1,${n} @@`, ...Array.from({ length: n }, (_, i) => linha(i))].join('\n')
    const aberto = (diff: string) => corpo<Codigo>(com({ aba: 'codigo', aberto: c, codigo: base.codigo.map(a => (a.caminho === c ? { ...a, diff } : a)) })).linhas.find(l => l.caminho === c)!
    const linhasDe = (pedacos: string[]) => pedacos.join('\n').split('\n')
    // 1000 linhas em dois hunks: no teto, tudo e sem o campo
    const noTeto = aberto(`${hunk(499, () => '+a')}\n${hunk(499, () => '+b')}`)
    expect(noTeto.diff!.length).toBe(2)
    expect(linhasDe(noTeto.diff!).length).toBe(1000)
    expect('diffCortado' in noTeto).toBe(false)
    // uma linha acima do teto: as 1000 primeiras, com o cabecalho do hunk cortado recontado (o Code recusa a conta errada), e o texto no singular
    const umaAMais = aberto(hunk(1000, () => '+a'))
    expect(umaAMais.diff).toEqual([hunk(999, () => '+a')])
    expect(umaAMais.diffCortado).toBe('diff cortado em 1000 linhas, 1 linha ficou de fora: o Copiar diff leva o patch inteiro')
    // o teto que cai no cabecalho de um hunk deixa o hunk inteiro de fora: so o cabecalho nao e um hunk
    const noCabecalho = aberto(`${hunk(998, () => '+a')}\n${hunk(5, () => '+b')}`)
    expect(noCabecalho.diff).toEqual([hunk(998, () => '+a')])
    expect(noCabecalho.diffCortado).toBe('diff cortado em 1000 linhas, 6 linhas ficaram de fora: o Copiar diff leva o patch inteiro')
    // o hunk grande vira varios pedacos, cada um com o cabecalho recontado: o teto soma as linhas de todos
    const grande = hunk(2500)
    const todas = linhasDe(pedacos(grande))
    const acima = aberto(grande)
    expect(acima.diff!.length).toBeGreaterThan(1)
    expect(linhasDe(acima.diff!).length).toBe(1000)
    const semCabecalho = (linhas: string[]) => linhas.filter(l => !l.startsWith('@@'))
    expect(semCabecalho(linhasDe(acima.diff!))).toEqual(semCabecalho(todas.slice(0, 1000)))
    expect(acima.diff!.map(p => p.split('\n')).every(([cabecalho, ...linhas]) => cabecalho === `@@ -0,0 +${Number(linhas[0]!.slice(7)) + 1},${linhas.length} @@`)).toBe(true)
    expect(todas.length).toBeGreaterThan(2500)
    expect(acima.diffCortado).toBe(`diff cortado em 1000 linhas, ${todas.length - 1000} linhas ficaram de fora: o Copiar diff leva o patch inteiro`)
    // os outros arquivos, fechados, seguem sem diff nem aviso
    expect(corpo<Codigo>(com({ aba: 'codigo', codigo: base.codigo.map(a => (a.caminho === c ? { ...a, diff: grande } : a)) })).linhas.find(l => l.caminho === c)).toMatchObject({ aberto: false })
  })

  test('a aba Uso: os tokens e o custo, a janela de 5 horas com o reinicio e o contexto, por modelo e por agente', async () => {
    const u = corpo<Uso>(com({ aba: 'uso' }))
    expect(u).toMatchObject({ tokens: '1,9M', tokensDesde: 'desde o início da leva' })
    // embaixo do total, os em cache: a soma da coluna cache da tabela por modelo, e a parte dela no total
    expect(u.custo).toEqual({ titulo: 'Custo da leva', valor: 'US$ 4,12', texto: '3 modelos · 6 agentes' })
    expect(u.cache).toBe('1,8M em cache · 94%')
    // sem custo medido, vem do mesmo jeito
    const semCusto = corpo<Uso>(com({ aba: 'uso', leva: { ...leva, custo: undefined }, medida: null }))
    expect([semCusto.custo, semCusto.cache]).toEqual([undefined, '1,8M em cache · 94%'])
    // a janela e o contexto trazem o nome de cada um, como no Resumo
    expect(u.janela).toEqual({ nome: 'Janela de 5 h', texto: '62%', fracao: 0.62, reinicio: 'reseta em 2h14' })
    expect(u.contexto).toEqual({ nome: 'Contexto', texto: '41%', fracao: 0.41 })
    // o modelo vem curto, sem o claude-, nas duas tabelas
    expect(u.modelos.map(m => [m.modelo, m.parte.texto, m.entrada, m.saida, m.cache])).toEqual([
      ['fable-5-2', '58%', '38,2k', '21,6k', '1,1M'],
      ['sonnet-5-5', '37%', '24,5k', '18,3k', '667,2k'],
      ['haiku-5-5', '5%', '6,1k', '3,4k', '86,5k'],
    ])
    expect(u.agentes[0]).toEqual({ nome: 'sessão principal', modelo: 'fable-5-2', tokens: '1,1M' })
    expect(u.agentes[5]).toEqual({ nome: 'Explore · API do herdr-app', modelo: 'haiku-5-5', tokens: '96,0k' })
    // sem leva, o custo da sessao; sem turno, o vazio
    const sessao = corpo<Uso>(com({ aba: 'uso', leva: null, uso: {} }))
    expect(sessao).toMatchObject({ tokensDesde: 'desde o início da sessão', custo: { titulo: 'Custo da sessão', valor: 'US$ 5,12' }, vazio: 'nenhum turno terminou ainda', modelos: [], agentes: [] })
    expect(sessao.cache).toBeUndefined()
  })

  test('a aba Git sem leva: as abas, o topo com a barra de acoes e os selos, os dois lados do commit nos Arquivos com a caixa, o de antes da sessao e o diff aberto com o Copiar e o Descartar', async () => {
    const e = EXEMPLOS.changes!
    const v = visao(e)
    expect(v.abas.find(a => a.id === 'codigo')).toEqual({ id: 'codigo', nome: 'Git', key: 'aba:codigo', selo: '6' })
    const c = v.corpo as Changes
    expect(c.vistas).toEqual([
      { key: 'changes:vista:historico', rotulo: 'History', ligada: false, selo: '↑2' },
      { key: 'changes:vista:arquivos', rotulo: 'File Status', ligada: true, selo: '6' },
      // sempre, com as worktrees alem da principal: 0 sem nenhuma
      { key: 'changes:vista:worktrees', rotulo: 'Worktrees', ligada: false, selo: '0' },
    ])
    // o selo do Commit conta os por commitar, o do Pull os por baixar e o do Push os por enviar
    expect(c.branch).toMatchObject({ nome: 'main', upstream: 'origin/main', frenteAtras: '↑2 ↓3', refs: [] })
    expect(c.branch!.ferramentas).toEqual([
      { key: 'changes:ir-commit', rotulo: 'Commit', rodando: false, selo: '6' },
      { key: 'changes:pull', rotulo: 'Pull', rodando: false, selo: '3' },
      { key: 'changes:push', rotulo: 'Push', rodando: false, selo: '2' },
      { key: 'changes:fetch', rotulo: 'Fetch', rodando: false },
      { key: 'changes:nova', rotulo: 'Branch', rodando: false },
      { key: 'changes:merge', rotulo: 'Merge', rodando: false },
    ])
    expect(c.branch!.grupos).toEqual([
      { key: 'changes:grupo:branches', rotulo: '⎇ Branches', n: 3, aberto: false },
      { key: 'changes:grupo:tags', rotulo: '◆ Tags', n: 2, aberto: false },
      { key: 'changes:grupo:remotos', rotulo: '☁ Remotes', n: 3, aberto: false },
    ])
    expect(c.commits).toEqual([])
    expect(c.secoes.map(s => [s.titulo, s.n, s.mais, s.menos, s.todos?.key])).toEqual([
      ['No commit', 2, 85, 30, 'changes:tirar-todos'],
      ['Fora do commit', 4, 93, 3, 'changes:por-todos'],
    ])
    const [visaoTs] = c.secoes[0]!.arquivos
    // o Descartar em todo arquivo, dos dois lados, sem abrir o diff
    expect(visaoTs).toEqual({ caminho: 'hooks/painel/dominio/visao.ts', lado: 'dentro', dir: 'hooks/painel/dominio/', nome: 'visao.ts', marca: 'M', mais: 41, menos: 12, caixa: { key: 'changes:tirar:hooks/painel/dominio/visao.ts', rotulo: 'Tirar' }, key: 'changes:abrir:dentro:hooks/painel/dominio/visao.ts', aberto: false, descartar: { key: 'changes:descartar:dentro:hooks/painel/dominio/visao.ts', rotulo: 'Descartar' } })
    const fora = c.secoes[1]!.arquivos
    expect(fora.find(a => a.nome === 'GLOSSARY.md')).toMatchObject({ antes: true, caixa: { rotulo: 'Pôr' } })
    const nucleo = fora.find(a => a.nome === 'nucleo.ts')!
    expect(nucleo).toMatchObject({ aberto: true, copiar: { key: 'changes:copiar:fora:hooks/painel/features/nucleo.ts' }, descartar: { key: 'changes:descartar:fora:hooks/painel/features/nucleo.ts', rotulo: 'Descartar' } })
    expect(nucleo.diff).toEqual(pedacos(e.abertoGit!.diff))
    // o mesmo arquivo aberto do outro lado nao abre este
    expect((visao({ ...e, abertoGit: { ...e.abertoGit!, lado: 'dentro' } }).corpo as Changes).secoes[1]!.arquivos.some(a => a.aberto)).toBe(false)
    // sem nada por commitar, os Arquivos dizem isso
    expect((visao({ ...e, git: { ...e.git!, arquivos: [] } }).corpo as Changes).vazio).toBe('nada por commitar: o working tree está igual ao HEAD')
  })

  test('a aba Git nas Worktrees: sempre com o numero das que nao sao a principal, sem barra de commit', async () => {
    const e = EXEMPLOS['changes-worktrees']!
    const v = visao(e)
    const c = v.corpo as Changes
    expect(c.vistas.at(-1)).toEqual({ key: 'changes:vista:worktrees', rotulo: 'Worktrees', ligada: true, selo: '3' })
    // o Checkout so na limpa com branch; o Remover em toda que nao e a principal, a da sessao nem a sumida
    expect(c.worktrees.map(w => [w.nome, w.estado, w.atual, w.checkout?.rotulo, Boolean(w.remover), Boolean(w.limpar)])).toEqual([
      ['principal', 'limpa', false, undefined, false, false],
      ['leva-t1', '2 alterados', true, undefined, false, false],
      ['leva-t2', 'limpa', false, 'Checkout de leva/t2-changes', true, false],
      ['leva-t0', 'a pasta saiu do disco', false, undefined, false, true],
    ])
    expect(c.worktrees[2]!.checkout?.key).toBe('changes:wt-checkout:D:/ws/skills-publico/.claude/worktrees/leva-t2')
    // a com alteracoes que nao e a da sessao tambem se remove, e nao faz checkout
    const suja = (visao({ ...e, git: { ...e.git!, worktrees: e.git!.worktrees!.map(w => (w.branch === 'leva/t2-changes' ? { ...w, sujos: 3 } : w)) } }).corpo as Changes).worktrees[2]!
    expect([Boolean(suja.remover), suja.checkout]).toEqual([true, undefined])
    expect(v.barra?.tipo).not.toBe('commit')
    // so com a principal, a vista segue com 0
    expect((visao({ ...e, vistaChanges: 'alteracoes', git: { ...e.git!, worktrees: e.git!.worktrees!.slice(0, 1) } }).corpo as Changes).vistas.at(-1)).toMatchObject({ rotulo: 'Worktrees', selo: '0' })
  })

  test('a barra dos Arquivos: a mensagem, a IA, o (squash) Emendar so com o ultimo commit por enviar, o Push logo em seguida, e o Commit que pede o que commitar e a mensagem', async () => {
    const e = EXEMPLOS.changes!
    expect(visao(e).barra).toEqual({
      tipo: 'commit',
      mensagem: { key: 'changes:mensagem', valor: e.mensagem, placeholder: 'mensagem do commit: o que muda e por quê' },
      ia: { key: 'changes:ia', rotulo: 'Refazer' },
      curta: { key: 'changes:ia:curta', rotulo: 'Mais curta' },
      iaTexto: 'escrita pela IA a partir do diff do que vai no commit, no padrão dos últimos commits',
      emendar: { key: 'changes:emendar', rotulo: '(squash) Emendar o último commit', ligado: false },
      pushDepois: { key: 'changes:push-depois', rotulo: 'Push logo em seguida para origin/main', ligado: true },
      commit: { key: 'changes:commit', rotulo: 'Commit de 2 arquivos em main' },
    })
    const barra = (mudar: Partial<EntradaDaVisao>) => visao({ ...e, ...mudar }).barra as Extract<ReturnType<typeof visao>['barra'], { tipo: 'commit' }>
    // sem mensagem, falta escreve-la; a IA escrevendo troca o rotulo e tira o Mais curta
    expect(barra({ mensagem: ' ', mensagemIa: false })).toMatchObject({ ia: { rotulo: 'Escrever com IA' }, falta: 'escreva a mensagem do commit' })
    expect(barra({ iaRodando: true }).ia?.rotulo).toBe('Escrevendo…')
    expect(barra({ iaRodando: true }).curta).toBeUndefined()
    // nada dentro: sem IA, e falta escolher; o Emendar dispensa os dois
    const semDentro = { ...e.git!, arquivos: e.git!.arquivos.filter(a => a.lado === 'fora') }
    expect(barra({ git: semDentro })).toMatchObject({ falta: 'escolha o que vai no commit' })
    expect(barra({ git: semDentro }).ia).toBeUndefined()
    expect(barra({ git: semDentro, emendar: true, mensagem: '' }).commit).toEqual({ key: 'changes:commit', rotulo: 'Emendar o último commit' })
    // o ultimo commit ja enviado nao se emenda: pediria push forcado
    const enviado = { ...e.git!, commits: e.git!.commits.map(k => ({ ...k, enviado: true })) }
    expect(barra({ git: enviado, emendar: true }).emendar).toBeUndefined()
    expect(barra({ git: enviado, emendar: true }).commit?.rotulo).toBe('Commit de 2 arquivos em main')
    // sem upstream, o Push publica; no HEAD destacado, nao ha Push logo em seguida
    expect(barra({ git: { ...e.git!, upstream: undefined } }).pushDepois?.rotulo).toBe('Push logo em seguida')
    expect(barra({ git: { ...e.git!, branch: null } }).pushDepois).toBeUndefined()
    // fora dos Arquivos, a barra nao pede commit
    expect(visao({ ...e, vistaChanges: 'historico' }).barra?.tipo).not.toBe('commit')
  })

  test('o topo do Git: as Branches com o que cada uma tem por baixar e enviar do ultimo Fetch, o menu do ref com o Checkout, o Merge e a Nova branch a partir dele, a branch nova com a origem, e o aviso do Fetch', async () => {
    const b = (visao(EXEMPLOS['changes-branches']!).corpo as Changes).branch!
    expect(b.grupos[0]).toMatchObject({ key: 'changes:grupo:branches', aberto: true })
    expect(b.refs).toEqual([
      { key: 'changes:ref:branch:main', nome: 'main', atual: true, texto: '3↓ 2↑' },
      {
        key: 'changes:ref:branch:grill-tela-historico',
        nome: 'grill-tela-historico',
        atual: false,
        texto: '4↓ 1↑',
        menu: [
          { key: 'changes:checkout:branch:grill-tela-historico', rotulo: 'Checkout de grill-tela-historico' },
          { key: 'changes:merge-de:grill-tela-historico', rotulo: 'Merge de grill-tela-historico em main' },
          { key: 'changes:nova-de:grill-tela-historico', rotulo: 'Nova branch a partir de grill-tela-historico' },
        ],
      },
      { key: 'changes:ref:branch:image-preview-linux', nome: 'image-preview-linux', atual: false, texto: '12↓' },
    ])
    expect(b.nova).toEqual({ campo: { key: 'changes:nova:nome', valor: 'changes-completo', placeholder: 'nome da branch nova' }, de: 'grill-tela-historico', criar: { key: 'changes:criar', rotulo: 'Criar branch' }, cancelar: { key: 'changes:nova', rotulo: 'Cancelar' } })
    expect(b.aviso).toEqual({ tipo: 'ok', titulo: 'Fetch feito', texto: 'From github.com:macrex/skills-publico\n   d5b3517..9a0b1c2  main -> origin/main', fechar: { key: 'changes:aviso', rotulo: 'Fechar' } })
    // o menu da branch atual so da origem a outra; o da tag faz checkout com o HEAD destacado
    const menu = (refsGrupo: 'branches' | 'tags' | 'remotos', refMenu: string) => (visao({ ...EXEMPLOS['changes-branches']!, refsGrupo, refMenu }).corpo as Changes).branch!.refs.find(r => r.menu)!.menu!.map(a => a.rotulo)
    expect(menu('branches', 'branch:main')).toEqual(['Nova branch a partir de main'])
    expect(menu('tags', 'tag:1.25.0')).toEqual(['Checkout da tag 1.25.0 (HEAD destacado)', 'Nova branch a partir de 1.25.0'])
    expect(menu('remotos', 'remoto:origin/main')).toEqual(['Checkout de origin/main', 'Merge de origin/main em main', 'Nova branch a partir de origin/main'])
  })

  test('o merge: a escolha com os outros branches e os remotos; o conflito traz o Resolver com IA, e depois do envio, o pedido que foi ao agente; a acao rodando troca o rotulo e tira o selo', async () => {
    const ia = (visao(EXEMPLOS['changes-ia']!).corpo as Changes).branch!
    expect(ia.merge).toEqual({
      texto: 'Merge em main de',
      opcoes: ['grill-tela-historico', 'image-preview-linux', 'origin/grill-tela-historico', 'origin/image-preview-linux', 'origin/main'].map(n => ({ key: `changes:merge-de:${n}`, rotulo: n })),
      cancelar: { key: 'changes:merge', rotulo: 'Cancelar' },
    })
    expect(ia.aviso?.ia).toBeUndefined()
    expect(ia.aviso?.enviado).toEqual({ titulo: '✦ Enviado ao terminal', texto: 'o agente já está resolvendo o conflito; ele mostra os arquivos resolvidos antes do commit do merge', pedido: EXEMPLOS['changes-ia']!.gitAviso!.enviado })
    expect(ia.aviso?.enviado?.pedido).toMatch(/^Resolva o conflito do merge de origin\/image-preview-linux em main no repositório skills-publico\.\nO git parou com conflito em: plugins\/image-preview\/hooks\/image-preview\.ts\.\n[\s\S]*Não faça o commit do merge/)
    const conflito = (visao(EXEMPLOS['changes-conflito']!).corpo as Changes).branch!
    expect(conflito.aviso).toMatchObject({ tipo: 'erro', titulo: 'Merge com conflito', ia: { key: 'changes:ia-conflito', rotulo: '✦ Resolver com IA' } })
    expect(conflito.refs.map(r => r.nome)).toEqual(['origin/grill-tela-historico', 'origin/image-preview-linux', 'origin/main'])
    const rodando = (visao(EXEMPLOS['changes-commit']!).corpo as Changes).branch!.ferramentas.find(f => f.key === 'changes:pull')
    expect(rodando).toEqual({ key: 'changes:pull', rotulo: 'Pull…', rodando: true })
  })

  // as pontas de cada linha do SVG: o comeco num no, no fim de outra linha ou no alto; o fim num no, no
  // comeco de outra linha ou na borda de baixo
  const pontasSoltas = (svg: string, linhas: number) => {
    const nos = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map(m => `${m[1]},${m[2]}`)
    const tracos = [...svg.matchAll(/<path d="M([\d.]+) ([\d.]+)(?:V([\d.]+)|C[\d. ]+ ([\d.]+) ([\d.]+))"/g)].map(m => ({ a: `${m[1]},${m[2]}`, b: m[3] ? `${m[1]},${m[3]}` : `${m[4]},${m[5]}` }))
    const y = (p: string) => Number(p.split(',')[1])
    return tracos.flatMap((t, i) => [
      ...(!nos.includes(t.a) && !tracos.some((o, j) => j !== i && o.b === t.a) && y(t.a) !== 14 ? [`comeca no vazio em ${t.a}`] : []),
      ...(!nos.includes(t.b) && !tracos.some((o, j) => j !== i && o.a === t.b) && y(t.b) !== linhas * 28 ? [`termina no vazio em ${t.b}`] : []),
    ])
  }

  test('o grafo em SVG nao tem linha que nasce ou acaba no vazio: o merge de um pai que ja tem raia aberta desenha a curva do no e mantem a raia reta', async () => {
    // a ponta X espera C; o merge A junta B e C, e C ja tem raia (a de X)
    const k = (inteiro: string, pais: string[]) => ({ inteiro, pais })
    const commits = [k('x', ['c']), k('a', ['b', 'c']), k('b', ['c']), k('c', [])]
    const g = grafoEmSvg(commits)!
    expect(pontasSoltas(g.svg, commits.length)).toEqual([])
    // a raia de X segue reta da linha de X ate C, e a curva do merge sai de A
    expect(g.svg).toContain('M10 14V42')
    expect(g.svg).toContain('M24 42C24 56 10 56 10 70')
  })

  test('o Historico: o grafo com os refs, o autor e o por enviar; a busca filtra; a vista guardada de antes cai nele', async () => {
    const e = { ...EXEMPLOS.changes!, vistaChanges: 'historico' as const }
    const c = visao(e).corpo as Changes
    expect(c.vista).toBe('historico')
    expect(c.filtros).toEqual({ todas: { key: 'changes:todas', rotulo: 'Todas as branches', ligado: false }, busca: { key: 'changes:busca', valor: '', placeholder: 'buscar na mensagem, no autor ou no hash', dono: '' } })
    expect(c.secoes).toEqual([])
    expect(c.commit).toBeUndefined()
    expect(c.commits.map(k => [k.grafo, k.antes, k.hash, k.refs.map(r => `${r.tipo}:${r.nome}`), k.porEnviar, k.head])).toEqual([
      ['*', [], '7c1e9d4', ['atual:main'], true, true],
      ['*', [], '2b80f6a', [], true, false],
      ['| *', [], 'a913c0e', ['remoto:origin/grill-tela-historico', 'local:grill-tela-historico'], false, false],
      ['*', ['|/'], 'f21f43e', ['remoto:origin/main', 'tag:1.25.0'], false, false],
      ['*', [], 'd5b3517', [], false, false],
    ])
    // sem a lista dos remotos, o nome com / que nao e branch local conta como remoto
    expect((visao({ ...e, git: { ...e.git!, remotos: undefined } }).corpo as Changes).commits[2]!.refs.map(r => r.tipo)).toEqual(['remoto', 'local'])
    expect(c.commits[0]).toMatchObject({ key: 'changes:ver:7c1e9d4', assunto: 'Calcula a visão da aba Changes num lugar só', autor: 'Guilherme Gabriel', quando: 'há 4 min', aberto: false })
    // o grafo em SVG: duas raias (a branch que saiu do f21f43e), uma bolinha por commit, o HEAD vazado, e o
    // pai fora da lista seguindo ate o fim; o arquivo leva o hash do conteudo
    expect(c.grafo).toMatchObject({ largura: 34, linha: 28, arquivo: expect.stringMatching(/^grafo-[0-9a-f]{8}\.svg$/) })
    expect(c.grafo!.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="34" height="140" /)
    expect(c.grafo!.svg.match(/<circle/g)).toHaveLength(5)
    expect(c.grafo!.svg).toContain('<circle cx="10" cy="14" r="5" fill="#1f2335" stroke="#c0caf5"')
    expect(c.grafo!.svg).toContain('M10 126V140')
    // a busca casa o assunto, o autor ou o hash, e tira as linhas so de ligacao e o grafo
    expect((visao({ ...e, commitsBusca: 'GLOSSÁRIO' }).corpo as Changes).commits.map(k => [k.hash, k.antes])).toEqual([['f21f43e', []]])
    expect((visao({ ...e, commitsBusca: 'GLOSSÁRIO' }).corpo as Changes).grafo).toBeUndefined()
    // sem os pais (o log de antes deles), sem grafo
    expect((visao({ ...e, git: { ...e.git!, commits: e.git!.commits.map(({ pais: _, ...k }) => k) } }).corpo as Changes).grafo).toBeUndefined()
    expect((visao({ ...e, commitsBusca: 'nada disso' }).corpo as Changes).vazio).toBe('nenhum commit casa com a busca')
    // a vista guardada de antes: a commits cai no Historico, a alteracoes nos Arquivos
    expect((visao({ ...e, vistaChanges: 'commits' }).corpo as Changes).vista).toBe('historico')
    expect((visao({ ...e, vistaChanges: 'alteracoes' }).corpo as Changes).vista).toBe('arquivos')
  })

  test('o Historico com um commit aberto: o detalhe com os pais, o autor, os refs e a mensagem, os arquivos com o diff do aberto, o Copiar hash e o Desfazer so no HEAD por enviar, sem barra', async () => {
    const e = EXEMPLOS['changes-commit']!
    const v = visao(e)
    const c = v.corpo as Changes
    expect(c.secoes).toEqual([])
    expect(c.commits.find(k => k.aberto)?.hash).toBe('7c1e9d4')
    expect(c.commit).toMatchObject({
      hash: '7c1e9d4a0b2c3d4e5f60718293a4b5c6d7e8f901',
      pais: '2b80f6a',
      autor: 'Guilherme Gabriel <guilherme@example.com>',
      quando: 'há 4 min',
      refs: 'main',
      assunto: 'Calcula a visão da aba Changes num lugar só',
      corpo: 'O desenho do pane e o do herdr-app liam o git cada um do seu jeito; agora os dois leem a mesma visão.',
      copiar: { key: 'changes:copiar-hash', rotulo: 'Copiar hash' },
      desfazer: { key: 'changes:desfazer', rotulo: 'Desfazer o commit' },
    })
    expect(c.commit!.arquivos.map(a => [a.key, a.dir, a.nome, a.marca, a.aberto, a.diff?.length])).toEqual([
      ['changes:ver-arquivo:hooks/painel/dominio/visao.ts', 'hooks/painel/dominio/', 'visao.ts', 'M', true, 2],
      ['changes:ver-arquivo:hooks/painel/desenho/aba-changes.ts', 'hooks/painel/desenho/', 'aba-changes.ts', 'N', false, undefined],
    ])
    // o Push e da barra de acoes do topo: a barra de baixo fica com a regra das outras abas
    expect(v.barra).toBeNull()
    // outro commit que nao e o HEAD, ou o HEAD ja enviado, nao tem o Desfazer
    const outro = { ...e.commitAberto!, hash: '2b80f6a', inteiro: '2b80f6a1c2d3e4f5061728394a5b6c7d8e9f0a1b' }
    expect((visao({ ...e, commitAberto: outro }).corpo as Changes).commit?.desfazer).toBeUndefined()
  })

  test('a leva em curso trava o Changes: so a Arvore, com o diff da sessao e o porque; a leva fechada destrava', async () => {
    const e = { ...EXEMPLOS.changes!, leva: EXEMPLOS.resumo!.leva }
    const c = visao(e).corpo as Codigo
    expect(c.tipo).toBe('codigo')
    expect(c.vistas).toBeUndefined()
    expect(c.travada).toMatch(/^a leva em curso comita sozinha no fechamento/)
    // o selo da aba conta o diff da sessao, com ou sem leva
    expect(visao(e).abas.find(a => a.id === 'codigo')?.selo).toBe(String(e.codigo.length))
    expect(visao({ ...e, leva: { ...e.leva!, fechada: true } }).corpo?.tipo).toBe('changes')
    // fora da leva, a Files esta desativada: a guardada nela cai no Historico, e ela nao e uma das vistas
    const semFiles = visao({ ...EXEMPLOS.changes!, vistaChanges: 'arvore' }).corpo as Changes
    expect([semFiles.vista, semFiles.vistas.map(v => v.rotulo)]).toEqual(['historico', ['History', 'File Status', 'Worktrees']])
  })

  test('o grill no painel: a rodada aberta entra no corpo da aba Grill, uma questao por vez, com o rascunho e a barra dela; fora da aba, a barra avisa do grill aguardando', async () => {
    const v = visao(EXEMPLOS['grill-rodada']!)
    const rodada = (v.corpo as GrillDaVisao).grill!.rodada!
    expect(rodada).toMatchObject({ n: 2, progresso: 'questão 1 de 3', tema: 'Cliques', pergunta: 'Como os cliques do painel voltam para a sessão?', contexto: 'O mod do herdr-app não fala com a sessão: os dois dividem uma pasta por terminal.' })
    // a marcada e a do rascunho, nao a recomendada; a previa e a descricao vem como a sessao as tem
    expect(rodada.opcoes.map(o => [o.key, o.recomendada, o.marcada])).toEqual([['rodada:opcao:0', true, false], ['rodada:opcao:1', false, true], ['rodada:opcao:2', false, false]])
    // a previa so na opcao marcada
    expect(rodada.opcoes[0]!.previa).toBeUndefined()
    const naRecomendada = { ...EXEMPLOS['grill-rodada']!.grillNoPainel!, resp: {} }
    expect((visao({ ...EXEMPLOS['grill-rodada']!, grillNoPainel: naRecomendada }).corpo as GrillDaVisao).grill!.rodada!.opcoes[0]!.previa).toContain('"key": "aba:grill"')
    // a faixa: a primeira a vista e alterada (outra opcao), a segunda ainda nao aberta, a terceira delegada
    expect(rodada.questoes).toEqual([
      { key: 'rodada:ir:0', rotulo: 'Cliques', n: 1, atual: true, estado: 'alterada', estadoTexto: '✎ alterada' },
      { key: 'rodada:ir:1', rotulo: 'Máquina remota', n: 2, atual: false, estado: 'a-ver', estadoTexto: '★ a ver' },
      { key: 'rodada:ir:2', rotulo: 'Modo', n: 3, atual: false, estado: 'nao', estadoTexto: '· Decida você' },
    ])
    expect(rodada.revisao).toBeUndefined()
    // os campos recolhidos: a nota com texto fica aberta, a resposta propria e a mensagem a parte vazias nao
    expect(rodada.abrir.map(a => [a.key, a.ligado])).toEqual([['rodada:abrir:propria', false], ['rodada:abrir:nota', true], ['rodada:abrir:texto', false]])
    expect([rodada.propria.aberto, rodada.nota.aberto, rodada.aParte.aberto]).toEqual([false, true, false])
    expect((visao({ ...EXEMPLOS['grill-rodada']!, grillNoPainel: { ...EXEMPLOS['grill-rodada']!.grillNoPainel!, campo: 'propria' } }).corpo as GrillDaVisao).grill!.rodada!.propria.aberto).toBe(true)
    expect(rodada.nota).toEqual({ key: 'rodada:nota', valor: 'a porta já existe, a da grill-tela', placeholder: 'o porquê, uma ressalva, um detalhe', dono: '2:Q1', aberto: true })
    // o dono da resposta propria leva tambem as trocas: a regra que limpa o texto dela muda o dono
    expect(rodada.propria).toMatchObject({ dono: '2:Q1:0' })
    expect((visao({ ...EXEMPLOS['grill-rodada']!, grillNoPainel: { ...EXEMPLOS['grill-rodada']!.grillNoPainel!, trocas: 3 } }).corpo as GrillDaVisao).grill!.rodada).toMatchObject({ propria: { dono: '2:Q1:3' }, nota: { dono: '2:Q1' } })
    expect(rodada.nao.map(n => n.ligada)).toEqual([false, false, false])
    // sem texto, a mensagem a parte nao tem o Enviar
    expect(rodada.aParte).toEqual({ aberto: false, campo: { key: 'rodada:texto', valor: '', placeholder: 'uma dúvida ou um recado ao agente', dono: '0' } })
    expect(v.barra).toEqual({ tipo: 'rodada', texto: 'rodada 2 · questão 1 de 3', terminal: { key: 'rodada:terminal', rotulo: 'Seguir no terminal' }, proxima: { key: 'rodada:proxima', rotulo: 'Próxima' } })
    // as perguntas do grill seguem listadas, as da rodada aguardando
    expect((v.corpo as GrillDaVisao).grill!.perguntas.map(p => p.estado)).toEqual(['respondida', 'respondida', 'aguardando', 'aguardando', 'aguardando'])

    // a ultima questao: a nao-resposta ligada sem opcao marcada, o Anterior e o Enviar, a mensagem escrita e a recusa
    const u = visao(EXEMPLOS['grill-rodada-ultima']!)
    const ultima = (u.corpo as GrillDaVisao).grill!.rodada!
    expect(ultima).toMatchObject({ progresso: 'questão 3 de 3', pergunta: 'Inline, sub-agents ou workflow?', erro: 'a grill-tela não respondeu' })
    expect(ultima.opcoes.some(o => o.marcada)).toBe(false)
    expect(ultima.nao.find(n => n.ligada)).toEqual({ key: 'rodada:nao:delegado', rotulo: 'Decida você', ligada: true })
    expect(ultima.aParte).toMatchObject({ campo: { valor: 'e os terminais remotos?', dono: '1' }, enviar: { key: 'rodada:enviar-texto', rotulo: 'Enviar mensagem' }, enviada: 'mensagem guardada: vai ao agente com as respostas desta rodada' })
    // na ultima, o Proxima e o Revisar antes de enviar: o Enviar so na revisao
    expect(u.barra).toEqual({ tipo: 'rodada', texto: 'rodada 2 · questão 3 de 3', terminal: { key: 'rodada:terminal', rotulo: 'Seguir no terminal' }, anterior: { key: 'rodada:anterior', rotulo: 'Anterior' }, revisar: { key: 'rodada:revisar', rotulo: 'Revisar antes de enviar' } })

    // a revisao: nenhuma questao a vista na faixa, uma linha por questao com a resposta, e o Voltar e o Enviar na barra
    const r = visao({ ...EXEMPLOS['grill-rodada-ultima']!, grillNoPainel: { ...EXEMPLOS['grill-rodada-ultima']!.grillNoPainel!, revisao: true, vistas: 2 } })
    const revista = (r.corpo as GrillDaVisao).grill!.rodada!
    expect(revista.questoes.map(q => [q.atual, q.estado])).toEqual([[false, 'alterada'], [false, 'mantida'], [false, 'nao']])
    expect(revista.revisao).toEqual({
      texto: '3 respostas, 1 alterada por você. Clique numa para mudar: nada vai ao agente antes do Enviar.',
      linhas: [
        { key: 'rodada:editar:0', rotulo: 'Cliques', n: 1, pergunta: 'Como os cliques do painel voltam para a sessão?', resposta: 'Por um servidor local', estado: 'alterada', estadoTexto: '✎ alterada' },
        { key: 'rodada:editar:1', rotulo: 'Máquina remota', n: 2, pergunta: 'Terminais de uma máquina remota entram nesta leva?', resposta: 'Não', estado: 'mantida', estadoTexto: '★ mantida' },
        { key: 'rodada:editar:2', rotulo: 'Modo', n: 3, pergunta: 'Inline, sub-agents ou workflow?', resposta: 'Decida você', estado: 'nao', estadoTexto: '· Decida você' },
      ],
    })
    expect(r.barra).toEqual({ tipo: 'rodada', texto: 'rodada 2 · revisão · 1 alterada por você', terminal: { key: 'rodada:terminal', rotulo: 'Seguir no terminal' }, voltar: { key: 'rodada:voltar', rotulo: 'Voltar às perguntas' }, enviar: { key: 'rodada:enviar', rotulo: 'Enviar tudo ao agente' } })

    // noutra aba, a barra e a do grill aguardando; sem o grill no painel, a aba Grill e a de leitura
    expect(visao({ ...EXEMPLOS['grill-rodada']!, aba: 'resumo' }).barra).toMatchObject({ tipo: 'grill', abrir: { key: 'barra:grill' } })
    const leitura = visao({ ...EXEMPLOS['grill-rodada']!, grillNoPainel: null })
    expect((leitura.corpo as GrillDaVisao).grill!.rodada).toBeUndefined()
    expect(leitura.barra).toBeNull()
  })

  test('o grill no painel: a tela final entra no corpo da aba Grill, com a proveniencia e a caixa de ADR de cada decisao, e a barra dela troca com o ajuste aberto', async () => {
    const v = visao(EXEMPLOS['grill-final']!)
    const final = (v.corpo as GrillDaVisao).grill!.final!
    expect(final.texto).toBe('5 decisões. Confirme o entendimento, ou diga o que mudar: o agente reabre uma rodada só com isso.')
    expect(final.linhas[0]).toEqual({ n: 1, decisao: 'Canal', escolha: 'No lugar do pane, na coluna da direita', origem: 'recomendada aceita', motivo: 'O herdr-app já tem a coluna, com Files e Changes.', alternativas: ['Ao lado do pane'], adr: { key: 'final:adr:0', rotulo: 'Registrar como ADR', ligado: true } })
    expect(final.linhas.map(l => l.origem)).toEqual(['recomendada aceita', 'recomendada aceita', 'ditada por você', 'delegada ao agente', 'recomendada aceita'])
    // a caixa abre marcada nas duraveis, e a marca do usuario ganha: a segunda desmarcada, a quarta marcada
    expect(final.linhas.map(l => l.adr.ligado)).toEqual([true, false, true, true, false])
    // o que o agente nao soube dar fica de fora
    expect(final.linhas[3]).toEqual({ n: 4, decisao: 'Máquina remota', escolha: 'Fica fora desta leva', origem: 'delegada ao agente', adr: { key: 'final:adr:3', rotulo: 'Registrar como ADR', ligado: true } })
    expect(v.barra).toEqual({ tipo: 'final', texto: 'tela final · 5 decisões · 3 como ADR', confirmar: { key: 'final:confirmar', rotulo: 'Confirmo o entendimento' }, ajustar: { key: 'final:ajustar', rotulo: 'Ajustar' } })
    // sem rodada aberta, o corpo nao traz uma
    expect((v.corpo as GrillDaVisao).grill!.rodada).toBeUndefined()

    // com o ajuste aberto, a barra troca para o campo dele, o Enviar ajuste e o Cancelar, e leva a recusa do
    // envio: nada disso vai no corpo, que rola. O dono do campo e a versao da final com as trocas
    const a = visao(EXEMPLOS['grill-final-ajuste']!)
    expect(a.barra).toEqual({
      tipo: 'final',
      texto: 'tela final · 5 decisões · 3 como ADR',
      ajuste: { key: 'final:ajuste', valor: 'A máquina remota entra, sim: é o meu caso de todo dia.', placeholder: 'o que precisa mudar?', dono: '9:0' },
      enviar: { key: 'final:enviar-ajuste', rotulo: 'Enviar ajuste' },
      cancelar: { key: 'final:cancelar', rotulo: 'Cancelar' },
      erro: 'a grill-tela não respondeu',
    })
    expect(Object.keys((a.corpo as GrillDaVisao).grill!.final!)).toEqual(['texto', 'linhas'])
    // noutra aba, a barra avisa que o grill espera o sim
    expect(visao({ ...EXEMPLOS['grill-final']!, aba: 'uso' }).barra).toEqual({ tipo: 'grill', texto: 'o grill aguarda o seu sim · tela final', abrir: { key: 'barra:grill', rotulo: 'Abrir Grill' } })
  })

  test('toda acao da visao leva a key, e cada exemplo produz uma visao serializavel', async () => {
    for (const [nome, entrada] of Object.entries(EXEMPLOS)) {
      const v = visao(entrada)
      expect(v.v).toBe(1)
      expect(JSON.parse(JSON.stringify(v))).toEqual(v)
      // todo objeto com rotulo e uma acao, e toda acao tem key
      const semKey: string[] = []
      const andar = (o: unknown, onde: string) => {
        if (!o || typeof o !== 'object') return
        if ('rotulo' in o && !('key' in o)) semKey.push(onde)
        for (const [k, filho] of Object.entries(o)) andar(filho, `${onde}.${k}`)
      }
      andar(v, nome)
      expect(semKey).toEqual([])
    }
    // os exemplos cobrem cada aba e cada tipo de barra, o repouso, o grill sem leva e a leva fechada
    const visoes = Object.values(EXEMPLOS).map(visao)
    const distintos = (l: string[]) => [...new Set(l)].sort()
    expect(distintos(visoes.map(v => v.corpo?.tipo ?? 'repouso'))).toEqual(distintos(['resumo', 'grill', 'execucao', 'codigo', 'changes', 'uso', 'repouso']))
    expect(distintos(visoes.map(v => v.barra?.tipo ?? 'nenhuma'))).toEqual(distintos(['prompt', 'diff', 'grill', 'rodada', 'final', 'alerta', 'cpv', 'commit', 'nenhuma']))
    // e a aba Grill com o grill em curso e a pagina da grill-tela aberta, a Execucao com itens das fases e a Codigo fora do git
    expect(visoes.some(v => v.corpo?.tipo === 'grill' && v.corpo.grill?.estado === 'em-curso' && v.corpo.grill.tela != null)).toBe(true)
    expect(visoes.some(v => v.corpo?.tipo === 'execucao' && v.corpo.fases.some(f => f.fase === 'revisao'))).toBe(true)
    expect(visoes.some(v => v.corpo?.tipo === 'codigo' && v.corpo.semGit)).toBe(true)
    // e a Codigo com o diff aberto cortado no teto
    expect(visoes.some(v => v.corpo?.tipo === 'codigo' && v.corpo.linhas.some(l => l.diffCortado != null))).toBe(true)
  })
})
