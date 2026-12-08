// A grill-tela vista pelo mod: a rota da API, o id do grill, as rodadas nas duas formas e o rascunho
// do grill no painel, com as regras de marcacao da pagina dela.

import type { BuiltinToolInputs } from 'claude-code'
import type { FinalDaTela, GrillNoPainel, QuestaoDaTela, RascunhoDaQuestao, RodadaDaTela } from '../../../types/index.d.ts'

// a API de um grill fica debaixo do caminho dele: a mesma regra do cliente da grill-tela
export const rotaDa = (url: string, rota: string) => url.replace(/\/?\?t=/, `/api/${rota}?t=`)
// o carimbo da sessao do grill na URL, o --id do --retomar
export const idDaTela = (url: string | undefined) => /\/(\d{8}-\d{6})\?/.exec(url ?? '')?.[1]

// O estado da pagina da grill-tela (a rota estado), no que o mod le dele.
export type RespostaDaTela = { id: string; marca?: string; escolha?: string | null; comentario?: string | null }
export type EstadoDaTela = {
  fase?: string
  // anda a cada rodada ou final publicada e a cada resposta
  versao?: number
  rodada?: RodadaDaTela
  final?: FinalDaTela
  historico?: { rodada: RodadaDaTela; respostas?: RespostaDaTela[]; terminal?: boolean }[]
}
// a linha que o aguardar da grill-tela imprime por ultimo
export type AvisoDaTela = { tipo: 'pendente' | 'cli' } | { tipo: 'texto'; texto: string } | { tipo: 'rodada'; rodada: number; respostas: RespostaDaTela[] }

const RECOMENDADA = /\s*\(Recommended\)$/
// a resposta sem escolha volta com o rotulo do botao que o usuario apertou na pagina
export const NAO_RESPOSTA: Record<string, string> = { delegado: 'Decida você', esclarecer: 'Não entendi', adiado: 'Adiar' }
export type Perguntas = BuiltinToolInputs['AskUserQuestion']['questions']
// A rodada do dialogo na forma da grill-tela: a recomendada e a do (Recommended), sem ela a primeira.
export function questoesDaTela(questions: Perguntas): QuestaoDaTela[] {
  return questions.map((q, i) => {
    const marcada = Math.max(0, q.options.findIndex(o => RECOMENDADA.test(o.label)))
    return {
      id: `Q${i + 1}`,
      cabecalho: q.header || q.question,
      titulo: q.question,
      opcoes: q.options.map((o, j) => ({ rotulo: o.label.replace(RECOMENDADA, ''), descricao: o.description, recomendada: j === marcada, ...(o.preview && { previa: o.preview }) })),
    }
  })
}
// As respostas do dialogo na forma que a grill-tela grava: a opcao recomendada e aceito, outra opcao
// ou o texto livre e outra; a questao sem resposta fica de fora.
export function respostasDaTela(questions: Perguntas, questoes: QuestaoDaTela[], answers: Record<string, string>) {
  return questions.flatMap((q, i) => {
    const dada = String(answers[q.question] ?? '').trim()
    if (!dada) return []
    // questoes e a rodada que o questoesDaTela fez destas questions, uma por uma
    const opcao = questoes[i]!.opcoes.find(o => o.rotulo === dada.replace(RECOMENDADA, ''))
    return [{ id: questoes[i]!.id, marca: opcao?.recomendada ? 'aceito' : 'outra', escolha: opcao?.rotulo ?? dada, comentario: null }]
  })
}

export const recomendada = (q: QuestaoDaTela) => Math.max(0, q.opcoes.findIndex(o => o.recomendada))
export const novoNoPainel = (url: string): GrillNoPainel => ({ url, questao: 0, resp: {}, texto: '', enviadas: 0, adr: {}, ajuste: null, trocas: 0 })
const recomendadaDe = recomendada
// a questao sem rascunho vale a recomendada
export const respDe = (resp: GrillNoPainel['resp'], q: QuestaoDaTela): RascunhoDaQuestao => resp[q.id] ?? { opcao: recomendadaDe(q), propria: '', com: '', nao: null }
// a questao a vista de uma rodada: o indice dentro dela, a questao e quantas sao
export const questaoAVista = (rodada: RodadaDaTela, questao: number) => {
  const i = Math.max(0, Math.min(questao, rodada.questoes.length - 1))
  return { i, q: rodada.questoes[i]!, total: rodada.questoes.length }
}
// o que o usuario faz numa questao: marca uma opcao, escreve a resposta propria ou a nota, ou aperta uma nao-resposta
export type Marcacao = { opcao: number } | { propria: string } | { nota: string } | { nao: string }
// Escolher uma opcao limpa a resposta propria e a nao-resposta; a resposta propria com texto desmarca a
// opcao e a nao-resposta, e vazia devolve a recomendada; a nao-resposta alterna no segundo clique e
// volta a recomendada; a nota e independente.
export function marcar(a: RascunhoDaQuestao, q: QuestaoDaTela, m: Marcacao): RascunhoDaQuestao {
  if ('opcao' in m) return q.opcoes[m.opcao] ? { ...a, opcao: m.opcao, propria: '', nao: null } : a
  if ('nota' in m) return { ...a, com: m.nota }
  if ('nao' in m) {
    if (!(m.nao in NAO_RESPOSTA)) return a
    const nao = a.nao === m.nao ? null : m.nao
    return { ...a, nao, opcao: nao ? null : recomendadaDe(q), propria: '' }
  }
  if (m.propria.trim()) return { ...a, propria: m.propria, opcao: null, nao: null }
  return { ...a, propria: m.propria, ...(a.opcao === null && !a.nao && { opcao: recomendadaDe(q) }) }
}
// as respostas da rodada no corpo do POST respostas, o que a pagina manda: quem decide a marca e a escolha e o servidor
export const respostasDoPainel = (questoes: QuestaoDaTela[], resp: GrillNoPainel['resp']) =>
  questoes.map(q => {
    const a = respDe(resp, q)
    return { id: q.id, opcao: a.opcao, propria: a.propria, marca: a.nao, comentario: a.com }
  })
