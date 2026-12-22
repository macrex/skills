// O reducer dos marcos da leva e do grill, puro: o estado novo ou a recusa, sem tocar no antigo.

import type { Grill, Leva, LevaItem, LevaTicket } from '../../../types/index.d.ts'
import { MARCOS, FASES, PORTOES, MODOS, PERFIS, FASES_COM_ITENS, SKILL_DA_FASE, CONTROLE, CANAIS_DO_GRILL } from './vocabulario.ts'
import type { Marco } from './vocabulario.ts'
import { comCusto } from './formato.ts'

// a recusa de um marco; o estado aplicado a contrasta pelo erro ausente. Toda recusa e uma frase
// (tem espaco), nunca vazia: e o que deixa o if (x.erro) separar uma do outro
type Erro = { erro: `${string} ${string}` }
type Aplicado<T> = T & { erro?: undefined }

export const novoId = (agora: number) => `${Number(agora).toString(36)}-${Math.random().toString(36).slice(2, 6)}`
// a skill da leva inline, no lugar da implement-spec
export const INLINE = 'implement'
// a skill da fase que esta sessao ainda nao invocou, ou undefined
export const semSkill = (fase: string, skills: string[]) => (skills.includes(SKILL_DA_FASE[fase] as string) || (fase === 'implement' && skills.includes(INLINE)) ? undefined : SKILL_DA_FASE[fase])
// a leva curta comeca no implement, sem spec nem tickets
export const ehCurta = (leva: Leva) => !leva.fases.includes('spec')
// o documento do inicio ou do prompt sem o "até o fim" que fechava a abertura dos prompts antigos
// (`leva <documento> até o fim.`): colado nele, o documento nao casa com o do grill, e a leva perde o tempo dele
export const doInicio = (documento: string) => documento.replace(/\s+até o fim\.?\s*$/, '')
// um inicio com o mesmo documento sobre a leva aberta e a retomada dela
export const retoma = (leva: Leva | null, m: Marco) => m.marco === 'inicio' && Boolean(leva) && !leva!.fechada && typeof m.documento === 'string' && leva!.documento === doInicio(m.documento)

// O estado da leva que a compactacao pede ao resumo, no teto de ~600 tokens (~4 caracteres cada);
// a nota so dos verdes, cortada, e o que passa do teto sai do fim (os ultimos tickets)
const TETO_DA_COMPACTACAO = 2300
const NOTA_NA_COMPACTACAO = 200
export function levaNaCompactacao(leva: Leva) {
  const nota = (n: string) => (n.length > NOTA_NA_COMPACTACAO ? `${n.slice(0, NOTA_NA_COMPACTACAO - 1)}…` : n)
  const linhas = [
    'Preserve literalmente no resumo este estado da leva do /faz, que segue depois da compactacao:',
    `documento: ${leva.documento}`,
    `fase: ${leva.fase}${leva.modo ? ` · modo: ${leva.modo}` : ''}`,
    `sujos: ${(leva.sujos ?? []).join(', ') || 'nenhum'}`,
    ...leva.tickets.map(t => {
      const reparos = t.reparos ? `, ${t.reparos} ${t.reparos === 1 ? 'reparo' : 'reparos'}` : ''
      return `${t.id} ${t.titulo}: ${t.estado}${reparos}${t.estado === 'verde' && t.notas ? ` — ${nota(t.notas)}` : ''}`
    }),
  ]
  const bloco = linhas.join('\n')
  return bloco.length > TETO_DA_COMPACTACAO ? `${bloco.slice(0, TETO_DA_COMPACTACAO - 1)}…` : bloco
}

// Aplica um marco ao estado na hora `agora`, com o custo da sessao `usd` (no inicio, na fase, no
// fechamento e, no modo inline, no ticket e no portao), o `agentId` do sub-agente que marcou o
// proprio ticket ou item e a `sessao` que marca; devolve o estado novo ou { erro } sem tocar no antigo. O switch nao tem default:
// o MARCOS.includes ja recusou o marco de fora dele, e o undefined do tipo nunca sai. O estado
// aplicado guarda a hora do marco (marcadaEm), que o hooks/so-com-pedido.ts le, e a sessao, cujo transcript os tokens leem.
export function aplicar(leva: Leva | null, m: Marco, agora: number, usd: number | undefined, agentId?: string, sessao?: string): Aplicado<Leva> | Erro | undefined {
  const novo = aplicarSemHora(leva, m, agora, usd, agentId)
  if (!novo || novo.erro) return novo
  const sessoes = novo.sessoes ?? []
  return { ...novo, marcadaEm: agora, ...(sessao && !sessoes.includes(sessao) && { sessoes: [...sessoes, sessao] }) }
}

