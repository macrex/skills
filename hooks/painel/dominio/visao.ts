// A visao do painel da leva: o estado ja lido entra, um objeto serializavel sai, com o cabecalho, as
// cinco abas, a barra de acao e o corpo da aba aberta. O pane a desenha em celulas e o mod do
// herdr-app a le do dados.json; os textos com regra de formato saem prontos, e ao lado vao o estado e
// a fracao de que cada desenho precisa para escolher cor e forma. Nada de largura nem de alinhamento:
// quem alinha e cada superficie. Toda acao leva a key do botao ou do campo que o pane desenha para o
// mesmo estado, e o clique volta so com ela. Puro.

import type { Arvore, AvisoDoGit, CodigoArquivo, CodigoBase, CommitAberto, Git, GitAberto, GitArquivo, GitCommit, Grill, GrillNoPainel, RodadaDaTela, FinalDaTela, QuestaoDaTela, Leva, LevaAgente, LevaHistorico, LevaItem, LevaMedida, LevaTicket, UsoDoLoop, VistaDoChanges } from '../../../types/index.d.ts'
import { haQuanto } from './git.ts'
import { grafoEmSvg } from './grafo.ts'
import { ABAS, TRILHO, FASES_COM_ITENS, DO_AGENTE } from './vocabulario.ts'
import type { Aba, Tokens } from './vocabulario.ts'
import { duracao, dolares, porcento, tokens, prevista, daMaquina, esperasDe, verdes, custoDoItem, tokensDoItem, custoDaFase, ateResetar, somar, total, nomeDa, modeloCurto } from './formato.ts'
import { alertas, vivo, semSaida, textoSemSaida, keyDeParar } from './alertas.ts'
import { semSkill, ehCurta, naTela, executadoPelaLeva } from './marcos.ts'
import { linhasDaArvore } from './arvore.ts'
import { pedacos, ateOTeto } from './diff.ts'
import { NAO_RESPOSTA, respDe, questaoAVista, adrMarcada, recomendada } from './grill-tela.ts'

// o estado do painel ja lido, campo a campo como o $.state o guarda (types/index.d.ts)
export type EntradaDaVisao = {
  // a aba do estado: um id fora das cinco (o de antes da atualizacao) cai na Resumo
  aba: string
  leva: Leva | null
  // o ultimo grill do workspace; o que a leva tirou da tela (fora) so a aba Grill mostra
  grill: Grill | null
  agentes: LevaAgente[]
  // as skills invocadas nesta sessao, que a marca da fase sem a skill confere
  skills: string[]
  historico: LevaHistorico[]
  base: CodigoBase | null
  // os arquivos que a sessao mudou (o diff contra a base)
  codigo: CodigoArquivo[]
  arvore: Arvore | null
  // as pastas abertas da arvore, com / no fim
  pastas: string[]
  // as pastas fechadas no So alterados, que as abre todas
  fechadas: string[]
  // o arquivo com o diff aberto na aba Codigo, um por vez
  aberto: string | null
  filtro: string
  // o So alterados escolhido; null, sem escolha: ligado quando a sessao ja mudou algum arquivo
  soAlterados: boolean | null
  // os ids dos tickets abertos na aba Execucao, que mostram as notas
  ticketsAbertos: string[]
  // o resumo da aba Grill expandido no completo
  resumoAberto: boolean
  // o Prompt da leva ja executada aberto no cartao dele
  promptAberto: boolean
  // o grill no painel em curso (o do grill desta janela), com a rodada aberta ou a tela final e o rascunho
  grillNoPainel: GrillNoPainel | null
  // por loop: 'sessao' para o principal, o agentId para cada sub-agente
  uso: Record<string, UsoDoLoop>
  medida: LevaMedida | null
  permissao: { ferramenta: string; agentId?: string; desde?: number } | null
  // a aba Changes (types/index.d.ts): o repositorio lido e o que o usuario escolheu nela
  git: Git | null
  // a de antes das abas da aba Git: a alteracoes vale os Arquivos, a commits vale o Historico
  vistaChanges: VistaDoChanges | 'alteracoes' | 'commits'
  abertoGit: GitAberto | null
  mensagem: string
  mensagemIa: boolean
  iaRodando: boolean
  emendar: boolean
  pushDepois: boolean
  refsGrupo: 'branches' | 'tags' | 'remotos' | null
  refMenu: string | null
  novaBranch: string | null
  novaDe: string | null
  mergeAberto: boolean
  gitRodando: string | null
  gitAviso: AvisoDoGit | null
  // o Historico: o commit aberto, o log de todas as branches e a busca
  commitAberto: CommitAberto | null
  commitsTodas: boolean
  commitsBusca: string
  // a raiz do workspace
  raiz: string
  agora: number
}

// um botao ou campo: a key que volta no clique e o texto dele
export type Acao = { key: string; rotulo: string }
// um campo de texto do grill no painel: a key que volta na digitacao, o valor e a dica. O dono muda
// quando o valor passa a ser de outra coisa (outra questao, depois de um envio) ou quando uma regra, e
// nao a digitacao, trocou o texto (a opcao que limpa a resposta propria, o Cancelar do ajuste): o campo
// do herdr-app troca o texto na hora, sem esperar o prazo da digitacao
export type Campo<K extends string = string> = { key: K; valor: string; placeholder: string; dono: string }
// uma barra de progresso: o texto pronto e quanto dela enche, de 0 a 1; acima, so nas previsoes,
// passou do previsto (a fracao para em 1)
export type Medidor = { texto: string; fracao: number; acima?: boolean }

export type Cabecalho = {
  // a linha de cima: Leva · <modo> · <branch>, ou Grill, ou Sessao sem nenhum dos dois
  sobre: string
  // o documento da leva, o pedido do grill, ou o nome do projeto
  titulo: string
  // o tempo total da leva ou do grill
  tempo?: string
  // a fase em curso (implement · em curso); fechada: nada mais corre (a leva fechada, o grill concluido)
  fase?: { texto: string; estado: 'em-curso' | 'fechada' }
}

// a barra de abas; selo: Execucao com os verdes de total, Changes com os arquivos que a sessao mudou
// (o git status inteiro vai no selo da vista Alteracoes)
export type AbaDaBarra = { id: Aba; nome: string; key: `aba:${Aba}`; selo?: string }

// a barra de acao: a acao da aba aberta ou, sem ela, o que mais pede o usuario; null, nada a pedir
export type BarraDeAcao =
  | null
  // o Prompt do fim do grill: o texto exato, o Clear (primeiro passo), o Executar (segundo) e, com a pagina aberta, o Grill na tela
  | { tipo: 'prompt'; texto: string; clear: Acao & { key: 'grill:clear' }; executar: Acao & { key: 'grill:colar' }; tela?: Acao & { key: 'tela:abrir' } }
  // o arquivo aberto na aba Codigo (nome, a ultima parte do caminho), com as linhas somadas e tiradas
  | { tipo: 'diff'; caminho: string; nome: string; mais: number; menos: number; copiar: Acao & { key: `diff:copiar:${string}` }; descartar: Acao & { key: `diff:descartar:${string}` } }
  // a rodada do grill no painel, na aba Grill: o Seguir no terminal, o Anterior e o Proxima, que na
  // ultima questao e o Revisar antes de enviar; na revisao, o Voltar as perguntas e o Enviar tudo ao agente
  | { tipo: 'rodada'; texto: string; terminal: Acao & { key: 'rodada:terminal' }; anterior?: Acao & { key: 'rodada:anterior' }; proxima?: Acao & { key: 'rodada:proxima' }; revisar?: Acao & { key: 'rodada:revisar' }; voltar?: Acao & { key: 'rodada:voltar' }; enviar?: Acao & { key: 'rodada:enviar' } }
  // a tela final do grill no painel, na aba Grill: o Confirmo o entendimento e o Ajustar; com o ajuste aberto, o campo dele, o Enviar ajuste e o Cancelar; erro, a recusa do ultimo envio
  | { tipo: 'final'; texto: string; confirmar?: Acao & { key: 'final:confirmar' }; ajustar?: Acao & { key: 'final:ajustar' }; ajuste?: Campo<'final:ajuste'>; enviar?: Acao & { key: 'final:enviar-ajuste' }; cancelar?: Acao & { key: 'final:cancelar' }; erro?: string }
  // o grill com pergunta, ou com a tela final, aguardando, fora da aba Grill; abrir leva a ela
  | { tipo: 'grill'; texto: string; abrir: Acao & { key: 'barra:grill' } }
  // o primeiro alerta; mais, quantos outros ha; parar, quando ele e de um agente vivo
  | { tipo: 'alerta'; texto: string; vermelho: boolean; mais: number; parar?: Acao & { key: `agente:parar:${string}` } }
  // a leva fechada sem o /cpv: so o aviso, quem o digita e o usuario
  | { tipo: 'cpv'; texto: string }
  // a aba Arquivos da aba Git: a mensagem do commit, o Escrever com IA (Refazer depois dela,
  // Escrevendo… enquanto ela escreve) e o Mais curta da escrita por ela, o Emendar, o Push logo em seguida e o Commit; sem o
  // que commitar, falta diz o que falta no lugar do Commit
  | {
      tipo: 'commit'
      mensagem: { key: 'changes:mensagem'; valor: string; placeholder: string }
      ia?: Acao & { key: 'changes:ia' }
      curta?: Acao & { key: 'changes:ia:curta' }
      iaTexto?: string
      emendar?: Acao & { key: 'changes:emendar'; ligado: boolean }
      // o Push logo depois do commit, no branch com nome
      pushDepois?: Acao & { key: 'changes:push-depois'; ligado: boolean }
      commit?: Acao & { key: 'changes:commit' }
      falta?: string
    }

// uma fase do trilho do Resumo; semSkill, a skill da fase que a sessao nao invocou (a marca !)
export type FaseDoTrilho = { id: string; nome: string; estado: 'cumprida' | 'em-curso' | 'falta'; tempo?: string; semSkill?: string }
// o portao de um ticket ou de um item: o estado e, em curso, se ele esta parado esperando
export type EstadoDoPortao = LevaTicket['estado'] | 'aguardando'

// um dos quatro blocos do Resumo, que leva a aba dele pela key. numero: a contagem do bloco, em destaque
// (3/5, 6); rotulo: o que ela conta (tickets verdes) ou, sem numero, o porque (sem leva, sem custo
// medido); vazio: sem nada a mostrar
export type BlocoDoResumo<A extends Aba> = { key: `resumo:${A}`; vazio: boolean; numero?: string; rotulo?: string }
export type Resumo = {
  tipo: 'resumo'
  fases: {
    trilho: FaseDoTrilho[]
    // fase 4 de 7 · implement ha 10m12s, ou leva fechada
    texto: string
    // destaque: a porcentagem do previsto (56% do previsto); texto: o tempo da maquina e o previsto da leva
    previsao?: Medidor & { destaque: string }
  }
  grill: BlocoDoResumo<'grill'> & { estado?: 'em-curso' | 'concluido'; texto?: string }
  // segmentos: o estado de cada ticket, na ordem; texto: o ticket em curso e os agentes vivos
  execucao: BlocoDoResumo<'execucao'> & { segmentos: LevaTicket['estado'][]; texto?: string }
  // texto: o total do projeto
  codigo: BlocoDoResumo<'codigo'> & { mais: number; menos: number; texto?: string }
  // numero: o custo; tokens: o total e os em cache, depois dele; a janela de 5 h e o contexto, cada um
  // com o nome (5 h, contexto) e a porcentagem no texto
  uso: BlocoDoResumo<'uso'> & { tokens?: TokensDoUso; janela?: Medidor & { nome: string }; contexto?: Medidor & { nome: string } }
  limpar: Acao & { key: 'painel:limpar' }
  // as ultimas levas, uma linha cada, so com a leva fechada
  historico?: string[]
}

