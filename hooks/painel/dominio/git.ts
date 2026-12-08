// O que o git imprime, lido para a aba Changes: o git status em porcelain v2, o numstat, os branches
// locais e o log. Puro: o nucleo roda o git e passa o texto.

import type { GitArquivo, GitBranch, GitCommit, GitWorktree } from '../../../types/index.d.ts'
import { semBarra } from './arvore.ts'

// O git status --porcelain=v2 --branch -z --no-renames --untracked-files=all: o branch, o upstream,
// a frente e atras, e cada caminho com o X (o index) e o Y (o working tree); o nao rastreado vem com ??
export function lerStatus(texto: string) {
  const r = { branch: null as string | null, upstream: undefined as string | undefined, frente: 0, atras: 0, semHead: false, head: undefined as string | undefined, entradas: [] as { caminho: string; x: string; y: string }[] }
  for (const e of texto.split('\0').filter(Boolean)) {
    if (e.startsWith('# branch.oid ')) {
      r.semHead = e.endsWith('(initial)')
      if (!r.semHead) r.head = e.slice(13)
    }
    else if (e.startsWith('# branch.head ')) r.branch = e.slice(14) === '(detached)' ? null : e.slice(14)
    else if (e.startsWith('# branch.upstream ')) r.upstream = e.slice(18)
    else if (e.startsWith('# branch.ab ')) [r.frente, r.atras] = e.slice(12).split(' ').map(n => Math.abs(Number(n))) as [number, number]
    else if (e.startsWith('? ')) r.entradas.push({ caminho: e.slice(2), x: '?', y: '?' })
    // o 1 tem 8 campos antes do caminho, o u (o conflito) 10; o caminho pode ter espaco
    else if (e.startsWith('1 ') || e.startsWith('u ')) {
      const campos = e.split(' ')
      const antes = e.startsWith('1 ') ? 8 : 10
      r.entradas.push({ caminho: campos.slice(antes).join(' '), x: e.startsWith('u ') ? 'U' : campos[1]![0]!, y: e.startsWith('u ') ? 'U' : campos[1]![1]! })
    }
  }
  return r
}

// O git diff --numstat -z: as linhas somadas e tiradas de cada caminho; o binario vem com - -
export function lerNumstat(texto: string) {
  const conta = new Map<string, { mais: number; menos: number; binario: boolean }>()
  for (const e of texto.split('\0').filter(Boolean)) {
    const [mais, menos, ...caminho] = e.split('\t')
    if (caminho.length > 0) conta.set(caminho.join('\t'), { mais: Number(mais) || 0, menos: Number(menos) || 0, binario: mais === '-' })
  }
  return conta
}

const MARCA: Record<string, GitArquivo['marca']> = { '?': 'N', A: 'N', D: 'D', U: 'U' }
// Os arquivos do status nos dois lados: dentro, o que o index tem (o X); fora, o do working tree e o
// nao rastreado (o Y). O conflito fica so fora, que e onde se resolve. As contas vem do numstat de
// cada lado; o nao rastreado tem a do --no-index dele
export function arquivosDoStatus(entradas: ReturnType<typeof lerStatus>['entradas'], dentro: Map<string, { mais: number; menos: number; binario: boolean }>, fora: Map<string, { mais: number; menos: number; binario: boolean }>): GitArquivo[] {
  const arquivo = (caminho: string, lado: GitArquivo['lado'], letra: string, contas: typeof dentro): GitArquivo => {
    const c = contas.get(caminho)
    return { caminho, lado, marca: MARCA[letra] ?? 'M', mais: c?.mais ?? 0, menos: c?.menos ?? 0, ...(c?.binario && { binario: true }) }
  }
  return entradas.flatMap(({ caminho, x, y }) => [
    ...(x !== '.' && x !== '?' && x !== 'U' ? [arquivo(caminho, 'dentro', x, dentro)] : []),
    ...(y !== '.' ? [arquivo(caminho, 'fora', y, fora)] : []),
  ])
}

// O git for-each-ref refs/heads com o formato %(refname:short)%00%(HEAD)%00%(upstream:track,nobracket)%00%(committerdate:unix), um por linha
export function lerBranches(texto: string): GitBranch[] {
  return texto.split('\n').filter(Boolean).map(linha => {
    const [nome, head, track, em] = linha.split('\0')
    return { nome: nome!, atual: head === '*', frente: Number(/ahead (\d+)/.exec(track ?? '')?.[1] ?? 0), atras: Number(/behind (\d+)/.exec(track ?? '')?.[1] ?? 0), em: Number(em) || 0 }
  })
}

// O git log --format=%h%x00%H%x00%ct%x00%s, um por linha; naoEnviados, os hashes inteiros do
// rev-list @{u}..HEAD (sem upstream, null: nada conta como enviado)
export function lerCommits(texto: string, naoEnviados: string[] | null): GitCommit[] {
  return texto.split('\n').filter(Boolean).map(linha => {
    const [hash, inteiro, em, ...assunto] = linha.split('\0')
    return { hash: hash!, assunto: assunto.join('\0'), em: Number(em) || 0, enviado: naoEnviados != null && !naoEnviados.includes(inteiro!) }
  })
}

// Ha quanto tempo, em pt-BR, de uma hora em segundos ate agora em ms
export function haQuanto(em: number, agora: number) {
  const min = Math.max(0, Math.floor((agora / 1000 - em) / 60))
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  const dias = Math.floor(h / 24)
  if (dias === 1) return 'ontem'
  if (dias < 14) return `há ${dias} dias`
  if (dias < 60) return `há ${Math.floor(dias / 7)} sem`
  return `há ${Math.floor(dias / 30)} meses`
}

// O git worktree list --porcelain -z: um bloco por worktree, cada campo terminado em NUL e o bloco num
// campo vazio; a primeira e a principal, e a do `topo` e a da sessao
export function lerWorktrees(texto: string, topo: string): GitWorktree[] {
  const lista: GitWorktree[] = []
  for (const campo of texto.split('\0')) {
    const w = lista.at(-1)
    if (campo.startsWith('worktree ')) {
      const caminho = campo.slice(9)
      lista.push({ caminho, branch: null, principal: lista.length === 0, atual: semBarra(caminho) === semBarra(topo) })
    } else if (w && campo.startsWith('branch ')) w.branch = campo.slice(7).replace(/^refs\/heads\//, '')
    else if (w && campo.startsWith('prunable')) w.sumida = true
  }
  return lista
}