// O resumo do entendimento e do fechamento, que a aba Grill mostra: o curto, sempre a vista, e o
// completo, atras do Expandir; os dois opcionais, o completo so com o curto
export const RESUMO_MAX = 600
export const COMPLETO_MAX = 6000
function resumoDo(m: Marco): Erro | { resumo?: string; resumoCompleto?: string } {
  const texto = (v: unknown, max: number) => typeof v === 'string' && v.trim() !== '' && v.length <= max
  if (m.resumo != null && !texto(m.resumo, RESUMO_MAX)) return { erro: `resumo e o resumo curto, ate ${RESUMO_MAX} caracteres` }
  if (m.completo != null && !texto(m.completo, COMPLETO_MAX)) return { erro: `completo e o resumo completo, ate ${COMPLETO_MAX} caracteres` }
  if (m.completo != null && m.resumo == null) return { erro: 'completo vai com o resumo: o curto aparece primeiro, o completo no Expandir' }
  return { ...(m.resumo != null && { resumo: m.resumo.replace(CONTROLE, '') }), ...(m.completo != null && { resumoCompleto: m.completo.replace(CONTROLE, '') }) }
}

// a previsao ausente, ou um inteiro de minutos
const minutos = (v: unknown) => v == null || (Number.isInteger(v) && (v as number) >= 1)

// o agente que marca o ticket ou o item entra nos dele: os turnos dele somam o custo do ticket
// (turn.complete), e os tokens de um e de outro saem do transcript dele (consultasDeTokens)
const comAgente = <T extends { agentes?: string[] }>(t: T, agentId: string | undefined) => (agentId && !t.agentes?.includes(agentId) ? { ...t, agentes: [...(t.agentes ?? []), agentId] } : t)
// o agente ja marcou um ticket da leva: os turnos dele vao ao custo do ticket
export const agenteDeTicket = (leva: Leva, agentId: string) => leva.tickets.some(t => t.agentes?.includes(agentId))

// Os trechos em que o ticket ou o item esteve aberto: o marco que abre abre um (o repetido com um
// aberto nao abre outro), e o que fecha o fecha na hora dele. A leva gravada sem eles vale o que o
// tempo ja media: do inicio ao fim, ou ate a espera, e o em curso aberto desde o inicio.
type Trecho = [number, number | null]
type ComTrechos = { estado: string; inicioEm?: number; fimEm?: number; esperaDesde?: number; trechos?: Trecho[] }
const trechosDe = (v: ComTrechos | undefined): Trecho[] =>
  v?.trechos ?? (v?.inicioEm == null ? [] : [[v.inicioEm, v.estado === 'em-curso' ? (v.esperaDesde ?? null) : (v.fimEm ?? null)]])
const aberto = (trechos: Trecho[]) => trechos.length > 0 && trechos.at(-1)![1] === null
const abrir = (trechos: Trecho[], agora: number): Trecho[] => (aberto(trechos) ? trechos : [...trechos, [agora, null]])
const fechar = (trechos: Trecho[], agora: number): Trecho[] => (aberto(trechos) ? [...trechos.slice(0, -1), [trechos.at(-1)![0], agora]] : trechos)
const janelasDe = (v: ComTrechos) => trechosDe(v).filter((t): t is [number, number] => t[1] != null)

