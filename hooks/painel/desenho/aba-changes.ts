// A aba Git no Historico, nos Arquivos e nas Worktrees, desenhada da visao. Em cima, o topo do Git
// (topoDoGit, que a aba Files tambem usa): o branch com o upstream, a barra de acoes (Commit, Pull,
// Push, Fetch, Branch e Merge, com o selo do que ha por commitar, baixar e enviar), o aviso da ultima
// acao (o conflito do merge traz o Resolver com IA), a branch nova e a escolha do merge; depois a troca
// de vista e os grupos Branches, Tags e Remotos, com o menu do ref escolhido. No Historico, o Todas as
// branches, a busca e os commits com o desenho do grafo, os refs, o assunto, ha quanto e o hash
// (laranja o por enviar); aberto um commit, o detalhe dele, com o Copiar hash, o Desfazer do HEAD por
// enviar e os arquivos, cada um abrindo o diff. Nos Arquivos, um cartao por lado do commit: cada
// arquivo com a caixa (Por ou Tirar), o nome que abre o diff embaixo dele, as linhas e a marca; o
// aberto traz o Copiar diff e, no de fora, o Descartar. Nas Worktrees, um bloco por worktree, com o
// Copiar caminho, o Remover e o Limpar registro. A mensagem e o Commit ficam na barra de acao
import { TEXTO, APAGADO, VERDE, VERMELHO, AMARELO, LARANJA, AZUL } from '../dominio/vocabulario.ts'
import type { Acao, ArquivoDoChanges, ArquivoDoCommit, Changes, DetalheDoCommit, LinhaDoCommit, RefDoGit, TopoDoGit, WorktreeDaVisao } from '../dominio/visao.ts'
import type { Acoes, Primitivas } from './primitivas.ts'

const COR_DA_MARCA = { N: VERDE, M: AMARELO, D: VERMELHO, U: VERMELHO }
const COR_DO_REF = { atual: VERDE, local: AZUL, remoto: APAGADO, tag: AMARELO }

// o topo do Git em dois cartoes: o da barra de acoes (com o aviso e os formularios) e o dos refs, que
// fica embaixo da troca de vista
export function topoDoGit({ Box, Text, Input, cartao, apagado, botao }: Primitivas, b: TopoDoGit, acoes: Acoes) {
  const doChanges = (a: Acao) => botao(a, press => acoes.changes(a.key, undefined, press))
  const av = b.aviso
  const barra = cartao(
    h(Box, { columnGap: 2, flexWrap: 'wrap' }, h(Text, { color: TEXTO, bold: true }, `⎇ ${b.nome}`), b.upstream && apagado(b.upstream), b.frenteAtras && h(Text, { color: TEXTO }, b.frenteAtras)),
    h(Box, { columnGap: 2, flexWrap: 'wrap' }, ...b.ferramentas.map(f => doChanges({ ...f, rotulo: f.selo ? `${f.rotulo} ${f.selo}` : f.rotulo }))),
    av && h(Box, { flexDirection: 'column', marginTop: 1 }, h(Text, { color: av.tipo === 'erro' ? VERMELHO : VERDE, bold: true }, av.titulo), h(Text, { color: TEXTO }, av.texto), h(Box, { columnGap: 2, flexWrap: 'wrap' }, av.ia && doChanges(av.ia), doChanges(av.fechar))),
    av?.enviado && h(Box, { flexDirection: 'column', marginTop: 1 }, h(Text, { color: AZUL, bold: true }, av.enviado.titulo), apagado(av.enviado.texto), apagado(av.enviado.pedido)),
    b.nova && h(Box, { columnGap: 2, flexWrap: 'wrap', marginTop: 1 }, h(Box, { flexGrow: 1 }, h(Input, { key: b.nova.campo.key, placeholder: b.nova.campo.placeholder, value: b.nova.campo.valor, onInput: (t: string) => acoes.changes(b.nova!.campo.key, t), onSubmit: (t: string) => acoes.changes(b.nova!.criar.key, t) })), apagado(`a partir de ${b.nova.de}`), doChanges(b.nova.criar), doChanges(b.nova.cancelar)),
    b.merge && h(Box, { columnGap: 2, flexWrap: 'wrap', marginTop: 1 }, apagado(b.merge.texto), ...b.merge.opcoes.map(doChanges), doChanges(b.merge.cancelar)),
  )
  const ref = (r: RefDoGit) =>
    h(
      Box,
      { flexDirection: 'column' },
      h(Box, { columnGap: 2 }, doChanges({ key: r.key, rotulo: `${r.atual ? '● ' : ''}${r.nome}` }), r.texto && h(Text, { color: AMARELO }, r.texto)),
      r.menu && h(Box, { columnGap: 2, flexWrap: 'wrap', paddingLeft: 2 }, ...r.menu.map(doChanges)),
    )
  const refs = cartao(h(Box, { columnGap: 2, flexWrap: 'wrap' }, ...b.grupos.map(g => doChanges({ ...g, rotulo: `${g.rotulo} ${g.n} ${g.aberto ? '▴' : '▾'}` }))), ...b.refs.map(ref))
  return [barra, refs] as const
}

