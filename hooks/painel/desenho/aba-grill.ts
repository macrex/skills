// A aba Grill: o pedido com o estado, o tempo e quantas foram respondidas, o Historico e o Grill na
// tela, o resumo do agente com o Expandir, cada pergunta inteira com a resposta embaixo e o
// entendimento. O Prompt fica na barra de acao.

import { LARANJA, APAGADO, VERDE } from '../dominio/vocabulario.ts'
import type { GrillDaVisao, PerguntaDaVisao } from '../dominio/visao.ts'
import type { Acoes, Primitivas } from './primitivas.ts'

// a marca e a cor da resposta de uma pergunta; sem resposta ainda, o texto e o do estado
const DA_RESPOSTA = { respondida: ['✓', VERDE], 'sem-resposta': ['·', APAGADO], aguardando: ['▸', LARANJA] } as const

export function abaGrill({ Box, Text, tela, cartao, apagado, negrito, botao }: Primitivas, { historico, grill: g, vazio }: GrillDaVisao, acoes: Acoes) {
  const doHistorico = botao(historico, () => acoes.abrirHistorico())
  if (!g) return tela(cartao(null, vazio && apagado(vazio), doHistorico))
  // ao lado do Historico, o Grill na tela, enquanto o grill tem a pagina e nao tem o Prompt
  const comHistorico = (titulo: string) => h(Box, { gap: 2 }, negrito(titulo), doHistorico, g.tela && botao(g.tela, () => acoes.abrirTela()))
  const resposta = (p: PerguntaDaVisao) => {
    const [marca, color] = DA_RESPOSTA[p.estado]
    return h(Text, { color }, `${marca} ${p.resposta ?? p.estadoTexto}`)
  }
  const par = (p: PerguntaDaVisao, i: number) => h(Box, { flexDirection: 'column', marginTop: i > 0 ? 1 : 0 }, apagado(p.tema), negrito(p.pergunta), resposta(p))
  const r = g.resumo
  const doResumo = r && cartao(
    h(Box, { gap: 2 }, negrito(r.daLeva ? 'Resumo do grill e da leva' : 'Resumo do grill'), r.alternar && botao(r.alternar, () => acoes.alternarResumo())),
    h(Text, {}, r.texto),
  )
  return tela(
    cartao(comHistorico(g.pedido), h(Text, { color: g.estado === 'concluido' ? VERDE : LARANJA }, `${g.estadoTexto} · ${g.tempo} · ${g.respondidasTexto}`)),
    doResumo,
    cartao('Perguntas e respostas', ...g.perguntas.map(par), vazio && apagado(vazio)),
    g.entendimento && cartao('Entendimento', h(Text, { color: VERDE }, g.entendimento)),
  )
}
