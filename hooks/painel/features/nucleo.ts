// O nucleo do painel da leva: os hooks que dividem os efeitos com $ do grill, da grill-tela, do diff
// e da arvore e dos alertas. O validate so segue o $ ate uma funcao deste arquivo, e o session.start,
// o /clear, o marco, o tool.call sem filtro e o Pane chamam helpers de todos esses assuntos; separados,
// os helpers com efeito teriam de ser copiados. Os hooks vem em cinco registros, na ordem da raiz.

import { atom, read, update } from 'claude-code'
import type { AgentInfo, BuiltinToolResults, EngineInterface, On, ProcessRunInit, RenderElement, UiPressArgument } from 'claude-code'
import type { Git, GitArquivo, Grill, GrillNoPainel, Leva, LevaAgente, LevaHistorico, QuestaoDaTela, VistaDoChanges } from '../../../types/index.d.ts'
import { lerStatus, lerNumstat, arquivosDoStatus, lerBranches, lerCommits, lerWorktrees, lerCommitAberto, lerRefs, pedidoDoConflito } from '../dominio/git.ts'
import { FERRAMENTA, MARCOS, MARCOS_DO_GRILL, CANAIS_DO_GRILL, RONCO, FASES, PORTOES, MODOS, PERFIS, NO_HISTORICO, SKILL_DA_FASE, DA_LISTA, VIVOS, MUDAM, URL_DA_TELA, RETOMAR, FINAL_DA_TELA, FINAL_PUBLICADA } from '../dominio/vocabulario.ts'
import type { Aba, Marco } from '../dominio/vocabulario.ts'
import { nomeDa, somar, porcento, custoDosTokens, tabelaDeTempos, prevista } from '../dominio/formato.ts'
import { TIME_MD, calibracao, comCalibracao, comLeva, medianas, pelaBase, previsaoDaLeva } from '../dominio/tempos.ts'
import { novoId, semSkill, retoma, doInicio, aplicar, aplicarNoGrill, naTela, executadoPelaLeva, agenteDeTicket, consultasDeTokens, comTokensMedidos, RESUMO_MAX, COMPLETO_MAX } from '../dominio/marcos.ts'
import { vivo, idDeParar, keyDeParar, alertas } from '../dominio/alertas.ts'
import { arquivosDoDiff } from '../dominio/diff.ts'
import { semBarra } from '../dominio/arvore.ts'
import { visao as montarVisao } from '../dominio/visao.ts'
import type { EntradaDaVisao, Visao } from '../dominio/visao.ts'
import { rotaDa, idDaTela, NAO_RESPOSTA, questoesDaTela, respostasDaTela, novoNoPainel, respostasDoPainel, adrMarcada, comAcao, comEstado } from '../dominio/grill-tela.ts'
import type { RespostaDaTela, EstadoDaTela, AvisoDaTela, Perguntas } from '../dominio/grill-tela.ts'
import { chave, chaveDoHistorico, chaveDoGrill, chaveAntigaDoGrill, GRILLS_POR_WORKSPACE } from '../estado.ts'
import type { Contexto } from '../estado.ts'
import { primitivas } from '../desenho/primitivas.ts'
import type { Acoes, Elementos } from '../desenho/primitivas.ts'
import { espelho } from '../desenho/espelho.ts'
import type { Pedido } from '../desenho/espelho.ts'
import { abaRepouso } from '../desenho/aba-repouso.ts'
import { abaResumo } from '../desenho/aba-resumo.ts'
import { abaGrill } from '../desenho/aba-grill.ts'
import { abaExecucao } from '../desenho/aba-execucao.ts'
import { abaCodigo } from '../desenho/aba-codigo.ts'
import { abaChanges } from '../desenho/aba-changes.ts'
import { abaUso } from '../desenho/aba-uso.ts'

// os matchers dos on() moram neste arquivo: o validate so le o valor de um const declarado nele
const PANE = 'painel-macrex'
const MARCO = 'mcp__macrex-skills__faz_marco'

const LEVA = atom({ plugin: 'macrex-skills', key: 'leva' }, null)
// Os agentes e workflows da leva, so na sessao (nao vao ao $.store).
const AGENTES = atom({ plugin: 'macrex-skills', key: 'agentes' }, [])
// A conferencia das skills: as skills da leva que esta sessao invocou, so na sessao; a leva as
// invoca logo depois do localizador, antes do inicio, e a sessao nova de uma retomada as recarrega.
const SKILLS = atom({ plugin: 'macrex-skills', key: 'skills' }, [])
// As ultimas levas fechadas do workspace, carregadas do $.store no inicio da sessao.
const HISTORICO = atom({ plugin: 'macrex-skills', key: 'historico' }, [])
// O grill do movimento 1 desta janela: cada grill do workspace fica no $.store pelo id dele, e a janela
// lembra o seu (o id vai junto pelo /clear).
const GRILL = atom({ plugin: 'macrex-skills', key: 'grill' }, null)
// Se o grill foi aberto nesta sessao (pelo marco grill ou pelo grilling da /faz), so no $.state:
// o grill que o store traz de outra sessao, talvez abandonado, nao leva o AskUserQuestion a pagina.
const GRILL_DA_SESSAO = atom({ plugin: 'macrex-skills', key: 'grillDaSessao' }, false)
// O grill no painel: a rodada aberta ou a tela final da grill-tela e o rascunho, so na sessao, enquanto
// o painel Faz do herdr-app passou na conferencia (abrirNoPainelOuNaPagina); vale o da URL do grill desta janela.
const GRILL_NO_PAINEL = atom({ plugin: 'macrex-skills', key: 'grillNoPainel' }, null)
// A aba do pane, so na sessao; a que o estado de antes da atualizacao guarda e nao existe mais cai na Resumo (a visao).
const ABA = atom({ plugin: 'macrex-skills', key: 'aba' }, 'resumo')
// Os tickets abertos na aba Execucao, que mostram as notas, so na sessao.
// shortcut: o id aberto numa leva segue aberto na seguinte que o repetir; limpar no inicio da leva, se incomodar
const TICKETS_ABERTOS = atom({ plugin: 'macrex-skills', key: 'ticketsAbertos' }, [])
// O resumo da aba Grill expandido no completo, so na sessao.
const RESUMO_ABERTO = atom({ plugin: 'macrex-skills', key: 'resumoAberto' }, false)
// o Prompt da leva ja executada aberto no cartao dele, na aba Grill
const PROMPT_ABERTO = atom({ plugin: 'macrex-skills', key: 'promptAberto' }, false)
// A base do diff da sessao, tirada no inicio dela; os arquivos que a sessao mudou desde ela, e o
// que esta com o diff aberto (um so: abrir outro fecha o anterior).
const BASE = atom({ plugin: 'macrex-skills', key: 'base' }, null)
const CODIGO = atom({ plugin: 'macrex-skills', key: 'codigo' }, [])
const ABERTO = atom({ plugin: 'macrex-skills', key: 'aberto' }, null)
// A arvore do projeto lida do git, as pastas abertas e o filtro da aba Codigo, so na sessao.
const ARVORE = atom({ plugin: 'macrex-skills', key: 'arvore' }, null)
const PASTAS = atom({ plugin: 'macrex-skills', key: 'pastas' }, [])
// as pastas fechadas no So alterados, que abre todas: o clique as fecha e abre sem mexer nas da arvore inteira
const FECHADAS = atom({ plugin: 'macrex-skills', key: 'fechadas' }, [])
const FILTRO = atom({ plugin: 'macrex-skills', key: 'filtro' }, '')
// O So alterados da aba Codigo, so na sessao; sem escolha (null), a visao o liga quando a sessao ja mudou algum arquivo.
const SO_ALTERADOS = atom({ plugin: 'macrex-skills', key: 'soAlterados' }, null)
// Os tokens de cada turno desde o inicio da leva (ou da sessao, antes dela), so na sessao.
const USO = atom({ plugin: 'macrex-skills', key: 'uso' }, {})
// A ultima medida da sessao (session.measure): o custo, o contexto e a janela de 5 h, so na sessao.
const MEDIDA = atom({ plugin: 'macrex-skills', key: 'medida' }, null)
// As chaves dos alertas ja avisados num toast, so na sessao: a chave que volta depois de sumir avisa de novo.
const ALERTADOS = atom({ plugin: 'macrex-skills', key: 'alertados' }, [])
// A permissao que o Claude Code pediu e ainda espera o usuario, com o loop que a pediu, so na sessao.
// ponytail: uma por vez; duas pendentes juntas mostram a ultima
const PERMISSAO = atom({ plugin: 'macrex-skills', key: 'permissao' }, null)
// A hora em que o laco principal parou com a leva aberta, so na sessao: o prompt digitado depois
// fecha ali uma espera pelo usuario.
const OCIOSO = atom({ plugin: 'macrex-skills', key: 'ocioso' }, null)
// A aba Git, so na sessao: o repositorio lido do git, a vista, o diff aberto (um so), a mensagem do
// commit (escrita pela IA ou nao, e a IA escrevendo), o Emendar, o Push logo em seguida, o grupo de
// refs aberto e o ref com o menu aberto, o nome da branch nova (null: o formulario fechado) e de onde
// ela sai, o Merge aberto, a acao do git rodando e o aviso dela.
const GIT = atom({ plugin: 'macrex-skills', key: 'git' }, null)
const VISTA_CHANGES = atom({ plugin: 'macrex-skills', key: 'vistaChanges' }, 'historico')
// o Historico: o commit aberto, o log de todas as branches e a busca
const COMMIT_ABERTO = atom({ plugin: 'macrex-skills', key: 'commitAberto' }, null)
const COMMITS_TODAS = atom({ plugin: 'macrex-skills', key: 'commitsTodas' }, false)
const COMMITS_BUSCA = atom({ plugin: 'macrex-skills', key: 'commitsBusca' }, '')
const ABERTO_GIT = atom({ plugin: 'macrex-skills', key: 'abertoGit' }, null)
const MENSAGEM = atom({ plugin: 'macrex-skills', key: 'mensagem' }, '')
const MENSAGEM_IA = atom({ plugin: 'macrex-skills', key: 'mensagemIa' }, false)
const IA_RODANDO = atom({ plugin: 'macrex-skills', key: 'iaRodando' }, false)
const EMENDAR = atom({ plugin: 'macrex-skills', key: 'emendar' }, false)
const PUSH_DEPOIS = atom({ plugin: 'macrex-skills', key: 'pushDepois' }, false)
const REFS_GRUPO = atom({ plugin: 'macrex-skills', key: 'refsGrupo' }, null)
const REF_MENU = atom({ plugin: 'macrex-skills', key: 'refMenu' }, null)
const NOVA_BRANCH = atom({ plugin: 'macrex-skills', key: 'novaBranch' }, null)
const NOVA_DE = atom({ plugin: 'macrex-skills', key: 'novaDe' }, null)
const MERGE_ABERTO = atom({ plugin: 'macrex-skills', key: 'mergeAberto' }, false)
const GIT_RODANDO = atom({ plugin: 'macrex-skills', key: 'gitRodando' }, null)
const GIT_AVISO = atom({ plugin: 'macrex-skills', key: 'gitAviso' }, null)
// o result de uma ferramenta sem filtro e unknown: o do shell traz o stdout
type Saida = { stdout?: unknown }

// Grava o grill desta janela na chave do id dele.
// o time.md do projeto mora no vault (<projeto>/Tempos), pela ferramenta tempos do vault-docs, nunca
// no repositorio: sem conteudo, le (vazio se ainda nao existe); com ele, grava e commita no vault
async function timeMdDoVault($: EngineInterface, conteudo?: string) {
  const vault = await $.mcp.connect('vault-docs')
  if (!vault.isConnected) throw new Error(`vault-docs desconectado: ${vault.message}`)
  const r = await $.mcp.call(vault.server, 'tempos', { pasta: await $.session.root(), ...(conteudo == null ? {} : { conteudo }) })
  const texto = r.content.map(b => (b.type === 'text' ? b.text : '')).join('')
  if (r.isError) throw new Error(texto)
  return texto
}

async function salvarGrill($: EngineInterface, grill: Grill) {
  await $.store.set(chaveDoGrill(await $.session.root(), grill.id), grill)
}
// Os grills do workspace no store, do mais novo ao mais velho.
async function grillsDo($: EngineInterface, raiz: string) {
  const chaves = (await $.store.keys()).filter(k => k.startsWith(`grill:${raiz}:`))
  // o store devolve unknown: o que mora nas chaves grill: e o Grill que o salvarGrill gravou
  const grills = (await Promise.all(chaves.map(k => $.store.get(k)))) as (Grill | undefined)[]
  return (grills.filter(Boolean) as Grill[]).sort((a, b) => (b.inicio ?? 0) - (a.inicio ?? 0))
}
// O grill novo do workspace: grava e apaga os que passam dos mais recentes.
async function salvarGrillNovo($: EngineInterface, grill: Grill) {
  await salvarGrill($, grill)
  const raiz = await $.session.root()
  for (const velho of (await grillsDo($, raiz)).slice(GRILLS_POR_WORKSPACE)) await $.store.delete(chaveDoGrill(raiz, velho.id))
}

// Tira o grill do Resumo quando a leva comeca; a aba Grill o guarda ate o Limpar.
async function tirarGrillDaTela($: EngineInterface) {
  const grill = await read($, GRILL)
  if (!naTela(grill)) return
  const fora = { ...grill!, fora: true }
  await salvarGrill($, fora)
  await update($, GRILL, () => fora)
}

// As rodadas da grill-tela no grill, pelo estado da pagina: a rodada aberta entra aguardando, a
// respondida traz a escolha (e o comentario); a pergunta que ja esta no grill muda no lugar, a
// nova entra no fim. A pagina que voltou ao CLI ou terminou encerra a consulta (telaFim); a URL
// fica no grill, para o Grill na tela da barra de acao. A consulta que falha so pula a volta: o servidor
// e um so por maquina e persiste, e a falha passageira nao para a consulta.
async function sincronizarTela($: EngineInterface) {
  const daTelaAgora = await read($, GRILL)
  const url = daTelaAgora?.tela
  if (!url || daTelaAgora.telaFim) return
  let estado: EstadoDaTela | null = null
  try {
    const r = await $.http.fetch(rotaDa(url, 'estado'))
    if (r.ok) estado = JSON.parse(r.text)
  } catch {}
  // o grill no painel deste endereco recebe a rodada aberta ou a tela final da pagina dele
  const lido = estado
  if (lido) await update($, GRILL_NO_PAINEL, p => (p?.url === url ? comEstado(p, lido) : p))
  const abertas: EstadoDaTela['historico'] = estado?.fase === 'rodada' && estado.rodada ? [{ rodada: estado.rodada }] : []
  // a rodada do terminal que o registrar gravou na sessao ja esta no grill, pelo AskUserQuestion dela
  const daTela = [...(estado?.historico ?? []).filter(h => !h.terminal), ...abertas].flatMap(({ rodada, respostas }) =>
    rodada.questoes.map(q => {
      const r = respostas?.find(x => x.id === q.id)
      // sem escolha (delegado, esclarecer, adiado), a marca faz as vezes dela
      const escolha = r && (r.escolha ?? r.marca)
      return { id: `tela:${rodada.rodada}:${q.id}`, pergunta: q.titulo, tema: q.cabecalho, ...(r && { resposta: r.comentario ? `${escolha} (${r.comentario})` : escolha }) }
    }),
  )
  // a mescla e sobre o grill de agora: o que chegou durante a consulta (o entendimento, o fora do
  // inicio, o Limpar) fica
  let mudou = false
  const novo = await update($, GRILL, grill => {
    if (grill?.tela !== url) return grill
    const perguntas = [...grill.perguntas.map(p => daTela.find(t => t.id === p.id) ?? p), ...daTela.filter(t => !grill.perguntas.some(p => p.id === t.id))]
    // a pagina que voltou ao CLI (o Seguir no terminal, mesmo entre rodadas) leva o grill ao canal cli
    const proximo = { ...grill, perguntas, ...(estado?.fase === 'cli' && { canal: 'cli' as const }), ...(['cli', 'concluido'].includes(estado?.fase as string) && { telaFim: true }) }
    mudou = JSON.stringify(proximo) !== JSON.stringify(grill)
    return mudou ? proximo : grill
  })
  if (mudou) await salvarGrill($, novo!)
}