export function abaChanges(p: Primitivas, c: Changes, acoes: Acoes) {
  const { Box, Text, Button, Input, tela, cartao, apagado, botao, diffDe, vistasDe } = p
  const doChanges = (a: Acao) => botao(a, press => acoes.changes(a.key, undefined, press))
  const linhas = (mais: number, menos: number) => h(Text, {}, h(Text, { color: VERDE }, `+${mais}`), ' ', h(Text, { color: VERMELHO }, `-${menos}`))
  if (!c.branch) return tela(vistasDe(c.vistas), cartao(null, c.vazio && apagado(c.vazio)))
  const [barra, refs] = topoDoGit(p, c.branch, acoes)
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
  // a lista do Historico: as linhas so de ligacao do grafo e a do commit, com os refs e o assunto que o abre
  const grafo = (g: string) => h(Text, { color: AZUL }, g)
  const linhaDoCommit = (k: LinhaDoCommit) =>
    h(
      Box,
      { flexDirection: 'column' },
      ...k.antes.map(grafo),
      h(
        Box,
        { columnGap: 1, flexWrap: 'wrap' },
        grafo(k.grafo),
        ...k.refs.map(r => h(Text, { color: COR_DO_REF[r.tipo] }, `(${r.tipo === 'tag' ? 'tag: ' : ''}${r.nome})`)),
        h(Button, { key: k.key, label: `${k.aberto ? '▸ ' : ''}${k.assunto}`, plain: true, ...(!k.aberto && { dimColor: true }), onPress: () => acoes.changes(k.key) }),
        apagado(k.quando),
        h(Text, { color: k.porEnviar ? LARANJA : APAGADO }, k.hash),
      ),
    )
  const arquivoDoCommit = (a: ArquivoDoCommit) =>
    h(
      Box,
      { flexDirection: 'column' },
      h(Box, { columnGap: 2, flexWrap: 'wrap' }, doChanges({ key: a.key, rotulo: `${a.aberto ? '⌄' : '›'} ${a.dir}${a.nome}` }), linhas(a.mais, a.menos), h(Text, { color: COR_DA_MARCA[a.marca], bold: true }, a.marca)),
      ...(a.aberto ? diffDe(a.caminho, a.diff ?? []) : []),
      a.semDiff && apagado(`  ${a.semDiff}`),
    )
  const doDetalhe = (d: DetalheDoCommit) =>
    cartao(
      h(Box, { columnGap: 2, flexWrap: 'wrap' }, apagado('Commit'), h(Text, { color: TEXTO }, d.hash)),
      h(Box, { columnGap: 2, flexWrap: 'wrap' }, apagado(`pai ${d.pais}`), apagado(d.autor), apagado(d.quando), d.refs !== '—' && h(Text, { color: AMARELO }, d.refs)),
      h(Text, { bold: true, color: TEXTO }, d.assunto),
      d.corpo && apagado(d.corpo),
      h(Box, { columnGap: 2, flexWrap: 'wrap', marginTop: 1 }, doChanges(d.copiar), d.desfazer && doChanges(d.desfazer)),
      ...d.arquivos.map(arquivoDoCommit),
    )
  const f = c.filtros
  const lista = f
    ? [
        cartao(
          h(
            Box,
            { columnGap: 2, flexWrap: 'wrap' },
            doChanges({ ...f.todas, rotulo: f.todas.ligado ? `✓ ${f.todas.rotulo}` : f.todas.rotulo }),
            h(Box, { flexGrow: 1 }, h(Input, { key: f.busca.key, placeholder: f.busca.placeholder, value: f.busca.valor, onInput: (t: string) => acoes.changes(f.busca.key, t), onSubmit: (t: string) => acoes.changes(f.busca.key, t) })),
          ),
          ...c.commits.map(linhaDoCommit),
        ),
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
  return tela(barra, vistasDe(c.vistas), refs, ...lista, ...secoes, c.commit && doDetalhe(c.commit), ...worktrees, c.vazio && cartao(null, apagado(c.vazio)))
}