// A rodada aberta do grill no painel, uma questao por vez: as opcoes (a marcada e a recomendada), a
// resposta propria, a nota, as tres nao-respostas (a ligada e a da questao) e a mensagem a parte, que
// nao fecha a rodada e chega ao agente com as respostas dela (o Enviar so com texto; enviada, depois de uma ir)
export type OpcaoDaRodada = Acao & { key: `rodada:opcao:${number}`; descricao?: string; previa?: string; recomendada: boolean; marcada: boolean }
// como esta a resposta de uma questao da rodada: a recomendada mantida, alterada pelo usuario (outra
// opcao ou a resposta propria), a recomendada de uma questao ainda nao aberta, ou uma nao-resposta
export type EstadoDaQuestao = 'mantida' | 'alterada' | 'a-ver' | 'nao'
// uma questao na faixa do topo da rodada: o numero, o tema (o rotulo), a da vez e o estado da resposta
export type QuestaoDaFaixa = Acao & { key: `rodada:ir:${number}`; n: number; atual: boolean; estado: EstadoDaQuestao; estadoTexto: string }
// uma linha da revisao antes do envio: o tema (o rotulo), a pergunta, a resposta e o estado; o clique volta a questao
export type LinhaDaRevisao = Acao & { key: `rodada:editar:${number}`; n: number; pergunta: string; resposta: string; estado: EstadoDaQuestao; estadoTexto: string }
// o que abre os campos da questao: a resposta propria, a nota e a mensagem a parte
export type AbrirCampo = Acao & { key: `rodada:abrir:${'propria' | 'nota' | 'texto'}`; ligado: boolean }
export type RodadaDaVisao = {
  n: number
  // a faixa com todas as questoes da rodada, que leva a qualquer uma
  questoes: QuestaoDaFaixa[]
  // a revisao aberta: o resumo e uma linha por questao; o Voltar e o Enviar ficam na barra de acao
  revisao?: { texto: string; linhas: LinhaDaRevisao[] }
  // os botoes que abrem os campos; o campo so aparece aberto, ou com texto
  abrir: AbrirCampo[]
  // questao 1 de 3
  progresso: string
  tema: string
  pergunta: string
  contexto?: string
  opcoes: OpcaoDaRodada[]
  propria: Campo<'rodada:propria'> & { aberto: boolean }
  nota: Campo<'rodada:nota'> & { aberto: boolean }
  nao: (Acao & { key: `rodada:nao:${string}`; ligada: boolean })[]
  aParte: { aberto: boolean; campo: Campo<'rodada:texto'>; enviar?: Acao & { key: 'rodada:enviar-texto' }; enviada?: string }
  // a recusa do ultimo envio
  erro?: string
}
// A tela final do grill no painel: por decisao, a escolha, de onde ela veio (recomendada aceita, ditada
// por voce, delegada ao agente), o motivo, as alternativas e a caixa Registrar como ADR; o campo do
// ajuste e a recusa do envio vao na barra de acao
export type FinalDaVisao = {
  // 6 decisoes: confirme, ou diga o que mudar
  texto: string
  linhas: { n: number; decisao: string; escolha: string; origem?: string; motivo?: string; alternativas?: string[]; adr: Acao & { key: `final:adr:${number}`; ligado: boolean } }[]
}
// estadoTexto, como no ticket: respondida, sem resposta, aguardando
export type PerguntaDaVisao = { tema: string; pergunta: string; estado: 'respondida' | 'sem-resposta' | 'aguardando'; estadoTexto: string; resposta?: string }
export type GrillDaVisao = {
  tipo: 'grill'
  historico: Acao & { key: 'grill:historico' }
  // sem grill, ou com o grill ainda sem pergunta, o texto do vazio
  vazio?: string
  // null: nenhum grill neste workspace
  grill: null | {
    pedido: string
    estado: 'em-curso' | 'concluido'
    // concluido ou em curso
    estadoTexto: string
    tempo: string
    // 5 de 5 respondidas
    respondidasTexto: string
    perguntas: PerguntaDaVisao[]
    // o documento do entendimento gravado
    entendimento?: string
    // o resumo que o agente escreveu: o do fechamento da leva deste grill, que soma o que ela fez, ou
    // o do entendimento; o texto e o curto ou, expandido, o completo, e o alternar so vem com o completo
    resumo?: { daLeva: boolean; texto: string; expandido: boolean; alternar?: Acao & { key: 'grill:resumo' } }
    // a rodada aberta do grill no painel, ou a tela final dele, respondidas aqui
    rodada?: RodadaDaVisao
    final?: FinalDaVisao
    // a pagina do grill na grill-tela, enquanto o Prompt nao esta na barra: com ele, o Grill na tela
    // vai na barra de acao, e a key nunca entra duas vezes na mesma arvore
    tela?: Acao & { key: 'tela:abrir' }
    // o Prompt da leva ja executada, fora da barra: o estado, o texto (so aberto), o Ver, o Copiar e o
    // Executar de novo, que o cola na caixa como o Executar da barra
    prompt?: { texto: string; estadoTexto: string; aberto: boolean; alternar: Acao & { key: 'grill:prompt' }; copiar: Acao & { key: 'grill:copiar-prompt' }; executar: Acao & { key: 'grill:colar' } }
  }
}

// o agente de um ticket ou fora deles: o modelo, curto (sem o claude-), o estado, o tempo, o Parar no
// vivo (so na primeira vez que a key dele entra na visao: o do alerta da barra de acao e o do ticket
// de antes ja o trazem) e, rodando sem ferramenta, ha quanto
export type AgenteDaVisao = { nome: string; modelo: string; estado: LevaAgente['estado']; estadoTexto: string; tempo: string; parar?: Acao & { key: `agente:parar:${string}` }; semSaida?: string }
export type TicketDaVisao = {
  id: string
  titulo: string
  // abre e fecha as notas
  key: `ticket:${string}`
  aberto: boolean
  estado: EstadoDoPortao
  // pendente, em curso, aguardando, verde, vermelho
  estadoTexto: string
  // 14/14 testes; 1 reparo. So com o portao fechado: o ticket que recomeca guarda os de antes
  testes?: string
  reparos?: string
  // o tempo da maquina, o previsto (≈4m) e os dois juntos com a porcentagem
  tempo?: string
  previsto?: string
  contra?: Medidor
  custo?: string
  // o total de tokens do ticket, com a unidade (412,0k tokens); sem medida, ausente
  tokens?: string
  agente?: AgenteDaVisao
  // so no ticket aberto: as notas ou, sem elas ainda, o texto do vazio
  notas?: string
  semNotas?: string
}
// o passo de uma fase e a conciliacao de uma onda; estadoTexto, como no ticket: em curso, aguardando, verde, vermelho;
// tokens, como no ticket
export type ItemDaVisao = { titulo: string; estado: EstadoDoPortao; estadoTexto: string; detalhe?: string; tempo?: string; custo?: string; tokens?: string }
export type Execucao = {
  tipo: 'execucao'
  // sem leva, o texto do vazio, e o resto fica sem nada
  vazio?: string
  // 3 de 5 tickets verdes
  verdes: string
  previsao?: Medidor
  // a leva sem tickets publicados ainda: o texto que o diz
  semTickets?: string
  // nome: Onda <n>, ou Tickets, sem onda; conciliacao, o item Conciliacao <n> da onda
  ondas: { nome: string; tickets: TicketDaVisao[]; conciliacao?: ItemDaVisao }[]
  // os agentes da leva que nenhum ticket mostra: os vivos e os 5 ultimos que pararam
  fora: AgenteDaVisao[]
  // Revisao, Correcoes e Qualidade, e os itens do implement que nenhuma onda mostra: so as que tem
  // itens, com o custo da fase e o total de tokens dela (460,5k tokens), que soma os itens que rodaram juntos
  fases: { fase: string; nome: string; custo?: string; tokens?: string; itens: ItemDaVisao[] }[]
}

// uma linha da arvore: a pasta abre e fecha pela key (no So alterados ela vem sempre aberta e sem key:
// e so texto); o arquivo com diff abre o diff pela key, e o aberto traz o diff em pedacos (sem
// nenhum, o binario, o semDiff o diz)
export type LinhaDoCodigo = {
  caminho: string
  nome: string
  nivel: number
  pasta: boolean
  key?: `no:${string}`
  aberta?: boolean
  // a pasta fechada com algum arquivo novo ou alterado dentro
  mexida?: boolean
  // N novo, M alterado, ✓ mudado na sessao e ja commitado
  marca?: 'N' | 'M' | '✓'
  mais?: number
  menos?: number
  aberto?: boolean
  diff?: string[]
  // o diff passou do teto de linhas: quantas ficaram de fora, e que o Copiar diff leva o patch inteiro
  diffCortado?: string
  semDiff?: string
}
export type Codigo = {
  tipo: 'codigo'
  repositorio: string
  // a sessao fora de um repositorio git: sem arvore nem diff
  semGit: boolean
  // 6 alterados de 214 arquivos; sem a base do diff, 214 arquivos e o porque de nao haver alterados
  alteradosTexto: string
  mais: number
  menos: number
  filtro: { key: 'arvore:filtro'; valor: string; placeholder: string }
  soAlterados: Acao & { key: 'arvore:alterados'; ligado: boolean }
  linhas: LinhaDoCodigo[]
  // sem linhas, o porque
  vazio?: string
  // a troca de vista da aba Changes, que traz esta como Arvore (a Files), com o topo do Git; sem ela, a
  // leva em curso, que trava o Changes, e travada diz o porque
  vistas?: VistaDaBarra[]
  branch?: TopoDoGit
  travada?: string
}

