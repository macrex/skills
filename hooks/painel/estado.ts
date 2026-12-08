// O estado do painel: o tipo do $.state, o contexto das features e as chaves do $.store. Os atoms ficam no arquivo que os le: o validate so
// segue o atom declarado no mesmo arquivo do read e do update.

import type { EngineInterface, PluginState } from 'claude-code'
import type { Perguntas } from './dominio/grill-tela.ts'

export type Estado = PluginState['macrex-skills']

// O estado que cruza os hooks, fora do $.state: a raiz cria um a cada register e o passa as
// features; o hot reload roda o register de novo e o recomeca.
export type Contexto = {
  // o canal do grill na opcao do plugin (/config): no tela e no painel, o AskUserQuestion do grill vai
  // a grill-tela; no painel, a face dela e a aba Grill do painel Faz do herdr-app. O perguntar vale cli:
  // quem leva o grill a tela nele e a skill grill-tela, nao o plugin
  readonly canal: 'cli' | 'tela' | 'painel'
  // a pagina do grill que a queda do canal painel ja abriu no navegador: uma vez por endereco
  naPagina: string | null
  // os tiques do session.start, que o session.start seguinte cancela antes de ligar os dele: sem
  // isso, cada um somava mais um tique por segundo
  tiques: ReturnType<EngineInterface['clock']['every']>[]
  // o que so a sessao guarda, da que acaba pelo /clear ou pelo /resume para a nova
  herdado: (Pick<Estado, 'aba' | 'ticketsAbertos' | 'base' | 'codigo' | 'aberto' | 'arvore' | 'pastas' | 'filtro' | 'soAlterados' | 'uso' | 'agentes' | 'git' | 'vistaChanges' | 'mensagem' | 'mensagemIa' | 'emendar'> & { grill: string | undefined }) | null
  // o Limpar apertado: os marcos da leva ou do grill que saiu seguem sem recusa
  limpo: boolean
  // a /faz invocada, que o grilling seguinte consome
  noFaz: boolean
  // a rodada do grill que o AskUserQuestion publicou na grill-tela e devolveu sem esperar: o tique a
  // escuta ate a resposta ir ao agente; face, onde ela ficou para o usuario responder (a pagina ou o
  // painel Faz do herdr-app), que escolhe os textos da resposta
  // ponytail: vive no ctx, e o hot reload a perde; a resposta fica na pagina
  rodadaNaTela: { url: string; n: number; questions: Perguntas; textos: string[]; face: 'tela' | 'painel' } | null
  // a sessao num terminal do herdr-app: a pasta que ela divide com o mod painel-macrex de la, o
  // ultimo pedido rodado, a ultima arvore e os ultimos dados gravados, se o painel de la esta a vista
  // e a hora da ultima marca de sessao viva (sessao.json)
  herdr: { dir: string; ultimo: number; texto: string; dados: string; visivel: boolean; sessaoEm: number; fechadoEm: number; grafo?: string } | null
  // o refazer do diff e da arvore que a ferramenta nao espera (fora da aba Codigo): a rodada em
  // curso, e se outra ficou pendente
  refazendo: { pendente: boolean } | null
}

export const chave = (cwd: string) => `leva:${cwd}`
export const chaveDoHistorico = (cwd: string) => `levas:${cwd}`
export const chaveDoGrill = (cwd: string, id: string) => `grill:${cwd}:${id}`
// a chave de quando o grill era um por workspace, lida uma vez e trocada pela do id
export const chaveAntigaDoGrill = (cwd: string) => `grill:${cwd}`
export const GRILLS_POR_WORKSPACE = 10
