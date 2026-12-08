// A aba Grill: o pedido com o estado, o tempo e quantas foram respondidas, o Historico e o Grill na
// tela, o resumo do agente com o Expandir, a rodada aberta do grill no painel ou a tela final dele, o
// Prompt da leva ja executada, cada pergunta inteira com a resposta embaixo e o entendimento. A rodada
// tem no topo a faixa de todas as questoes, com o estado de cada resposta; embaixo, uma questao por
// vez, com os campos recolhidos atras dos botoes que os abrem, ou a revisao antes do envio. O Prompt
// ainda nao executado e os botoes da rodada e da tela final ficam na barra de acao.

import { LARANJA, APAGADO, VERDE, VERMELHO, AMARELO } from '../dominio/vocabulario.ts'
import type { Campo, EstadoDaQuestao, FinalDaVisao, GrillDaVisao, PerguntaDaVisao, RodadaDaVisao } from '../dominio/visao.ts'
import type { Acoes, Primitivas } from './primitivas.ts'

// a marca e a cor da resposta de uma pergunta; sem resposta ainda, o texto e o do estado
const DA_RESPOSTA = { respondida: ['✓', VERDE], 'sem-resposta': ['·', APAGADO], aguardando: ['▸', LARANJA] } as const
// a cor do estado de uma questao da rodada, na faixa e na revisao
const DO_ESTADO: Record<EstadoDaQuestao, string> = { mantida: VERDE, alterada: AMARELO, 'a-ver': APAGADO, nao: APAGADO }

