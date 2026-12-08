// As primitivas do desenho do pane, comuns a todas as abas: a casca desenhada da visao (o cabecalho
// da leva, a barra de abas e a barra de acao), a tela, o cartao, a linha larga, o botao de uma acao e
// o diff de um arquivo. Puras: os elementos vem do $.ui.resolve e os efeitos, ligados ao $, das acoes
// que o nucleo monta.

import type { ElementTable, RenderElement, UiPressArgument } from 'claude-code'
import { LARANJA, FUNDO, CARTAO, CHIP, TEXTO, APAGADO, VERDE, VERMELHO, AMARELO } from '../dominio/vocabulario.ts'
import type { Aba } from '../dominio/vocabulario.ts'
import type { Acao, Visao, VistaDaBarra } from '../dominio/visao.ts'

// o que o h devolve, e uma parte de linha larga: o texto e as props do Text dele
type Desenho = ReturnType<typeof h>
export type Parte = [string, Record<string, unknown>?]
// o mobile nao tem Input: a aba Codigo o pede
export type Elementos = ElementTable<'terminal' | 'desktop' | 'vscode'>
// os efeitos dos botoes e do campo, que o nucleo liga ao $
export type Acoes = {
  trocarAba: (aba: Aba) => unknown
  limpar: () => unknown
  alternarDiff: (caminho: string) => unknown
  // no So alterados, a pasta fecha e abre na lista das fechadas, e na arvore inteira, na das abertas
  alternarPasta: (caminho: string, soAlterados: boolean) => unknown
  filtrar: (texto: string) => unknown
  soAlterados: (ligado: boolean) => unknown
  copiar: (caminho: string, press?: UiPressArgument) => unknown
  descartar: (caminho: string) => unknown
  // o agente vivo, pela key do Parar dele (agente:parar:<id>)
  parar: (key: string) => unknown
  // o ticket da aba Execucao, que abre e fecha as notas
  alternarTicket: (id: string) => unknown
  alternarResumo: () => unknown
  // o cartao do Prompt da leva ja executada: abrir e fechar, e copiar
  alternarPrompt: () => unknown
  copiarPrompt: (press?: UiPressArgument) => unknown
  abrirTela: () => unknown
  abrirHistorico: () => unknown
  clear: () => unknown
  executar: (texto: string) => unknown
  // o grill no painel: cada botao e campo da rodada e da tela final leva a acao na key (rodada:<acao>[:<argumento>], final:<acao>[:<indice>]), e o campo, o texto
  grill: (key: string, texto?: string) => unknown
  // a aba Changes: cada botao e campo dela leva a acao na key (changes:<acao>[:<argumento>]), e o campo, o texto
  changes: (key: string, texto?: string, press?: UiPressArgument) => unknown
}
export type Primitivas = ReturnType<typeof primitivas>

