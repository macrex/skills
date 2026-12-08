// A aba Changes nas Alteracoes e no Historico, desenhada da visao. Em cima, a troca de vista; depois o
// cartao do branch: o nome, que abre a lista dos locais (com o Trocar), o upstream com a frente e
// atras, o Fetch, o Pull, o Push e o Nova branch, que abre o campo do nome. Nas Alteracoes, um cartao
// por lado do commit: cada arquivo com a caixa (Por ou Tirar), o nome que abre o diff embaixo dele,
// as linhas e a marca; o aberto traz o Copiar diff e, no de fora, o Descartar. No Historico, os
// commits por enviar (o ultimo com o Desfazer) e os ja enviados. Nas Worktrees, um bloco por worktree,
// com o Copiar caminho, o Remover e o Limpar registro. A mensagem e o Commit, ou o Push, ficam na barra
// de acao; ao lado das vistas, o atualizando do git

import { TEXTO, APAGADO, VERDE, VERMELHO, AMARELO, LARANJA } from '../dominio/vocabulario.ts'
import type { Acao, ArquivoDoChanges, Changes, CommitDaVisao, WorktreeDaVisao } from '../dominio/visao.ts'
import type { Acoes, Primitivas } from './primitivas.ts'

const COR_DA_MARCA = { N: VERDE, M: AMARELO, D: VERMELHO, U: VERMELHO }

export function abaChanges({ Box, Text, Input, tela, cartao, apagado, botao, diffDe, vistasDe }: Primitivas, c: Changes, acoes: Acoes) {
  const doChanges = (a: Acao) => botao(a, press => acoes.changes(a.key, undefined, press))
  const linhas = (mais: number, menos: number) => h(Text, {}, h(Text, { color: VERDE }, `+${mais}`), ' ', h(Text, { color: VERMELHO }, `-${menos}`))
  const b = c.branch
  if (!b) return tela(vistasDe(c.vistas, c.atualizando), cartao(null, c.vazio && apagado(c.vazio)))
  const cartaoDoBranch = cartao(
    h(
      Box,
      { columnGap: 2, flexWrap: 'wrap' },
      doChanges({ ...b.alternar, rotulo: `${b.alternar.rotulo} ${b.aberta ? '▴' : '▾'}` }),
      b.upstream && apagado(b.upstream),
      b.frenteAtras && h(Text, { color: TEXTO }, b.frenteAtras),
    ),
    h(Box, { columnGap: 2, flexWrap: 'wrap' }, ...b.acoes.map(doChanges)),
    b.nova && h(Box, { columnGap: 2, flexWrap: 'wrap' }, h(Box, { flexGrow: 1 }, h(Input, { key: b.nova.campo.key, placeholder: b.nova.campo.placeholder, value: b.nova.campo.valor, onInput: (t: string) => acoes.changes(b.nova!.campo.key, t), onSubmit: (t: string) => acoes.changes(b.nova!.criar.key, t) })), doChanges(b.nova.criar), doChanges(b.nova.cancelar)),
    ...(b.lista ?? []).map(l => h(Box, { columnGap: 2 }, h(Text, { color: l.atual ? VERDE : TEXTO, bold: l.atual }, `${l.atual ? '✓' : ' '} ${l.nome}`), l.texto && apagado(l.texto), l.trocar && doChanges(l.trocar))),
  )
  const arquivo = (a: ArquivoDoChanges) => {
    const linha = h(
      Box,
      { columnGap: 2, flexWrap: 'wrap' },
      doChanges(a.caixa),
      doChanges({ key: a.key, rotulo: `${a.aberto ? '⌄' : '›'} ${a.dir}${a.nome}` }),
      a.antes && apagado('antes da sessão'),
      linhas(a.mais, a.menos),
      h(Text, { color: COR_DA_MARCA[a.marca], bold: true }, a.marca),
    )
    if (!a.aberto) return linha
    return h(
      Box,
      { flexDirection: 'column' },
      linha,
      h(Box, { columnGap: 2 }, a.copiar && doChanges(a.copiar), a.descartar && doChanges(a.descartar)),
      ...diffDe(a.caminho, a.diff ?? []),
      a.diffCortado && apagado(a.diffCortado),
      a.semDiff && apagado(`  ${a.semDiff}`),
    )
  }
  const secoes = c.secoes.map(s =>
    cartao(h(Box, { columnGap: 2, flexWrap: 'wrap' }, apagado(`${s.titulo} ${s.n}`), linhas(s.mais, s.menos), s.todos && doChanges(s.todos)), ...s.arquivos.map(arquivo), s.vazio && apagado(s.vazio)),
  )
  const commit = (k: CommitDaVisao) => h(Box, { columnGap: 2, flexWrap: 'wrap' }, h(Text, { color: LARANJA }, k.hash), h(Text, { color: TEXTO }, k.assunto), apagado(k.quando), k.desfazer && doChanges(k.desfazer))
  const historico =
    c.vista === 'historico'
      ? [
          c.porEnviar.length > 0 && cartao(c.semUpstream ?? 'Por enviar', ...c.porEnviar.map(commit)),
          c.enviados.length > 0 && cartao('Já na origem', ...c.enviados.map(commit)),
        ]
      : []
  // a worktree: o nome (a da sessao em verde), o branch e o estado, o caminho apagado e as acoes dela
  const worktree = (w: WorktreeDaVisao) =>
    h(
      Box,
      { flexDirection: 'column', marginTop: 1 },
      h(Box, { columnGap: 2, flexWrap: 'wrap' }, h(Text, { color: w.atual ? VERDE : TEXTO, bold: true }, `${w.atual ? '✓ ' : ''}${w.nome}`), apagado(w.branch), w.estado && h(Text, { color: w.sumida ? VERMELHO : w.estado === 'limpa' ? APAGADO : AMARELO }, w.estado)),
      apagado(w.caminho),
      h(Box, { columnGap: 2, flexWrap: 'wrap' }, doChanges(w.copiar), w.remover && doChanges(w.remover), w.limpar && doChanges(w.limpar)),
    )
  const worktrees = c.vista === 'worktrees' && c.worktrees.length > 0 ? [cartao(`${c.worktrees.length} ${c.worktrees.length === 1 ? 'worktree' : 'worktrees'} deste repositório`, ...c.worktrees.map(worktree))] : []
  return tela(vistasDe(c.vistas, c.atualizando), cartaoDoBranch, ...secoes, ...historico, ...worktrees, c.vazio && cartao(null, apagado(c.vazio)))
}