// as abas da aba Git: Historico (com os commits por enviar), Arquivos (com os arquivos por commitar),
// Files (a Arvore) e Worktrees (com o numero das que nao sao a principal)
export type VistaDaBarra = Acao & { key: `changes:vista:${VistaDoChanges}`; ligada: boolean; selo?: string }
// um arquivo de um lado do commit: a caixa (Por, no de fora; Tirar, no de dentro), o nome, que abre o
// diff embaixo dele, um por vez, e o Descartar, que desfaz a mudanca dele naquele lado sem abrir o diff;
// o aberto traz o diff em pedacos e o Copiar diff
export type ArquivoDoChanges = {
  caminho: string
  lado: GitArquivo['lado']
  // a pasta (com / no fim, ou vazia) e o nome
  dir: string
  nome: string
  marca: GitArquivo['marca']
  mais: number
  menos: number
  caixa: Acao & { key: `changes:por:${string}` | `changes:tirar:${string}` }
  key: `changes:abrir:${GitArquivo['lado']}:${string}`
  // ja estava mudado quando a sessao comecou
  antes?: boolean
  aberto: boolean
  diff?: string[]
  diffCortado?: string
  semDiff?: string
  copiar?: Acao & { key: `changes:copiar:${string}` }
  descartar: Acao & { key: `changes:descartar:${GitArquivo['lado']}:${string}` }
}
export type SecaoDoChanges = { titulo: string; lado: GitArquivo['lado']; n: number; mais: number; menos: number; todos?: Acao & { key: 'changes:por-todos' | 'changes:tirar-todos' }; vazio?: string; arquivos: ArquivoDoChanges[] }
// uma worktree na vista Worktrees: o nome (principal, ou o da pasta), o branch, o estado (limpa, 3
// alterados, a pasta sumida) e o Copiar caminho; na que nao e a principal, a da sessao nem a sumida, o
// Remover e, so na limpa com branch, o Checkout, que traz o branch dela para a da sessao; a sumida traz
// o Limpar registro, o git worktree prune
export type WorktreeDaVisao = {
  nome: string
  caminho: string
  branch: string
  estado: string
  atual: boolean
  sumida: boolean
  copiar: Acao & { key: `changes:wt-copiar:${string}` }
  checkout?: Acao & { key: `changes:wt-checkout:${string}` }
  remover?: Acao & { key: `changes:wt-remover:${string}` }
  limpar?: Acao & { key: 'changes:wt-prune' }
}
// a barra de acoes da aba Git: Commit (leva aos Arquivos), Pull, Push, Fetch, Branch e Merge; o selo
// conta os arquivos por commitar, os commits por baixar e os por enviar; rodando, a acao do git em curso,
// que troca o rotulo (Pull…) e tira o selo
export type FerramentaDoGit = Acao & { key: 'changes:ir-commit' | 'changes:pull' | 'changes:push' | 'changes:fetch' | 'changes:nova' | 'changes:merge'; selo?: string; rodando: boolean }
export type GrupoDeRefs = 'branches' | 'tags' | 'remotos'
// um branch, tag ou remoto do grupo aberto: o clique (e o botao direito, no herdr-app) abre o menu dele,
// com o Checkout, o Merge na atual e o Nova branch a partir dele; texto, quanto o branch local tem por
// baixar e por enviar (40↓ 1↑), do ultimo Fetch
export type RefDoGit = { key: `changes:ref:${string}`; nome: string; atual: boolean; texto?: string; menu?: (Acao & { key: `changes:checkout:${string}` | `changes:merge-de:${string}` | `changes:nova-de:${string}` })[] }
// o topo de todas as abas da aba Git: o branch atual com o upstream, a barra de acoes, o aviso da
// ultima acao (o conflito do merge traz o Resolver com IA, e o pedido enviado fica embaixo), o
// formulario da branch nova (de onde ela sai), a escolha do merge e os grupos Branches, Tags e Remotos
export type TopoDoGit = {
  nome: string
  upstream?: string
  frenteAtras?: string
  ferramentas: FerramentaDoGit[]
  aviso?: {
    tipo: AvisoDoGit['tipo']
    titulo: string
    texto: string
    fechar: Acao & { key: 'changes:aviso' }
    ia?: Acao & { key: 'changes:ia-conflito' }
    enviado?: { titulo: string; texto: string; pedido: string }
  }
  nova?: { campo: { key: 'changes:nova:nome'; valor: string; placeholder: string }; de: string; criar: Acao & { key: 'changes:criar' }; cancelar: Acao & { key: 'changes:nova' } }
  merge?: { texto: string; opcoes: (Acao & { key: `changes:merge-de:${string}` })[]; cancelar: Acao & { key: 'changes:merge' } }
  grupos: (Acao & { key: `changes:grupo:${GrupoDeRefs}`; n: number; aberto: boolean })[]
  refs: RefDoGit[]
}
// uma linha da lista do Historico: o desenho do grafo (e as linhas so de ligacao antes dela), o hash,
// o assunto, os branches e tags que apontam para ele, o autor, ha quanto, se falta enviar e se e o aberto
export type LinhaDoCommit = { key: `changes:ver:${string}`; hash: string; grafo: string; antes: string[]; assunto: string; refs: RefDoCommit[]; autor: string; quando: string; head: boolean; porEnviar: boolean; aberto: boolean }
// um ref que aponta para o commit, com o tipo que da a cor do selo: o branch atual, outro local, um remoto ou uma tag (o nome sem o tag:)
export type RefDoCommit = { nome: string; tipo: 'atual' | 'local' | 'remoto' | 'tag' }
// um arquivo do commit aberto: o nome abre o diff dele embaixo, um por vez
export type ArquivoDoCommit = { key: `changes:ver-arquivo:${string}`; caminho: string; dir: string; nome: string; marca: GitArquivo['marca']; mais: number; menos: number; aberto: boolean; diff?: string[]; semDiff?: string }
// o commit aberto: o hash inteiro, os pais, o autor, quando, os refs, o assunto e o corpo da mensagem,
// os arquivos, o Copiar hash e, no do HEAD ainda nao enviado, o Desfazer
export type DetalheDoCommit = { hash: string; pais: string; autor: string; quando: string; refs: string; assunto: string; corpo?: string; arquivos: ArquivoDoCommit[]; copiar: Acao & { key: 'changes:copiar-hash' }; desfazer?: Acao & { key: 'changes:desfazer' } }
export type Changes = {
  tipo: 'changes'
  vista: 'historico' | 'arquivos' | 'worktrees'
  vistas: VistaDaBarra[]
  // no Historico: o Todas as branches, a busca e os commits do grafo; aberto um commit, o detalhe dele
  filtros?: { todas: Acao & { key: 'changes:todas'; ligado: boolean }; busca: Campo<'changes:busca'> }
  commits: LinhaDoCommit[]
  // o grafo dos commits em SVG (grafo.ts), sem a busca: o arquivo em que a sessao o grava ao lado do
  // dados.json, a largura e a altura de cada linha; o svg nao vai ao dados.json
  grafo?: { svg: string; arquivo: string; largura: number; linha: number }
  commit?: DetalheDoCommit
  // na vista Worktrees, as do repositorio, a principal primeiro
  worktrees: WorktreeDaVisao[]
  repositorio: string
  // o topo do Git; sem git, nao vem
  branch?: TopoDoGit
  // nos Arquivos: No commit e Fora do commit
  secoes: SecaoDoChanges[]
  // sem git, ou sem nada a mostrar, o porque
  vazio?: string
}
export type Uso = {
  tipo: 'uso'
  tokens: string
  // desde o inicio da leva, ou da sessao
  tokensDesde: string
  // Custo da leva, ou da sessao; texto: 3 modelos · 6 agentes
  custo?: { titulo: string; valor: string; texto: string }
  // os em cache e a parte deles no total (1,8M em cache · 95%), embaixo do total de tokens
  cache?: string
  // a janela de 5 h (reinicio: reseta em 2h14) e o contexto, cada um com o nome
  janela?: Medidor & { nome: string; reinicio?: string }
  contexto?: Medidor & { nome: string }
  // o modelo, curto como o do agente; parte: a parte dos tokens do modelo
  modelos: { modelo: string; parte: Medidor; entrada: string; saida: string; cache: string }[]
  agentes: { nome: string; modelo: string; tokens: string }[]
  // nenhum turno terminou ainda
  vazio?: string
}

