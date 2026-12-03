// A aba Resumo: o bloco Fases, com o trilho, a marca da fase sem a skill e a previsao; os quatro
// blocos, cada um com o botao que leva a aba dele; o Historico, sob a leva fechada; e o Limpar painel.

import { ABAS, LARANJA, TEXTO, APAGADO, VERDE, VERMELHO, AMARELO, COR_TOKENS, DO_PORTAO } from '../dominio/vocabulario.ts'
import type { Aba } from '../dominio/vocabulario.ts'
import type { BlocoDoResumo, FaseDoTrilho, Resumo } from '../dominio/visao.ts'
import type { Acoes, Primitivas } from './primitivas.ts'

const DA_FASE = { cumprida: ['✓', VERDE], 'em-curso': ['◐', LARANJA], falta: ['·', APAGADO] } as const
// o botao mais largo, [ Execução ]
const LARGURA_DO_BOTAO = 12

export function abaResumo({ Box, Text, tela, cartao, apagado, botao }: Primitivas, r: Resumo, acoes: Acoes) {
  // o trilho numa linha que quebra: ✓ na fase cumprida, ◐ na em curso, · na que falta, com o tempo
  // dela e o ! da que entrou sem a skill
  const fase = (f: FaseDoTrilho) => {
    const [marca, cor] = DA_FASE[f.estado]
    return h(Text, { color: cor, bold: f.estado === 'em-curso' }, `${marca} ${f.nome}${f.tempo ? ` ${f.tempo}` : ''}`, f.semSkill && h(Text, { color: AMARELO, bold: true }, ' !'))
  }
  const previsao = r.fases.previsao
  // um bloco por linha: o botao com o nome da aba, o numero e o rotulo em negrito e o resto ao lado
  const bloco = <A extends Aba>(aba: A, b: BlocoDoResumo<A>, ...resto: unknown[]) => {
    const principal = [b.numero, b.rotulo].filter(Boolean).join(' ')
    const texto = b.vazio ? apagado(principal) : h(Text, { color: TEXTO }, h(Text, { bold: true }, principal), ...resto)
    return h(Box, { gap: 2 }, h(Box, { width: LARGURA_DO_BOTAO, flexShrink: 0 }, botao({ key: b.key, rotulo: ABAS[aba] }, () => acoes.trocarAba(aba))), texto)
  }
  const mais = (texto: string | undefined, cor = APAGADO) => texto && h(Text, { color: cor }, ` · ${texto}`)
  const { grill, execucao, codigo, uso } = r
  return tela(
    cartao(
      'Fases',
      h(Text, { color: TEXTO }, r.fases.texto),
      h(Box, { columnGap: 2, flexWrap: 'wrap' }, ...r.fases.trilho.map(fase)),
      previsao && h(Text, { color: previsao.acima ? AMARELO : VERDE }, `${previsao.destaque} · ${previsao.texto}`),
    ),
    cartao(
      null,
      bloco('grill', grill, mais(grill.texto, grill.estado === 'concluido' ? VERDE : LARANJA)),
      // um segmento por ticket, na cor do portao dele
      bloco('execucao', execucao, execucao.segmentos.length > 0 && h(Text, {}, ' ', ...execucao.segmentos.map(s => h(Text, { color: DO_PORTAO[s][1] }, '■'))), mais(execucao.texto)),
      bloco('codigo', codigo, codigo.mais + codigo.menos > 0 && h(Text, {}, h(Text, { color: VERDE }, ` +${codigo.mais}`), h(Text, { color: VERMELHO }, ` -${codigo.menos}`)), mais(codigo.texto)),
      bloco('uso', uso, mais(uso.tokens && `${uso.tokens.total} tokens · ${uso.tokens.parteCache} em cache`, COR_TOKENS), mais(uso.janela && `${uso.janela.nome} ${uso.janela.texto}`), mais(uso.contexto && `${uso.contexto.nome} ${uso.contexto.texto}`)),
    ),
    r.historico && cartao('Histórico', ...r.historico.map(apagado)),
    h(Box, { marginTop: 1 }, botao(r.limpar, () => acoes.limpar())),
  )
}
