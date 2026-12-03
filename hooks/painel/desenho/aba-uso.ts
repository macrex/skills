// A aba Uso: os tokens desde o inicio da leva (ou da sessao), o custo e os limites, e as tabelas por
// modelo e por agente.

import { TEXTO, APAGADO, AZUL } from '../dominio/vocabulario.ts'
import type { Uso } from '../dominio/visao.ts'
import type { Primitivas, Parte } from './primitivas.ts'

export function abaUso({ Text, tela, cartao, apagado, linhaLarga, largura }: Primitivas, u: Uso) {
  // a parte dos tokens e as tres colunas de tokens
  const aDireita = (parte: string, ...valores: string[]) => [[parte.padStart(5)] as Parte, ...valores.map((v): Parte => [v.padStart(9)])]
  const limites = [u.janela && `${u.janela.nome} ${u.janela.texto}`, u.janela?.reinicio, u.contexto && `${u.contexto.nome} ${u.contexto.texto}`].filter(Boolean).join(' · ')
  return tela(
    cartao(
      null,
      linhaLarga(largura, [['Tokens '], [u.tokensDesde, { color: APAGADO }]], [[u.tokens, { bold: true }]]),
      u.custo && linhaLarga(largura, [[`${u.custo.titulo} `], [u.custo.texto, { color: APAGADO }]], [[u.custo.valor, { bold: true }]]),
      // os tokens de saida e os em cache, apagados, embaixo do custo ou, sem custo medido, do total
      u.saidaECache && linhaLarga(largura, [['']], [[u.saidaECache]], { color: APAGADO }),
      limites !== '' && h(Text, { color: TEXTO }, limites),
    ),
    ...(u.vazio
      ? [cartao(null, apagado(u.vazio))]
      : [
          cartao('Por modelo', linhaLarga(largura, [['']], aDireita('parte', 'entrada', 'saída', 'cache'), { color: APAGADO }), ...u.modelos.map(m => linhaLarga(largura, [[m.modelo]], aDireita(m.parte.texto, m.entrada, m.saida, m.cache)))),
          cartao('Por agente', ...u.agentes.map(a => linhaLarga(largura, [[a.nome]], [[a.modelo, { color: AZUL }], ['  '], [a.tokens.padStart(7)]]))),
        ]),
  )
}