export type Visao = {
  v: 1
  aba: Aba
  cabecalho: Cabecalho
  abas: AbaDaBarra[]
  barra: BarraDeAcao
  // sem leva nem grill, na aba Resumo: o Claude dormindo no lugar do corpo, que vem null
  repouso: boolean
  corpo: Resumo | GrillDaVisao | Execucao | Codigo | Changes | Uso | null
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
// o Grill na tela, na barra (com o Prompt) ou no corpo da aba Grill (sem ele): nunca nos dois
const GRILL_NA_TELA = { key: 'tela:abrir' as const, rotulo: 'Grill na tela' }
// a barra de uma porcentagem: o texto dela e a fracao, que para em 1
const medidor = (p: number): Medidor => ({ texto: porcento(p), fracao: Math.min(1, p / 100) })
// as linhas somadas e tiradas de todos os arquivos que a sessao mudou
const somadas = (arquivos: { mais: number; menos: number }[]) => ({ mais: arquivos.reduce((n, a) => n + a.mais, 0), menos: arquivos.reduce((n, a) => n + a.menos, 0) })
// o que se le de um grill: se o entendimento ja o fechou, o tempo dele e quantas perguntas tem resposta
const contaDoGrill = (g: Grill, agora: number) => ({ concluido: g.documento != null, tempo: duracao((g.fim ?? agora) - g.inicio), respondidas: g.perguntas.filter(p => p.resposta != null).length })
// a previsao contra o tempo da maquina, em duas partes que cada lugar junta do seu jeito: a
// porcentagem (52%) e o tempo (12m58s de ≈25m)
function contraPrevisto(previsao: number, real: number) {
  const pct = Math.round((real / (previsao * 60000)) * 100)
  return { pct: `${pct}%`, tempo: `${duracao(real)} de ≈${prevista(previsao)}`, fracao: Math.min(1, real / (previsao * 60000)), acima: pct > 100 }
}
const naAba = (aba: string): Aba => (aba in ABAS ? (aba as Aba) : 'resumo')
// a vista guardada de antes das abas da aba Git: a alteracoes cai nos Arquivos, a commits no Historico
// A Files (a arvore) esta desativada, a pedido do usuario: a guardada nela cai no Historico. Para
// voltar, tire o arvore daqui, descomente a Files em vistas() e leia a arvore sempre no refazer (nucleo.ts)
const vistaDe = (v: EntradaDaVisao['vistaChanges']): VistaDoChanges => (v === 'alteracoes' ? 'arquivos' : v === 'commits' || v === 'arvore' ? 'historico' : v)
// o commit do HEAD: o que o %D marca; sem a marca (o log de antes do grafo), o primeiro
const headDe = (git: Git) => git.commits.find(c => c.head) ?? (git.commits.some(c => c.refs) ? undefined : git.commits[0])
// os tokens de todos os loops: o total, os em cache (o lido e o escrito, como a coluna cache da aba Uso)
// e a parte deles no total. Sem turno medido, nada
export type TokensDoUso = { total: string; cache: string; parteCache: string }
function tokensDoUso(uso: Record<string, UsoDoLoop>): TokensDoUso | undefined {
  const loops = Object.values(uso)
  if (loops.length === 0) return undefined
  const tudo = loops.reduce((n, u) => n + total(u), 0)
  const cache = loops.reduce((n, u) => n + u.cache_read_input_tokens + u.cache_creation_input_tokens, 0)
  return { total: tokens(tudo), cache: tokens(cache), parteCache: porcento(tudo ? Math.round((cache / tudo) * 100) : 0) }
}

export function visao(entrada: EntradaDaVisao): Visao {
  // a leva fechada antes do grill em curso e a de antes: o painel fala do grill, sem os tickets dela
  const deAntes = entrada.leva?.fechada && naTela(entrada.grill) && entrada.leva.inicio! < entrada.grill!.inicio!
  const e = deAntes ? { ...entrada, leva: null } : entrada
  const { leva } = e
  // o grill na tela: o que o inicio da leva nao tirou; sem leva, o ultimo
  const grill = leva ? naTela(e.grill) : e.grill
  const aba = naAba(e.aba)
  const repouso = aba === 'resumo' && !grill && !leva
  // o corpo da aba Changes sai antes da barra: ela so fala do arquivo aberto que ele mostra. A leva em
  // curso trava o Changes (ela comita sozinha no fechamento): so a Arvore, com o diff da sessao
  const travada = Boolean(leva && !leva.fechada)
  const vista = travada ? 'arvore' : vistaDe(e.vistaChanges)
  const doCodigo = aba === 'codigo' ? (vista === 'arvore' ? { ...codigo(e), ...(travada ? { travada: 'a leva em curso comita sozinha no fechamento: escolher, commitar e trocar de branch voltam quando ela fechar' } : { vistas: vistas(e), ...(e.git && !e.git.semGit && { branch: topoDoGit(e, e.git) }) }) } : changes(e, vista)) : null
  const corpos = { resumo, grill: grillDaVisao, execucao, codigo: () => doCodigo!, uso }
  const daBarra = barra(e, aba, grill, doCodigo)
  return {
    v: 1,
    aba,
    cabecalho: cabecalho(e, grill),
    abas: Object.entries(ABAS).map(([id, nome]) => {
      const porCommitar = e.codigo.length - commitados(e).size
      const selo = id === 'execucao' && leva && leva.tickets.length > 0 ? `${verdes(leva)}/${leva.tickets.length}` : id === 'codigo' && porCommitar > 0 ? String(porCommitar) : undefined
      return { id: id as Aba, nome, key: `aba:${id as Aba}`, ...(selo && { selo }) }
    }),
    barra: daBarra,
    repouso,
    corpo: repouso ? null : corpos[aba](e, grill, daBarra),
  }
}

function cabecalho(e: EntradaDaVisao, grill: Grill | null): Cabecalho {
  const { leva, agora } = e
  if (grill) {
    const { concluido, tempo } = contaDoGrill(grill, agora)
    return { sobre: 'Grill', titulo: grill.pedido, tempo, fase: { texto: `grill · ${concluido ? 'concluído' : 'em curso'}`, estado: concluido ? 'fechada' : 'em-curso' } }
  }
  if (!leva) return { sobre: 'Sessão', titulo: nomeDa(e.raiz) }
  // fechada, o cabecalho diz se o /cpv ja rodou; que ele falta, quem avisa e a barra
  const fase = leva.fechada ? { texto: leva.cpv == null ? 'leva fechada' : 'leva fechada · /cpv rodou', estado: 'fechada' as const } : { texto: `${TRILHO[leva.fase] ?? leva.fase} · em curso`, estado: 'em-curso' as const }
  return {
    sobre: ['Leva', leva.modo, leva.branch].filter(Boolean).join(' · '),
    titulo: leva.documento,
    ...(leva.inicio != null && { tempo: duracao((leva.fim ?? agora) - leva.inicio) }),
    fase,
  }
}

// A barra de acao: a da aba aberta (na Grill, a rodada ou a tela final do grill no painel e, sem
// elas, o Prompt; o commit nos Arquivos do Git; o arquivo aberto na Codigo); sem ela, nesta ordem, o
// Prompt que a leva ainda nao tirou da tela (so no Resumo), o grill aguardando a resposta ou o sim da tela final, o
// primeiro alerta e a leva fechada sem o /cpv
function barra(e: EntradaDaVisao, aba: Aba, grill: Grill | null, doCodigo: Codigo | Changes | null): BarraDeAcao {
  const prompt = (g: Grill): BarraDeAcao => ({
    tipo: 'prompt',
    texto: g.linha!,
    clear: { key: 'grill:clear', rotulo: 'Clear' },
    executar: { key: 'grill:colar', rotulo: 'Executar' },
    ...(g.tela && { tela: GRILL_NA_TELA }),
  })
  if (aba === 'grill' && e.grillNoPainel?.rodada) return barraDaRodada(e.grillNoPainel, e.grillNoPainel.rodada)
  if (aba === 'grill' && e.grillNoPainel?.final) return barraDaFinal(e.grillNoPainel, e.grillNoPainel.final)
  // executado, o Prompt sai da barra para o cartao do corpo da aba
  if (aba === 'grill' && e.grill?.linha && !executadoPelaLeva(e.leva, e.grill)) return prompt(e.grill)
  // o Git: o commit nos Arquivos; o Push e da barra de acoes do topo
  const doChanges = doCodigo?.tipo === 'changes' && e.git && !e.git.semGit && doCodigo.vista === 'arquivos' ? composer(e, e.git) : null
  if (doChanges) return doChanges
  // so o aberto que o corpo da aba mostra: o que o filtro ou a pasta fechada escondeu nao tem barra
  const arquivo = doCodigo?.tipo === 'codigo' && doCodigo.linhas.some(l => l.aberto) && e.codigo.find(a => a.caminho === e.aberto)
  if (arquivo) {
    const c = arquivo.caminho
    return { tipo: 'diff', caminho: c, nome: nomeDa(c), mais: arquivo.mais, menos: arquivo.menos, copiar: { key: `diff:copiar:${c}`, rotulo: 'Copiar diff' }, descartar: { key: `diff:descartar:${c}`, rotulo: 'Descartar' } }
  }
  // fora da aba Grill, o Prompt ainda nao executado so no Resumo: nas outras abas ele nao ocupa a barra
  if (aba === 'resumo' && grill?.linha) return prompt(grill)
  const aguardando = aba !== 'grill' && grill && grill.documento == null && grill.perguntas.find(p => p.resposta == null)
  const espera = aguardando ? `o grill aguarda a sua resposta · ${aguardando.tema}` : aba !== 'grill' && e.grillNoPainel?.final ? 'o grill aguarda o seu sim · tela final' : null
  if (espera) return { tipo: 'grill', texto: espera, abrir: { key: 'barra:grill', rotulo: 'Abrir Grill' } }
  const [primeiro, ...outros] = alertas({ leva: e.leva, agentes: e.agentes, permissao: e.permissao, agora: e.agora })
  if (primeiro) {
    const { agente } = primeiro
    return {
      tipo: 'alerta',
      texto: primeiro.texto,
      vermelho: Boolean(primeiro.vermelho),
      mais: outros.length,
      ...(agente && vivo(agente) && { parar: { key: keyDeParar(agente), rotulo: 'Parar' } }),
    }
  }
  if (e.leva?.fechada && e.leva.cpv == null) return { tipo: 'cpv', texto: 'leva fechada, falta o /cpv' }
  return null
}

// o tempo de uma fase: da entrada dela ate a entrada seguinte, ou ate agora (o fim, se fechada)
function tempoDaFase(leva: Leva, f: string, agora: number) {
  const entradas = leva.entradas ?? {}
  const desde = entradas[f]
  if (desde == null) return undefined
  return duracao(Math.min(leva.fim ?? agora, ...Object.values(entradas).filter(t => t > desde)) - desde)
}
// a previsao da leva: a porcentagem do previsto em destaque e, no texto, o tempo da maquina contra o previsto
const previsaoDaLeva = (leva: Leva, agora: number) => {
  const real = daMaquina(leva.inicio, leva.fim ?? agora, esperasDe(leva, agora))
  if (leva.previsao == null || real == null) return undefined
  const { pct, tempo, ...medidor } = contraPrevisto(leva.previsao, real)
  return { destaque: `${pct} do previsto`, texto: tempo, ...medidor }
}

function resumo(e: EntradaDaVisao, grill: Grill | null): Resumo {
  const { agora } = e
  // o grill na tela toma o Resumo: ele e a fase em curso, e os outros blocos ficam vazios
  const leva = grill ? null : e.leva
  const fases = Object.keys(TRILHO).filter(f => !leva || !ehCurta(leva) || !['spec', 'tickets'].includes(f))
  const doGrill = grill ?? (leva && e.grill?.documento === leva.documento ? e.grill : null)
  const lido = doGrill && contaDoGrill(doGrill, agora)
  const trilho: FaseDoTrilho[] = fases.map(f => {
    if (f === 'grill') return { id: f, nome: TRILHO[f]!, estado: !lido ? 'falta' : lido.concluido ? 'cumprida' : 'em-curso', ...(lido && { tempo: lido.tempo }) }
    if (!leva || !leva.fases.includes(f)) return { id: f, nome: TRILHO[f]!, estado: 'falta' }
    const falta = semSkill(f, e.skills)
    const tempo = tempoDaFase(leva, f, agora)
    return { id: f, nome: TRILHO[f]!, estado: f === leva.fase && !leva.fechada ? 'em-curso' : 'cumprida', ...(tempo && { tempo }), ...(falta && { semSkill: falta }) }
  })
  const emCurso = trilho.findIndex(f => f.estado === 'em-curso')
  // a fase em curso fora do trilho e o fechamento, que a /faz marca antes do marco que fecha a leva
  const texto = leva?.fechada
    ? 'leva fechada'
    : emCurso >= 0
      ? `fase ${emCurso + 1} de ${fases.length} · ${trilho[emCurso]!.nome} há ${trilho[emCurso]!.tempo ?? duracao(0)}`
      : leva
        ? `${leva.fase} há ${tempoDaFase(leva, leva.fase, agora) ?? duracao(0)}`
        : 'nenhuma fase em curso'
  const blocoGrill: Resumo['grill'] = lido
    ? { key: 'resumo:grill', vazio: false, numero: `${lido.respondidas}/${doGrill!.perguntas.length}`, rotulo: 'respondidas', estado: lido.concluido ? 'concluido' : 'em-curso', texto: `${lido.concluido ? 'concluído em' : 'em curso há'} ${lido.tempo}` }
    : { key: 'resumo:grill', vazio: true, rotulo: 'sem grill' }
  const agentes = e.agentes.filter(a => !a.foraDaLeva)
  const vivos = agentes.filter(vivo).length
  const ticketsEmCurso = leva?.tickets.filter(t => t.estado === 'em-curso').map(t => t.id) ?? []
  const execucaoTexto = [ticketsEmCurso.length > 0 && `${ticketsEmCurso.join(', ')} em curso`, vivos > 0 && plural(vivos, 'agente vivo', 'agentes vivos')].filter(Boolean).join(' · ')
  const m = e.medida
  const previsao = leva && previsaoDaLeva(leva, agora)
  return {
    tipo: 'resumo',
    fases: { trilho, texto, ...(previsao && { previsao }) },
    grill: blocoGrill,
    execucao: leva
      ? { key: 'resumo:execucao', vazio: false, numero: `${verdes(leva)}/${leva.tickets.length}`, rotulo: 'tickets verdes', segmentos: leva.tickets.map(t => t.estado), ...(execucaoTexto && { texto: execucaoTexto }) }
      : { key: 'resumo:execucao', vazio: true, rotulo: 'sem leva', segmentos: [] },
    codigo: leva
      ? { key: 'resumo:codigo', vazio: false, numero: String(e.codigo.length), rotulo: e.codigo.length === 1 ? 'arquivo alterado' : 'arquivos alterados', ...somadas(e.codigo), ...(e.arvore && !e.arvore.semGit && { texto: `de ${e.arvore.arquivos.length} no projeto` }) }
      : { key: 'resumo:codigo', vazio: true, rotulo: 'sem leva', mais: 0, menos: 0 },
    uso: leva
      ? {
          key: 'resumo:uso',
          vazio: false,
          // so o custo da leva, como na aba Uso: o da sessao inteira (a medida) nao e o dela
          ...(leva.custo != null ? { numero: dolares(leva.custo) } : { rotulo: 'sem custo medido' }),
          ...(tokensDoUso(e.uso) && { tokens: tokensDoUso(e.uso) }),
          ...(m?.janela && { janela: { nome: '5 h', ...medidor(m.janela.percentUsed) } }),
          ...(m?.contexto != null && { contexto: { nome: 'contexto', ...medidor(m.contexto) } }),
        }
      : { key: 'resumo:uso', vazio: true, rotulo: 'sem leva' },
    limpar: { key: 'painel:limpar', rotulo: 'Limpar painel' },
    ...(leva?.fechada && e.historico.length > 0 && { historico: e.historico.map(passada) }),
  }
}

// uma leva do historico numa linha
function passada(l: LevaHistorico) {
  const reparos = l.tickets.reduce((soma, t) => soma + (t.reparos ?? 0), 0)
  const total = l.inicio != null && l.fim != null && `total ${duracao(l.fim - l.inicio)}`
  return [l.documento, total, l.custo != null && dolares(l.custo), l.modo, `${verdes(l)}/${l.tickets.length} verdes`, `reparos ${reparos}`, ...(l.modelos ?? [])].filter(Boolean).join(' · ')
}

const DA_PERGUNTA = { respondida: 'respondida', 'sem-resposta': 'sem resposta', aguardando: 'aguardando' } as const

function barraDaRodada(p: GrillNoPainel, rodada: RodadaDaTela): BarraDeAcao {
  const { i, total } = questaoAVista(rodada, p.questao)
  const terminal = { key: 'rodada:terminal' as const, rotulo: 'Seguir no terminal' }
  if (p.revisao) {
    const alteradas = rodada.questoes.filter((q, j) => estadoDaQuestao(p, q, j).estado === 'alterada').length
    return { tipo: 'rodada', texto: `rodada ${rodada.rodada} · revisão · ${plural(alteradas, 'alterada', 'alteradas')} por você`, terminal, voltar: { key: 'rodada:voltar', rotulo: 'Voltar às perguntas' }, enviar: { key: 'rodada:enviar', rotulo: 'Enviar tudo ao agente' } }
  }
  return {
    tipo: 'rodada',
    texto: `rodada ${rodada.rodada} · questão ${i + 1} de ${total}`,
    terminal,
    ...(i > 0 && { anterior: { key: 'rodada:anterior', rotulo: 'Anterior' } }),
    ...(i < total - 1 ? { proxima: { key: 'rodada:proxima', rotulo: 'Próxima' } } : { revisar: { key: 'rodada:revisar', rotulo: 'Revisar antes de enviar' } }),
  }
}
// a resposta de uma questao da rodada, como a faixa e a revisao a mostram
const ESTADO_DA_QUESTAO = { mantida: '★ mantida', alterada: '✎ alterada', 'a-ver': '★ a ver' } as const
function estadoDaQuestao(p: GrillNoPainel, q: QuestaoDaTela, j: number): { estado: EstadoDaQuestao; estadoTexto: string; resposta: string } {
  const a = respDe(p.resp, q)
  if (a.nao) return { estado: 'nao', estadoTexto: `· ${NAO_RESPOSTA[a.nao] ?? a.nao}`, resposta: NAO_RESPOSTA[a.nao] ?? a.nao }
  const resposta = a.propria.trim() || q.opcoes[a.opcao ?? 0]?.rotulo || ''
  const estado = a.propria.trim() || a.opcao !== recomendada(q) ? 'alterada' : j > (p.vistas ?? 0) ? 'a-ver' : 'mantida'
  return { estado, estadoTexto: ESTADO_DA_QUESTAO[estado], resposta }
}
// de onde veio a escolha de uma decisao, nos textos da pagina da grill-tela
const ORIGEM: Record<string, string> = { aceitou: 'recomendada aceita', ditou: 'ditada por você', agente: 'delegada ao agente' }
const marcadasDe = (p: GrillNoPainel, final: FinalDaTela) => final.tabela.filter((_, i) => adrMarcada(p, final, i)).length
function barraDaFinal(p: GrillNoPainel, final: FinalDaTela): BarraDeAcao {
  const adrs = marcadasDe(p, final)
  return {
    tipo: 'final',
    texto: `tela final · ${plural(final.tabela.length, 'decisão', 'decisões')} · ${adrs === 0 ? 'nenhuma' : adrs} como ADR`,
    ...(p.ajuste == null
      ? { confirmar: { key: 'final:confirmar', rotulo: 'Confirmo o entendimento' }, ajustar: { key: 'final:ajustar', rotulo: 'Ajustar' } }
      : {
          // o dono: a versao da final (a republicada recomeca o campo) e as trocas (o Cancelar limpa o texto)
          ajuste: { key: 'final:ajuste', valor: p.ajuste, placeholder: 'o que precisa mudar?', dono: `${p.versao ?? 0}:${p.trocas}` },
          enviar: { key: 'final:enviar-ajuste', rotulo: 'Enviar ajuste' },
          cancelar: { key: 'final:cancelar', rotulo: 'Cancelar' },
        }),
    ...(p.erro && { erro: p.erro }),
  }
}
function finalDaVisao(p: GrillNoPainel, final: FinalDaTela): FinalDaVisao {
  return {
    texto: `${plural(final.tabela.length, 'decisão', 'decisões')}. Confirme o entendimento, ou diga o que mudar: o agente reabre uma rodada só com isso.`,
    linhas: final.tabela.map((l, i) => ({
      n: i + 1,
      decisao: l.decisao,
      escolha: l.escolha,
      ...(l.origem && ORIGEM[l.origem] && { origem: ORIGEM[l.origem] }),
      ...(l.motivo && { motivo: l.motivo }),
      ...(l.alternativas?.length && { alternativas: l.alternativas }),
      adr: { key: `final:adr:${i}` as const, rotulo: 'Registrar como ADR', ligado: adrMarcada(p, final, i) },
    })),
  }
}
function rodadaDaVisao(p: GrillNoPainel, rodada: RodadaDaTela): RodadaDaVisao {
  const { i, q, total } = questaoAVista(rodada, p.questao)
  const a = respDe(p.resp, q)
  const dono = `${rodada.rodada}:${q.id}`
  const estados = rodada.questoes.map((qq, j) => estadoDaQuestao(p, qq, j))
  const alteradas = estados.filter(s => s.estado === 'alterada').length
  // o campo com texto fica aberto; o vazio, so o que o usuario abriu
  const aberto = (campo: 'propria' | 'nota' | 'texto', valor: string) => p.campo === campo || valor.trim() !== ''
  return {
    n: rodada.rodada,
    questoes: rodada.questoes.map((qq, j) => ({ key: `rodada:ir:${j}` as const, rotulo: qq.cabecalho, n: j + 1, atual: !p.revisao && j === i, estado: estados[j]!.estado, estadoTexto: estados[j]!.estadoTexto })),
    ...(p.revisao && {
      revisao: {
        texto: `${plural(total, 'resposta', 'respostas')}, ${plural(alteradas, 'alterada', 'alteradas')} por você. Clique numa para mudar: nada vai ao agente antes do Enviar.`,
        linhas: rodada.questoes.map((qq, j) => ({ key: `rodada:editar:${j}` as const, rotulo: qq.cabecalho, n: j + 1, pergunta: qq.titulo, resposta: estados[j]!.resposta, estado: estados[j]!.estado, estadoTexto: estados[j]!.estadoTexto })),
      },
    }),
    abrir: [
      { key: 'rodada:abrir:propria', rotulo: 'Outra resposta', ligado: aberto('propria', a.propria) },
      { key: 'rodada:abrir:nota', rotulo: 'Nota para o agente', ligado: aberto('nota', a.com) },
      { key: 'rodada:abrir:texto', rotulo: 'Mensagem à parte', ligado: aberto('texto', p.texto) },
    ],
    progresso: `questão ${i + 1} de ${total}`,
    tema: q.cabecalho,
    pergunta: q.titulo,
    ...(q.contexto && { contexto: q.contexto }),
    // a previa so na opcao marcada: com todas, uma questao passava da altura da tela
    opcoes: q.opcoes.map((o, j) => ({ key: `rodada:opcao:${j}` as const, rotulo: o.rotulo, ...(o.descricao && { descricao: o.descricao }), ...(o.previa && a.opcao === j && { previa: o.previa }), recomendada: Boolean(o.recomendada), marcada: a.opcao === j })),
    // as trocas entram so no dono da resposta propria: e o texto dela que a opcao e a nao-resposta limpam
    propria: { key: 'rodada:propria', valor: a.propria, placeholder: 'ou escreva a sua resposta', dono: `${dono}:${p.trocas}`, aberto: aberto('propria', a.propria) },
    nota: { key: 'rodada:nota', valor: a.com, placeholder: 'o porquê, uma ressalva, um detalhe', dono, aberto: aberto('nota', a.com) },
    nao: Object.entries(NAO_RESPOSTA).map(([marca, rotulo]) => ({ key: `rodada:nao:${marca}` as const, rotulo, ligada: a.nao === marca })),
    aParte: {
      aberto: aberto('texto', p.texto),
      campo: { key: 'rodada:texto', valor: p.texto, placeholder: 'uma dúvida ou um recado ao agente', dono: String(p.enviadas) },
      ...(p.texto.trim() && { enviar: { key: 'rodada:enviar-texto' as const, rotulo: 'Enviar mensagem' } }),
      // a escuta guarda a mensagem e a entrega com as respostas, quando a rodada fecha
      ...(p.enviadas > 0 && { enviada: 'mensagem guardada: vai ao agente com as respostas desta rodada' }),
    },
    ...(p.erro && { erro: p.erro }),
  }
}

function grillDaVisao(e: EntradaDaVisao): GrillDaVisao {
  const historico = { key: 'grill:historico' as const, rotulo: 'Histórico' }
  const g = e.grill
  if (!g) return { tipo: 'grill', historico, vazio: 'nenhum grill neste workspace: o /faz <pedido> abre um', grill: null }
  const { concluido, tempo, respondidas } = contaDoGrill(g, e.agora)
  const executado = executadoPelaLeva(e.leva, g)
  const daLeva = e.leva?.resumo && e.leva.documento === g.documento ? e.leva : null
  const fonte = daLeva ?? g
  const expandido = e.resumoAberto && fonte.resumoCompleto != null
  const resumo = fonte.resumo && {
    daLeva: Boolean(daLeva),
    texto: expandido ? fonte.resumoCompleto! : fonte.resumo,
    expandido,
    ...(fonte.resumoCompleto != null && { alternar: { key: 'grill:resumo' as const, rotulo: expandido ? 'Recolher' : 'Expandir' } }),
  }
  return {
    tipo: 'grill',
    historico,
    ...(g.perguntas.length === 0 && { vazio: 'nenhuma pergunta ainda' }),
    grill: {
      pedido: g.pedido,
      estado: concluido ? 'concluido' : 'em-curso',
      estadoTexto: concluido ? 'concluído' : 'em curso',
      tempo,
      respondidasTexto: `${respondidas} de ${g.perguntas.length} respondidas`,
      perguntas: g.perguntas.map(p => {
        const estado = p.resposta == null ? 'aguardando' : p.resposta === 'sem resposta' ? 'sem-resposta' : 'respondida'
        return { tema: p.tema, pergunta: p.pergunta, estado, estadoTexto: DA_PERGUNTA[estado], ...(p.resposta != null && { resposta: p.resposta }) }
      }),
      ...(g.documento && { entendimento: g.documento }),
      ...(resumo && { resumo }),
      ...(e.grillNoPainel?.rodada && { rodada: rodadaDaVisao(e.grillNoPainel, e.grillNoPainel.rodada) }),
      ...(e.grillNoPainel?.final && { final: finalDaVisao(e.grillNoPainel, e.grillNoPainel.final) }),
      ...(g.tela && (!g.linha || executado) && { tela: GRILL_NA_TELA }),
      ...(g.linha &&
        executado && {
          prompt: {
            texto: g.linha,
            estadoTexto: e.leva!.fechada ? 'executado · leva fechada' : 'executado · leva em curso',
            aberto: e.promptAberto,
            alternar: { key: 'grill:prompt', rotulo: e.promptAberto ? 'Recolher' : 'Ver' },
            copiar: { key: 'grill:copiar-prompt', rotulo: 'Copiar' },
            executar: { key: 'grill:colar', rotulo: 'Executar de novo' },
          },
        }),
    },
  }
}

// comParar: as keys de Parar que a visao ja traz (a do alerta da barra de acao, as dos agentes de
// antes), que nao entram de novo; a deste agente entra nelas
function agenteDaVisao(a: LevaAgente, agora: number, comParar: Set<string>): AgenteDaVisao {
  const quieto = agora - (a.atividade ?? a.inicio)
  const key = keyDeParar(a)
  const parar = vivo(a) && !comParar.has(key)
  if (parar) comParar.add(key)
  return {
    nome: a.nome,
    modelo: modeloCurto(a.modelo),
    estado: a.estado,
    estadoTexto: DO_AGENTE[a.estado][0],
    tempo: duracao(a.duracao ?? agora - a.inicio),
    ...(parar && { parar: { key, rotulo: 'Parar' } }),
    ...(semSaida(a, quieto) && { semSaida: textoSemSaida(quieto) }),
  }
}

function execucao(e: EntradaDaVisao, _grill: Grill | null, daBarra: BarraDeAcao): Execucao {
  const { leva, agora } = e
  if (!leva) return { tipo: 'execucao', vazio: 'nenhuma leva neste workspace: os tickets aparecem quando o to-tickets publica', verdes: '', ondas: [], fora: [], fases: [] }
  const comParar = new Set<string>(daBarra?.tipo === 'alerta' && daBarra.parar ? [daBarra.parar.key] : [])
  // o tempo do ticket e do item e o da maquina, sem o que o item passou esperando, nem a espera aberta
  type ComTempo = { estado: string; inicioEm?: number; fimEm?: number; esperaMs?: number; esperaDesde?: number }
  const esperou = (t: ComTempo) => (t.esperaMs ?? 0) + (t.esperaDesde != null ? agora - t.esperaDesde : 0)
  const realDe = (t: ComTempo) => (t.inicioEm != null && (t.fimEm != null || t.estado === 'em-curso') ? daMaquina(t.inicioEm, t.fimEm ?? agora, esperasDe(leva, agora))! - esperou(t) : undefined)
  // o item em curso com a leva pausada pelo limite de uso tambem aguarda
  const estadoDe = (t: ComTempo): EstadoDoPortao => (t.estado === 'em-curso' && (t.esperaDesde != null || leva.pausaDesde != null) ? 'aguardando' : (t.estado as EstadoDoPortao))
  const TEXTO_DO_ESTADO: Record<EstadoDoPortao, string> = { pendente: 'pendente', 'em-curso': 'em curso', aguardando: 'aguardando', verde: 'verde', vermelho: 'vermelho' }
  // o total de tokens com a unidade; o zero e de quem nenhuma resposta contada alcancou: sem medida
  const comTokens = (n: number | null | undefined) => (n ? { tokens: `${tokens(n)} tokens` } : {})
  const item = (i: LevaItem, daFase: LevaItem[]): ItemDaVisao => {
    const real = realDe(i)
    const custo = custoDoItem(i, daFase)
    return { titulo: i.titulo, estado: estadoDe(i), estadoTexto: TEXTO_DO_ESTADO[estadoDe(i)], ...(i.detalhe && { detalhe: i.detalhe }), ...(real != null && { tempo: duracao(real) }), ...(custo != null && { custo: dolares(custo) }), ...comTokens(tokensDoItem(i, daFase)) }
  }
  // o tempo do ticket contra o previsto dele: 3m12s de ≈4m · 80%
  const contra = (previsao: number, real: number): Medidor => {
    const { pct, tempo, ...medidor } = contraPrevisto(previsao, real)
    return { texto: `${tempo} · ${pct}`, ...medidor }
  }
  const dosTickets = new Set(leva.tickets.flatMap(t => t.agentes ?? []))
  // o agente que o ticket mostra: o que o marcou por ultimo (o do reparo, se houve)
  const doTicket = (t: LevaTicket) => [...(t.agentes ?? [])].reverse().map(id => e.agentes.find(a => a.agentId === id)).find(Boolean)
  const ticket = (t: LevaTicket): TicketDaVisao => {
    const real = realDe(t)
    const aberto = e.ticketsAbertos.includes(t.id)
    const agente = doTicket(t)
    // os testes e os reparos sao do portao fechado: o ticket que recomeca guarda os de antes
    const fechado = t.estado === 'verde' || t.estado === 'vermelho'
    return {
      id: t.id,
      titulo: t.titulo,
      key: `ticket:${t.id}`,
      aberto,
      estado: estadoDe(t),
      estadoTexto: TEXTO_DO_ESTADO[estadoDe(t)],
      ...(fechado && t.testes && { testes: `${t.testes} testes` }),
      ...(fechado && t.reparos && { reparos: plural(t.reparos, 'reparo', 'reparos') }),
      ...(real != null && { tempo: duracao(real) }),
      ...(t.previsao != null && { previsto: `≈${prevista(t.previsao)}` }),
      ...(t.previsao != null && real != null && { contra: contra(t.previsao, real) }),
      ...(t.custo != null && { custo: dolares(t.custo) }),
      ...comTokens(t.tokens),
      ...(agente && { agente: agenteDaVisao(agente, agora, comParar) }),
      ...(aberto && (t.notas ? { notas: t.notas } : { semNotas: 'sem notas ainda' })),
    }
  }
  const conciliacoes = (leva.itens ?? []).filter(i => i.fase === 'implement')
  const numeros = [...new Set(leva.tickets.map(t => t.onda ?? null))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity))
  // o item Conciliacao <n> e da onda n; o sem numero, ou o de uma onda que nenhum ticket tem, vai a ultima,
  // quando ela nao tem o dela. Cada onda mostra um: o primeiro
  const numeroDe = (i: LevaItem) => Number(/(\d+)\s*$/.exec(i.titulo)?.[1])
  const conciliacaoDa = (onda: number | null) =>
    conciliacoes.find(i => numeroDe(i) === onda) ?? (onda === numeros.at(-1) ? conciliacoes.find(i => !numeros.includes(numeroDe(i))) : undefined)
  const ondas = numeros.map(onda => {
    const conciliacao = conciliacaoDa(onda)
    return {
      nome: onda == null ? (numeros.length > 1 ? 'Sem onda' : 'Tickets') : `Onda ${onda}`,
      tickets: leva.tickets.filter(t => (t.onda ?? null) === onda).map(ticket),
      ...(conciliacao && { conciliacao: item(conciliacao, conciliacoes) }),
    }
  })
  const nasOndas = numeros.map(conciliacaoDa)
  // fora dos tickets: os que nenhum ticket mostra, menos os de ticket que ja pararam; o vivo que marcou
  // um ticket e nao e o ultimo dele (o do reparo veio depois) segue a vista, com o Parar
  const mostrados = new Set(leva.tickets.map(doTicket))
  const fora = e.agentes.filter(a => !a.foraDaLeva && !mostrados.has(a) && !(a.agentId && dosTickets.has(a.agentId) && !vivo(a)))
  const visiveis = [...fora.filter(vivo), ...fora.filter(a => !vivo(a)).slice(-5)]
  const p = previsaoDaLeva(leva, agora)
  return {
    tipo: 'execucao',
    verdes: `${verdes(leva)} de ${leva.tickets.length} tickets verdes`,
    // aqui a previsao da leva vai num texto so: 56% do previsto · 14m00s de ≈25m
    ...(p && { previsao: { texto: `${p.destaque} · ${p.texto}`, fracao: p.fracao, acima: p.acima } }),
    ...(leva.tickets.length === 0 && { semTickets: 'nenhum ticket publicado ainda' }),
    ondas,
    fora: visiveis.map(a => agenteDaVisao(a, agora, comParar)),
    fases: Object.entries(FASES_COM_ITENS).flatMap(([f, nome]) => {
      const daFase = (leva.itens ?? []).filter(i => i.fase === f)
      // do implement, so os itens que nenhuma onda mostra (o segundo da mesma onda, os da leva sem tickets)
      const itens = daFase.filter(i => !nasOndas.includes(i))
      const custo = custoDaFase(itens)
      return itens.length > 0 ? [{ fase: f, nome, ...(custo != null && { custo: dolares(custo) }), ...comTokens(leva.tokensDasFases?.[f]), itens: itens.map(i => item(i, daFase)) }] : []
    }),
  }
}