export function abaGrill({ Box, Text, Button, Code, Input, tela, cartao, apagado, negrito, botao }: Primitivas, { historico, grill: g, vazio }: GrillDaVisao, acoes: Acoes) {
  const doHistorico = botao(historico, () => acoes.abrirHistorico())
  if (!g) return tela(cartao(null, vazio && apagado(vazio), doHistorico))
  // ao lado do Historico, o Grill na tela, enquanto o grill tem a pagina e nao tem o Prompt
  const comHistorico = (titulo: string) => h(Box, { gap: 2 }, negrito(titulo), doHistorico, g.tela && botao(g.tela, () => acoes.abrirTela()))
  const resposta = (p: PerguntaDaVisao) => {
    const [marca, color] = DA_RESPOSTA[p.estado]
    return h(Text, { color }, `${marca} ${p.resposta ?? p.estadoTexto}`)
  }
  const par = (p: PerguntaDaVisao, i: number) => h(Box, { flexDirection: 'column', marginTop: i > 0 ? 1 : 0 }, apagado(p.tema), negrito(p.pergunta), resposta(p))
  // o grill no painel: os botoes e os campos da rodada devolvem a key, e o campo, o texto
  const doGrill = (key: string) => () => acoes.grill(key)
  const campo = (c: Campo) => h(Input, { key: c.key, placeholder: c.placeholder, value: c.valor, onInput: (texto: string) => acoes.grill(c.key, texto), onSubmit: (texto: string) => acoes.grill(c.key, texto) })
  // a faixa: cada questao com o numero, o tema e o estado da resposta; a da vez em laranja
  const faixa = (rd: RodadaDaVisao) => h(
    Box,
    { columnGap: 2, flexWrap: 'wrap' },
    ...rd.questoes.map(f => h(Box, {}, h(Button, { key: f.key, label: `${f.n} ${f.rotulo}`, plain: true, ...(!f.atual && { dimColor: true }), onPress: doGrill(f.key) }), h(Text, { color: f.atual ? LARANJA : DO_ESTADO[f.estado] }, f.estadoTexto))),
  )
  const daRevisao = (rv: NonNullable<RodadaDaVisao['revisao']>, erro?: string) => cartao(
    negrito('Revise antes de enviar'),
    apagado(rv.texto),
    erro && h(Text, { color: VERMELHO }, erro),
    ...rv.linhas.map(l => h(
      Box,
      { flexDirection: 'column', marginTop: 1 },
      h(Box, { columnGap: 2 }, h(Button, { key: l.key, label: `${l.n} ${l.rotulo}`, plain: true, onPress: doGrill(l.key) }), h(Text, { color: DO_ESTADO[l.estado] }, l.estadoTexto)),
      apagado(l.pergunta),
      h(Text, {}, l.resposta),
    )),
  )
  const daRodada = (rd: RodadaDaVisao) => [
    cartao(null, faixa(rd)),
    rd.revisao ? daRevisao(rd.revisao, rd.erro) : cartao(
      h(Box, { justifyContent: 'space-between' }, apagado(rd.tema), apagado(rd.progresso)),
      negrito(rd.pergunta),
      rd.contexto && apagado(rd.contexto),
      // a opcao so marca: quem avanca e o Proxima da barra de acao
      ...rd.opcoes.map(o => h(
        Box,
        { flexDirection: 'column', marginTop: 1 },
        h(Button, { key: o.key, label: `${o.marcada ? '◉' : '○'} ${o.rotulo}${o.recomendada ? ' ★' : ''}`, plain: true, ...(!o.marcada && { dimColor: true }), onPress: doGrill(o.key) }),
        o.descricao && apagado(o.descricao),
        o.previa && h(Code, { source: o.previa }),
      )),
      // os campos recolhidos: o botao abre, e o com texto fica aberto
      h(Box, { columnGap: 2, flexWrap: 'wrap', marginTop: 1 }, ...rd.abrir.map(a => botao({ key: a.key, rotulo: a.ligado ? `▾ ${a.rotulo}` : `+ ${a.rotulo}` }, doGrill(a.key))), ...rd.nao.map(n => botao({ key: n.key, rotulo: n.ligada ? `✓ ${n.rotulo}` : n.rotulo }, doGrill(n.key)))),
      rd.propria.aberto && h(Box, { flexDirection: 'column' }, apagado('Sua resposta'), campo(rd.propria)),
      rd.nota.aberto && h(Box, { flexDirection: 'column' }, apagado('Nota para o agente'), campo(rd.nota)),
      rd.aParte.aberto && h(
        Box,
        { flexDirection: 'column' },
        apagado('Mensagem à parte, sem fechar a rodada'),
        campo(rd.aParte.campo),
        h(Box, { columnGap: 2, flexWrap: 'wrap' }, rd.aParte.enviar && botao(rd.aParte.enviar, doGrill(rd.aParte.enviar.key)), rd.aParte.enviada && apagado(rd.aParte.enviada)),
      ),
      rd.erro && h(Text, { color: VERMELHO }, rd.erro),
    ),
  ]
  // a tela final: uma decisao por bloco, com a caixa de ADR; o Confirmo, o Ajustar com o campo dele e a recusa do envio ficam na barra de acao
  const daFinal = (f: FinalDaVisao) => cartao(
    'Tela final',
    negrito('O entendimento, fechado'),
    apagado(f.texto),
    ...f.linhas.map(l => h(
      Box,
      { flexDirection: 'column', marginTop: 1 },
      negrito(`${l.n}. ${l.decisao}`),
      h(Text, {}, l.escolha),
      l.origem && apagado(l.origem),
      l.motivo && apagado(`Motivo: ${l.motivo}`),
      l.alternativas && apagado(`Alternativas: ${l.alternativas.join(' · ')}`),
      botao({ key: l.adr.key, rotulo: `${l.adr.ligado ? '☑' : '☐'} ${l.adr.rotulo}` }, doGrill(l.adr.key)),
    )),
  )
  const r = g.resumo
  const doResumo = r && cartao(
    h(Box, { gap: 2 }, negrito(r.daLeva ? 'Resumo do grill e da leva' : 'Resumo do grill'), r.alternar && botao(r.alternar, () => acoes.alternarResumo())),
    h(Text, {}, r.texto),
  )
  const p = g.prompt
  const doPrompt = p && cartao(
    h(Box, { columnGap: 2, flexWrap: 'wrap' }, negrito('Prompt da leva'), apagado(p.estadoTexto), botao(p.alternar, () => acoes.alternarPrompt()), botao(p.copiar, press => acoes.copiarPrompt(press)), botao(p.executar, () => acoes.executar(p.texto))),
    p.aberto && h(Code, { source: p.texto }),
  )
  return tela(
    cartao(comHistorico(g.pedido), h(Text, { color: g.estado === 'concluido' ? VERDE : LARANJA }, `${g.estadoTexto} · ${g.tempo} · ${g.respondidasTexto}`)),
    doResumo,
    doPrompt,
    ...(g.rodada ? daRodada(g.rodada) : []),
    g.final && daFinal(g.final),
    cartao('Perguntas e respostas', ...g.perguntas.map(par), vazio && apagado(vazio)),
    g.entendimento && cartao('Entendimento', h(Text, { color: VERDE }, g.entendimento)),
  )
}
