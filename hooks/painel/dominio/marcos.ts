// O reducer dos marcos da leva e do grill, puro: o estado novo ou a recusa, sem tocar no antigo.

import type { Grill, Leva, LevaItem, LevaTicket } from '../../../types/index.d.ts'
import { MARCOS, FASES, PORTOES, MODOS, PERFIS, FASES_COM_ITENS, SKILL_DA_FASE, CONTROLE, CANAIS_DO_GRILL } from './vocabulario.ts'
import type { Marco } from './vocabulario.ts'
import { comCusto, maisTokens } from './formato.ts'

// a recusa de um marco; o estado aplicado a contrasta pelo erro ausente. Toda recusa e uma frase
// (tem espaco), nunca vazia: e o que deixa o if (x.erro) separar uma do outro
type Erro = { erro: `${string} ${string}` }
type Aplicado<T> = T & { erro?: undefined }

export const novoId = (agora: number) => `${Number(agora).toString(36)}-${Math.random().toString(36).slice(2, 6)}`
// a skill da fase que esta sessao ainda nao invocou, ou undefined
export const semSkill = (fase: string, skills: string[]) => (skills.includes(SKILL_DA_FASE[fase] as string) ? undefined : SKILL_DA_FASE[fase])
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
// proprio ticket e o contador de tokens da sessao `contador` (no item e, no modo inline, no ticket e
// no portao que o laco principal marca); devolve o estado novo ou { erro } sem tocar no antigo. O switch nao tem default:
// o MARCOS.includes ja recusou o marco de fora dele, e o undefined do tipo nunca sai. O estado
// aplicado guarda a hora do marco (marcadaEm), que o hooks/so-com-pedido.ts le.
export function aplicar(leva: Leva | null, m: Marco, agora: number, usd: number | undefined, agentId?: string, contador?: number): Aplicado<Leva> | Erro | undefined {
  const novo = aplicarSemHora(leva, m, agora, usd, agentId, contador)
  return novo && !novo.erro ? { ...novo, marcadaEm: agora } : novo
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

// o agente que marca o ticket entra nos dele: os turnos dele somam o custo e os tokens do ticket (turn.complete)
const comAgente = (t: LevaTicket, agentId: string | undefined) => (agentId && !t.agentes?.includes(agentId) ? { ...t, agentes: [...(t.agentes ?? []), agentId] } : t)
// o agente ja marcou um ticket da leva: os turnos dele vao ao ticket, e as respostas dele ficam fora do contador da sessao
export const agenteDeTicket = (leva: Leva, agentId: string) => leva.tickets.some(t => t.agentes?.includes(agentId))

// Os tokens do ticket e do item pelo contador da sessao, trecho a trecho: o marco que abre guarda o
// contador, e o que fecha o trecho (o portao e, no item, a espera) soma o que passou ao que ja havia
// (o que recomeca guarda a medida de antes). Sem o inicio nao ha trecho a somar, e o total fica como
// esta: o do ticket que um sub-agente abriu sao os turnos dele (custarTickets), e o que a troca de
// sessao cortou ja vem null do carregar. O em curso sem o inicio nao abre outro no meio, que contaria
// so do marco para a frente; o item que esperava abre.
type ComTokens = { estado: string; tokensInicio?: number; tokens?: number | null }
const tokensAoAbrir = (v: ComTokens | undefined, contador: number | undefined, esperava = false) => (v?.estado === 'em-curso' && !esperava ? v.tokensInicio : contador)
const tokensAoFechar = (v: ComTokens | undefined, contador: number | undefined) => (contador == null || v?.tokensInicio == null ? v?.tokens : maisTokens(v.tokens, contador - v.tokensInicio))
// Os trechos abertos juntos na mesma fase nao contam dobrado: o que passou ate este marco vai a um so
// deles, e todos seguem daqui. A soma dos itens e o que o contador mediu na fase (tokensDaFase), e o
// item que se cruzou com outro nao mostra o dele (tokensDoItem).
const semDobra = (itens: LevaItem[], fase: string, contador: number | undefined) => {
  const juntos = itens.filter(i => i.fase === fase && i.tokensInicio != null)
  if (contador == null || juntos.length < 2) return itens
  const passou = contador - Math.min(...juntos.map(i => i.tokensInicio!))
  return itens.map(i => (juntos.includes(i) ? { ...i, tokens: i === juntos[0] ? maisTokens(i.tokens, passou) : i.tokens, tokensInicio: contador } : i))
}

function aplicarSemHora(leva: Leva | null, m: Marco, agora: number, usd: number | undefined, agentId: string | undefined, contador: number | undefined): Aplicado<Leva> | Erro | undefined {
  if (m.marco === 'inicio') {
    if (typeof m.documento !== 'string' || !m.documento.trim()) return { erro: 'inicio exige documento (titulo da nota ou caminho)' }
    if (m.sujos != null && !(Array.isArray(m.sujos) && m.sujos.every(s => typeof s === 'string'))) {
      return { erro: 'sujos exige uma lista de caminhos (o git status --porcelain de antes da leva)' }
    }
    // a retomada guarda tudo, inclusive os sujos do inicio original e o custo, que o carregar ja
    // rebaseou na sessao nova
    if (retoma(leva, m)) return leva!
    const sujos = m.sujos ?? []
    return { documento: doInicio(m.documento), fase: 'spec', fases: ['spec'], entradas: { spec: agora }, ...(usd != null && { custoEntradas: { spec: usd } }), inicio: agora, tickets: [], sujos, fechada: false, custoInicio: usd }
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
        // o custo do ticket conta do primeiro inicio, como o tempo, e so no inline; os tokens, trecho a
        // trecho e so no marco do laco principal (tokensAoAbrir)
        tickets: leva.tickets.map(t => (t.id === String(m.ticket) ? comAgente({ ...t, estado: 'em-curso', inicioEm: t.inicioEm ?? agora, custoInicio: t.custoInicio ?? usd, tokensInicio: tokensAoAbrir(t, contador) }, agentId) : t)),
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
      const aplicado = (t: LevaTicket) => (t.estado === portao.estado && t.fimEm != null ? { ...t, ...veio, fimEm: t.fimEm } : { ...t, ...portao, ...custo(t), tokensInicio: undefined, tokens: tokensAoFechar(t, contador) })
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
      const itens = semDobra(leva.itens ?? [], f, contador)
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
        // a espera fecha o trecho de tokens, como para o relogio, e o marco seguinte sem ela abre outro
        tokensInicio: m.portao || m.espera ? undefined : tokensAoAbrir(velho, contador, parado != null),
        tokens: m.portao || m.espera ? tokensAoFechar(velho, contador) : velho?.tokens,
      }
      return { ...leva, itens: velho ? itens.map(i => (i === velho ? novo : i)) : [...itens, novo] }
    }
    case 'fechamento': {
      const resumo = resumoDo(m)
      if ('erro' in resumo) return resumo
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