// O diff do arquivo aberto vai ate o teto de linhas, somadas nos pedacos: e o que deixa o dados.json e
// o arvore.json longe do 1 MiB que o herdr-app le. O que passa fica de fora, com o aviso; o Copiar
// diff leva o patch inteiro.
// shortcut: o teto conta linhas, e mil linhas de 2000 caracteres ainda passam de 1 MiB; contar os caracteres, se um diff assim aparecer
const TETO_DO_DIFF = 1000
function diffAberto(diff: string) {
  const { pedacos: dentro, fora } = ateOTeto(diff ? pedacos(diff) : [], TETO_DO_DIFF)
  const ficou = fora === 1 ? '1 linha ficou' : `${fora} linhas ficaram`
  return { diff: dentro, ...(fora > 0 && { diffCortado: `diff cortado em ${TETO_DO_DIFF} linhas, ${ficou} de fora: o Copiar diff leva o patch inteiro` }) }
}

// o que a sessao mudou e ja commitou: com o HEAD andado desde a base, o arquivo do diff da sessao que o
// git status nao traz mais
function commitados(e: EntradaDaVisao) {
  const g = e.git
  if (!g || g.semGit || !g.head || !e.base?.head || g.head === e.base.head) return new Set<string>()
  const noStatus = new Set(caminhosDo(g))
  return new Set(e.codigo.map(a => a.caminho).filter(c => !noStatus.has(c)))
}

