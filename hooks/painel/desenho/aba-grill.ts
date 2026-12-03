// A aba Grill: o pedido com o estado, o tempo e quantas foram respondidas, o Historico e o Grill na
// tela, o resumo do agente com o Expandir, a rodada aberta do grill no painel (uma questao por vez) ou
// a tela final dele, cada pergunta inteira com a resposta embaixo e o entendimento. O Prompt e os
// botoes da rodada e da tela final ficam na barra de acao.

import { LARANJA, APAGADO, VERDE, VERMELHO } from '../dominio/vocabulario.ts'
import type { Campo, FinalDaVisao, GrillDaVisao, PerguntaDaVisao, RodadaDaVisao } from '../dominio/visao.ts'
import type { Acoes, Primitivas } from './primitivas.ts'

// a marca e a cor da resposta de uma pergunta; sem resposta ainda, o texto e o do estado
const DA_RESPOSTA = { respondida: ['✓', VERDE], 'sem-resposta': ['·', APAGADO], aguardando: ['▸', LARANJA] } as const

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
  const daRodada = (rd: RodadaDaVisao) => cartao(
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
    h(Box, { flexDirection: 'column', marginTop: 1 }, apagado('Sua resposta'), campo(rd.propria), apagado('Nota para o agente'), campo(rd.nota)),
    h(Box, { columnGap: 2, flexWrap: 'wrap', marginTop: 1 }, ...rd.nao.map(n => botao({ key: n.key, rotulo: n.ligada ? `✓ ${n.rotulo}` : n.rotulo }, doGrill(n.key)))),
    rd.erro && h(Text, { color: VERMELHO }, rd.erro),
    h(
      Box,
      { flexDirection: 'column', marginTop: 1 },
      apagado('Mensagem à parte, sem fechar a rodada'),
      campo(rd.aParte.campo),
      h(Box, { columnGap: 2, flexWrap: 'wrap' }, rd.aParte.enviar && botao(rd.aParte.enviar, doGrill(rd.aParte.enviar.key)), rd.aParte.enviada && apagado(rd.aParte.enviada)),
    ),
  )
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
  return tela(
    cartao(comHistorico(g.pedido), h(Text, { color: g.estado === 'concluido' ? VERDE : LARANJA }, `${g.estadoTexto} · ${g.tempo} · ${g.respondidasTexto}`)),
    doResumo,
    g.rodada && daRodada(g.rodada),
    g.final && daFinal(g.final),
    cartao('Perguntas e respostas', ...g.perguntas.map(par), vazio && apagado(vazio)),
    g.entendimento && cartao('Entendimento', h(Text, { color: VERDE }, g.entendimento)),
  )
}