// O canal de um grill: o que o marco grill pediu so para ele ganha do configurado. Fora do cli, o
// AskUserQuestion dele vai a grill-tela; no painel, a face dela e o painel Faz do herdr-app
const canalDo = (ctx: Contexto, grill: Grill | null) => grill?.canal ?? ctx.canal
// um subcomando da grill-tela; o que nem roda volta como falha
const rodarTela = ($: EngineInterface, args: string[], init?: ProcessRunInit) =>
  $.process.run(['node', `${$.plugin.root}/skills/grill-tela/scripts/grill-tela.js`, ...args], init).catch(() => ({ exitCode: 1, stdout: '' }))
// O iniciar da grill-tela para um grill, com a URL que ele imprime; no canal painel, sem abrir o
// navegador: a face e o painel
const iniciarTela = async ($: EngineInterface, ctx: Contexto, grill: Grill | null, args: string[]) =>
  URL_DA_TELA.exec((await rodarTela($, ['iniciar', '--projeto', nomeDa(await $.session.root()), ...args, ...(canalDo(ctx, grill) === 'painel' ? ['--sem-navegador'] : [])])).stdout)?.[0]
// Os textos que o plugin devolve ao agente e os toasts de uma rodada na grill-tela, pela face em que
// ela ficou para o usuario responder: a pagina (tela) ou o painel Faz do herdr-app (painel)
type Face = 'tela' | 'painel'
// A promocao do grill da /faz da instrucao neutra do hook do canal as rodadas pelo AskUserQuestion: o
// hook espera esta frase (PROMOCAO, em hooks/grill-canal.js; o teste-grill-canal.js confere as duas)
const PUBLICA = 'O plugin publica as rodadas deste grill'
const PELO_DIALOGO = 'faca cada uma pelo AskUserQuestion, como no CLI, e invoque a skill grill-tela so na fronteira vazia, para a tela final'
const NA_FACE = {
  tela: {
    onde: (url: string) => `na grill-tela, em ${url}`,
    dizer: 'diga ao usuario que o grill esta na tela, com esta URL',
    umaPorVez: 'a pagina mostra uma rodada por vez',
    // o aviso do grilling da /faz, antes da primeira pergunta, com a promocao
    inicio: (url: string) => `O grill desta /faz vai a grill-tela, em ${url}: escreva esta URL ao usuario antes da primeira pergunta, para ele saber onde responder. ${PUBLICA} nessa pagina: ${PELO_DIALOGO}, nessa URL.`,
    aParte: 'na grill-tela',
    seguir: 'Siga o grill: a rodada seguinte vai pelo AskUserQuestion, e a tela final do grill, a esta URL.',
    voltou: 'o usuário voltou ao terminal pela página',
    deixou: 'a grill-tela',
  },
  painel: {
    onde: (url: string) => `no painel Faz do herdr-app, na aba Grill (o endereco do grill e ${url})`,
    dizer: 'diga ao usuario que o grill esta no painel Faz, na aba Grill',
    umaPorVez: 'o painel mostra uma rodada por vez',
    inicio: (url: string) => `O grill desta /faz vai ao painel Faz do herdr-app, na aba Grill, que o plugin ja abriu: diga isso ao usuario antes da primeira pergunta, para ele saber onde responder. ${PUBLICA} no painel: ${PELO_DIALOGO}, no endereco do grill, ${url}, que o plugin tambem leva ao painel.`,
    aParte: 'no painel Faz',
    seguir: 'Siga o grill: a rodada seguinte vai pelo AskUserQuestion, e a tela final, pela skill grill-tela, a esta URL, que o plugin tambem leva ao painel.',
    voltou: 'o usuário voltou ao terminal pelo painel',
    deixou: 'o painel Faz',
  },
} as const
// Onde o grill fica para o usuario responder, ja avisado: no canal painel, o painel Faz ou, sem ele,
// a pagina (a queda avisa por que); no tela, a pagina, com o toast de onde ela esta, porque o
// navegador pode nao ter aberto
async function faceDoGrill($: EngineInterface, ctx: Contexto, grill: Grill | null, url: string): Promise<Face> {
  if (canalDo(ctx, grill) === 'painel') return (await abrirNoPainelOuNaPagina($, ctx, url)) ? 'painel' : 'tela'
  $.ui.toast(`Grill na tela: ${url}`)
  return 'tela'
}
// O grill do terminal no historico de grills: a rodada respondida no dialogo, ou o sim com o
// documento, vai a sessao do grill na tela ou a do terminal, que a primeira rodada cria. A grill-tela
// so grava em sessao no terminal, e a falha nunca para o grill. O sim do grill que a pagina conduz
// (fora do canal cli) e da pagina, e nao vai. A linha da leva vai a sessao que o grill ja tem, em
// qualquer canal: e o prompt que o Copiar do historico de grills leva.
async function registrarNoHistoricoDeGrills($: EngineInterface, corpo: { tipo: 'sim'; documento?: string } | { tipo: 'linha'; linha: string } | { tipo: 'terminal'; questoes: QuestaoDaTela[]; respostas: RespostaDaTela[] }) {
  const grill = await read($, GRILL)
  const alvo = grill?.tela ?? grill?.registro
  if (!grill || (corpo.tipo !== 'terminal' && !alvo) || (corpo.tipo === 'sim' && grill.tela && grill.canal !== 'cli')) return
  const args = alvo ? ['registrar', alvo, '-'] : ['registrar', '--projeto', nomeDa(await $.session.root()), '--pedido', grill.pedido, '-']
  const r = await rodarTela($, args, { stdin: JSON.stringify(corpo) })
  const url = !alvo && r.exitCode === 0 && URL_DA_TELA.exec(r.stdout)?.[0]
  if (!url) return
  const novo = await update($, GRILL, g => (g?.id === grill.id ? { ...g, registro: url } : g))
  if (novo?.registro === url) await salvarGrill($, novo)
}
// O AskUserQuestion do grill nos canais tela e painel: a rodada vai a pagina da grill-tela, que sobe na
// primeira (no painel, sem abrir o navegador: quem a mostra e a aba Grill do painel Faz, e a pagina
// so na queda), e a chamada volta na hora, respondida sem respostas e com a URL no contexto (a recusa o
// terminal mostra como erro), para o agente dizer ao usuario onde responder e encerrar o turno, sem
// ficar preso no AskUserQuestion; o tique escuta a pagina
// (ouvirTela) e a resposta chega ao agente num prompt do plugin. A pagina que nao sobe ou recusa a
// rodada devolve { motivo }: o grill segue pelo dialogo nativo ate o fim, e o toast e o contexto
// dizem por que.
// ponytail: multiSelect vira escolha unica, a pagina nao tem outra
async function pelaTela($: EngineInterface, e: { questions: Perguntas }, ctx: Contexto): Promise<{ result: BuiltinToolResults['AskUserQuestion']; context: string[]; motivo?: undefined } | { motivo: `${string} ${string}` }> {
  const grill = await read($, GRILL)
  // a pagina mostra uma rodada por vez: a seguinte, publicada antes da resposta, apagaria a aberta,
  // e o agente esperaria por ela para sempre (a fronteira grande vem em AskUserQuestion seguidos)
  const aberta = ctx.rodadaNaTela
  if (aberta && aberta.url === grill!.tela) {
    return {
      result: { questions: e.questions, answers: {} },
      context: [
        `A rodada ${aberta.n} do grill segue sem resposta ${NA_FACE[aberta.face].onde(aberta.url)}, e estas perguntas nao foram publicadas: ${NA_FACE[aberta.face].umaPorVez}. ` +
          `Encerre o turno; quando a resposta da rodada ${aberta.n} chegar, faca estas perguntas de novo pelo AskUserQuestion.`,
      ],
    }
  }
  const iniciar = (...mais: string[]) => iniciarTela($, ctx, grill, mais)
  // o pelaTela so roda com o grill aberto (emGrill)
  const outro = () => iniciar('--pedido', grill!.pedido)
  // o estado da pagina, ou null quando ela nao responde
  const estadoDa = async (u: string): Promise<EstadoDaTela | null> => {
    try {
      const r = await $.http.fetch(rotaDa(u, 'estado'))
      return r.ok ? JSON.parse(r.text) : null
    } catch {
      return null
    }
  }
  const responde = async (u: string) => (await estadoDa(u)) !== null
  // a pagina guardada que parou de responder volta pelo --retomar do grill dela, ou sobe outra; a
  // que responde mas ja encerrou o grill dela (telaFim) recusaria a rodada, e sobe outra; fora do
  // canal painel, todas abrem o navegador
  let url = grill!.tela
  if (url && !(await responde(url))) url = (await iniciar('--retomar', '--id', idDaTela(url) ?? '')) ?? (await outro())
  else if (!url || grill!.telaFim) url = await outro()
  // a rodada seguinte a ultima que a pagina publicou neste grill
  // e da sessao, que tem tambem as rodadas do terminal: o numero nunca se repete
  const daSessao = url ? await estadoDa(url) : null
  const n = 1 + Math.max(0, ...grill!.perguntas.map(p => Number(/^tela:(\d+):/.exec(p.id)?.[1] ?? 0)), ...(daSessao?.historico ?? []).map(h => h.rodada.rodada), daSessao?.rodada?.rodada ?? 0)
  const questoes = questoesDaTela(e.questions)
  const publicada = url && (await rodarTela($, ['rodada', url, '-'], { stdin: JSON.stringify({ rodada: n, questoes }) })).exitCode === 0
  if (publicada) {
    await update($, GRILL, g => g && { ...g, tela: url, telaFim: false })
    // a rodada so e publicada com a url (o let nao deixa o if estreitar)
    const face = await faceDoGrill($, ctx, grill, url!)
    await sincronizarTela($)
    ctx.rodadaNaTela = { url: url!, n, questions: e.questions, textos: [], face }
    return {
      result: { questions: e.questions, answers: {} },
      context: [
        `A rodada ${n} do grill foi publicada ${NA_FACE[face].onde(url!)}, e espera a resposta do usuario la; por isso o AskUserQuestion voltou sem respostas. Nao pergunte de novo: ` +
          `${NA_FACE[face].dizer}, e encerre o turno. A resposta chega na proxima mensagem, enviada pelo plugin.`,
      ],
    }
  }
  return voltarAoTerminal($, url, n, !url ? 'a página da grill-tela não subiu' : 'a página recusou a rodada')
}

// A rodada publicada que a pagina responde: o tique pergunta a ela com prazo curto (o aguardar da
// grill-tela devolve uma mensagem por vez), guarda o que o usuario escreveu a parte e manda a
// resposta ao agente num prompt do plugin, que o Claude Code entrega com a sessao parada. O Voltar
// ao CLI leva a rodada ao dialogo nativo; a pagina que nao responde segue escutada.
async function ouvirTela($: EngineInterface, ctx: Contexto) {
  const aberta = ctx.rodadaNaTela
  if (!aberta) return
  let msg: AvisoDaTela | null = null
  try {
    const r = await $.http.fetch(`${rotaDa(aberta.url, 'aguardar')}&ate=0.3`)
    if (r.ok) msg = JSON.parse(r.text)
  } catch {}
  // a rodada seguinte publicada durante a consulta ja tomou o lugar desta
  if (ctx.rodadaNaTela !== aberta) return
  const daFace = NA_FACE[aberta.face]
  if (msg?.tipo === 'texto') aberta.textos.push(msg.texto)
  if (msg?.tipo === 'rodada' && msg.rodada === aberta.n) {
    ctx.rodadaNaTela = null
    await sincronizarTela($)
    const respostas = aberta.questions.map((q, i) => {
      const r = msg.respostas.find(x => x.id === `Q${i + 1}`)
      const escolha = r?.escolha ?? NAO_RESPOSTA[r?.marca as string] ?? 'sem resposta'
      return `- ${q.question} Resposta: ${r?.comentario ? `${escolha} (${r.comentario})` : escolha}`
    })
    const aParte = aberta.textos.map(t => `O usuário escreveu à parte ${daFace.aParte}, antes de responder: ${t}`)
    const text = [`Rodada ${aberta.n} do grill respondida ${daFace.onde(aberta.url)}:`, ...respostas, ...aParte, daFace.seguir]
    await $.prompt.submit({ text: text.join('\n') })
  }
  if (msg?.tipo === 'cli') {
    ctx.rodadaNaTela = null
    await voltarAoTerminal($, aberta.url, aberta.n, daFace.voltou)
    await $.prompt.submit({ text: `O usuário deixou ${daFace.deixou} e voltou ao terminal: refaça a rodada ${aberta.n} do grill pelo AskUserQuestion, que agora pergunta no terminal.` })
  }
}

// de volta ao CLI: a pagina e avisada, e a rodada que ficou aberta nela sai da aba Grill; a URL fica no grill
async function voltarAoTerminal($: EngineInterface, url: string | undefined, n: number, motivo: `${string} ${string}`) {
  $.ui.toast(`Grill de volta ao terminal: ${motivo}`)
  if (url) await rodarTela($, ['cli', url])
  const novo = await update($, GRILL, g => {
    if (!g) return g
    return { ...g, telaFim: true, canal: 'cli' as const, perguntas: g.perguntas.filter(p => p.resposta != null || !p.id.startsWith(`tela:${n}:`)) }
  })
  if (novo) await salvarGrill($, novo)
  return { motivo }
}

// O Grill na tela da barra de acao e o Historico da aba Grill: a grill-tela sobe o servidor se ele caiu e
// abre o navegador; o toast diz o que nao deu. O servidor que subiu noutra porta muda a URL, e o
// grill passa a guardar a de agora.
async function abrirTela($: EngineInterface, url: string) {
  const r = await rodarTela($, ['abrir', url])
  if (r.exitCode !== 0) return $.ui.toast('Não deu para abrir o grill na tela')
  const agora = URL_DA_TELA.exec(r.stdout)?.[0]
  if (!agora || agora === url) return
  const novo = await update($, GRILL, g => (g?.tela === url ? { ...g, tela: agora } : g))
  if (novo?.tela === agora) await salvarGrill($, novo)
}
async function abrirHistorico($: EngineInterface) {
  const raiz = /http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]+/.exec((await rodarTela($, ['historico'])).stdout)?.[0]
  $.ui.toast(raiz ? `Histórico de grills: ${raiz}` : 'Não deu para abrir o histórico de grills')
}

// O que tem store volta dele: a leva, o historico e o grill, gravados pela raiz do projeto
// ($.session.root()), que o cd do shell nao move. O grill e o desta janela (`idDoGrill`), senao o
// mais recente do workspace, para a janela nova poder executar o prompt da leva. O custo da sessao
// nova recomeca: o inicio do custo da leva aberta passa a ser o de agora menos o que ela ja custou,
// antes do primeiro session.measure dela. Os tickets perdem o inicio do custo: o portao do ticket
// em curso sai sem custo, que a sessao velha nao deixou medido ate o fim. Os itens e as entradas
// das fases andam o mesmo que o inicio da leva, para o fechado guardar o custo e a fase somar numa
// base so; sem o inicio velho da leva, nao ha quanto andar, e eles perdem o custo. Os tokens nao
// rebaseiam: saem do transcript de cada sessao da leva (consultasDeTokens).
async function carregar($: EngineInterface, raiz: string, idDoGrill: string | undefined) {
  // o store devolve unknown: cada chave guarda o que o mod gravou nela
  const salva = (await $.store.get(chave(raiz))) as Leva | undefined
  const usd = salva && !salva.fechada ? await $.session.usage().then(u => u.cost?.usd, () => undefined) : undefined
  const rebaseada = (salva: Leva, usd: number): Leva => {
    const custoInicio = usd - (salva.custo ?? 0)
    const andar = (c: number | undefined) => (c == null || salva.custoInicio == null ? undefined : c + custoInicio - salva.custoInicio)
    const itens = salva.itens && { itens: salva.itens.map(i => ({ ...i, custoInicio: andar(i.custoInicio), custoFim: andar(i.custoFim) })) }
    const entradas = salva.custoEntradas && { custoEntradas: Object.fromEntries(Object.entries(salva.custoEntradas).flatMap(([f, c]) => (andar(c) == null ? [] : [[f, andar(c)!]]))) }
    return { ...salva, custoInicio, tickets: salva.tickets.map(({ custoInicio, ...t }) => t), ...itens, ...entradas }
  }
  if (salva) await update($, LEVA, () => (usd == null ? salva : rebaseada(salva, usd)))
  const historico = (await $.store.get(chaveDoHistorico(raiz))) as LevaHistorico[] | undefined
  if (historico) await update($, HISTORICO, () => historico)
  const antigo = (await $.store.get(chaveAntigaDoGrill(raiz))) as Grill | undefined
  if (antigo) {
    const comId = { ...antigo, id: antigo.id ?? novoId(antigo.inicio ?? 0) }
    await $.store.set(chaveDoGrill(raiz, comId.id), comId)
    await $.store.delete(chaveAntigaDoGrill(raiz))
  }
  const grill = (idDoGrill && ((await $.store.get(chaveDoGrill(raiz, idDoGrill))) as Grill | undefined)) || (await grillsDo($, raiz))[0]
  if (grill) await update($, GRILL, () => grill)
}