function codigo(e: EntradaDaVisao): Codigo {
  const { arvore } = e
  const jaCommitados = commitados(e)
  const alterados = new Set([...e.codigo.map(a => a.caminho), ...(arvore?.novos ?? []), ...(arvore?.mudados ?? [])])
  const ligado = e.soAlterados ?? e.codigo.length > 0
  const todos = arvore?.arquivos ?? []
  // o que a sessao apagou saiu do projeto, mas tem diff para abrir: a arvore inteira o leva junto
  const apagados = !ligado && arvore ? e.codigo.map(a => a.caminho).filter(c => !todos.includes(c)) : []
  const base = ligado ? [...alterados].sort() : apagados.length > 0 ? [...todos, ...apagados].sort() : todos
  // no So alterados, as pastas dos alterados vem abertas, menos as que o usuario fechou
  const abertas = ligado ? [...new Set(base.flatMap(c => c.split('/').slice(0, -1).map((_, i, p) => `${p.slice(0, i + 1).join('/')}/`)))].filter(p => !e.fechadas.includes(p)) : e.pastas
  const termo = e.filtro.trim().toLowerCase()
  const cruas = termo ? base.filter(c => c.toLowerCase().includes(termo)).map(caminho => ({ caminho, nome: caminho, nivel: 0, pasta: false })) : linhasDaArvore(base, abertas)
  const linhas = cruas.map(({ caminho, nome, nivel, pasta }): LinhaDoCodigo => {
    if (pasta) {
      const aberta = abertas.includes(caminho)
      return { caminho, nome, nivel, pasta, key: `no:${caminho}` as const, aberta, ...(!aberta && [...alterados].some(c => c.startsWith(caminho)) && { mexida: true }) }
    }
    const marca = jaCommitados.has(caminho) ? '✓' : arvore?.novos.includes(caminho) ? 'N' : alterados.has(caminho) ? 'M' : undefined
    const comDiff = e.codigo.find(a => a.caminho === caminho)
    if (!comDiff) return { caminho, nome, nivel, pasta, ...(marca && { marca }) }
    const aberto = e.aberto === caminho
    const doAberto = aberto && diffAberto(comDiff.diff)
    return { caminho, nome, nivel, pasta, key: `no:${caminho}`, ...(marca && { marca }), mais: comDiff.mais, menos: comDiff.menos, aberto, ...doAberto, ...(doAberto && doAberto.diff.length === 0 && { semDiff: 'binário, sem diff de texto' }) }
  })
  const semGit = Boolean(arvore?.semGit)
  // a arvore lida sem a base do diff: a sessao comecou fora do repositorio, e nada conta como alterado
  const semBase = !e.base && arvore && !semGit && 'a sessão não começou num repositório git: não há com o que comparar'
  const vazio = semGit
    ? 'a sessão não está num repositório git, ou o git não rodou: não há com o que comparar'
    : !arvore
      ? 'lendo a árvore…'
      : termo
        ? 'nenhum caminho casa com o filtro'
        : ligado
          ? semBase || 'nenhum arquivo alterado nesta sessão'
          : 'nenhum arquivo no projeto'
  return {
    tipo: 'codigo',
    repositorio: nomeDa(e.base?.raiz ?? e.raiz),
    semGit,
    alteradosTexto: semBase ? `${plural(todos.length, 'arquivo', 'arquivos')} · ${semBase}` : `${plural(e.codigo.length, 'alterado', 'alterados')} de ${todos.length} arquivos${jaCommitados.size > 0 ? ` · ${jaCommitados.size} já ${jaCommitados.size === 1 ? 'commitado' : 'commitados'}` : ''}`,
    ...somadas(e.codigo),
    filtro: { key: 'arvore:filtro', valor: e.filtro, placeholder: 'filtrar pelo caminho' },
    soAlterados: { key: 'arvore:alterados', rotulo: 'Só alterados', ligado },
    linhas: semGit ? [] : linhas,
    ...((semGit || linhas.length === 0) && { vazio }),
  }
}

