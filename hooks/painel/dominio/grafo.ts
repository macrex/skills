// O grafo do Historico desenhado em SVG, para o painel do herdr-app: as raias saem da posicao de cada
// commit e dos pais dele, e nao do desenho em texto do git log --graph. Cada raia e uma linha continua
// na sua cor, o merge e a saida de branch sao curvas, o commit e a bolinha na cor da raia e o do HEAD
// e vazado. O pane, sem SVG, segue com o texto. Puro.

import type { GitCommit } from '../../../types/index.d.ts'
import { AZUL, VERDE, LARANJA, AMARELO, VERMELHO, CARTAO, TEXTO } from './vocabulario.ts'

// a altura de cada linha do Historico, que o desenho do herdr-app usa igual
export const LINHA_DO_GRAFO = 28
const PASSO = 14
const MARGEM = 10
const RAIAS = [AZUL, VERDE, LARANJA, '#bb9af7', AMARELO, '#7dcfff', VERMELHO]

// o nome do arquivo pelo conteudo: o cache de imagens do app guarda pelo caminho
const fnv = (texto: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

// As raias: cada vaga guarda o hash que ela espera; o commit fica na primeira vaga que o espera (as
// outras que o esperavam, de dois filhos, fecham nele), o primeiro pai herda a vaga e cada outro pai
// ganha uma vaga nova ou se junta a que ja o espera. Entre duas linhas, cada vaga ocupada sai do no
// (se ele a abriu) ou segue reta, e chega ao no de baixo se e o commit que ela espera; a vaga em que o
// merge se juntou faz os dois, a reta de quem ja a ocupava e a curva do no, senao a linha de cima
// acabaria no vazio; o pai fora da lista segue ate o fim do desenho. Sem os pais de algum commit (o
// log de antes deles), nada
export function grafoEmSvg(commits: Pick<GitCommit, 'inteiro' | 'pais' | 'head'>[]) {
  if (commits.length === 0 || commits.some(c => !c.inteiro || !c.pais)) return null
  const vagas: (string | null)[] = []
  const cores: string[] = []
  let proxima = 0
  const abrir = (hash: string) => {
    let s = vagas.indexOf(null)
    if (s < 0) s = vagas.length
    vagas[s] = hash
    cores[s] = RAIAS[proxima++ % RAIAS.length]!
    return s
  }
  const linhas = commits.map(c => {
    let v = vagas.indexOf(c.inteiro!)
    if (v < 0) v = abrir(c.inteiro!)
    vagas.forEach((h, s) => { if (h === c.inteiro && s !== v) vagas[s] = null })
    const [primeiro, ...outros] = c.pais!
    const saem = primeiro ? [v] : []
    const juntou: number[] = []
    vagas[v] = primeiro ?? null
    for (const p of outros) {
      const s = vagas.indexOf(p)
      if (s >= 0) juntou.push(s)
      saem.push(s >= 0 ? s : abrir(p))
    }
    return { c, v, saem, juntou, vagas: [...vagas], cores: [...cores], cor: cores[v]! }
  })
  const x = (v: number) => MARGEM + v * PASSO
  const y = (i: number) => i * LINHA_DO_GRAFO + LINHA_DO_GRAFO / 2
  const altura = commits.length * LINHA_DO_GRAFO
  const curva = (x1: number, y1: number, x2: number, y2: number) => (x1 === x2 ? `M${x1} ${y1}V${y2}` : `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`)
  const arestas: string[] = []
  linhas.forEach((l, i) => {
    const prox = linhas[i + 1]
    l.vagas.forEach((h, s) => {
      if (!h) return
      const [x2, y2] = prox ? [h === prox.c.inteiro ? x(prox.v) : x(s), y(i + 1)] : [x(s), altura]
      const saidas = l.juntou.includes(s) ? [x(s), x(l.v)] : [l.saem.includes(s) ? x(l.v) : x(s)]
      for (const x1 of saidas) arestas.push(`<path d="${curva(x1, y(i), x2, y2)}" stroke="${l.cores[s]}" stroke-width="2" fill="none" stroke-linecap="round"/>`)
    })
  })
  const nos = linhas.map((l, i) =>
    l.c.head ? `<circle cx="${x(l.v)}" cy="${y(i)}" r="5" fill="${CARTAO}" stroke="${TEXTO}" stroke-width="2"/>` : `<circle cx="${x(l.v)}" cy="${y(i)}" r="4.5" fill="${l.cor}"/>`,
  )
  const largura = MARGEM * 2 + (Math.max(1, ...linhas.map(l => l.vagas.length)) - 1) * PASSO
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">${arestas.join('')}${nos.join('')}</svg>`
  return { svg, arquivo: `grafo-${fnv(svg)}.svg`, largura, linha: LINHA_DO_GRAFO }
}
