// A aba Execucao, desenhada da visao: no topo, os tickets verdes e a previsao da leva; por onda, cada
// ticket (o botao que abre e fecha as notas, o titulo e o portao; embaixo, o modelo do agente, o tempo
// contra o previsto, o custo e os tokens, com o Parar do agente vivo; aberto, as notas) e a conciliacao da onda;
// os agentes fora dos tickets; e os itens da Revisao, das Correcoes e da Qualidade, com o custo e os
// tokens de cada um e, no titulo do cartao, os da fase.

import { TEXTO, APAGADO, VERDE, AMARELO, AZUL, COR_DOLAR, COR_TOKENS, DO_AGENTE, DO_PORTAO } from '../dominio/vocabulario.ts'
import type { AgenteDaVisao, EstadoDoPortao, Execucao, ItemDaVisao, TicketDaVisao } from '../dominio/visao.ts'
import type { Acoes, Primitivas, Parte } from './primitivas.ts'

// o portao numa parte de linha: o detalhe (os testes do ticket, o detalhe do item), o texto do estado
// enquanto o portao nao fechou (no verde e no vermelho a marca ja o diz) e a marca
const portao = ({ estado, estadoTexto }: { estado: EstadoDoPortao; estadoTexto: string }, detalhe?: string): Parte => {
  const [marca, color] = DO_PORTAO[estado]
  return [[detalhe, estado !== 'verde' && estado !== 'vermelho' && estadoTexto, marca].filter(Boolean).join(' '), { color }]
}

export function abaExecucao({ Box, Text, Button, tela, cartao, apagado, negrito, botao, linhaLarga, largura }: Primitivas, x: Execucao, acoes: Acoes) {
  if (x.vazio) return tela(cartao(null, apagado(x.vazio)))
  // o Parar do agente vivo e, rodando sem ferramenta ha mais de 10 min, ha quanto tempo
  const doVivo = ({ parar, semSaida }: AgenteDaVisao) => [parar && botao(parar, () => acoes.parar(parar.key)), semSaida && h(Text, { color: AMARELO }, semSaida)]
  const ticket = (t: TicketDaVisao) => {
    const rotulo = `${t.aberto ? '▾' : '▸'} ${t.id}`
    // embaixo, alinhado ao titulo
    const recuo = rotulo.length + 2
    const a = t.agente
    const tempo = t.contra?.texto ?? t.tempo ?? t.previsto
    return h(
      Box,
      { flexDirection: 'column' },
      h(
        Box,
        { gap: 2 },
        h(Button, { key: t.key, plain: true, label: rotulo, onPress: () => acoes.alternarTicket(t.id) }),
        linhaLarga(largura - recuo, [[t.titulo]], [...(t.reparos ? ([[t.reparos, { color: AMARELO }], ['  ']] as Parte[]) : []), portao(t, t.testes)]),
      ),
      // o agente que fechou o ticket so mostra o modelo: o portao ja diz como ele acabou
      h(
        Box,
        { columnGap: 2, flexWrap: 'wrap', paddingLeft: recuo },
        a && a.modelo !== '' && h(Text, { color: AZUL }, a.modelo),
        a && a.estado !== 'concluido' && h(Text, { color: DO_AGENTE[a.estado][1] }, a.estadoTexto),
        tempo && h(Text, { color: t.contra?.acima ? AMARELO : t.tempo ? TEXTO : APAGADO }, tempo),
        t.custo && h(Text, { color: COR_DOLAR }, t.custo),
        t.tokens && h(Text, { color: COR_TOKENS }, t.tokens),
        ...(a ? doVivo(a) : []),
      ),
      t.aberto && h(Box, { paddingLeft: recuo }, t.notas ? h(Text, { color: TEXTO }, t.notas) : t.semNotas && apagado(t.semNotas)),
    )
  }
  const item = (i: ItemDaVisao) =>
    linhaLarga(largura, [[i.titulo]], [portao(i, i.detalhe), ['  '], ...([[i.custo, COR_DOLAR], [i.tokens, COR_TOKENS]] as const).flatMap(([v, color]): Parte[] => (v ? [[v, { color }], ['  ']] : [])), [(i.tempo ?? '').padStart(6), { color: APAGADO }]])
  const agente = (a: AgenteDaVisao) =>
    h(
      Box,
      { flexDirection: 'column' },
      linhaLarga(largura, [[a.nome]], [
        ...(a.modelo ? ([[a.modelo, { color: AZUL }], ['  ']] as Parte[]) : []),
        [a.estadoTexto.padEnd(10), { color: DO_AGENTE[a.estado][1] }],
        ['  '],
        [a.tempo.padStart(6), { color: APAGADO }],
      ]),
      // o Parar do agente do alerta da barra de acao fica so nela
      (a.parar || a.semSaida) && h(Box, { gap: 2, paddingLeft: 2 }, ...doVivo(a)),
    )
  return tela(
    cartao(negrito(x.verdes), x.previsao && h(Text, { color: x.previsao.acima ? AMARELO : VERDE }, x.previsao.texto), x.semTickets && apagado(x.semTickets)),
    // a conciliacao de cada onda, embaixo dos tickets que ela juntou
    ...x.ondas.map(o => cartao(o.nome, ...o.tickets.map(ticket), o.conciliacao && h(Box, { marginTop: 1 }, item(o.conciliacao)))),
    x.fora.length > 0 && cartao('Fora dos tickets', ...x.fora.map(agente)),
    ...x.fases.map(f =>
      cartao(
        h(Text, { color: APAGADO }, f.nome, ...([[f.custo, COR_DOLAR], [f.tokens, COR_TOKENS]] as const).flatMap(([v, color]) => (v ? [' · ', h(Text, { color }, v)] : []))),
        ...f.itens.map(item),
      ),
    ),
  )
}