// os caminhos do git status, cada um uma vez: o que tem mudanca nos dois lados conta um
const caminhosDo = (git: Git) => [...new Set(git.arquivos.map(a => a.caminho))]
const deArquivos = (n: number) => plural(n, 'arquivo', 'arquivos')

function vistas(e: EntradaDaVisao): VistaDaBarra[] {
  const git = e.git && !e.git.semGit ? e.git : null
  const v = (id: VistaDoChanges, rotulo: string, selo?: string | false | null): VistaDaBarra => ({ key: `changes:vista:${id}`, rotulo, ligada: vistaDe(e.vistaChanges) === id, ...(selo && { selo }) })
  return [
    v('historico', 'History', git?.upstream && git.frente > 0 && `↑${git.frente}`),
    v('arquivos', 'File Status', git && git.arquivos.length > 0 && String(caminhosDo(git).length)),
    // v('arvore', 'Files'), a Files desativada: ver o vistaDe
    // as worktrees alem da principal, 0 sem nenhuma
    v('worktrees', 'Worktrees', String((git?.worktrees ?? []).filter(w => !w.principal).length)),
  ]
}

// O topo de todas as abas da aba Git: o branch, a barra de acoes com os selos, o aviso da ultima acao,
// a branch nova, a escolha do merge e os grupos de refs, com o menu do ref escolhido
function topoDoGit(e: EntradaDaVisao, git: Git): TopoDoGit {
  const atual = git.branch
  const ferramenta = (key: FerramentaDoGit['key'], rotulo: string, acao: string, selo?: string | false): FerramentaDoGit => {
    const rodando = e.gitRodando === acao
    return { key, rotulo: rodando ? `${rotulo}…` : rotulo, rodando, ...(selo && !rodando && { selo }) }
  }
  const porCommitar = caminhosDo(git).length
  const tags = git.tags ?? []
  const remotos = git.remotos ?? []
  // o menu de um ref: a tag so faz checkout com o HEAD destacado; o branch atual so da origem a outro
  const menu = (tipo: 'branch' | 'tag' | 'remoto', nome: string): NonNullable<RefDoGit['menu']> => {
    const novaDe = { key: `changes:nova-de:${nome}` as const, rotulo: `Nova branch a partir de ${nome}` }
    if (tipo === 'tag') return [{ key: `changes:checkout:tag:${nome}`, rotulo: `Checkout da tag ${nome} (HEAD destacado)` }, novaDe]
    if (tipo === 'branch' && nome === atual) return [novaDe]
    return [{ key: `changes:checkout:${tipo}:${nome}`, rotulo: `Checkout de ${nome}` }, ...(atual ? [{ key: `changes:merge-de:${nome}` as const, rotulo: `Merge de ${nome} em ${atual}` }] : []), novaDe]
  }
  const ref = (tipo: 'branch' | 'tag' | 'remoto', nome: string, resto: Partial<RefDoGit> = {}): RefDoGit => ({ key: `changes:ref:${tipo}:${nome}`, nome, atual: false, ...resto, ...(e.refMenu === `${tipo}:${nome}` && { menu: menu(tipo, nome) }) })
  const refs =
    e.refsGrupo === 'branches'
      ? git.branches.map(b => {
          const texto = [b.atras > 0 && `${b.atras}↓`, b.frente > 0 && `${b.frente}↑`].filter(Boolean).join(' ')
          return ref('branch', b.nome, { atual: b.atual, ...(texto && { texto }) })
        })
      : e.refsGrupo === 'tags' ? tags.map(t => ref('tag', t)) : e.refsGrupo === 'remotos' ? remotos.map(r => ref('remoto', r)) : []
  const grupo = (id: GrupoDeRefs, rotulo: string, n: number) => ({ key: `changes:grupo:${id}` as const, rotulo, n, aberto: e.refsGrupo === id })
  const a = e.gitAviso
  return {
    nome: atual ?? 'HEAD destacado',
    ...(git.upstream && { upstream: git.upstream, frenteAtras: `↑${git.frente} ↓${git.atras}` }),
    ferramentas: [
      ferramenta('changes:ir-commit', 'Commit', 'commit', porCommitar > 0 && String(porCommitar)),
      ferramenta('changes:pull', 'Pull', 'pull', git.atras > 0 && String(git.atras)),
      ferramenta('changes:push', 'Push', 'push', git.frente > 0 && String(git.frente)),
      ferramenta('changes:fetch', 'Fetch', 'fetch'),
      ferramenta('changes:nova', 'Branch', 'branch'),
      ferramenta('changes:merge', 'Merge', 'merge'),
    ],
    ...(a && {
      aviso: {
        tipo: a.tipo,
        titulo: a.titulo,
        texto: a.texto,
        fechar: { key: 'changes:aviso', rotulo: 'Fechar' },
        ...(a.conflito && !a.enviado && { ia: { key: 'changes:ia-conflito' as const, rotulo: '✦ Resolver com IA' } }),
        ...(a.enviado && { enviado: { titulo: '✦ Enviado ao terminal', texto: 'o agente já está resolvendo o conflito; ele mostra os arquivos resolvidos antes do commit do merge', pedido: a.enviado } }),
      },
    }),
    ...(e.novaBranch != null && {
      nova: { campo: { key: 'changes:nova:nome', valor: e.novaBranch, placeholder: 'nome da branch nova' }, de: e.novaDe ?? atual ?? 'HEAD', criar: { key: 'changes:criar', rotulo: 'Criar branch' }, cancelar: { key: 'changes:nova', rotulo: 'Cancelar' } },
    }),
    ...(e.mergeAberto && atual && {
      merge: {
        texto: `Merge em ${atual} de`,
        opcoes: [...git.branches.map(b => b.nome).filter(n => n !== atual), ...remotos].map(n => ({ key: `changes:merge-de:${n}` as const, rotulo: n })),
        cancelar: { key: 'changes:merge', rotulo: 'Cancelar' },
      },
    }),
    grupos: [grupo('branches', '⎇ Branches', git.branches.length), grupo('tags', '◆ Tags', tags.length), grupo('remotos', '☁ Remotes', remotos.length)],
    refs,
  }
}