// O prompt da leva como sugestao da caixa, que o Tab pega e o Enter envia como digitado (o
// $.prompt.submit chega como do plugin e nao autoriza as skills reservadas): depois do /clear,
// o do grill que nenhuma leva executou, aberta ou fechada; no inicio ou na retomada da sessao, o
// da leva aberta que nasceu do grill. Sem await: a sugestao espera o dialogo que segura a caixa,
// e a que falha so nao aparece.
async function sugerirLinha($: EngineInterface, depoisDoClear: boolean) {
  const grill = await read($, GRILL)
  if (!grill?.linha) return
  const leva = await read($, LEVA)
  const executada = executadoPelaLeva(leva, grill)
  const doGrill = executada && !leva!.fechada
  if (depoisDoClear ? !executada : doGrill) $.prompt.suggest({ text: grill.linha }).catch(() => {})
}

// O botao Limpar painel do Resumo, o unico que limpa (o /clear nao mexe no
// painel): o grill desta janela sai de todas as abas e do store (o de outra janela fica), e a leva, aberta ou fechada, sai com os
// agentes e o uso dela; o historico fica para a proxima fechada. A leva aberta limpa perde a retomada.
async function limpar($: EngineInterface) {
  const raiz = await $.session.root()
  const grill = await read($, GRILL)
  if (grill?.id) await $.store.delete(chaveDoGrill(raiz, grill.id))
  await update($, GRILL, () => null)
  await $.store.delete(chave(raiz))
  await update($, LEVA, () => null)
  await update($, AGENTES, () => [])
  await update($, USO, () => ({}))
}

