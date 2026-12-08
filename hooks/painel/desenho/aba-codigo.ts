// A aba Codigo: o diff da sessao e a arvore do projeto numa aba so, desenhados da visao. No topo, o
// repositorio, alterados de total e as linhas somadas e tiradas; embaixo, o campo do filtro e o So
// alterados; depois a arvore, com a pasta que abre e fecha no clique (a fechada com mudanca dentro
// leva o ponto; no So alterados ela vem aberta) e, no arquivo mudado, as linhas
// dele e a marca a direita: N no novo, em verde, M no alterado, em amarelo, e ✓ no ja commitado, em verde. O arquivo com diff e o
// botao › nome, que abre o diff embaixo dele, um por vez; o Copiar diff e o Descartar do aberto ficam
// na barra de acao. Com o filtro, a arvore da lugar a lista plana dos caminhos que casam

import { TEXTO, APAGADO, VERDE, VERMELHO, AMARELO } from '../dominio/vocabulario.ts'
import type { Codigo, LinhaDoCodigo } from '../dominio/visao.ts'
import type { Acoes, Primitivas } from './primitivas.ts'
import { topoDoGit } from './aba-changes.ts'

export function abaCodigo(p: Primitivas, c: Codigo, acoes: Acoes) {
  const { Box, Text, Button, Input, tela, cartao, apagado, botao, diffDe, vistasDe } = p
  const vazio = c.vazio != null && apagado(c.vazio)
  // a Files da aba Git: o topo do Git e a troca de vista em cima; na leva em curso, o porque do Changes travado
  const [barra, refs] = c.branch ? topoDoGit(p, c.branch, acoes) : []
  const topoDaAba = c.vistas ? [barra, vistasDe(c.vistas), refs] : [c.travada && h(Text, { color: AMARELO }, c.travada)]
  if (c.semGit) return tela(...topoDaAba, cartao(null, vazio))
  const somadas = (mais: number, menos: number) => [h(Text, { color: VERDE }, `+${mais}`), ' ', h(Text, { color: VERMELHO }, `-${menos}`)]
  // sem lugar para os dois lados, as linhas somadas e tiradas descem para a linha de baixo
  const topo = h(
    Box,
    { justifyContent: 'space-between', columnGap: 2, flexWrap: 'wrap' },
    h(Text, { color: TEXTO }, h(Text, { bold: true }, c.repositorio), h(Text, { color: APAGADO }, `  ${c.alteradosTexto}`)),
    h(Text, {}, ...somadas(c.mais, c.menos)),
  )
  const { ligado, key, rotulo } = c.soAlterados
  const filtros = h(
    Box,
    { columnGap: 2 },
    h(Box, { flexGrow: 1 }, h(Input, { key: c.filtro.key, placeholder: c.filtro.placeholder, value: c.filtro.valor, onInput: acoes.filtrar, onSubmit: acoes.filtrar })),
    h(Box, { flexShrink: 0 }, botao({ key, rotulo: ligado ? `✓ ${rotulo}` : rotulo }, () => acoes.soAlterados(!ligado))),
  )
  // a arvore comeca 2 colunas para dentro, e o › do arquivo com diff ocupa as 2 seguintes: o nome
  // dele alinha com o do irmao sem diff
  const recuo = (nivel: number) => '  '.repeat(nivel + 1)
  const noDaArvore = (l: LinhaDoCodigo) => {
    // o no da pasta e o do arquivo com prefixo proprio na key (no:), para nao se confundir com o campo do filtro
    if (l.pasta) {
      const nome = `${recuo(l.nivel)}${l.aberta ? '▾' : '▸'} ${l.nome}`
      return h(
        Box,
        { gap: 2 },
        l.key ? h(Button, { key: l.key, plain: true, label: nome, onPress: () => acoes.alternarPasta(l.caminho, ligado) }) : h(Text, { color: TEXTO }, nome),
        l.mexida && h(Text, { color: AMARELO }, '•'),
      )
    }
    const nome = l.key
      ? h(Box, {}, h(Text, {}, recuo(l.nivel)), h(Button, { key: l.key, plain: true, label: `${l.aberto ? '⌄' : '›'} ${l.nome}`, onPress: () => acoes.alternarDiff(l.caminho) }))
      : h(Text, { color: TEXTO }, `${recuo(l.nivel)}  ${l.nome}`)
    if (!l.marca) return nome
    const marca = h(Text, { color: l.marca === 'M' ? AMARELO : VERDE, bold: true }, l.marca)
    // as linhas so vem no arquivo com diff
    const direita = l.mais != null && l.menos != null ? h(Text, {}, ...somadas(l.mais, l.menos), '  ', marca) : marca
    const linha = h(Box, { justifyContent: 'space-between', columnGap: 2 }, nome, direita)
    // o binario nao tem pedaco de diff, e o diff acima do teto vem cortado: a visao diz o porque
    return l.aberto ? h(Box, { flexDirection: 'column' }, linha, ...diffDe(l.caminho, l.diff ?? []), l.diffCortado && apagado(`  ${l.diffCortado}`), l.semDiff && apagado(`  ${l.semDiff}`)) : linha
  }
  return tela(...topoDaAba, cartao(topo, filtros, ...c.linhas.map(noDaArvore), vazio))
}