// As consultas de tokens que o marco faz ao transcript (hooks/tokens-do-transcript.js), pela chave
// que o comTokensMedidos le: o portao mede o ticket, o item que fecha mede ele e o total da fase dele,
// e o fechamento refaz todos os fechados, porque a leva atravessa sessoes e o turno de um agente pode
// acabar depois do portao. O ticket com agente e o arquivo desses agentes, sem janela (a primeira
// resposta do agente vem antes do marco dele), e o item com agente, esses agentes nos trechos dele;
// sem agente, a sessao e os agentes fora dos tickets, nos trechos fechados. A fase soma os trechos
// dos itens fechados, sem contar duas vezes o que eles dividiram; o item que se cruzou com outro nao
// mostra o dele (tokensDoItem).
export type ConsultaDeTokens = { chave: string; agentes?: string[]; fora?: string[]; janelas?: [number, number][] }
const chaveDoItem = (i: LevaItem) => `item:${i.fase}:${i.titulo}`
export function consultasDeTokens(leva: Leva, m: Marco): ConsultaDeTokens[] {
  const fora = [...new Set(leva.tickets.flatMap(t => t.agentes ?? []))]
  const fechados = (leva.itens ?? []).filter(i => i.fimEm != null)
  const doTicket = (t: LevaTicket): ConsultaDeTokens[] => {
    if (t.agentes?.length) return [{ chave: `ticket:${t.id}`, agentes: t.agentes }]
    const janelas = janelasDe(t)
    return janelas.length > 0 ? [{ chave: `ticket:${t.id}`, fora, janelas }] : []
  }
  const doItem = (i: LevaItem): ConsultaDeTokens => ({ chave: chaveDoItem(i), ...(i.agentes?.length ? { agentes: i.agentes } : { fora }), janelas: janelasDe(i) })
  const daFase = (f: string): ConsultaDeTokens => ({ chave: `fase:${f}`, fora, janelas: fechados.filter(i => i.fase === f).flatMap(janelasDe) })
  if (m.marco === 'portao') return leva.tickets.filter(t => t.id === String(m.ticket) && t.fimEm != null).flatMap(doTicket)
  if (m.marco === 'item' && m.portao) {
    const f = m.fase ?? leva.fase
    return fechados.filter(i => i.fase === f && i.titulo === m.item).flatMap(i => [doItem(i), daFase(f)])
  }
  if (m.marco !== 'fechamento') return []
  return [...leva.tickets.filter(t => t.fimEm != null).flatMap(doTicket), ...fechados.map(doItem), ...[...new Set(fechados.map(i => i.fase))].map(daFase)]
}
// Os tokens medidos (a chave pelo numero) nos tickets, nos itens e nas fases. A chave sem medida, ou
// com zero, guarda o que havia: a leva gravada pelo plugin 1.25.0 nao tem as sessoes de antes, e o
// transcript so desta sessao zeraria o ticket que ja tinha os tokens dele.
export function comTokensMedidos(leva: Leva, medidos: Record<string, unknown>): Pick<Leva, 'tickets' | 'itens' | 'tokensDasFases'> {
  const medido = (n: unknown): n is number => typeof n === 'number' && n > 0
  const de = (chave: string) => {
    const n = medidos[chave]
    return medido(n) ? { tokens: n } : {}
  }
  const fases = Object.entries(medidos).flatMap(([chave, n]) => (chave.startsWith('fase:') && medido(n) ? [[chave.slice(5), n]] : []))
  return {
    tickets: leva.tickets.map(t => ({ ...t, ...de(`ticket:${t.id}`) })),
    ...(leva.itens && { itens: leva.itens.map(i => ({ ...i, ...de(chaveDoItem(i)) })) }),
    ...(fases.length > 0 && { tokensDasFases: { ...leva.tokensDasFases, ...Object.fromEntries(fases) } }),
  }
}