// O stdout do git na pasta `cwd`, ou '' quando sai com codigo acima de `aceito` (o diff
// --no-index sai 1 quando ha diferenca) ou nem roda (sem git); quotePath desligado guarda os
// acentos dos caminhos. O gitCru devolve o resultado inteiro, para quem decide pelo codigo de saida.
const gitCru = ($: EngineInterface, cwd: string, args: string[]) => $.process.run(['git', '-c', 'core.quotePath=false', ...args], { cwd }).catch(() => ({ exitCode: 1, stdout: '' }))
async function git($: EngineInterface, cwd: string, args: string[], aceito = 0) {
  const r = await gitCru($, cwd, args)
  return r.exitCode <= aceito ? r.stdout : ''
}
const naoRastreados = async ($: EngineInterface, raiz: string) => (await git($, raiz, ['ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean)

// Tira a base do diff da sessao uma vez por sessao: o hot reload roda o session.start de novo.
// ponytail: um repositorio por sessao, o do cwd do inicio; o nao rastreado de antes que a sessao
// mudou fica fora
async function marcarBase($: EngineInterface, cwd: string) {
  if (await read($, BASE)) return
  try {
    const raiz = (await git($, cwd, ['rev-parse', '--show-toplevel'])).trim()
    if (!raiz) return
    const head = (await git($, raiz, ['rev-parse', 'HEAD'])).trim()
    const commit = (await git($, raiz, ['stash', 'create'])).trim() || head
    if (!commit) return
    const soltos = await naoRastreados($, raiz)
    const sujos = (await git($, raiz, ['diff', '--name-only', '-z', 'HEAD'])).split('\0').filter(Boolean)
    await update($, BASE, () => ({ raiz, commit, soltos, sujos, ...(head && { head }) }))
  } catch {}
}

// A ponta (o commit) do branch da leva, na fase implement, enquanto a leva tem um e o git o acha em
// `raiz`; sem ela, a aba Codigo le a working tree, onde o squash pos tudo da leva
// depois do implement. O refs/heads/ deixa o nome fora das opcoes do git.
async function pontaDaLeva($: EngineInterface, raiz: string) {
  const leva = await read($, LEVA)
  if (leva?.fase !== 'implement' || !leva.branch) return undefined
  const r = await gitCru($, raiz, ['rev-parse', '--verify', '--quiet', `refs/heads/${leva.branch}`])
  return (r.exitCode === 0 && r.stdout.trim()) || undefined
}

// Refaz o diff da sessao: o working tree contra a base, e os nao rastreados novos inteiros; com o
// branch da leva, a base contra a ponta dele.
async function atualizarCodigo($: EngineInterface) {
  const base = await read($, BASE)
  if (!base) return
  try {
    const { raiz, commit, soltos } = base
    const ponta = await pontaDaLeva($, raiz)
    const rastreados = await git($, raiz, ['diff', '--no-color', '--no-ext-diff', commit, ...(ponta ? [ponta] : [])])
    const novos = ponta ? [] : (await naoRastreados($, raiz)).filter(c => !soltos.includes(c))
    const dosNovos = await Promise.all(novos.map(c => git($, raiz, ['diff', '--no-index', '--no-color', '--', '/dev/null', c], 1)))
    const arquivos = [rastreados, ...dosNovos].flatMap(arquivosDoDiff)
    await update($, CODIGO, () => arquivos)
  } catch {}
}

// Le a arvore do projeto: os arquivos da raiz que o git nao ignora, sem os apagados do working
// tree. So troca quando os caminhos ou as marcas mudaram, entao editar um arquivo so acende a marca
// dele: o solto que a base da sessao nao tinha e novo, o que mudou desde a base (o diff contra o
// commit dela) e mudado. Com o branch da leva, a arvore e a da ponta dele, e o novo e o mudado sao
// os do diff da base contra ela.
// ponytail: a marca so com a raiz no topo do repositorio da base; numa subpasta os caminhos nao casam
async function lerArvore($: EngineInterface) {
  const raiz = await $.session.root()
  try {
    const topo = (await git($, raiz, ['rev-parse', '--show-toplevel'])).trim()
    if (!topo) return update($, ARVORE, () => ({ semGit: true, arquivos: [], novos: [], mudados: [] }))
    const base = await read($, BASE)
    const daBase = base && semBarra(base.raiz) === semBarra(topo) && semBarra(raiz) === semBarra(topo)
    const trocar = (nova: { arquivos: string[]; novos: string[]; mudados: string[] }) => update($, ARVORE, velha => (JSON.stringify(velha) === JSON.stringify(nova) ? velha : nova))
    const nomes = async (args: string[]) => (await git($, raiz, args)).split('\0').filter(Boolean)
    const ponta = daBase ? await pontaDaLeva($, raiz) : undefined
    if (ponta) {
      const [arquivos, novos, mudados] = await Promise.all([
        nomes(['ls-tree', '-r', '--name-only', '-z', ponta]),
        nomes(['diff', '--name-only', '-z', '--diff-filter=A', base!.commit, ponta]),
        nomes(['diff', '--name-only', '-z', base!.commit, ponta]),
      ])
      return trocar({ arquivos, novos, mudados })
    }
    const lista = async (args: string[]) => nomes(['ls-files', ...args, '-z'])
    const [rastreados, soltos, apagados] = await Promise.all([lista(['--cached']), naoRastreados($, raiz), lista(['--deleted'])])
    const sumiram = new Set(apagados)
    const arquivos = [...new Set([...rastreados, ...soltos])].filter(c => !sumiram.has(c)).sort()
    const novos = daBase ? soltos.filter(c => !base!.soltos.includes(c)) : []
    const mudados = daBase ? await nomes(['diff', '--name-only', '-z', base!.commit]) : []
    await trocar({ arquivos, novos, mudados })
  } catch {}
}

// o painel a vista: o pane aberto ou, no herdr-app, o painel de la a mostra. Sem a lista dos panes
// (o host que nao a da) ele conta como fechado: quem pergunta e o tool.call, que a falha derrubaria
// a mesma conta esta na faixa (fora-do-pane.ts): o validate nao segue o $ por um import; mudou aqui, muda la
const aVista = async ($: EngineInterface, ctx: Contexto) => Boolean(ctx.herdr?.visivel) || (await $.ui.panes().catch(() => [])).some(pane => pane.id === PANE)

// a aba Codigo se refaz ao abrir e depois de cada ferramenta que muda arquivo: o diff da sessao e a
// arvore do projeto. As outras, que os contam no selo da aba Codigo (e a Resumo, no bloco Codigo),
// tambem, mas so com o painel a vista: com ele fechado, cada ferramenta pagaria os git
async function refazer($: EngineInterface, ctx: Contexto, aba: Aba) {
  if (aba !== 'codigo' && !(await aVista($, ctx))) return
  await atualizarCodigo($)
  // a arvore do projeto (um git ls-files a cada refazer) so serve a leva em curso, que trava a aba Git
  // nela: a Files esta desativada (ver o vistaDe em visao.ts); para voltar, leia-a sempre
  const leva = await read($, LEVA)
  if (leva && !leva.fechada) await lerArvore($)
  await lerGit($)
}

// Le o repositorio da aba Changes: o git status contra o HEAD nos dois lados do commit, as contas de
// cada lado (a do nao rastreado pelo --no-index dele), os branches locais e os ultimos commits do
// branch; depois refaz o diff aberto. So troca o estado quando algo mudou.
// shortcut: so os 50 primeiros nao rastreados tem as linhas contadas; contar o resto se um repositorio assim incomodar
async function lerGit($: EngineInterface) {
  const raiz = await $.session.root()
  try {
    const topo = (await git($, raiz, ['rev-parse', '--show-toplevel'])).trim()
    if (!topo) return update($, GIT, () => ({ raiz, branch: null, frente: 0, atras: 0, arquivos: [], branches: [], commits: [], semGit: true }))
    const status = lerStatus(await git($, topo, ['status', '--porcelain=v2', '--branch', '-z', '--no-renames', '--untracked-files=all']))
    const soltos = status.entradas.filter(e => e.x === '?').slice(0, 50)
    const [dentro, fora, branches, log, naoEnviados, dosSoltos, listaDeWorktrees, tags, remotos] = await Promise.all([
      git($, topo, ['diff', '--cached', '--numstat', '-z', '--no-renames']),
      git($, topo, ['diff', '--numstat', '-z', '--no-renames']),
      git($, topo, ['for-each-ref', '--format=%(refname:short)%00%(HEAD)%00%(upstream:track,nobracket)%00%(committerdate:unix)', 'refs/heads']),
      // o grafo do branch atual com o upstream, que traz o que o Fetch baixou (o upstream apagado no
      // remoto cai no --ignore-missing) ou, com o Todas as branches, dos locais, dos remotos e das tags
      status.semHead ? '' : git($, topo, ['log', '--graph', '-n', '40', '--format=%x00%h%x00%H%x00%ct%x00%an%x00%D%x00%P%x00%s', ...((await read($, COMMITS_TODAS)) ? ['--branches', '--remotes', '--tags'] : ['--ignore-missing', 'HEAD', ...(status.upstream ? ['@{u}'] : [])])]),
      status.upstream ? git($, topo, ['rev-list', '@{u}..HEAD']) : null,
      Promise.all(soltos.map(s => git($, topo, ['diff', '--no-index', '--numstat', '--', '/dev/null', s.caminho], 1))),
      git($, topo, ['worktree', 'list', '--porcelain', '-z']),
      git($, topo, ['for-each-ref', '--format=%(refname:short)', 'refs/tags']),
      git($, topo, ['for-each-ref', '--format=%(refname:short)', 'refs/remotes']),
    ])
    // os sujos de cada worktree custam um git status cada: so com a vista Worktrees aberta
    const worktrees = lerWorktrees(listaDeWorktrees, topo)
    if ((await read($, VISTA_CHANGES)) === 'worktrees')
      await Promise.all(worktrees.map(async w => {
        if (w.sumida) return
        w.sujos = w.atual ? new Set(status.entradas.map(e => e.caminho)).size : (await git($, w.caminho, ['status', '--porcelain', '-z', '--untracked-files=all'])).split('\0').filter(Boolean).length
      }))
    const deFora = lerNumstat(fora)
    // o numstat do --no-index sai sem -z: as duas contas na frente, o caminho depois
    soltos.forEach((s, i) => {
      const [mais, menos] = dosSoltos[i]!.split('\t')
      if (menos != null) deFora.set(s.caminho, { mais: Number(mais) || 0, menos: Number(menos) || 0, binario: mais === '-' })
    })
    const novo: Git = {
      raiz: topo,
      branch: status.branch,
      ...(status.upstream && { upstream: status.upstream }),
      frente: status.frente,
      atras: status.atras,
      arquivos: arquivosDoStatus(status.entradas, lerNumstat(dentro), deFora),
      branches: lerBranches(branches),
      commits: lerCommits(log, naoEnviados == null ? null : naoEnviados.split('\n').filter(Boolean)),
      ...(status.semHead && { semHead: true }),
      ...(status.head && { head: status.head }),
      ...(worktrees.length > 0 && { worktrees }),
      tags: lerRefs(tags),
      remotos: lerRefs(remotos, true),
    }
    await update($, GIT, velho => (JSON.stringify(velho) === JSON.stringify(novo) ? velho : novo))
    const aberto = await read($, ABERTO_GIT)
    if (aberto) await abrirGit($, novo, aberto.lado, aberto.caminho)
  } catch {}
}

// O diff de um arquivo de um lado do commit: o de dentro contra o HEAD (o --cached), o de fora contra
// o index, e o nao rastreado inteiro; o arquivo que saiu daquele lado fecha o diff
async function abrirGit($: EngineInterface, g: Git, lado: GitArquivo['lado'], caminho: string) {
  const a = g.arquivos.find(x => x.lado === lado && x.caminho === caminho)
  if (!a) return update($, ABERTO_GIT, () => null)
  const args = lado === 'dentro' ? ['diff', '--cached', '--no-color', '--no-ext-diff', '--', caminho] : a.marca === 'N' ? ['diff', '--no-index', '--no-color', '--', '/dev/null', caminho] : ['diff', '--no-color', '--no-ext-diff', '--', caminho]
  const texto = await git($, g.raiz, args, 1)
  const [arquivo] = arquivosDoDiff(texto)
  const novo = { lado, caminho, diff: arquivo?.diff ?? '', patch: arquivo?.patch ?? texto }
  await update($, ABERTO_GIT, velho => (JSON.stringify(velho) === JSON.stringify(novo) ? velho : novo))
}

// a mensagem do commit pela IA: so o texto, no padrao dos ultimos commits, sem trailer nenhum
const SISTEMA_DO_COMMIT =
  'Você escreve mensagens de commit. Responda só com a mensagem: sem aspas, sem markdown e sem trailers (nada de Co-Authored-By nem menção a IA ou a assistente). Siga o idioma, o tamanho e o estilo dos últimos commits do repositório; sem eles, escreva em pt-BR uma frase que diga o que muda e por quê.'
// Escreve a mensagem pelo diff do que vai no commit e pelos ultimos commits; curta, encurta a que esta no campo
async function escreverComIa($: EngineInterface, g: Git, curta: boolean) {
  if (await read($, IA_RODANDO)) return
  await update($, IA_RODANDO, () => true)
  try {
    const atual = await read($, MENSAGEM)
    const diff = (await git($, g.raiz, ['diff', '--cached', '--no-color', '--no-ext-diff', '--stat', '--patch'])).slice(0, 60000)
    const ultimos = g.semHead ? [] : (await git($, g.raiz, ['log', '-n', '6', '--format=%B%x00'])).split('\0').map(m => m.trim()).filter(Boolean)
    const prompt = curta
      ? `Encurte esta mensagem de commit, mantendo o que muda e por quê:\n\n${atual}`
      : `O diff do que vai no commit:\n\n${diff}\n\nOs últimos commits do repositório, para seguir o padrão:\n\n${ultimos.join('\n---\n') || '(nenhum)'}`
    const r = await $.model.complete({ model: 'sonnet', system: SISTEMA_DO_COMMIT, prompt, maxTokens: 1024, effort: 'low', timeoutMs: 120000 })
    if (!r.isAnswered) return $.ui.toast('A IA não escreveu a mensagem do commit')
    await update($, MENSAGEM, () => r.text.trim().replace(/^["'`]+|["'`]+$/g, ''))
    await update($, MENSAGEM_IA, () => true)
  } finally {
    await update($, IA_RODANDO, () => false)
  }
}

// Os botoes e campos da aba Changes, pela key (changes:<acao>[:<argumento>]). Cada git que muda o
// repositorio decide pelo codigo de saida (o gitCru), avisa a falha com a primeira linha do erro e
// refaz a aba. A leva em curso trava tudo: ela comita sozinha no fechamento
async function noChanges($: EngineInterface, ctx: Contexto, key: string, texto?: string, press?: UiPressArgument) {
  const [, acao, ...resto] = key.split(':')
  const arg = resto.join(':')
  // a troca de vista vale sem git: a Arvore diz que nao ha repositorio
  if (acao === 'busca') return update($, COMMITS_BUSCA, () => texto ?? '')
  if (acao === 'vista') {
    await update($, VISTA_CHANGES, () => arg as VistaDoChanges)
    return refazerSemEsperar($, ctx)
  }
  const leva = await read($, LEVA)
  const g = await read($, GIT)
  if ((leva && !leva.fechada) || !g || g.semGit) return
  const rodar = async (args: string[], falha: string) => {
    const r = await gitCru($, g.raiz, args)
    if (r.exitCode === 0) return true
    const erro = `${'stderr' in r ? r.stderr : ''}\n${r.stdout}`.trim().split('\n')[0]
    await $.ui.toast(erro ? `${falha}: ${erro}` : falha)
    return false
  }
  const refazerDepois = async (args: string[], falha: string) => {
    const ok = await rodar(args, falha)
    await refazer($, ctx, 'codigo')
    return ok
  }
  // as acoes da barra do Git: giram enquanto rodam, e o resultado fica no aviso embaixo dela, com a
  // mensagem do git (a de sucesso, sem ela); depois, o repositorio e lido de novo
  const naBarra = async (acao: string, args: string[], ok: string, okTexto: string, falha: string) => {
    await update($, GIT_RODANDO, () => acao)
    await update($, GIT_AVISO, () => null)
    try {
      const r = await gitCru($, g.raiz, args)
      const saida = `${r.stdout}\n${'stderr' in r ? r.stderr : ''}`.trim().split('\n').slice(0, 6).join('\n')
      const certo = r.exitCode === 0
      await update($, GIT_AVISO, () => (certo ? { tipo: 'ok' as const, titulo: ok, texto: saida || okTexto } : { tipo: 'erro' as const, titulo: falha, texto: saida || falha }))
      return certo
    } finally {
      await update($, GIT_RODANDO, () => null)
      await refazer($, ctx, 'codigo')
    }
  }
  const push = () => {
    if (!g.branch) return update($, GIT_AVISO, () => ({ tipo: 'erro' as const, titulo: 'O push não rodou', texto: 'o HEAD destacado não tem branch para o push' }))
    return naBarra('push', g.upstream ? ['push'] : ['push', '-u', 'origin', `refs/heads/${g.branch}`], 'Push feito', g.upstream ? `${g.branch} enviado para ${g.upstream}` : `${g.branch} publicado em origin`, 'O push falhou')
  }
  const ladoECaminho = (s: string) => [s.slice(0, s.indexOf(':')) as GitArquivo['lado'], s.slice(s.indexOf(':') + 1)] as const
  switch (acao) {
    case 'abrir': {
      const [lado, caminho] = ladoECaminho(arg)
      const aberto = await read($, ABERTO_GIT)
      if (aberto?.lado === lado && aberto.caminho === caminho) return update($, ABERTO_GIT, () => null)
      return abrirGit($, g, lado, caminho)
    }
    case 'por':
      return refazerDepois(['add', '-A', '--', arg], `Não deu para pôr ${arg} no commit`)
    case 'tirar':
      return refazerDepois(g.semHead ? ['rm', '--cached', '-q', '--', arg] : ['restore', '--staged', '--', arg], `Não deu para tirar ${arg} do commit`)
    case 'por-todos':
      return refazerDepois(['add', '-A'], 'Não deu para pôr tudo no commit')
    case 'tirar-todos':
      return refazerDepois(g.semHead ? ['rm', '-r', '--cached', '-q', '.'] : ['restore', '--staged', '.'], 'Não deu para tirar tudo do commit')
    case 'copiar': {
      const aberto = await read($, ABERTO_GIT)
      const r = aberto ? await $.ui.copy({ text: aberto.patch, surface: press?.surface }).catch(() => ({ isCopied: false })) : { isCopied: false }
      if (!r.isCopied) $.ui.toast(`Não deu para copiar o diff de ${ladoECaminho(arg)[1]}`)
      return
    }
    // o Descartar de um lado do commit: o de fora volta ao index (o novo sai do disco); o de dentro volta
    // ao ultimo commit, dentro e fora do commit (o novo sai do index e do disco)
    case 'descartar': {
      const [lado, caminho] = ladoECaminho(arg)
      const arquivo = g.arquivos.find(a => a.lado === lado && a.caminho === caminho)
      if (!arquivo) return
      const novo = arquivo.marca === 'N'
      const pergunta = `${lado === 'fora' ? `Descartar o que está fora do commit em ${caminho}?` : `Descartar ${caminho}? Ele volta ao último commit, dentro e fora do commit.`}${novo ? ' O arquivo novo sai do disco.' : ''}`
      // o dialogo dispensado rejeita: e o mesmo que manter
      const resposta = await $.ui.ask(pergunta, ['Descartar', 'Manter']).catch(() => '')
      if (resposta !== 'Descartar') return
      const args = lado === 'fora' ? (novo ? ['clean', '-f', '--', caminho] : ['restore', '--worktree', '--', caminho]) : novo ? ['rm', '-f', '-q', '--', caminho] : ['restore', '--source=HEAD', '--staged', '--worktree', '--', caminho]
      return refazerDepois(args, `Não deu para descartar ${caminho}`)
    }
    case 'mensagem':
      if (texto == null || texto === (await read($, MENSAGEM))) return
      await update($, MENSAGEM, () => texto)
      return update($, MENSAGEM_IA, () => false)
    case 'ia':
      return escreverComIa($, g, arg === 'curta')
    case 'emendar':
      return update($, EMENDAR, ligado => !ligado)
    case 'commit': {
      const mensagem = (await read($, MENSAGEM)).trim()
      const emendar = await read($, EMENDAR)
      if (!mensagem && !emendar) return
      const args = ['commit', ...(emendar ? ['--amend', ...(mensagem ? ['-m', mensagem] : ['--no-edit'])] : ['-m', mensagem])]
      if (!(await refazerDepois(args, 'O commit falhou'))) return
      for (const limpar of [() => update($, MENSAGEM, () => ''), () => update($, MENSAGEM_IA, () => false), () => update($, EMENDAR, () => false), () => update($, ABERTO_GIT, () => null)]) await limpar()
      $.ui.toast(emendar ? 'Último commit emendado' : `Commit feito${g.branch ? ` em ${g.branch}` : ''}`)
      if (await read($, PUSH_DEPOIS)) await push()
      return
    }
    case 'push-depois':
      return update($, PUSH_DEPOIS, ligado => !ligado)
    case 'desfazer': {
      const resposta = await $.ui.ask('Desfazer o último commit? As mudanças dele voltam para dentro do commit.', ['Desfazer', 'Manter']).catch(() => '')
      if (resposta !== 'Desfazer') return
      const mensagem = (await git($, g.raiz, ['log', '-1', '--format=%B'])).trim()
      if (!(await refazerDepois(['reset', '--soft', 'HEAD~1'], 'Não deu para desfazer o commit'))) return
      // o commit desfeito volta as alteracoes por commitar, com a mensagem dele na barra
      await update($, COMMIT_ABERTO, () => null)
      await update($, MENSAGEM, () => mensagem)
      return update($, MENSAGEM_IA, () => false)
    }
    case 'wt-copiar': {
      const r = await $.ui.copy({ text: arg, surface: press?.surface }).catch(() => ({ isCopied: false }))
      return $.ui.toast(r.isCopied ? 'Caminho copiado' : `Não deu para copiar ${arg}`)
    }
    // a worktree com alteracoes por commitar sai com o --force, e o dialogo diz quantas se perdem
    case 'wt-remover': {
      const sujos = g.worktrees?.find(w => w.caminho === arg)?.sujos ?? 0
      const perde = sujos > 0 ? ` As ${sujos} ${sujos === 1 ? 'alteração por commitar' : 'alterações por commitar'} dela se perdem; a pasta sai do disco e o branch dela fica.` : ' A pasta sai do disco; o branch dela fica.'
      const resposta = await $.ui.ask(`Remover a worktree ${arg}?${perde}`, ['Remover', 'Manter']).catch(() => '')
      if (resposta === 'Remover' && (await refazerDepois(['worktree', 'remove', ...(sujos > 0 ? ['--force'] : []), arg], `Não deu para remover ${arg}`))) $.ui.toast('Worktree removida')
      return
    }
    // o Checkout de uma worktree traz o branch dela: o git nao deixa o mesmo branch em duas worktrees,
    // entao ela sai do disco (o branch fica) e a da sessao faz o checkout dele
    case 'wt-checkout': {
      const branch = g.worktrees?.find(w => w.caminho === arg)?.branch
      if (!branch) return
      const aqui = nomeDa(g.raiz)
      const resposta = await $.ui.ask(`Trazer ${branch} para ${aqui}? A worktree ${arg} sai do disco (o branch fica), e ${aqui} faz o checkout dele.`, ['Trazer', 'Manter']).catch(() => '')
      if (resposta !== 'Trazer' || !(await rodar(['worktree', 'remove', arg], `Não deu para remover ${arg}`))) return
      await naBarra('checkout', ['switch', branch], 'Checkout feito', `${branch} é a branch atual agora`, `Não deu para fazer o checkout de ${branch}`)
      return
    }
    case 'wt-prune':
      if (await refazerDepois(['worktree', 'prune'], 'O prune falhou')) $.ui.toast('Registro das worktrees sumidas limpo')
      return
    // a vista Commits: abrir um commit (o detalhe e os arquivos dele, pelo git show), voltar as alteracoes
    // por commitar, abrir o diff de um arquivo do commit, copiar o hash e o log de todas as branches
    case 'ver': {
      const [meta, nomes, contas] = await Promise.all([
        git($, g.raiz, ['show', '-s', '--format=%H%x00%P%x00%an <%ae>%x00%ct%x00%B', arg]),
        git($, g.raiz, ['show', '--format=', '--name-status', '--no-renames', arg]),
        git($, g.raiz, ['show', '--format=', '--numstat', '--no-renames', arg]),
      ])
      const aberto = lerCommitAberto(meta, nomes, contas)
      return aberto ? update($, COMMIT_ABERTO, () => aberto) : $.ui.toast(`Não deu para ler o commit ${arg}`)
    }
    case 'ver-arquivo': {
      const c = await read($, COMMIT_ABERTO)
      if (!c) return
      if (c.aberto === arg) return update($, COMMIT_ABERTO, a => a && { ...a, aberto: undefined, diff: undefined })
      // so os hunks, como o diff das alteracoes: o cabecalho do arquivo fica de fora
      const [doArquivo] = arquivosDoDiff(await git($, g.raiz, ['show', '--format=', '--no-color', '--no-ext-diff', c.inteiro, '--', arg]))
      const diff = doArquivo?.diff ?? ''
      return update($, COMMIT_ABERTO, a => a && a.inteiro === c.inteiro ? { ...a, aberto: arg, diff } : a)
    }
    case 'copiar-hash': {
      const c = await read($, COMMIT_ABERTO)
      const r = c ? await $.ui.copy({ text: c.inteiro, surface: press?.surface }).catch(() => ({ isCopied: false })) : { isCopied: false }
      return $.ui.toast(r.isCopied ? 'Hash copiado' : 'Não deu para copiar o hash')
    }
    case 'todas':
      await update($, COMMITS_TODAS, todas => !todas)
      return refazerSemEsperar($, ctx)
    // o topo do Git: o Commit leva aos Arquivos; os grupos Branches, Tags e Remotos abrem a lista, e o
    // ref escolhido abre o menu dele
    case 'ir-commit':
      await update($, VISTA_CHANGES, () => 'arquivos')
      return refazerSemEsperar($, ctx)
    case 'grupo':
      await update($, REF_MENU, () => null)
      return update($, REFS_GRUPO, grupo => (grupo === arg ? null : (arg as 'branches' | 'tags' | 'remotos')))
    case 'ref':
      return update($, REF_MENU, menu => (menu === arg ? null : arg))
    case 'aviso':
      return update($, GIT_AVISO, () => null)
    // o checkout de um branch troca para ele; o de uma tag destaca o HEAD nela; o de um remoto cria o
    // branch local que o segue
    case 'checkout': {
      const [tipo, ...nome] = arg.split(':')
      const alvo = nome.join(':')
      await update($, REF_MENU, () => null)
      const args = tipo === 'tag' ? ['switch', '--detach', alvo] : tipo === 'remoto' ? ['switch', '--track', alvo] : ['switch', alvo]
      await naBarra('checkout', args, 'Checkout feito', tipo === 'tag' ? `o HEAD está destacado na tag ${alvo}` : `${tipo === 'remoto' ? alvo.slice(alvo.indexOf('/') + 1) : alvo} é a branch atual agora`, `Não deu para fazer o checkout de ${alvo}`)
      return
    }
    case 'nova':
      if (arg === 'nome') return update($, NOVA_BRANCH, () => texto ?? '')
      await update($, MERGE_ABERTO, () => false)
      await update($, NOVA_DE, () => null)
      return update($, NOVA_BRANCH, nome => (nome == null ? '' : null))
    case 'nova-de':
      await update($, REF_MENU, () => null)
      await update($, MERGE_ABERTO, () => false)
      await update($, NOVA_DE, () => arg)
      return update($, NOVA_BRANCH, () => '')
    case 'criar': {
      const nome = (texto ?? (await read($, NOVA_BRANCH)) ?? '').trim()
      // o check-ref-format recusa o nome invalido e o que comeca por -, que viraria opcao do switch
      if (!nome || !(await rodar(['check-ref-format', '--branch', nome], `${nome} não serve de nome de branch`))) return
      const de = await read($, NOVA_DE)
      if (await naBarra('branch', ['switch', '-c', nome, ...(de ? [de] : [])], 'Branch criada', `${nome} criada a partir de ${de ?? g.branch ?? 'HEAD'}, e é a atual agora`, `Não deu para criar ${nome}`)) {
        await update($, NOVA_BRANCH, () => null)
        await update($, NOVA_DE, () => null)
      }
      return
    }
    case 'merge':
      await update($, NOVA_BRANCH, () => null)
      return update($, MERGE_ABERTO, aberto => !aberto)
    // o merge de um ref no branch atual; o que para em conflito leva os arquivos ao aviso, para o
    // Resolver com IA
    case 'merge-de': {
      await update($, MERGE_ABERTO, () => false)
      await update($, REF_MENU, () => null)
      if (await naBarra('merge', ['merge', '--no-edit', arg], 'Merge feito', `${arg} entrou em ${g.branch}`, `O merge de ${arg} falhou`)) return
      const arquivos = (await git($, g.raiz, ['diff', '--name-only', '--diff-filter=U'])).split('\n').filter(Boolean)
      if (arquivos.length > 0)
        await update($, GIT_AVISO, () => ({ tipo: 'erro' as const, titulo: 'Merge com conflito', texto: `CONFLITO em ${arquivos.join(', ')}\nResolva o conflito no arquivo e faça o commit, ou desfaça com git merge --abort.`, conflito: { de: arg, em: g.branch ?? 'HEAD', arquivos } }))
      return
    }
    // o Resolver com IA manda ao agente, direto no terminal, o pedido de resolver o conflito do merge
    case 'ia-conflito': {
      const aviso = await read($, GIT_AVISO)
      if (!aviso?.conflito || aviso.enviado) return
      const pedido = pedidoDoConflito(nomeDa(g.raiz), aviso.conflito)
      try {
        await $.prompt.submit({ text: pedido })
      } catch {
        return $.ui.toast('Não deu para enviar o pedido ao agente')
      }
      return update($, GIT_AVISO, a => (a?.conflito ? { ...a, enviado: pedido } : a))
    }
    case 'fetch':
      await naBarra('fetch', ['fetch', '--all', '--prune'], 'Fetch feito', 'nada novo nos remotos', 'O fetch falhou')
      return
    case 'pull':
      await naBarra('pull', ['pull', '--ff-only'], 'Pull feito', `${g.branch ?? 'o HEAD'} está igual a ${g.upstream ?? 'o upstream'}`, 'O pull falhou')
      return
    case 'push':
      await push()
      return
  }
}
// o grill no painel em curso: o do endereco que o grill desta janela consulta, ate a volta ao terminal
// ou o entendimento, que pode chegar pelo terminal com a rodada ou a tela final ainda no painel
async function grillNoPainelEmCurso($: EngineInterface) {
  const grill = await read($, GRILL)
  const p = await read($, GRILL_NO_PAINEL)
  return p && grill?.tela === p.url && !grill.telaFim && grill.documento == null ? p : null
}
// Os botoes e campos do grill no painel, pela key. Quem entrega ao agente a resposta da rodada e a
// volta ao terminal e a escuta de sempre (ouvirTela); o sim e o ajuste da tela final chegam ao
// aguardar que o agente deixou esperando, como os da pagina
async function noGrillDoPainel($: EngineInterface, key: string, texto = '') {
  const p = await grillNoPainelEmCurso($)
  if (!p) return
  const mudar = (como: (a: GrillNoPainel) => GrillNoPainel) => update($, GRILL_NO_PAINEL, a => (a?.url === p.url ? como(a) : a))
  // a recusa da grill-tela fica no erro; depois do envio aceito, a consulta do estado roda na hora
  const postar = async (rota: string, corpo: unknown) => {
    let erro: string | undefined = 'a grill-tela não respondeu'
    try {
      const r = await $.http.fetch(rotaDa(p.url, rota), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
      erro = r.ok ? undefined : ((JSON.parse(r.text) as { erro?: string } | null)?.erro ?? 'a grill-tela recusou o envio')
    } catch {}
    await mudar(({ erro: _antes, ...a }) => ({ ...a, ...(erro && { erro }) }))
    if (!erro) await sincronizarTela($)
    return !erro
  }
  const { rodada, final } = p
  switch (key) {
    case 'final:enviar-ajuste':
      return final && postar('respostas', { tipo: 'ajuste', texto: p.ajuste ?? '' })
    case 'final:confirmar':
      return final && postar('respostas', { tipo: 'sim', adrs: final.tabela.map((_, i) => i).filter(i => adrMarcada(p, final, i)) })
    case 'rodada:enviar-texto':
      if (rodada && (await postar('respostas', { tipo: 'texto', texto: p.texto }))) await mudar(a => ({ ...a, texto: '', enviadas: a.enviadas + 1 }))
      return
    case 'rodada:enviar':
      return rodada && postar('respostas', { tipo: 'rodada', rodada: rodada.rodada, respostas: respostasDoPainel(rodada.questoes, p.resp) })
    case 'rodada:terminal': {
      if (!rodada) return
      // a pagina confirma antes de ir, e o painel tambem; o dialogo dispensado rejeita: e o mesmo que ficar
      const resposta = await $.ui.ask('Seguir no terminal? A próxima rodada vai ao terminal, e o painel para de receber perguntas.', ['Seguir no terminal', 'Ficar no painel']).catch(() => '')
      return resposta === 'Seguir no terminal' && postar('cli', {})
    }
  }
  // o que nao envia so muda o rascunho
  return mudar(a => comAcao(a, key, texto))
}
// o refazer que a ferramenta nao espera: uma rodada em curso e, no maximo, uma pendente; as chamadas
// que chegam no meio so pedem a pendente, sem empilhar os processos do git
function refazerSemEsperar($: EngineInterface, ctx: Contexto) {
  if (ctx.refazendo) {
    ctx.refazendo.pendente = true
    return
  }
  const rodada = (ctx.refazendo = { pendente: false })
  const rodar = async () => {
    try {
      do {
        rodada.pendente = false
        await refazer($, ctx, await read($, ABA))
      } while (rodada.pendente)
    } finally {
      ctx.refazendo = null
    }
  }
  rodar().catch(() => {})
}

// a aba troca na hora: o diff, a arvore e o git que ela mostra chegam depois, em segundo plano e sem
// segurar o clique (outro agente pode ter mexido no repositorio); a tela so muda se o git mudou
const trocarAba = async ($: EngineInterface, ctx: Contexto, aba: Aba) => {
  await update($, ABA, () => aba)
  refazerSemEsperar($, ctx)
}

// copiada em agentes.ts: o validate nao segue o $ por um import; mudou aqui, muda la
const mexer = ($: EngineInterface, qual: (a: LevaAgente) => boolean, como: (a: LevaAgente) => Partial<LevaAgente>) => update($, AGENTES, lista => lista.map(a => (qual(a) ? { ...a, ...como(a) } : a)))

// Acerta os agentes vivos da leva pela lista oficial: casa pelo agentId, ou pelo nome enquanto nao
// tem um (o teammate); o herdado de outra sessao que a lista nao conhece mais para. Os workflows
// nao estao na lista e ficam com os hooks.
// ponytail: pelo nome casa o ultimo da lista ainda sem dono; dois teammates de mesmo nome confundem
async function reconciliar($: EngineInterface) {
  if (!(await read($, AGENTES)).some(a => a.tipo === 'agente' && vivo(a))) return
  let lista: AgentInfo[]
  try {
    lista = await $.agent.list()
  } catch {
    return
  }
  const agora = await $.clock.now()
  await update($, AGENTES, agentes => {
    let mudou = false
    const novos = agentes.map(a => {
      if (a.tipo !== 'agente' || !vivo(a)) return a
      const info = a.agentId ? lista.find(i => i.id === a.agentId) : lista.findLast(i => i.name === a.nome && !agentes.some(b => b.agentId === i.id))
      const estado = info ? (DA_LISTA[info.status] ?? a.estado) : a.herdado ? 'parado' : a.estado
      const agentId = info?.id ?? a.agentId
      if (estado === a.estado && agentId === a.agentId) return a
      mudou = true
      return { ...a, estado, agentId, ...(!VIVOS.includes(estado) && { duracao: agora - a.inicio }) }
    })
    return mudou ? novos : agentes
  })
}

// O Descartar do diff aberto: confirma e volta o arquivo a foto do inicio da sessao (o commit da
// base), so no working tree; o novo da sessao (solto que a base nao tinha) sai pelo clean. O
// codigo de saida decide, entao vai o gitCru, nao o git que engole a falha.
async function descartar($: EngineInterface, ctx: Contexto, caminho: string) {
  const base = await read($, BASE)
  // o diff da sessao que segue o branch da leva mostra os commits dela, nao o working tree: o Descartar nao os toca
  if (base && (await pontaDaLeva($, base.raiz))) return $.ui.toast('O Descartar não age sobre o branch da leva')
  // o dialogo dispensado rejeita: e o mesmo que manter
  const resposta = await $.ui.ask(`Descartar a mudança em ${caminho}?`, ['Descartar', 'Manter']).catch(() => '')
  if (resposta !== 'Descartar' || !base) return
  const novo = (await naoRastreados($, base.raiz)).includes(caminho) && !base.soltos.includes(caminho)
  const args = novo ? ['clean', '-f', '--', caminho] : ['restore', `--source=${base.commit}`, '--worktree', '--', caminho]
  const r = await gitCru($, base.raiz, args)
  if (r.exitCode !== 0) return $.ui.toast(`Não deu para descartar ${caminho}`)
  await update($, ABERTO, aberto => (aberto === caminho ? null : aberto))
  await refazer($, ctx, await read($, ABA))
}

// O Parar de um agente vivo: confirma e encerra pela TaskStop, que aceita o id da tarefa em
// background, o agentId ou o nome do teammate.
async function parar($: EngineInterface, a: LevaAgente) {
  // o dialogo dispensado rejeita: e o mesmo que nao parar
  const resposta = await $.ui.ask(`Parar o agente ${a.nome}?`, ['Parar', 'Deixar rodando']).catch(() => '')
  if (resposta !== 'Parar') return
  const r = await $.tool.call({ tool: 'TaskStop', task_id: idDeParar(a) }).catch(() => ({ isError: true }) as { isError: true; deny?: undefined })
  if (r.deny !== undefined || r.isError) return $.ui.toast(`Não deu para parar ${a.nome}`)
  const fim = await $.clock.now()
  await mexer($, x => x.id === a.id && vivo(x), x => ({ estado: 'parado', duracao: fim - x.inicio }))
}

// copiada em agentes.ts e leva.ts: o validate nao segue o $ por um import; mudou aqui, muda la
const ativa = async ($: EngineInterface) => {
  const leva = await read($, LEVA)
  return Boolean(leva && !leva.fechada)
}

// copiada em fora-do-pane.ts: o validate nao segue o $ por um import; mudou aqui, muda la
const alertasDe = async ($: EngineInterface) => alertas({ leva: await read($, LEVA), agentes: await read($, AGENTES), permissao: await read($, PERMISSAO), agora: await $.clock.now() })
// A permissao respondida: a ferramenta rodou ou o turno acabou no loop que a pediu (`agentId`,
// ausente no principal); a ferramenta de outro loop nao a responde.
async function semPermissao($: EngineInterface, agentId: string | undefined) {
  const permissao = await read($, PERMISSAO)
  if (!permissao || permissao.agentId !== agentId) return
  await update($, PERMISSAO, () => null)
  if (permissao.desde != null) await anotarEspera($, permissao.desde)
  await alertar($)
}
// A espera pelo usuario de `desde` ate agora entra na leva aberta, que o tempo da maquina desconta.
async function anotarEspera($: EngineInterface, desde: number) {
  const leva = await read($, LEVA)
  const agora = await $.clock.now()
  if (!leva || leva.fechada || agora <= desde) return
  const nova = { ...leva, esperas: [...(leva.esperas ?? []), [desde, agora] as [number, number]] }
  await $.store.set(chave(await $.session.root()), nova)
  await update($, LEVA, () => nova)
}
// O turno do sub-agente que marcou tickets da leva aberta soma a cada um deles o custo, pelos tokens
// e o preco do modelo (o modelo fora da tabela nao soma); o do laco principal o custo da sessao ja
// mede (no inline). Os tokens saem do transcript (tokensDoTranscript).
async function custarTickets($: EngineInterface, agentId: string, uso: Parameters<typeof custoDosTokens>[0]) {
  const usd = custoDosTokens(uso)
  const dele = (l: Leva | null) => usd != null && l != null && !l.fechada && agenteDeTicket(l, agentId)
  if (!dele(await read($, LEVA))) return
  const leva = await update($, LEVA, l => (dele(l) ? { ...l!, tickets: l!.tickets.map(t => (t.agentes?.includes(agentId) ? { ...t, custo: (t.custo ?? 0) + usd! } : t)) } : l))
  if (leva) await $.store.set(chave(await $.session.root()), leva)
}
// Os tokens que o marco mede no transcript da sessao e dos agentes (hooks/tokens-do-transcript.js,
// que le acima do teto do $.fs.read), numa chamada so; falha do script ou saida ilegivel = sem tokens.
async function tokensDoTranscript($: EngineInterface, leva: Leva, m: Marco): Promise<Record<string, unknown>> {
  const consultas = consultasDeTokens(leva, m)
  if (consultas.length === 0) return {}
  const r = await $.process.run(['node', `${$.plugin.root}/hooks/tokens-do-transcript.js`], { stdin: JSON.stringify({ sessoes: leva.sessoes ?? [], consultas }) }).catch(() => ({ exitCode: 1, stdout: '' }))
  try {
    const medidos: unknown = r.exitCode === 0 ? JSON.parse(r.stdout) : {}
    return medidos && typeof medidos === 'object' ? (medidos as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
// Avisa num toast os alertas novos e redesenha a faixa quando a lista muda; diz se ha algum.
async function alertar($: EngineInterface) {
  const lista = await alertasDe($)
  // o caso comum, sem alerta antes nem agora, nao escreve no estado
  if (lista.length === 0 && (await read($, ALERTADOS)).length === 0) return false
  const chaves = lista.map(a => a.chave)
  let novos: typeof lista = []
  let mudou = false
  await update($, ALERTADOS, antes => {
    novos = lista.filter(a => !antes.includes(a.chave))
    mudou = JSON.stringify(antes) !== JSON.stringify(chaves)
    return mudou ? chaves : antes
  })
  for (const a of novos) $.ui.toast(`Alerta: ${a.texto}`)
  // o sub-agente da leva quieto ha mais de SEM_SAIDA: o laco da leva pergunta a ele o motivo, uma vez
  // por silencio, e decide se manda ajuda
  const quietos = novos.filter(a => a.chave.startsWith('semsaida:'))
  if (quietos.length > 0 && (await ativa($))) {
    for (const a of quietos)
      await $.prompt.submit({
        text:
          `O painel da leva avisa: ${a.texto}. Pergunte a ele pelo SendMessage, com o name dele, o motivo da demora, por que não dá resposta há tanto tempo, e se precisa de ajuda; ` +
          `conforme a resposta, lance outro sub-agente para auxiliá-lo.`,
      })
  }
  if (mudou) $.ui.invalidate('ui.render')
  return lista.length > 0
}
const emGrill = async ($: EngineInterface) => {
  const grill = await read($, GRILL)
  return Boolean(naTela(grill) && grill!.documento == null)
}
const emGrillDaSessao = async ($: EngineInterface) => (await read($, GRILL_DA_SESSAO)) && (await emGrill($))

// a sessao: o inicio, o fim e a troca pelo /clear ou pelo /resume
export function registrarSessao(on: On, ctx: Contexto) {
  on('session.start', async ($, e, next) => {
    // o hot reload roda o session.start de novo: a janela fica com o grill dela
    await carregar($, await $.session.root(), (await read($, GRILL))?.id)
    await sugerirLinha($, false)
    await marcarBase($, e.cwd)
    if (await ligarHerdr($, ctx)) await repararFaz($, ctx.herdr!)
    for (const t of ctx.tiques) t.cancel()
    ctx.tiques = [
      // o tempo da fase, dos agentes em curso e do grill anda sozinho no pane; no grill, a pagina da
      // grill-tela e consultada a cada volta, para a resposta dada nela aparecer sem esperar o agente, e a
      // rodada publicada e escutada ate a resposta ir a ele;
      // os alertas novos avisam
      $.clock.every(1000, async () => {
        const noGrill = await emGrill($)
        if (noGrill) await sincronizarTela($)
        await ouvirTela($, ctx)
        await reconciliar($)
        if ((await alertar($)) || noGrill || (await ativa($))) $.ui.invalidate('ui.render')
      }),
      // no repouso, o ronco: so o pane montado redesenha
      $.clock.every(RONCO, async () => !(await read($, LEVA)) && !naTela(await read($, GRILL)) && $.ui.invalidate('ui.render')),
      // no herdr-app, o painel de la recebe a arvore do pane e devolve os cliques
      ...(ctx.herdr ? [$.clock.every(HERDR_MS, () => espelharNoHerdr($, ctx))] : []),
    ]
    await $.command.register({
      name: PANE,
      description: '(macrex-skills) Abre ou fecha o painel da leva ao lado da conversa',
      immediate: true,
    })
    await $.tool.register({
      name: FERRAMENTA,
      description:
        'Registra um marco da leva (/faz) no painel da leva do Claude Code; quando chamar cada marco, e com que ' +
        'campos, esta em references/painel.md da /faz (os do grill, em references/interrogatorio.md). ' +
        'A recusa diz o campo que falta: corrija e chame de novo. Erro aqui nunca para a leva.',
      inputSchema: {
        type: 'object',
        properties: {
          marco: { type: 'string', enum: [...MARCOS, ...MARCOS_DO_GRILL] },
          documento: { type: 'string', description: 'inicio e entendimento: o documento da leva (titulo da nota ou caminho)' },
          pedido: { type: 'string', maxLength: 60, description: 'grill: o pedido em poucas palavras' },
          canal: { type: 'string', enum: CANAIS_DO_GRILL, description: 'grill: so quando o usuario pediu, para este grill, o terminal (cli) ou o painel Faz do herdr-app (painel), no lugar do canal configurado' },
          linha: { type: 'string', maxLength: 4000, description: 'linha: a linha da leva que o /faz imprimiu ao fim do grill, inteira e com as mesmas quebras' },
          fase: { type: 'string', enum: FASES },
          modo: { type: 'string', enum: MODOS, description: 'fase implement e tickets: como o implement roda' },
          branch: { type: 'string', description: 'fase implement: o branch da leva, ex. leva/worktrees' },
          tickets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                titulo: { type: 'string' },
                previsao: { type: 'integer', minimum: 1, description: 'a previsao do ticket, em minutos do tempo da maquina; com o time.md, so com o motivo (sem ela, o painel da a mediana do perfil)' },
                perfil: { type: 'string', enum: PERFIS, description: 'o mais pesado que o portao do ticket roda: texto, unidade, tela ou pesado (e2e, bateria, build de minutos)' },
                onda: { type: 'integer', minimum: 1, description: 'a onda do ticket (1, 2, ...), que so o bloqueadoPor separa' },
                motivo: { type: 'string', maxLength: 200, description: 'o fato do ticket que tira a previsao dele da mediana do perfil no time.md' },
              },
              required: ['id', 'titulo'],
            },
          },
          previsao: { type: 'integer', minimum: 1, description: 'tickets: a previsao da leva inteira, do inicio ao fechamento, em minutos do tempo da maquina, so sem o time.md do vault; com ele, o painel a calcula pelas ondas' },
          ticket: { type: 'string', description: 'ticket e portao: o id do ticket' },
          item: { type: 'string', maxLength: 60, description: 'item: o nome do passo da revisao, das correcoes ou da qualidade, ou a Conciliacao do implement, nunca o da fase' },
          detalhe: { type: 'string', maxLength: 60, description: 'item: o resultado curto, ex. 3 achados ou 16/16' },
          espera: { type: 'boolean', description: 'item: true para o relogio do item enquanto ele espera (a conciliacao esperando o ticket seguinte); o marco seguinte do item o retoma' },
          portao: { type: 'string', enum: PORTOES },
          reparos: { type: 'integer', minimum: 0, maximum: 2 },
          testes: { type: 'string', maxLength: 20, description: 'portao: contagem de testes, ex. 3/4' },
          notas: { type: 'string', maxLength: 500, description: 'portao: o que o ticket entregou, para a retomada' },
          resumo: { type: 'string', maxLength: RESUMO_MAX, description: 'entendimento e fechamento: o resumo curto que a aba Grill mostra; no entendimento, o do grill; no fechamento, o do grill e do que a leva fez' },
          completo: { type: 'string', maxLength: COMPLETO_MAX, description: 'entendimento e fechamento, com o resumo: o resumo completo, atras do Expandir da aba Grill' },
          sujos: {
            type: 'array',
            items: { type: 'string' },
            description: 'inicio: os caminhos do git status --porcelain de antes da leva',
          },
        },
        required: ['marco'],
      },
    })
    return next(e)
  })

  // O /clear e o /resume trocam a sessao: o processo segue com outro id e um $.state vazio, e
  // nenhum session.start vem. O que so a sessao guarda (a aba, o diff da sessao, o Uso, os agentes, o id do
  // grill da janela) passa da que acaba para a nova por esta variavel; a leva, o historico e o grill
  // voltam do store. A conferencia das skills recomeca, como numa retomada. So o Limpar limpa o
  // painel.
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear' || e.reason === 'resume') {
      ctx.herdado = {
        aba: await read($, ABA),
        ticketsAbertos: await read($, TICKETS_ABERTOS),
        base: await read($, BASE),
        codigo: await read($, CODIGO),
        aberto: await read($, ABERTO),
        arvore: await read($, ARVORE),
        pastas: await read($, PASTAS),
        filtro: await read($, FILTRO),
        soAlterados: await read($, SO_ALTERADOS),
        uso: await read($, USO),
        agentes: await read($, AGENTES),
        git: await read($, GIT),
        vistaChanges: await read($, VISTA_CHANGES),
        mensagem: await read($, MENSAGEM),
        mensagemIa: await read($, MENSAGEM_IA),
        emendar: await read($, EMENDAR),
        grill: (await read($, GRILL))?.id,
      }
    }
    return next(e)
  })
  on('classic.SessionStart', async ($, e, next) => {
    if (e.source === 'clear' || e.source === 'resume') {
      const antes = ctx.herdado
      try {
        await carregar($, await $.session.root(), antes?.grill)
        await sugerirLinha($, e.source === 'clear')
        if (antes) {
          await update($, ABA, () => antes.aba)
          await update($, TICKETS_ABERTOS, () => antes.ticketsAbertos)
          // o /clear recomeca o diff da sessao: a base nova e o tree de agora (o commit da sessao velha sai dele)
          if (e.source === 'resume') {
            await update($, BASE, () => antes.base)
            await update($, CODIGO, () => antes.codigo)
            await update($, ARVORE, () => antes.arvore)
          }
          await update($, ABERTO, () => antes.aberto)
          await update($, PASTAS, () => antes.pastas)
          await update($, FILTRO, () => antes.filtro)
          await update($, SO_ALTERADOS, () => antes.soAlterados)
          await update($, USO, () => antes.uso)
          // a aba Changes segue na vista e com a mensagem por commitar; o repositorio, ate o refazer lê-lo de novo
          await update($, GIT, () => antes.git)
          await update($, VISTA_CHANGES, () => antes.vistaChanges)
          await update($, MENSAGEM, () => antes.mensagem)
          await update($, MENSAGEM_IA, () => antes.mensagemIa)
          await update($, EMENDAR, () => antes.emendar)
          // a lista oficial e da sessao: o herdado que ela nao conhece mais para (reconciliar)
          await update($, AGENTES, () => antes.agentes.map(a => ({ ...a, herdado: true })))
        }
      } finally {
        // so agora a troca acabou, bem ou com erro: ate aqui o espelho do herdr-app nao grava (espelharNoHerdr)
        ctx.herdado = null
      }
      if (e.source === 'clear') {
        await marcarBase($, await $.session.root())
        await refazer($, ctx, await read($, ABA))
      }
    }
    return next(e)
  })
}

// os marcos da leva e do grill, a /faz e o /cpv, a Skill e as rodadas do grill
export function registrarMarcosEGrill(on: On, ctx: Contexto) {
  // o Limpar tirou do painel uma leva ou um grill que o agente ainda toca: os marcos dela seguem sem
  // recusa (a recusa o faria recriar o que saiu), ate um inicio ou um grill novo
  on('tool.call', { tool: MARCO }, async ($, chamada) => {
    // a ferramenta do proprio plugin chega sem os campos tipados: a entrada e a do inputSchema
    const e = chamada as unknown as Marco
    if (e.marco === 'inicio' || e.marco === 'grill') ctx.limpo = false
    else if (ctx.limpo && !(MARCOS_DO_GRILL.includes(e.marco) ? await read($, GRILL) : await read($, LEVA))) {
      return { result: 'o usuario limpou o painel: siga sem registrar os marcos desta leva' }
    }
    if (MARCOS_DO_GRILL.includes(e.marco)) {
      const atual = await read($, GRILL)
      const aplicado = aplicarNoGrill(atual, e, await $.clock.now())
      if (aplicado.erro) return { deny: aplicado.erro }
      // o marco grill da mesma leva de chamadas do grilling (o grill desta sessao, sem perguntas
      // nem documento) so troca o pedido: a URL da grill-tela e o inicio ficam
      const soPedido = e.marco === 'grill' && (await read($, GRILL_DA_SESSAO)) && atual && atual.perguntas.length === 0 && atual.documento == null
      const grill = soPedido ? { ...atual, pedido: aplicado.pedido, ...(aplicado.canal && { canal: aplicado.canal }) } : aplicado
      await (e.marco === 'grill' && !soPedido ? salvarGrillNovo($, grill) : salvarGrill($, grill))
      await update($, GRILL, () => grill)
      if (e.marco === 'grill') await update($, GRILL_DA_SESSAO, () => true)
      // o terminal pedido depois de o grilling ja ter subido a pagina: ela volta ao CLI
      if (soPedido && grill.canal === 'cli' && grill.tela && !grill.telaFim) await voltarAoTerminal($, grill.tela, 0, 'o usuário pediu este grill no terminal')
      if (e.marco === 'entendimento') await registrarNoHistoricoDeGrills($, { tipo: 'sim', documento: grill.documento })
      // a linha que o localizador ja trouxe nao vai de novo
      if (e.marco === 'linha' && grill.linha !== atual?.linha) await registrarNoHistoricoDeGrills($, { tipo: 'linha', linha: grill.linha! })
      // o grill da /faz que o grilling nao promoveu (veio sem pedido, ou ainda nao veio): o
      // AskUserQuestion dele o pelaTela leva a pagina, que sobe na primeira rodada
      const promove = e.marco === 'grill' && !grill.tela && canalDo(ctx, grill) !== 'cli'
      return { result: `marco registrado; ${e.marco}${promove ? `\n${PUBLICA}: ${PELO_DIALOGO}, no endereco que o resultado da primeira rodada trouxer.` : ''}` }
    }
    const antes = await read($, LEVA)
    // o custo da sessao, que o inicio, a fase, o item e o fechamento guardam, e no inline o ticket e o
    // portao (nos modos paralelos os tickets correm juntos); erro aqui nunca para a leva
    const noInline = ['ticket', 'portao'].includes(e.marco) && antes?.modo === 'inline'
    const comUsd = ['inicio', 'fase', 'item', 'fechamento'].includes(e.marco) || noInline
    const usd = comUsd ? await $.session.usage().then(u => u.cost?.usd, () => undefined) : undefined
    // a sessao que marca entra nas da leva, cujos transcripts os tokens leem
    const sessao = await $.session.id().catch(() => undefined)
    const leva = aplicar(antes, e, await $.clock.now(), usd, chamada.agentId, sessao)!
    // deny e a forma de um hook devolver erro de ferramenta: o modelo recebe o texto como erro
    if (leva.erro) return { deny: leva.erro }
    // o marco tickets da a previsao dos tickets pela base do time.md do vault e calcula a da leva pelas ondas
    const base = e.marco === 'tickets' && leva.modo ? await timeMdDoVault($).catch(() => '') : ''
    let calculada = ''
    if (calibracao(base)) {
      const med = medianas(base)
      const preenchida = pelaBase(leva.tickets, e.tickets!, leva.modo!, med)
      if ('erro' in preenchida) return { deny: preenchida.erro }
      // o objeto e novo, o aplicar acabou de cria-lo
      leva.tickets = preenchida.tickets
      const previsao = previsaoDaLeva(leva.tickets, leva.modo!, med)
      const porTicket = leva.tickets.filter(t => t.previsao != null).map(t => `${t.id} ${prevista(t.previsao!)}`).join(', ')
      if (previsao) leva.previsao = previsao
      calculada = `\nprevisao dos tickets (a mediana do perfil no modo, ou a sua com motivo): ${porTicket}${previsao ? `\nprevisao da leva inteira calculada pelo painel pelas ondas e pela base do ${TIME_MD}: ${prevista(previsao)}; e ela que voce diz ao usuario` : ''}`
    }
    // a entrada na fase fechamento grava a leva no time.md do vault, com o fim no fechamento; o
    // fechamento depois do commit nao o regrava. Sem a leitura, nao grava: o Registro de antes se perderia
    const naFaseFechamento = e.marco === 'fase' && e.fase === 'fechamento' && !leva.fechada
    let gravadoNaFase = ''
    if (naFaseFechamento) {
      gravadoNaFase = await timeMdDoVault($).then(lido => timeMdDoVault($, comLeva(lido, { ...leva, fim: leva.entradas?.fechamento }))).then(
        () => {
          leva.noTimeMd = true
          return `\n${TIME_MD} do vault gravado com as linhas desta leva; ele nunca vai ao repositorio`
        },
        (erro: unknown) => `\n${TIME_MD} nao gravado: ${erro}; o fechamento tenta de novo`,
      )
    }
    // a leva comeca (ou retoma): o grill sai do Resumo
    if (e.marco === 'inicio') await tirarGrillDaTela($)
    if (retoma(antes, e)) {
      const tickets = leva.tickets.map(({ id, titulo, estado, notas }) => ({ id, titulo, estado, notas }))
      const estado = JSON.stringify({ fase: leva.fase, branch: leva.branch, tickets, sujos: leva.sujos ?? [] }, null, 2)
      return { result: `marco registrado; retomada na fase ${leva.fase}\n${estado}` }
    }
    const falta = ['inicio', 'fase'].includes(e.marco) && semSkill(leva.fase, await read($, SKILLS))
    // a janela de 5 h em 90% ao entrar numa fase em que sub-agentes rodam: um aviso por leva
    const janela = (await read($, MEDIDA))?.janela?.percentUsed ?? 0
    const comAgentes = ['revisao', 'correcoes'].includes(leva.fase) || (leva.fase === 'implement' && ['sub-agents', 'workflow'].includes(leva.modo as string))
    const avisa = e.marco === 'fase' && comAgentes && janela >= 90 && !leva.avisoDaJanela
    // o objeto e novo, o aplicar acabou de cria-lo
    if (avisa) leva.avisoDaJanela = true
    Object.assign(leva, comTokensMedidos(leva, await tokensDoTranscript($, leva, e)))
    const raiz = await $.session.root()
    await $.store.set(chave(raiz), leva)
    await update($, LEVA, () => leva)
    await alertar($)
    if (avisa) $.ui.toast(`Janela de 5 h em ${porcento(janela)}: os sub-agentes dividem o limite com esta sessão`)
    // o fechamento aplicado tinha leva antes
    if (e.marco === 'fechamento' && !antes!.fechada) {
      const modelos = [...new Set((await read($, AGENTES)).map(a => a.modelo).filter(Boolean))]
      const historico = [{ ...leva, modelos }, ...(((await $.store.get(chaveDoHistorico(raiz))) as LevaHistorico[] | undefined) ?? [])].slice(0, NO_HISTORICO)
      await $.store.set(chaveDoHistorico(raiz), historico)
      await update($, HISTORICO, () => historico)
      // zera no fechamento, nao no inicio: a proxima leva invoca as reservadas antes do inicio
      await update($, SKILLS, () => [])
    }
    if (e.marco === 'inicio') {
      // o vivo de fora da leva fica, para o alerta dele; o cartao Fora dos tickets nao o mostra
      await update($, AGENTES, lista => lista.filter(a => a.foraDaLeva && vivo(a)))
      await update($, USO, () => ({}))
      $.ui.toast('Leva registrada: /painel-macrex mostra o andamento')
    }
    // o time.md do vault: a entrada na fase tickets devolve a calibracao dele, antes da previsao, e o
    // primeiro fechamento grava nele as linhas da leva que a fase fechamento nao gravou; erro aqui nunca para a leva
    const naFaseTickets = e.marco === 'fase' && e.fase === 'tickets'
    const fecha = e.marco === 'fechamento' && !antes!.fechada
    const calibrar = naFaseTickets ? `\n${comCalibracao(calibracao(await timeMdDoVault($).catch(() => '')))}` : ''
    // o primeiro fechamento devolve os tempos, previsto contra real, que a nota de evolucao leva ao vault
    let tempos = ''
    if (fecha) {
      const gravado = antes!.noTimeMd
        ? `${TIME_MD} do vault gravado na entrada da fase fechamento`
        : await timeMdDoVault($).then(lido => timeMdDoVault($, comLeva(lido, leva))).then(() => `${TIME_MD} do vault atualizado com as linhas desta leva`, (erro: unknown) => `${TIME_MD} nao gravado: ${erro}`)
      tempos = `\nTempos da leva, para a secao ## Tempos da nota de evolucao, como vieram:\n${tabelaDeTempos(leva)}\n${gravado}`
    }
    return { result: `marco registrado; fase ${leva.fase}${falta ? ` sem /${falta} invocada` : ''}${calibrar}${calculada}${gravadoNaFase}${tempos}` }
  })

  // o /cpv digitado depois do fechamento fecha a leva no git: o painel para de pedi-lo.
  // ponytail: marca quando o /cpv expande, nao quando termina; um repo que ele pulou nao desmarca
  on('skill.prompt', async ($, e, next) => {
    // a /faz nova abre outra leva de chamadas: o primeiro grill dela (o do grilling ou o do marco)
    // cria um grill novo, sem herdar a URL nem o inicio do grill da /faz anterior
    if (e.skill.split(':').pop() === 'faz') {
      ctx.noFaz = true
      await update($, GRILL_DA_SESSAO, () => false)
    }
    const leva = await read($, LEVA)
    if (e.skill.split(':').pop() === 'cpv' && leva?.fechada && leva.cpv == null) {
      const feita = { ...leva, cpv: await $.clock.now() }
      await $.store.set(chave(await $.session.root()), feita)
      await update($, LEVA, () => feita)
    }
    return next(e)
  })

  // casa pelo sufixo depois do `:`: mattpocock-skills:to-spec e to-spec contam igual. O grilling
  // que o /faz invoca abre o grill no painel com o pedido dele, sem esperar o marco grill, que o
  // agente pode esquecer; o marco que chega depois so troca o pedido pelo resumo. No canal tela, o
  // grilling de fora da /faz nao abre grill no painel, e o AskUserQuestion dele nao iria a pagina:
  // a instrucao do hook do canal (hooks/grill-canal.js) ja manda conduzi-lo pela grill-tela
  on('tool.call', { tool: 'Skill' }, async ($, e, next) => {
    const nome = String(e.skill ?? '').split(':').pop() as string
    if (Object.values(SKILL_DA_FASE).includes(nome)) await update($, SKILLS, lista => (lista.includes(nome) ? lista : [...lista, nome]))
    const pedido = String(e.args ?? '').trim()
    const daFaz = nome === 'grilling' && ctx.noFaz
    // o grilling consome a /faz que o invocou, com ou sem o pedido
    if (nome === 'grilling') ctx.noFaz = false
    if (daFaz && pedido && !(await emGrillDaSessao($))) {
      ctx.limpo = false
      // o pedido nao vazio nunca e recusado
      const grill = aplicarNoGrill(null, { marco: 'grill', pedido: pedido.length > 60 ? `${pedido.slice(0, 59)}…` : pedido }, await $.clock.now()) as Grill
      await salvarGrillNovo($, grill)
      await update($, GRILL, () => grill)
      await update($, GRILL_DA_SESSAO, () => true)
    }
    const r = await next(e)
    // no canal tela, o grill da /faz nasce na grill-tela ja aqui, e a URL vai ao agente antes da
    // primeira pergunta: o AskUserQuestion que o pelaTela segura nunca espera sem ela a vista
    const doGrill = daFaz && r.result !== undefined && (await emGrillDaSessao($)) && (await read($, GRILL))
    if (doGrill && !doGrill.tela && canalDo(ctx, doGrill) !== 'cli') {
      const url = await iniciarTela($, ctx, doGrill, ['--pedido', doGrill.pedido])
      if (!url) return r
      const novo = await update($, GRILL, g => g && { ...g, tela: url })
      if (novo) await salvarGrill($, novo)
      const face = await faceDoGrill($, ctx, doGrill, url)
      return { ...r, context: [...(r.context ?? []), NA_FACE[face].inicio(url)] }
    }
    return r
  })

  // as rodadas do grill pelo CLI: cada pergunta entra pelo tema e espera a resposta (as da
  // grill-tela chegam pelo estado da pagina, em sincronizarTela). No canal tela, a rodada vai
  // antes a pagina, ate o grill voltar ao CLI
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    if (!(await emGrill($))) return next(e)
    let voltou = null
    // o emGrill acima garante o grill
    if (canalDo(ctx, await read($, GRILL)) !== 'cli' && (await read($, GRILL_DA_SESSAO))) {
      const r = await pelaTela($, e, ctx)
      if (!r.motivo) return r
      voltou = `A rodada não ficou na grill-tela (${r.motivo}): o grill segue no terminal, pelo diálogo.`
    }
    const id = e.tool_use_id
    const novas = e.questions.map(q => ({ id, pergunta: q.question, tema: q.header || q.question }))
    // o Limpar apertado durante a espera da pagina ja tirou o grill
    await update($, GRILL, g => g && { ...g, perguntas: [...g.perguntas, ...novas] })
    const r = await next(e)
    // o result tipado e o do respondido (o do erro e unknown), e o answers vem como {}: o que a pergunta tem e a resposta em texto
    const respostas = ((r.result as BuiltinToolResults['AskUserQuestion'] | undefined)?.answers ?? {}) as Record<string, string>
    // a rodada recusada, interrompida ou sem nenhuma resposta sai do grill: ela volta numa rodada
    // seguinte, e a aba nao a mostra duas vezes, a primeira vazia
    const semResposta = r.deny !== undefined || r.isError || Object.keys(respostas).length === 0
    // o Limpar apertado com a pergunta aberta ja tirou o grill
    const respondido = await update($, GRILL, g => g && {
      ...g,
      perguntas: semResposta
        ? g.perguntas.filter(p => p.id !== id)
        : g.perguntas.map(p => (p.id === id ? { ...p, resposta: respostas[p.pergunta] ?? 'sem resposta' } : p)),
    })
    if (respondido) await salvarGrill($, respondido)
    if (respondido && !semResposta) {
      const questoes = questoesDaTela(e.questions)
      await registrarNoHistoricoDeGrills($, { tipo: 'terminal', questoes, respostas: respostasDaTela(e.questions, questoes, respostas) })
    }
    // o context vai tambem no deny, como sempre foi; o tipo do deny nao o preve
    return voltou ? ({ ...r, context: [...(r.context ?? []), voltou] } as typeof r) : r
  })
}

// a permissao pendente e o fim de cada turno
export function registrarPermissaoETurno(on: On) {
  // o pedido de permissao acende o alerta; o mod so observa, a decisao segue com o Claude Code
  on('classic.PermissionRequest', async ($, e, next) => {
    const desde = await $.clock.now()
    await update($, PERMISSAO, () => ({ ferramenta: e.tool_name, agentId: e.agent_id, desde }))
    await alertar($)
    return next(e)
  })

  // o laco principal parado com a leva aberta e o prompt que o retoma: o digitado pelo usuario, sem
  // sub-agente vivo, fecha uma espera pelo usuario; o turno que comeca por outro (a notificacao, a
  // maquina voltando) so a descarta. Com matcher: o so-com-pedido.ts tem o prompt.submit sem ele
  // ponytail: o AskUserQuestion no meio da leva nao conta como espera; a leva nao pergunta
  on('prompt.submit', { origin: { kind: /^(composer|bridge)$/ } }, async ($, e, next) => {
    const desde = e.turnId == null ? await read($, OCIOSO) : null
    if (desde != null) {
      await update($, OCIOSO, () => null)
      if (!(await read($, AGENTES)).some(vivo)) await anotarEspera($, desde)
    }
    return next(e)
  })
  // o limite de uso parou a sessao com a leva aberta: ela fica pausada, e o proximo turno do laco
  // principal (o usuario que volta, a sessao reaberta) fecha a pausa nas esperas, com ou sem
  // sub-agente vivo, que o limite parou junto
  on('classic.StopFailure', async ($, e, next) => {
    const leva = await read($, LEVA)
    if (e.error === 'rate_limit' && leva && !leva.fechada && leva.pausaDesde == null) {
      const nova = { ...leva, pausaDesde: await $.clock.now() }
      await $.store.set(chave(await $.session.root()), nova)
      await update($, LEVA, () => nova)
      await alertar($)
    }
    return next(e)
  })
  on('turn.start', async ($, e, next) => {
    await update($, OCIOSO, () => null)
    const leva = await read($, LEVA)
    if (leva?.pausaDesde != null) {
      const { pausaDesde, ...sem } = leva
      const nova = { ...sem, esperas: [...(leva.esperas ?? []), [pausaDesde, await $.clock.now()] as [number, number]] }
      await $.store.set(chave(await $.session.root()), nova)
      await update($, LEVA, () => nova)
      await alertar($)
    }
    return next(e)
  })

  // o fim de cada turno: soma os tokens do loop para a aba Uso e o custo do sub-agente aos tickets
  // dele, fecha o sub-agente em background e apaga a permissao pendente; o do principal com a leva
  // aberta marca a hora em que ele parou
  on('turn.complete', async ($, e, next) => {
    await semPermissao($, e.agentId)
    if (!e.agentId && (await ativa($))) {
      const agora = await $.clock.now()
      await update($, OCIOSO, () => agora)
    }
    if (e.usage) {
      const loop = e.agentId ?? 'sessao'
      await update($, USO, uso => ({ ...uso, [loop]: { ...somar(uso[loop], e.usage!), modelo: e.usage!.model ?? uso[loop]?.modelo ?? '' } }))
      if (e.agentId) await custarTickets($, e.agentId, e.usage)
    }
    if (e.agentId) {
      const fim = await $.clock.now()
      const estado = e.reason === 'answer' ? 'concluido' : e.reason === 'aborted' ? 'parado' : 'falhou'
      await mexer($, a => a.agentId === e.agentId && vivo(a), a => ({
        estado,
        modelo: e.usage?.model ?? a.modelo,
        duracao: fim - a.inicio,
      }))
    }
    return next(e)
  })
}

// a ferramenta que muda arquivo, a grill-tela pelo shell e a linha do localizador
export function registrarFerramentas(on: On, ctx: Contexto) {
  // a ferramenta que muda arquivo refaz o diff e a arvore, com a aba Codigo aberta ou, sem esperar
  // por eles, com o painel a vista noutra aba (refazer); o comando da
  // grill-tela que leva a URL da pagina liga a consulta das rodadas dela no grill em curso; o
  // prompt que o localizador gera (--linha) entra no grill sem depender do marco linha e, sem o
  // marco entendimento, fecha o grill na tela com o documento do prompt: senao o tempo nao para
  on('tool.call', async ($, chamada, next) => {
    // sem filtro, o evento e o de qualquer ferramenta: o command so o Bash e o PowerShell trazem
    const e = chamada as typeof chamada & { command?: string }
    // a ferramenta chamada dentro de um sub-agente traz o agentId dele: e a ultima atividade dele
    if (e.agentId) {
      const agora = await $.clock.now()
      await mexer($, a => a.agentId === e.agentId, () => ({ atividade: agora }))
    }
    const r = await next(e)
    await semPermissao($, e.agentId)
    // so com a aba Codigo aberta o resultado da ferramenta espera o diff e a arvore; nas outras, o
    // selo e o bloco Codigo do Resumo se refazem sem segura-lo
    if (MUDAM.includes(e.tool)) {
      if ((await read($, ABA)) === 'codigo') await refazer($, ctx, 'codigo')
      else refazerSemEsperar($, ctx)
    }
    const tela = /grill-tela\.js/.test(e.command ?? '') && URL_DA_TELA.exec(e.command!)?.[0]
    if (tela && (await emGrill($))) {
      // o emGrill acima garante o grill
      const grill = await update($, GRILL, g => ({ ...g!, tela, telaFim: false }))
      // a tela final que o agente publicou no grill do canal painel vai ao painel Faz, como cada rodada
      const publicou = FINAL_DA_TELA.test(e.command!) && FINAL_PUBLICADA.test(String((r?.result as Saida | undefined)?.stdout ?? ''))
      if (publicou && canalDo(ctx, grill) === 'painel') await abrirNoPainelOuNaPagina($, ctx, tela)
      await sincronizarTela($)
    }
    // no canal tela, o --retomar do grill desta janela que voltou ao CLI o devolve a tela, na URL de agora (o servidor
    // pode ter subido noutra porta): a rodada seguinte vai a pagina
    const deVolta = ctx.canal !== 'cli' && RETOMAR.test(e.command ?? '') && URL_DA_TELA.exec(String((r?.result as Saida | undefined)?.stdout ?? ''))?.[0]
    if (deVolta && (await emGrill($))) {
      const novo = await update($, GRILL, g => {
        if (g?.canal !== 'cli' || idDaTela(g.tela) !== idDaTela(deVolta)) return g
        const { canal, ...resto } = g
        return { ...resto, tela: deVolta, telaFim: false }
      })
      if (novo?.tela === deVolta) await salvarGrill($, novo)
    }
    // so o stdout que abre com o prompt (o comando composto que imprime outra coisa antes nao e o
    // localizador falando), e so no grill na tela: o que a leva tirou de la guarda o prompt dela
    const linha = /skills-do-matt\.js["']?\s+--linha/.test(e.command ?? '') && String((r?.result as Saida | undefined)?.stdout ?? '').trim()
    const grill = linha && /^rode \S+ leva /.test(linha) && naTela(await read($, GRILL))
    if (grill) {
      const agora = await $.clock.now()
      const comLinha = aplicarNoGrill(grill, { marco: 'linha', linha }, agora)
      // o documento vem da abertura do prompt, ja expandido pelo shell (skills-do-matt.js, linhaDaLeva),
      // lida no prompt sem o \r que o PowerShell poe
      // a recusa nao tem linha: o ?? '' a cobre; o doInicio tira o "até o fim." dos prompts antigos
      const aberto = /^rode \S+ leva (.+)$/m.exec((comLinha as Grill).linha ?? '')?.[1]
      const documento = aberto && doInicio(aberto)
      const fechado = !comLinha.erro && comLinha.documento == null && documento && aplicarNoGrill(comLinha, { marco: 'entendimento', documento }, agora)
      const novo = fechado && !fechado.erro ? fechado : comLinha
      if (!novo.erro) {
        await salvarGrill($, novo)
        await update($, GRILL, () => novo)
        if (novo === fechado) await registrarNoHistoricoDeGrills($, { tipo: 'sim', documento: novo.documento })
        if (novo.linha !== grill.linha) await registrarNoHistoricoDeGrills($, { tipo: 'linha', linha: novo.linha! })
      }
    }
    return r
  })
}

// o painel do herdr-app (o mod painel-macrex do painel-faz-herdr, na coluna da direita, com o botao Faz
// na barra de abas): a sessao num terminal dele divide uma pasta com o mod, por terminal. O mod grava a
// vista.json (o tamanho, a cada segundo em que aparece) e os pedidos.json (cliques e digitacao); a
// sessao grava a arvore.json, a arvore do pane em JSON, e o dados.json, a visao do painel
// (dominio/visao.ts) sem embrulho. O painel sem vista ha VISTA_MS esta fechado. O tique curto e o
// do clique, que espera por ele; fechado, o painel recebe so a visao, sem os git, a cada FECHADO_MS,
// para abrir ja com ela
const VISTA_MS = 3000
const HERDR_MS = 100
const FECHADO_MS = 400
// a vista.json: a hora, o tamanho e, no mod que desenha o grill no painel, o anuncio disso
type Vista = { em: number; colunas?: number; linhas?: number; grill?: number }
const lerJson = async <T>($: EngineInterface, caminho: string): Promise<T | null> => {
  try {
    return JSON.parse(await $.fs.read(caminho)) as T
  } catch {
    return null
  }
}
const herdrApp = ($: EngineInterface, comando: string, args: Record<string, unknown>) =>
  $.process.run(['herdr-app', 'do', comando, JSON.stringify(args)]).catch(() => ({ exitCode: 1 }))
async function noHerdr($: EngineInterface): Promise<Contexto['herdr']> {
  // shortcut: so o herdr-app desta maquina; numa maquina remota dele o terminal e de outro core
  // sem env (o host que nao a tem), sem herdr-app
  const terminal = await $.env.get('HC_TERMINAL_ID').catch(() => undefined)
  if (!terminal) return null
  const casa = (await $.env.get('HERDR_APP_HOME')) || `${(await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))}/.config/herdr-app`
  return { dir: `${casa.replace(/\\/g, '/')}/painel-macrex/${terminal}`, ultimo: -1, texto: '', dados: '', visivel: false, sessaoEm: 0, fechadoEm: 0 }
}
// a marca de que o terminal tem uma sessao viva com o painel, que o mod do herdr-app procura para
// segui-lo: de quem traz o renova ele exige a hora recente (45 s), e a sessao a renova a cada SESSAO_MS
const SESSAO_MS = 10000
async function marcarSessao($: EngineInterface, herdr: NonNullable<Contexto['herdr']>) {
  herdr.sessaoEm = await $.clock.now()
  await $.fs.write(`${herdr.dir}/sessao.json`, JSON.stringify({ em: herdr.sessaoEm, renova: true }))
}
// o modo herdr-app ligado: a pasta do terminal, com a marca da sessao
async function ligarHerdr($: EngineInterface, ctx: Contexto) {
  ctx.herdr = await noHerdr($)
  if (ctx.herdr) await marcarSessao($, ctx.herdr).catch(() => (ctx.herdr = null))
  return ctx.herdr != null
}
// o instalador do painel-faz-herdr deixa o reparar.mjs ao lado das pastas dos terminais: ele repõe o
// bloco e o botão Faz que outro instalador (o do herdr-mods) tirou ao sobrescrever o layout ou a barra
// de abas, e sai com 3 quando mudou algo. Sem ele (o Faz nao instalado), o node falha e nada muda
const repararFaz = async ($: EngineInterface, herdr: NonNullable<Contexto['herdr']>) =>
  (await $.process.run(['node', `${herdr.dir.replace(/\/[^/]+$/, '')}/reparar.mjs`]).catch(() => ({ exitCode: 1 }))).exitCode === 3
async function espelharNoHerdr($: EngineInterface, ctx: Contexto) {
  const herdr = ctx.herdr
  if (!herdr) return
  // a marca e de sessao viva, nao de painel a vista: renova tambem com ele fechado e na troca de sessao
  if ((await $.clock.now()) - herdr.sessaoEm >= SESSAO_MS) await marcarSessao($, herdr).catch(() => {})
  // na troca de sessao (o /clear, o /resume) o $.state esta vazio e o pane desenha o repouso: essa arvore
  // curta zeraria a rolagem do painel de la, e a de antes fica ate a sessao nova ter o estado de volta
  if (ctx.herdado) return
  const vista = await lerJson<Vista>($, `${herdr.dir}/vista.json`)
  const jaVisivel = herdr.visivel
  const agora = await $.clock.now()
  herdr.visivel = Boolean(vista && agora - vista.em < VISTA_MS)
  if (!vista || !herdr.visivel) {
    if (agora - herdr.fechadoEm < FECHADO_MS) return
    herdr.fechadoEm = agora
    return gravarDados($, herdr, (await lerPainel($)).visao)
  }
  // o painel que passa a aparecer ja tem a visao; o diff e a arvore chegam depois dele
  if (!jaVisivel) refazerSemEsperar($, ctx)
  const fila = (await lerJson<{ fila?: Pedido[] }>($, `${herdr.dir}/pedidos.json`))?.fila ?? []
  // a primeira leitura so marca onde a fila esta: o hot reload nao roda de novo o que ja rodou
  const novos = herdr.ultimo < 0 ? [] : fila.filter(p => p.id > herdr.ultimo)
  herdr.ultimo = Math.max(herdr.ultimo, 0, ...fila.map(p => p.id))
  const desenhar = async () => {
    const tabela = espelho($.ui.resolve({ surface: 'terminal', component: 'Pane' }) as Elementos)
    const painel = await lerPainel($)
    return { arvore: await desenharPane($, ctx, tabela.elementos, painel, vista.linhas, vista.colunas), efeito: tabela.efeito, visao: painel.visao }
  }
  let { arvore, efeito, visao } = await desenhar()
  if (novos.length > 0) {
    for (const p of novos) await Promise.resolve(efeito(p)?.(p.texto)).catch(() => $.ui.toast(`O painel do herdr-app não conseguiu rodar ${p.key}`))
    ;({ arvore, visao } = await desenhar())
  }
  // a troca de sessao que comecou no meio do tique (o Clear do Prompt, entre os pedidos): o desenho
  // de agora e o do repouso, e nao vai ao painel
  if (ctx.herdado) return
  // a arvore, que o mod antigo desenha e por onde o efeito de cada key e achado, e a visao do mesmo
  // estado, que o mod novo desenha: cada arquivo so e gravado quando o conteudo muda
  const texto = JSON.stringify({ arvore })
  if (texto !== herdr.texto) {
    await $.fs.write(`${herdr.dir}/arvore.json`, texto)
    herdr.texto = texto
  }
  await gravarDados($, herdr, visao)
}
// a sessao de antes de uma recarga do mod sem session.start liga o modo aqui, e o espelho com ele; o
// bloco que o reparar repos agora o app so aplica em ate um segundo, e quem pede o select espera por ele
const REPARO_MS = 1200
async function comHerdr($: EngineInterface, ctx: Contexto) {
  if (!ctx.herdr && (await ligarHerdr($, ctx))) ctx.tiques.push($.clock.every(HERDR_MS, () => espelharNoHerdr($, ctx)))
  if (ctx.herdr && (await repararFaz($, ctx.herdr))) await $.clock.sleep(REPARO_MS)
  return ctx.herdr
}
// o painel de la a mostra na aba Faz: o layout sem o bloco painel-macrex na pilha panel-body (um
// layout do Herdr, ou o Faz nao instalado) recusa o select
async function abrirNoHerdr($: EngineInterface) {
  if ((await herdrApp($, 'layout.select', { stack: 'panel-body', child: PANE })).exitCode !== 0) return false
  await herdrApp($, 'layout.show', { id: 'panel' })
  return true
}
// O painel Faz do herdr-app aberto na aba Grill, e a conferencia de que o mod de la desenha o grill
// (grill: 1 na vista.json). Vale a vista recente com o anuncio; a de agora sem ele e do mod antigo,
// e a conferencia desiste na hora; sem vista recente, espera por ela ate PAINEL_MS, olhando a cada
// CONFERE_MS. Devolve o motivo de nao dar, ou null
const PAINEL_MS = 2500
const CONFERE_MS = 250
async function conferirPainelFaz($: EngineInterface, ctx: Contexto): Promise<string | null> {
  const herdr = await comHerdr($, ctx)
  if (!herdr) return 'a sessão não está num terminal do herdr-app'
  if (!(await abrirNoHerdr($))) return 'o layout do herdr-app não tem o bloco Faz'
  await trocarAba($, ctx, 'grill')
  const desde = await $.clock.now()
  for (;;) {
    const vista = await lerJson<Vista>($, `${herdr.dir}/vista.json`)
    const agora = await $.clock.now()
    if (vista && agora - vista.em < VISTA_MS && vista.grill) return null
    if (vista && vista.em >= desde) return 'o mod do painel Faz instalado não desenha o grill'
    if (agora - desde >= PAINEL_MS) return 'o painel Faz não respondeu'
    await $.clock.sleep(CONFERE_MS)
  }
}
// A face do grill do canal painel: o painel Faz ou, sem ele, a pagina, que abre no navegador uma vez
// por endereco, com o motivo num toast; o grill segue nela como no canal tela. Diz se ficou no painel
async function abrirNoPainelOuNaPagina($: EngineInterface, ctx: Contexto, url: string) {
  const motivo = await conferirPainelFaz($, ctx)
  await update($, GRILL_NO_PAINEL, p => (motivo ? null : p?.url === url ? p : novoNoPainel(url)))
  if (!motivo) return true
  if (ctx.naPagina !== url) {
    ctx.naPagina = url
    await abrirTela($, url)
  }
  $.ui.toast(`Grill no painel indisponível (${motivo}): o grill segue na página, em ${url}`)
  return false
}

// o grafo do Historico vai num SVG ao lado, gravado antes do dados.json que o cita: o mod do herdr-app
// o desenha pelo caminho, e o texto dele fica fora do dados.json
// shortcut: cada grafo diferente fica num arquivo na pasta do terminal (o $.fs nao apaga); limpar os antigos se a pasta crescer
async function gravarDados($: EngineInterface, herdr: NonNullable<Contexto['herdr']>, visao: Visao) {
  const grafo = visao.corpo?.tipo === 'changes' ? visao.corpo.grafo : undefined
  if (grafo && herdr.grafo !== grafo.arquivo) {
    await $.fs.write(`${herdr.dir}/${grafo.arquivo}`, grafo.svg)
    herdr.grafo = grafo.arquivo
  }
  const dados = JSON.stringify(visao, (k, v) => (k === 'svg' ? undefined : v))
  if (dados === herdr.dados) return
  await $.fs.write(`${herdr.dir}/dados.json`, dados)
  herdr.dados = dados
}

// o comando que abre e fecha o pane, e o desenho dele; no herdr-app, o painel de la no lugar do pane
export function registrarPane(on: On, ctx: Contexto) {
  on('command.run', { command: PANE }, async $ => {
    await comHerdr($, ctx)
    if (ctx.herdr?.visivel) {
      await herdrApp($, 'layout.hide', { id: 'panel' })
      ctx.herdr.visivel = false
      return { text: 'Painel da leva fechado no herdr-app.' }
    }
    // sem o bloco Faz no layout, o pane de sempre abre
    if (ctx.herdr && (await abrirNoHerdr($))) return { text: 'Painel da leva aberto no herdr-app.' }
    if ((await $.ui.panes()).some(pane => pane.id === PANE)) {
      await $.ui.close({ id: PANE })
      return { text: 'Painel da leva fechado.' }
    }
    await $.ui.open({ id: PANE, title: 'Leva' })
    // o pane que abre refaz o diff e a arvore
    await refazer($, ctx, await read($, ABA))
    return { text: 'Painel da leva aberto.' }
  })

  // o Abrir painel da faixa (fora-do-pane.ts) abre o pane sem passar pelo comando: depois dele, o
  // mesmo refazer
  on('ui.press', { element: 'faixa:abrir' }, async ($, e, next) => {
    const r = await next(e)
    await refazer($, ctx, await read($, ABA))
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
    // o tamanho do corpo do pane; o viewport e o da tela inteira, e centralizar por ele joga o
    // desenho para baixo, fora do pane baixo
    desenharPane($, ctx, $.ui.resolve(e) as Elementos, await lerPainel($), e.props?.scroll?.bodyRows ?? e.viewport?.rows, e.props?.bodyColumns ?? e.viewport?.columns),
  )
}

// O estado do painel lido uma vez e a visao dele (dominio/visao.ts): o pane a desenha e, no
// herdr-app, o dados.json a leva ao painel de la, os dois do mesmo estado
async function lerPainel($: EngineInterface) {
  const entrada: EntradaDaVisao = {
    aba: await read($, ABA),
    leva: await read($, LEVA),
    grill: await read($, GRILL),
    agentes: await read($, AGENTES),
    skills: await read($, SKILLS),
    historico: await read($, HISTORICO),
    base: await read($, BASE),
    codigo: await read($, CODIGO),
    arvore: await read($, ARVORE),
    pastas: await read($, PASTAS),
    fechadas: await read($, FECHADAS),
    aberto: await read($, ABERTO),
    filtro: await read($, FILTRO),
    soAlterados: await read($, SO_ALTERADOS),
    ticketsAbertos: await read($, TICKETS_ABERTOS),
    resumoAberto: await read($, RESUMO_ABERTO),
    promptAberto: await read($, PROMPT_ABERTO),
    grillNoPainel: await grillNoPainelEmCurso($),
    uso: await read($, USO),
    medida: await read($, MEDIDA),
    permissao: await read($, PERMISSAO),
    git: await read($, GIT),
    vistaChanges: await read($, VISTA_CHANGES),
    abertoGit: await read($, ABERTO_GIT),
    mensagem: await read($, MENSAGEM),
    mensagemIa: await read($, MENSAGEM_IA),
    iaRodando: await read($, IA_RODANDO),
    emendar: await read($, EMENDAR),
    pushDepois: await read($, PUSH_DEPOIS),
    refsGrupo: await read($, REFS_GRUPO),
    refMenu: await read($, REF_MENU),
    novaBranch: await read($, NOVA_BRANCH),
    novaDe: await read($, NOVA_DE),
    mergeAberto: await read($, MERGE_ABERTO),
    gitRodando: await read($, GIT_RODANDO),
    gitAviso: await read($, GIT_AVISO),
    commitAberto: await read($, COMMIT_ABERTO),
    commitsTodas: await read($, COMMITS_TODAS),
    commitsBusca: await read($, COMMITS_BUSCA),
    raiz: await $.session.root(),
    agora: await $.clock.now(),
  }
  return { entrada, visao: montarVisao(entrada) }
}

// o desenho do pane: a casca e o corpo da aba da vez, com os elementos da superficie (ou os do
// espelho do herdr-app)
async function desenharPane($: EngineInterface, ctx: Contexto, elementos: Elementos, { entrada, visao }: { entrada: EntradaDaVisao; visao: Visao }, linhas?: number, colunas?: number): Promise<RenderElement> {
  const { grill, agentes, codigo: arquivos, agora } = entrada
  // os efeitos dos botoes e do campo, ligados ao $ aqui: o desenho (painel/desenho/) e puro. A visao
  // traz so a key de cada acao, e o efeito acha no estado o arquivo, o agente ou o grill dela
  const acoes: Acoes = {
    trocarAba: qual => trocarAba($, ctx, qual),
    limpar: () => {
      ctx.limpo = true
      return limpar($)
    },
    // um diff aberto por vez: abrir outro arquivo fecha o anterior
    alternarDiff: caminho => update($, ABERTO, aberto => (aberto === caminho ? null : caminho)),
    alternarPasta: (caminho, soAlterados) => {
      const alternar = (l: string[]) => (l.includes(caminho) ? l.filter(c => c !== caminho) : [...l, caminho])
      return soAlterados ? update($, FECHADAS, alternar) : update($, PASTAS, alternar)
    },
    filtrar: texto => update($, FILTRO, () => texto),
    soAlterados: ligado => update($, SO_ALTERADOS, () => ligado),
    copiar: async (caminho, press) => {
      const a = arquivos.find(a => a.caminho === caminho)
      const r = a ? await $.ui.copy({ text: a.patch, surface: press?.surface }).catch(() => ({ isCopied: false })) : { isCopied: false }
      if (!r.isCopied) $.ui.toast(`Não deu para copiar o diff de ${caminho}`)
    },
    descartar: caminho => descartar($, ctx, caminho),
    parar: async key => {
      const a = agentes.find(a => vivo(a) && keyDeParar(a) === key)
      if (a) await parar($, a)
    },
    alternarTicket: id => update($, TICKETS_ABERTOS, l => (l.includes(id) ? l.filter(i => i !== id) : [...l, id])),
    alternarResumo: () => update($, RESUMO_ABERTO, aberto => !aberto),
    alternarPrompt: () => update($, PROMPT_ABERTO, aberto => !aberto),
    copiarPrompt: async press => {
      const r = grill?.linha ? await $.ui.copy({ text: grill.linha, surface: press?.surface }).catch(() => ({ isCopied: false })) : { isCopied: false }
      return $.ui.toast(r.isCopied ? 'Prompt copiado' : 'Não deu para copiar o prompt')
    },
    abrirTela: async () => {
      if (grill?.tela) await abrirTela($, grill.tela)
    },
    abrirHistorico: () => abrirHistorico($),
    clear: () => $.command.run({ command: 'clear' }),
    executar: async texto => (await $.prompt.fill({ text: texto })).isFilled || $.ui.toast('Não deu para colar o prompt'),
    changes: (key, texto, press) => noChanges($, ctx, key, texto, press),
    grill: (key, texto) => noGrillDoPainel($, key, texto),
  }
  const kit = primitivas(elementos, { visao, linhas, colunas }, acoes)
  // um renderer por aba, que recebe o corpo da visao e devolve a tela
  const corpo = visao.corpo
  if (!corpo) return abaRepouso(kit, { agora, comBarra: visao.barra != null })
  if (corpo.tipo === 'resumo') return abaResumo(kit, corpo, acoes)
  if (corpo.tipo === 'grill') return abaGrill(kit, corpo, acoes)
  if (corpo.tipo === 'uso') return abaUso(kit, corpo)
  if (corpo.tipo === 'execucao') return abaExecucao(kit, corpo, acoes)
  if (corpo.tipo === 'changes') return abaChanges(kit, corpo, acoes)
  return abaCodigo(kit, corpo, acoes)
}