// A aba Git no Historico, nos Arquivos e nas Worktrees, do git status lido: o topo, os arquivos nos
// dois lados do commit, os commits do grafo e as worktrees
function changes(e: EntradaDaVisao, vista: Changes['vista']): Changes {
  const { git } = e
  const sem = { tipo: 'changes' as const, vista, vistas: vistas(e), secoes: [], commits: [], worktrees: [] }
  if (!git || git.semGit) return { ...sem, repositorio: nomeDa(e.raiz), vazio: git ? 'a sessão não está num repositório git, ou o git não rodou' : 'lendo o repositório…' }
  // o que ja estava mudado, ou solto, quando a sessao comecou
  const deAntes = new Set([...(e.base?.sujos ?? []), ...(e.base?.soltos ?? [])])
  const arquivo = (a: GitArquivo): ArquivoDoChanges => {
    const corte = a.caminho.lastIndexOf('/') + 1
    const aberto = e.abertoGit?.lado === a.lado && e.abertoGit.caminho === a.caminho ? e.abertoGit : null
    const doAberto = aberto && diffAberto(aberto.diff)
    return {
      caminho: a.caminho,
      lado: a.lado,
      dir: a.caminho.slice(0, corte),
      nome: a.caminho.slice(corte),
      marca: a.marca,
      mais: a.mais,
      menos: a.menos,
      caixa: a.lado === 'dentro' ? { key: `changes:tirar:${a.caminho}`, rotulo: 'Tirar' } : { key: `changes:por:${a.caminho}`, rotulo: 'Pôr' },
      key: `changes:abrir:${a.lado}:${a.caminho}`,
      descartar: { key: `changes:descartar:${a.lado}:${a.caminho}`, rotulo: 'Descartar' },
      ...(deAntes.has(a.caminho) && { antes: true }),
      aberto: Boolean(doAberto),
      ...(doAberto && {
        ...doAberto,
        ...(doAberto.diff.length === 0 && { semDiff: a.binario ? 'binário, sem diff de texto' : 'sem diff de texto' }),
        copiar: { key: `changes:copiar:${a.lado}:${a.caminho}` as const, rotulo: 'Copiar diff' },
      }),
    }
  }
  const secao = (titulo: string, lado: GitArquivo['lado'], todos: NonNullable<SecaoDoChanges['todos']>, vazio: string): SecaoDoChanges => {
    const doLado = git.arquivos.filter(a => a.lado === lado)
    return { titulo, lado, n: doLado.length, ...somadas(doLado), ...(doLado.length > 0 ? { todos } : { vazio }), arquivos: doLado.map(arquivo) }
  }
  // a lista do Historico, com a busca no assunto, no autor e no hash
  const termo = e.commitsBusca.trim().toLowerCase()
  const aberto = e.commitAberto
  // o remoto pela lista do for-each-ref; sem ela (o git lido antes dela), o nome com / que nao e um branch local
  const remotos = new Set(git.remotos ?? [])
  const refDoCommit = (r: string): RefDoCommit =>
    r.startsWith('tag: ') ? { nome: r.slice(5), tipo: 'tag' } : { nome: r, tipo: remotos.has(r) || (!git.remotos && r.includes('/') && !git.branches.some(b => b.nome === r)) ? 'remoto' : r === git.branch ? 'atual' : 'local' }
  const commits = vista !== 'historico' ? [] : git.commits
    .filter(c => !termo || `${c.assunto} ${c.autor ?? ''} ${c.hash}`.toLowerCase().includes(termo))
    .map((c): LinhaDoCommit => ({ key: `changes:ver:${c.hash}`, hash: c.hash, grafo: c.grafo ?? '*', antes: termo ? [] : (c.antes ?? []), assunto: c.assunto, refs: (c.refs ?? []).map(refDoCommit), autor: c.autor ?? '', quando: haQuanto(c.em, e.agora), head: Boolean(c.head), porEnviar: !c.enviado, aberto: aberto?.hash === c.hash }))
  const grafo = vista === 'historico' && !termo && commits.length > 0 ? grafoEmSvg(git.commits) : null
  // o Desfazer so no commit do HEAD, e so enquanto ele nao foi enviado
  const head = headDe(git)
  const detalhe = (c: CommitAberto): DetalheDoCommit => {
    const [assunto = '', ...corpo] = c.mensagem.split('\n')
    const doLog = git.commits.find(k => k.inteiro === c.inteiro)
    return {
      hash: c.inteiro,
      pais: c.pais.map(p => p.slice(0, 7)).join(' ') || '—',
      autor: c.autor,
      quando: haQuanto(c.em, e.agora),
      refs: doLog?.refs?.join(' · ') || '—',
      assunto,
      ...(corpo.join('\n').trim() && { corpo: corpo.join('\n').trim() }),
      arquivos: c.arquivos.map(a => {
        const corte = a.caminho.lastIndexOf('/') + 1
        const doAberto = c.aberto === a.caminho && c.diff != null ? diffAberto(c.diff) : null
        return {
          key: `changes:ver-arquivo:${a.caminho}` as const,
          caminho: a.caminho,
          dir: a.caminho.slice(0, corte),
          nome: a.caminho.slice(corte),
          marca: a.marca,
          mais: a.mais,
          menos: a.menos,
          aberto: Boolean(doAberto),
          ...(doAberto && { diff: doAberto.diff, ...(doAberto.diff.length === 0 && { semDiff: 'binário, sem diff de texto' }) }),
        }
      }),
      copiar: { key: 'changes:copiar-hash', rotulo: 'Copiar hash' },
      ...(head?.inteiro === c.inteiro && !head.enviado && { desfazer: { key: 'changes:desfazer' as const, rotulo: 'Desfazer o commit' } }),
    }
  }
  const worktrees = vista === 'worktrees' ? (git.worktrees ?? []).map((w): WorktreeDaVisao => ({
    nome: w.principal ? 'principal' : nomeDa(w.caminho),
    caminho: w.caminho,
    branch: w.branch ?? 'HEAD destacado',
    estado: w.sumida ? 'a pasta saiu do disco' : w.sujos == null ? '' : w.sujos === 0 ? 'limpa' : plural(w.sujos, 'alterado', 'alterados'),
    atual: w.atual,
    sumida: Boolean(w.sumida),
    copiar: { key: `changes:wt-copiar:${w.caminho}`, rotulo: 'Copiar caminho' },
    ...(!w.principal && !w.atual && !w.sumida && w.sujos === 0 && w.branch && { checkout: { key: `changes:wt-checkout:${w.caminho}` as const, rotulo: `Checkout de ${w.branch}` } }),
    ...(!w.principal && !w.atual && !w.sumida && w.sujos != null && { remover: { key: `changes:wt-remover:${w.caminho}` as const, rotulo: 'Remover' } }),
    ...(w.sumida && { limpar: { key: 'changes:wt-prune' as const, rotulo: 'Limpar registro' } }),
  })) : []
  const vazio =
    vista === 'historico'
      ? git.commits.length === 0 ? 'nenhum commit ainda' : termo && commits.length === 0 && 'nenhum commit casa com a busca'
      : vista === 'arquivos'
        ? git.arquivos.length === 0 && 'nada por commitar: o working tree está igual ao HEAD'
        : worktrees.length === 0 && 'o git não listou as worktrees'
  return {
    ...sem,
    repositorio: nomeDa(git.raiz),
    branch: topoDoGit(e, git),
    secoes: vista === 'arquivos' && git.arquivos.length > 0 ? [secao('No commit', 'dentro', { key: 'changes:tirar-todos', rotulo: 'Remove all' }, 'nada escolhido ainda: ponha um arquivo de fora'), secao('Fora do commit', 'fora', { key: 'changes:por-todos', rotulo: 'Add all' }, 'nada ficou de fora')] : [],
    ...(vista === 'historico' && {
      filtros: { todas: { key: 'changes:todas' as const, rotulo: 'Todas as branches', ligado: e.commitsTodas }, busca: { key: 'changes:busca' as const, valor: e.commitsBusca, placeholder: 'buscar na mensagem, no autor ou no hash', dono: '' } },
    }),
    commits,
    ...(grafo && { grafo }),
    ...(aberto && vista === 'historico' && { commit: detalhe(aberto) }),
    worktrees,
    ...(vazio && { vazio }),
  }
}

// A barra dos Arquivos: a mensagem, a IA, o Emendar (so com o ultimo commit ainda nao enviado: o
// enviado pediria push forcado), o Push logo em seguida e o Commit, que pede o que commitar e a
// mensagem; o Emendar dispensa os dois
function composer(e: EntradaDaVisao, git: Git): BarraDeAcao {
  const dentro = git.arquivos.filter(a => a.lado === 'dentro').length
  const head = headDe(git)
  const emendavel = !git.semHead && head != null && !head.enviado
  const emendar = e.emendar && emendavel
  const pode = (dentro > 0 || emendar) && (e.mensagem.trim() !== '' || emendar)
  const rotulo = emendar ? (dentro > 0 ? `Emendar o último commit com ${deArquivos(dentro)}` : 'Emendar o último commit') : `Commit de ${deArquivos(dentro)}${git.branch ? ` em ${git.branch}` : ''}`
  return {
    tipo: 'commit',
    mensagem: { key: 'changes:mensagem', valor: e.mensagem, placeholder: 'mensagem do commit: o que muda e por quê' },
    ...(dentro > 0 && { ia: { key: 'changes:ia', rotulo: e.iaRodando ? 'Escrevendo…' : e.mensagemIa ? 'Refazer' : 'Escrever com IA' } }),
    ...(e.mensagemIa && !e.iaRodando && { curta: { key: 'changes:ia:curta', rotulo: 'Mais curta' }, iaTexto: 'escrita pela IA a partir do diff do que vai no commit, no padrão dos últimos commits' }),
    // o (squash) deixa claro que o Emendar junta este commit ao ultimo
    ...(emendavel && { emendar: { key: 'changes:emendar', rotulo: '(squash) Emendar o último commit', ligado: emendar } }),
    ...(git.branch && { pushDepois: { key: 'changes:push-depois', rotulo: `Push logo em seguida${git.upstream ? ` para ${git.upstream}` : ''}`, ligado: e.pushDepois } }),
    ...(pode ? { commit: { key: 'changes:commit', rotulo } } : { falta: dentro === 0 ? 'escolha o que vai no commit' : 'escreva a mensagem do commit' }),
  }
}

function uso(e: EntradaDaVisao): Uso {
  const { leva, medida: m, agora } = e
  const loops = Object.entries(e.uso)
  const porModelo: Record<string, Tokens> = {}
  for (const [, u] of loops) porModelo[u.modelo] = somar(porModelo[u.modelo], u)
  const tudo = loops.reduce((n, [, u]) => n + total(u), 0)
  const nomeDo = (id: string) => (id === 'sessao' ? 'sessão principal' : (e.agentes.find(a => a.agentId === id)?.nome ?? `agente ${id.slice(0, 8)}`))
  const custo = leva?.custo != null ? ['Custo da leva', leva.custo] as const : !leva && m?.custo != null ? ['Custo da sessão', m.custo] as const : null
  const modelos = Object.keys(porModelo).length
  return {
    tipo: 'uso',
    tokens: tokens(tudo),
    tokensDesde: leva ? 'desde o início da leva' : 'desde o início da sessão',
    ...(custo && { custo: { titulo: custo[0], valor: dolares(custo[1]), texto: `${plural(modelos, 'modelo', 'modelos')} · ${plural(loops.length, 'agente', 'agentes')}` } }),
    ...(tokensDoUso(e.uso) && { cache: `${tokensDoUso(e.uso)!.cache} em cache · ${tokensDoUso(e.uso)!.parteCache}` }),
    ...(m?.janela && {
      janela: {
        nome: 'Janela de 5 h',
        ...medidor(m.janela.percentUsed),
        ...(m.janela.resetsAt && { reinicio: `reseta em ${ateResetar(Date.parse(m.janela.resetsAt) - agora)}` }),
      },
    }),
    ...(m?.contexto != null && { contexto: { nome: 'Contexto', ...medidor(m.contexto) } }),
    modelos: Object.entries(porModelo).map(([modelo, u]) => ({
      modelo: modeloCurto(modelo) || 'modelo desconhecido',
      parte: { texto: porcento(tudo ? Math.round((total(u) / tudo) * 100) : 0), fracao: tudo ? total(u) / tudo : 0 },
      entrada: tokens(u.input_tokens),
      saida: tokens(u.output_tokens),
      cache: tokens(u.cache_read_input_tokens + u.cache_creation_input_tokens),
    })),
    agentes: loops.map(([id, u]) => ({ nome: nomeDo(id), modelo: modeloCurto(u.modelo), tokens: tokens(total(u)) })),
    ...(loops.length === 0 && { vazio: 'nenhum turno terminou ainda' }),
  }
}