export function primitivas(elementos: Elementos, { visao, linhas, colunas }: { visao: Visao; linhas?: number; colunas?: number }, acoes: Acoes) {
  const { Box, Text, Button, Code, Input } = elementos
  const apagado = (texto: string) => h(Text, { color: APAGADO }, texto)
  const negrito = (texto: string) => h(Text, { bold: true, color: TEXTO }, texto)
  // o botao de uma acao da visao, com a key e o rotulo dela. O painel do herdr-app devolve so a key,
  // e a visao a manda uma vez so por arvore
  const botao = (a: Acao, onPress: (press: UiPressArgument) => unknown) => h(Button, { key: a.key, label: a.rotulo, dimColor: true, onPress })
  // o cabecalho da leva (ou do grill, ou da sessao): a linha de cima em laranja e o titulo embaixo,
  // a esquerda; o tempo total e a fase em curso a direita
  const { sobre, titulo, tempo, fase } = visao.cabecalho
  const cabecalho = h(
    Box,
    { justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 1 },
    h(Box, { flexDirection: 'column', flexShrink: 1 }, h(Text, { color: LARANJA }, sobre), negrito(titulo)),
    h(Box, { flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0, marginLeft: 2 }, tempo && negrito(tempo), fase && h(Text, { color: fase.estado === 'em-curso' ? LARANJA : VERDE }, fase.texto)),
  )
  // a barra de abas: os nomes sem moldura, com o selo ao lado, as inativas apagadas e a ativa
  // sublinhada em laranja (o Button nao tem cor, a linha e um Text da largura do nome)
  const abas = h(
    Box,
    { columnGap: 2, marginBottom: 1, flexWrap: 'wrap' },
    ...visao.abas.map(({ id, nome, key, selo }) => {
      const label = selo ? `${nome} ${selo}` : nome
      return h(
        Box,
        { flexDirection: 'column' },
        h(Button, { key, label, plain: true, ...(id !== visao.aba && { dimColor: true }), onPress: () => acoes.trocarAba(id) }),
        id === visao.aba && h(Text, { color: LARANJA }, '━'.repeat(label.length)),
      )
    }),
  )
  // a barra de acao, logo abaixo das abas (o pane nao tem regiao fixa): um tom acima do fundo, e
  // sem linha quando nao ha nada a pedir
  const faixa = (...filhos: unknown[]) => h(Box, { backgroundColor: CHIP, paddingX: 1, columnGap: 2, flexWrap: 'wrap' }, ...filhos)
  const barraDeAcao = () => {
    const b = visao.barra
    if (!b) return null
    if (b.tipo === 'prompt') {
      // o Executar leva o texto exato a caixa de envio: copiado da tela, o terminal parte a linha
      // longa e um nome de skill partido nao autoriza a skill
      const botoes = h(Box, { columnGap: 2, flexWrap: 'wrap' }, apagado('Prompt'), botao(b.clear, () => acoes.clear()), botao(b.executar, () => acoes.executar(b.texto)), b.tela && botao(b.tela, () => acoes.abrirTela()))
      return h(Box, { flexDirection: 'column', backgroundColor: CHIP, paddingX: 1 }, botoes, h(Code, { source: b.texto }))
    }
    if (b.tipo === 'diff') {
      const linhas = h(Text, {}, h(Text, { color: VERDE }, `+${b.mais}`), ' ', h(Text, { color: VERMELHO }, `-${b.menos}`))
      return faixa(h(Text, { color: TEXTO }, b.caminho), linhas, botao(b.copiar, press => acoes.copiar(b.caminho, press)), botao(b.descartar, () => acoes.descartar(b.caminho)))
    }
    if (b.tipo === 'grill') return faixa(h(Text, { color: LARANJA }, b.texto), botao(b.abrir, () => acoes.trocarAba('grill')))
    if (b.tipo === 'cpv') return faixa(h(Text, { color: AMARELO }, b.texto))
    if (b.tipo === 'rodada' || b.tipo === 'final') {
      const doGrill = (a: Acao | undefined) => a && botao(a, () => acoes.grill(a.key))
      const texto = h(Text, { color: LARANJA }, b.texto)
      if (b.tipo === 'rodada') return faixa(texto, ...[b.terminal, b.anterior, b.voltar, b.proxima, b.revisar, b.enviar].map(doGrill))
      // na tela final, o campo do ajuste aberto e a recusa do envio ficam entre o texto e os botoes
      const { ajuste } = b
      return h(
        Box,
        { flexDirection: 'column', backgroundColor: CHIP, paddingX: 1 },
        texto,
        ajuste && apagado('O que precisa mudar?'),
        ajuste && h(Input, { key: ajuste.key, placeholder: ajuste.placeholder, value: ajuste.valor, onInput: (t: string) => acoes.grill(ajuste.key, t), onSubmit: (t: string) => acoes.grill(ajuste.key, t) }),
        b.erro && h(Text, { color: VERMELHO }, b.erro),
        h(Box, { columnGap: 2, flexWrap: 'wrap' }, ...[b.confirmar, b.ajustar, b.enviar, b.cancelar].map(doGrill)),
      )
    }
    const doChanges = (a: Acao) => botao(a, press => acoes.changes(a.key, undefined, press))
    if (b.tipo === 'push') return faixa(h(Text, { color: LARANJA }, b.texto), doChanges(b.push))
    if (b.tipo === 'commit') {
      const { key, valor, placeholder } = b.mensagem
      const emendar = b.emendar && { ...b.emendar, rotulo: b.emendar.ligado ? `✓ ${b.emendar.rotulo}` : b.emendar.rotulo }
      return h(
        Box,
        { flexDirection: 'column', backgroundColor: CHIP, paddingX: 1 },
        h(Input, { key, placeholder, value: valor, onInput: (texto: string) => acoes.changes(key, texto), onSubmit: (texto: string) => acoes.changes(key, texto) }),
        b.iaTexto && apagado(b.iaTexto),
        h(Box, { columnGap: 2, flexWrap: 'wrap' }, b.ia && doChanges(b.ia), b.curta && doChanges(b.curta), emendar && doChanges(emendar), b.commit ? doChanges(b.commit) : b.falta && apagado(b.falta)),
      )
    }
    const parar = b.parar
    return faixa(h(Text, { color: b.vermelho ? VERMELHO : AMARELO }, b.mais > 0 ? `${b.texto} · mais ${b.mais}` : b.texto), parar && botao(parar, () => acoes.parar(parar.key)))
  }
  const barra = barraDeAcao()
  // o fundo pinta o pane inteiro, nao so as linhas com texto: a raiz ocupa a altura do corpo
  const raiz = { flexDirection: 'column', backgroundColor: FUNDO, minHeight: linhas, paddingX: 2, paddingY: 1 }
  // a largura de dentro de um cartao: o corpo menos a margem da raiz e a do cartao
  const largura = (colunas ?? 64) - 8
  // a aba desenhada: a casca e, embaixo, as secoes do corpo
  // o h devolve RenderNode ou null, e o Box e sempre o elemento
  const tela = (...secoes: unknown[]) => h(Box, raiz, cabecalho, abas, barra, ...secoes) as RenderElement
  // cada secao e um cartao preenchido um tom abaixo do fundo, com o titulo apagado (ou o elemento dado)
  const cartao = (titulo: string | Desenho, ...filhos: unknown[]) =>
    h(Box, { flexDirection: 'column', backgroundColor: CARTAO, paddingX: 2, paddingY: 1, marginTop: 1 }, typeof titulo === 'string' ? apagado(titulo) : titulo, ...filhos)
  // uma linha de `larg` colunas: as partes da esquerda, espaco, as da direita; cada parte e
  // [texto, props]; sem lugar, a ultima parte da esquerda encolhe com …
  const linhaLarga = (larg: number, esquerda: Parte[], direita: Parte[], props: Record<string, unknown> = {}) => {
    const tam = (partes: Parte[]) => partes.reduce((n, [t]) => n + t.length, 0)
    const falta = tam(esquerda) + tam(direita) + 1 - larg
    const esq = falta > 0 ? esquerda.map(([t, p], i): Parte => (i === esquerda.length - 1 ? [`${t.slice(0, Math.max(1, t.length - falta - 1))}…`, p] : [t, p])) : esquerda
    const parte = ([t, p]: Parte) => h(Text, p ?? {}, t)
    return h(Text, { color: TEXTO, ...props }, ...esq.map(parte), h(Text, {}, ' '.repeat(Math.max(1, larg - tam(esq) - tam(direita)))), ...direita.map(parte))
  }
  // o diff do arquivo aberto na aba Codigo, nos pedacos que a visao traz; o Copiar diff e o Descartar
  // dele ficam na barra de acao
  const diffDe = (caminho: string, pedacos: string[]) => pedacos.map(source => h(Code, { source, format: 'diff', path: caminho }))
  // a troca de vista da aba Changes: a ligada cheia, as outras apagadas, com o selo ao lado
  // a troca de vista da aba Changes, com o atualizando do git ao lado
  const vistasDe = (vistas: VistaDaBarra[], atualizando?: string) =>
    h(Box, { columnGap: 2, flexWrap: 'wrap', marginTop: 1 }, ...vistas.map(v => h(Button, { key: v.key, label: v.selo ? `${v.rotulo} ${v.selo}` : v.rotulo, plain: true, ...(!v.ligada && { dimColor: true }), onPress: () => acoes.changes(v.key) })), atualizando && h(Text, { color: AMARELO }, atualizando))
  return { Box, Text, Button, Code, Input, largura, linhas, colunas, apagado, negrito, botao, tela, cartao, linhaLarga, diffDe, vistasDe }
}