// a caixa Registrar como ADR de uma decisao: a marca do usuario ou, sem ela, a decisao duravel
export const adrMarcada = (p: GrillNoPainel, final: FinalDaTela, i: number) => p.adr[i] ?? final.tabela[i]?.duravel === true
// O rascunho depois de um botao ou campo do grill no painel que nao envia nada, pela key
// (rodada:<acao>[:<argumento>], final:<acao>[:<indice>]); a key de envio, ou a de fora da fase a vista,
// devolve o mesmo. A regra que troca o texto de um campo sem digitacao soma em trocas.
export function comAcao(p: GrillNoPainel, key: string, texto = ''): GrillNoPainel {
  const [de, acao, arg] = key.split(':')
  if (de === 'final' && p.final) {
    if (acao === 'adr') return { ...p, adr: { ...p.adr, [Number(arg)]: !adrMarcada(p, p.final, Number(arg)) } }
    if (acao === 'ajustar') return { ...p, ajuste: p.ajuste ?? '' }
    if (acao === 'ajuste') return { ...p, ajuste: texto }
    if (acao === 'cancelar') return { ...p, ajuste: null, trocas: p.trocas + 1 }
    return p
  }
  if (de !== 'rodada' || !p.rodada) return p
  const { q, total } = questaoAVista(p.rodada, p.questao)
  // ir a uma questao fecha a revisao e o campo aberto, e conta a questao como vista
  const naQuestao = (i: number) => {
    const { revisao: _revisao, campo: _campo, ...resto } = p
    const questao = Math.max(0, Math.min(total - 1, i))
    return { ...resto, questao, vistas: Math.max(p.vistas ?? 0, questao) }
  }
  if (acao === 'anterior') return naQuestao(p.questao - 1)
  if (acao === 'proxima') return naQuestao(p.questao + 1)
  if (acao === 'ir' || acao === 'editar') return Number.isInteger(Number(arg)) ? naQuestao(Number(arg)) : p
  if (acao === 'revisar') {
    const { campo: _campo, ...resto } = p
    return { ...resto, revisao: true }
  }
  if (acao === 'voltar') {
    const { revisao: _revisao, ...resto } = p
    return resto
  }
  if (acao === 'abrir') {
    if (arg !== 'propria' && arg !== 'nota' && arg !== 'texto') return p
    const { campo: _campo, ...resto } = p
    return p.campo === arg ? resto : { ...resto, campo: arg }
  }
  if (acao === 'texto') return { ...p, texto }
  const m: Marcacao | null = acao === 'opcao' ? { opcao: Number(arg) } : acao === 'propria' ? { propria: texto } : acao === 'nota' ? { nota: texto } : acao === 'nao' ? { nao: arg ?? '' } : null
  if (!m) return p
  const antes = respDe(p.resp, q)
  const depois = marcar(antes, q, m)
  // a opcao ou a nao-resposta que limpou a resposta propria
  const trocou = !('propria' in m) && depois.propria !== antes.propria
  return { ...p, resp: { ...p.resp, [q.id]: depois }, ...(trocou && { trocas: p.trocas + 1 }) }
}
// O grill no painel com o estado da pagina: a rodada aberta dela ou a tela final. Outra rodada, ou
// nenhuma, tira o rascunho da anterior; a final republicada (outra versao do estado), ou nenhuma,
// tira as marcas de ADR e o ajuste; e a recusa sai com qualquer das duas.
export function comEstado(p: GrillNoPainel, estado: EstadoDaTela): GrillNoPainel {
  const rodada = estado.fase === 'rodada' ? estado.rodada : undefined
  const final = estado.fase === 'final' ? estado.final : undefined
  const mesmaRodada = rodada?.rodada === p.rodada?.rodada
  const mesmaFinal = final ? p.final != null && estado.versao === p.versao : p.final == null
  if (mesmaRodada && mesmaFinal) return p
  const { rodada: _rodada, final: _final, versao: _versao, erro: _erro, ...comNavegacao } = p
  // outra rodada recomeca tambem as questoes vistas, a revisao e o campo aberto
  const { vistas: _vistas, revisao: _revisao, campo: _campo, ...semNavegacao } = comNavegacao
  const resto = mesmaRodada ? comNavegacao : semNavegacao
  return { ...resto, ...(!mesmaRodada && { questao: 0, resp: {} }), ...(!mesmaFinal && { adr: {}, ajuste: null }), ...(rodada && { rodada }), ...(final && { final, versao: estado.versao }) }
}