function aplicarSemHora(leva: Leva | null, m: Marco, agora: number, usd: number | undefined, agentId: string | undefined): Aplicado<Leva> | Erro | undefined {
  if (m.marco === 'inicio') {
    if (typeof m.documento !== 'string' || !m.documento.trim()) return { erro: 'inicio exige documento (titulo da nota ou caminho)' }
    if (m.sujos != null && !(Array.isArray(m.sujos) && m.sujos.every(s => typeof s === 'string'))) {
      return { erro: 'sujos exige uma lista de caminhos (o git status --porcelain de antes da leva)' }
    }
    if (m.fase != null && m.fase !== 'implement') return { erro: `fase no inicio e so implement, a da leva curta; veio ${m.fase}` }
    const primeira = m.fase ?? 'spec'
    // a retomada guarda tudo, inclusive os sujos do inicio original e o custo, que o carregar ja
    // rebaseou na sessao nova
    if (retoma(leva, m)) return leva!
    const sujos = m.sujos ?? []
    return { documento: doInicio(m.documento), fase: primeira, fases: [primeira], entradas: { [primeira]: agora }, ...(usd != null && { custoEntradas: { [primeira]: usd } }), inicio: agora, tickets: [], sujos, fechada: false, custoInicio: usd }
  }
  if (!MARCOS.includes(m.marco)) return { erro: `marco desconhecido: ${m.marco}; use ${MARCOS.join(', ')}` }
  if (!leva) return { erro: 'nenhuma leva neste workspace: registre o marco inicio antes' }
  if (['ticket', 'portao'].includes(m.marco) && !leva.tickets.some(t => t.id === String(m.ticket))) return { erro: `ticket inexistente: ${m.ticket}` }
  // a fase guarda a hora e o custo da primeira entrada; voltar a ela nao zera o tempo
  const fase = (f: string) => ({
    ...leva,
    fase: f,
    fases: leva.fases.includes(f) ? leva.fases : [...leva.fases, f],
    entradas: { [f]: agora, ...leva.entradas },
    ...(usd != null && { custoEntradas: { [f]: usd, ...leva.custoEntradas } }),
  })
  switch (m.marco) {
    case 'fase':
      // o includes nao estreita: a fase de fora do vocabulario, undefined inclusive, sai na recusa
      if (!FASES.includes(m.fase as string)) return { erro: `fase fora do vocabulario: ${m.fase}; use ${FASES.join(', ')}` }
      if (m.branch != null && (m.fase !== 'implement' || typeof m.branch !== 'string' || !m.branch.trim())) return { erro: 'branch vai so com fase implement e e o nome do branch da leva' }
      if (m.modo != null && (m.fase !== 'implement' || !MODOS.includes(m.modo))) return { erro: `modo vai so com fase implement e e um de ${MODOS.join(', ')}` }
      return { ...fase(m.fase as string), ...(m.modo != null && { modo: m.modo }), ...(m.branch != null && { branch: m.branch }) }
    case 'tickets':
      if (!Array.isArray(m.tickets) || !m.tickets.every(t => t && t.id != null && typeof t.titulo === 'string')) {
        return { erro: 'tickets exige uma lista de { id, titulo }' }
      }
      if (![m.previsao, ...m.tickets.map(t => t.previsao)].every(minutos)) return { erro: 'previsao e um numero inteiro de minutos, de 1 para cima' }
      if (!m.tickets.every(t => t.perfil == null || PERFIS.includes(t.perfil))) return { erro: `perfil e um de ${PERFIS.join(', ')}` }
      // a previsao sem perfil cai em "sem perfil" na calibracao do time.md: o perfil vai junto, ou ja veio antes
      const semPerfil = m.tickets.find(t => t.previsao != null && t.perfil == null && !leva.tickets.find(v => v.id === String(t.id))?.perfil)
      if (semPerfil) return { erro: `previsao vai com o perfil do ticket (${PERFIS.join(', ')}); falta no ${semPerfil.id}` }
      // a previsao do ticket sai do perfil no modo, e a da leva soma as ondas: a onda e o modo vao
      // junto do perfil ou da previsao, ou ja vieram antes
      if (!m.tickets.every(t => t.onda == null || (Number.isInteger(t.onda) && t.onda >= 1))) return { erro: 'onda e um inteiro de 1 para cima' }
      const comPrevisao = (t: { previsao?: number; perfil?: string }) => t.previsao != null || t.perfil != null
      const semOnda = m.tickets.find(t => comPrevisao(t) && t.onda == null && leva.tickets.find(v => v.id === String(t.id))?.onda == null)
      if (semOnda) return { erro: `perfil e previsao vao com a onda do ticket (1, 2, ...); falta no ${semOnda.id}` }
      if (m.modo != null && !MODOS.includes(m.modo)) return { erro: `modo e um de ${MODOS.join(', ')}` }
      if (m.tickets.some(comPrevisao) && m.modo == null && leva.modo == null) return { erro: 'perfil e previsao vao com o modo da leva (o da secao Execucao do documento)' }
      // a lista reenviada no meio da leva (tickets novos no fim) guarda o andamento, a previsao e o
      // perfil dos que ja tem
      return {
        ...leva,
        ...(m.previsao != null && { previsao: m.previsao }),
        ...(m.modo != null && { modo: m.modo }),
        tickets: m.tickets.map(t => ({
          ...(leva.tickets.find(v => v.id === String(t.id)) ?? { estado: 'pendente' as const }),
          id: String(t.id),
          titulo: t.titulo,
          ...(t.previsao != null && { previsao: t.previsao, fonte: t.motivo?.trim() ? ('motivo' as const) : ('agente' as const) }),
          // o PERFIS.includes acima garante o perfil
          ...(t.perfil != null && { perfil: t.perfil as LevaTicket['perfil'] }),
          ...(t.onda != null && { onda: t.onda }),
        })),
      }
    case 'ticket':
      return {
        ...leva,
        // o custo do ticket conta do primeiro inicio, como o tempo, e so no inline
        tickets: leva.tickets.map(t => (t.id === String(m.ticket) ? comAgente({ ...t, estado: 'em-curso', inicioEm: t.inicioEm ?? agora, custoInicio: t.custoInicio ?? usd, trechos: abrir(trechosDe(t), agora) }, agentId) : t)),
      }
    case 'portao': {
      if (!PORTOES.includes(m.portao as string)) return { erro: `portao deve ser verde ou vermelho, veio ${m.portao}` }
      if (m.reparos != null && ![0, 1, 2].includes(m.reparos)) return { erro: `reparos vai de 0 a 2, veio ${m.reparos}` }
      if (m.testes != null && String(m.testes).length > 20) return { erro: `testes cabe em 20 caracteres, veio ${m.testes}` }
      if (m.notas != null && (typeof m.notas !== 'string' || m.notas.length > 500)) return { erro: 'notas e um texto de ate 500 caracteres' }
      // o PORTOES.includes acima garante o portao
      const portao = { estado: m.portao as 'verde' | 'vermelho', reparos: m.reparos, testes: m.testes == null ? undefined : String(m.testes), notas: m.notas, fimEm: agora }
      const custo = (t: LevaTicket) => (usd == null || t.custoInicio == null ? {} : { custo: usd - t.custoInicio })
      // o mesmo portao de novo (a sessao reenviando o que o agente do workflow ja marcou) guarda o
      // fim e o custo do primeiro e so acrescenta o que veio
      const veio = Object.fromEntries(Object.entries(portao).filter(([, v]) => v !== undefined))
      const aplicado = (t: LevaTicket) => ({
        ...(t.estado === portao.estado && t.fimEm != null ? { ...t, ...veio, fimEm: t.fimEm } : { ...t, ...portao, ...custo(t) }),
        trechos: fechar(trechosDe(t), agora),
      })
      return { ...leva, tickets: leva.tickets.map(t => (t.id === String(m.ticket) ? comAgente(aplicado(t), agentId) : t)) }
    }
    case 'item': {
      const f = m.fase ?? leva.fase
      if (typeof m.item !== 'string' || !m.item.trim() || m.item.length > 60) return { erro: 'item exige o nome do item, ate 60 caracteres' }
      if (!FASES_COM_ITENS[f]) return { erro: `item vai so nas fases ${Object.keys(FASES_COM_ITENS).join(', ')}; veio fase ${f}` }
      if (m.portao != null && !PORTOES.includes(m.portao)) return { erro: `portao deve ser verde ou vermelho, veio ${m.portao}` }
      if (m.detalhe != null && (typeof m.detalhe !== 'string' || m.detalhe.length > 60)) return { erro: 'detalhe e um texto de ate 60 caracteres' }
      if (m.espera != null && typeof m.espera !== 'boolean') return { erro: `espera e true ou false, veio ${m.espera}` }
      if (m.item.trim() === FASES_COM_ITENS[f]) return { erro: `item repete o titulo do cartao (${m.item}): nomeie o passo, ex. Achados da revisao, Testes, Build` }
      // o mesmo item da mesma fase e atualizado, e guarda a hora em que comecou; o que ja
      // chega com o portao, sem ter aberto em curso, conta da entrada na fase
      const itens = leva.itens ?? []
      const velho = itens.find(i => i.fase === f && i.titulo === m.item)
      // a espera abre com espera true e fecha no marco seguinte do item, o do portao inclusive
      const parado = velho?.esperaDesde
      const esperaMs = (velho?.esperaMs ?? 0) + (parado != null && (!m.espera || m.portao) ? agora - parado : 0)
      // a fase vale: o FASES_COM_ITENS acima a conferiu
      const novo: LevaItem = {
        fase: f as LevaItem['fase'],
        titulo: m.item,
        estado: m.portao ?? 'em-curso',
        detalhe: m.detalhe ?? velho?.detalhe,
        inicioEm: velho?.inicioEm ?? (m.portao && leva.entradas?.[f]) ?? agora,
        fimEm: m.portao ? agora : undefined,
        esperaMs: esperaMs || undefined,
        esperaDesde: m.espera && !m.portao ? (parado ?? agora) : undefined,
        // o custo conta do primeiro marco em curso; o que chega com o portao nao abriu, ate reabrir
        custoInicio: velho?.custoInicio ?? (m.portao ? undefined : usd),
        custoFim: m.portao ? usd : undefined,
        // a medida de antes fica ate o portao medir de novo (consultasDeTokens)
        tokens: velho?.tokens,
      }
      // a espera e o portao fecham o trecho, como param o relogio, e o marco sem eles abre outro; o que
      // chega ja com o portao, sem trecho nenhum, vale do inicio dele
      const antes = trechosDe(velho)
      const trechos = m.portao ? fechar(antes.length > 0 ? antes : [[novo.inicioEm, null]], agora) : m.espera ? fechar(antes, agora) : abrir(antes, agora)
      const marcado = comAgente({ ...novo, agentes: velho?.agentes, trechos }, agentId)
      return { ...leva, itens: velho ? itens.map(i => (i === velho ? marcado : i)) : [...itens, marcado] }
    }
    case 'fechamento': {
      const resumo = resumoDo(m)
      if ('erro' in resumo) return resumo
      // o fechamento de novo, com a leva ja fechada, so refaz os tokens (o marco os mede): o fim e o custo ficam
      if (leva.fechada) return { ...leva, ...resumo }
      return { ...comCusto(fase('fechamento'), usd), ...resumo, fechada: true, fim: agora }
    }
  }
}

// Aplica um marco do grill; devolve o grill novo ou { erro } sem tocar no antigo.
export function aplicarNoGrill(grill: Grill | null, m: Marco, agora: number): Aplicado<Grill> | Erro {
  if (m.marco === 'grill') {
    if (typeof m.pedido !== 'string' || !m.pedido.trim()) return { erro: 'grill exige o pedido em poucas palavras' }
    // o canal e o que o usuario pediu so para este grill, no lugar do configurado: o terminal ou o painel
    const canal = CANAIS_DO_GRILL.find(c => c === m.canal)
    return { id: novoId(agora), pedido: m.pedido, inicio: agora, perguntas: [], ...(canal && { canal }) }
  }
  if (!grill) return { erro: 'nenhum grill neste workspace: registre o marco grill antes' }
  if (m.marco === 'linha') {
    if (typeof m.linha !== 'string' || !m.linha.trim() || m.linha.length > 4000) return { erro: 'linha exige a linha da leva inteira, ate 4000 caracteres' }
    return { ...grill, linha: m.linha.replace(CONTROLE, '') }
  }
  if (typeof m.documento !== 'string' || !m.documento.trim()) return { erro: 'entendimento exige documento (titulo da nota ou caminho)' }
  const resumo = resumoDo(m)
  if ('erro' in resumo) return resumo
  return { ...grill, ...resumo, documento: m.documento, fim: agora }
}

// o grill que o Resumo mostra: o que o inicio da leva nao tirou de la
export const naTela = (grill: Grill | null) => (grill && !grill.fora ? grill : null)
// o Prompt do grill ja executado: a leva do documento dele comecou depois dele, aberta ou fechada; uma
// leva velha do mesmo documento nao conta
export const executadoPelaLeva = (leva: Leva | null, grill: Grill | null) => Boolean(leva && grill && leva.documento === grill.documento && !(leva.inicio! < grill.inicio))
