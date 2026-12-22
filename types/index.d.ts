// O contrato do $.state do painel da leva (hooks/register.ts).
export type LevaTicket = {
  id: string
  titulo: string
  estado: 'pendente' | 'em-curso' | 'verde' | 'vermelho'
  reparos?: number
  testes?: string
  notas?: string
  inicioEm?: number
  fimEm?: number
  // a previsao do ticket em minutos, que a leva da no marco tickets antes do implement, e o perfil
  // dele, que agrupa os tickets na calibracao do time.md
  previsao?: number
  perfil?: 'texto' | 'unidade' | 'tela' | 'pesado'
  // a onda do ticket (1, 2, ...), que a previsao da leva soma pelo ticket mais longo de cada uma
  onda?: number
  // de onde veio a previsao: a mediana do perfil no time.md (o painel), o motivo do agente que saiu
  // dela, ou o julgamento do agente sem base
  fonte?: 'mediana' | 'motivo' | 'agente'
  // no modo inline, o custo da sessao (US$) no primeiro marco ticket e o gasto ate o portao; nos
  // paralelos, a soma dos turnos dos agentes que marcaram o ticket, pelos tokens e o preco do modelo
  custoInicio?: number
  custo?: number
  agentes?: string[]
  // os tokens do ticket, no total (entrada, saida e cache), medidos no transcript no portao e no
  // fechamento: os dos agentes que o marcaram, ou, sem agente, os da sessao entre o inicio e o fim
  // dele (hooks/tokens-do-transcript.js). O null e a medida cortada que o plugin 1.25.0 gravou
  tokens?: number | null
  // os trechos [inicio, fim] em que o ticket esteve aberto, do marco ticket ao portao (null: o aberto),
  // que os tokens sem agente medem; sem o campo, a leva gravada antes vale [inicioEm, fimEm]
  trechos?: [number, number | null][]
}

// Um item da implementacao (a Conciliacao ou, no inline, a Verificacao inteira), da revisao, das correcoes ou da qualidade (marco item).
export type LevaItem = {
  fase: 'implement' | 'revisao' | 'correcoes' | 'qualidade'
  titulo: string
  estado: 'em-curso' | 'verde' | 'vermelho'
  detalhe?: string
  inicioEm: number
  fimEm?: number
  // o tempo em que o item ficou parado esperando (a conciliacao esperando o ticket seguinte), que o
  // tempo dele nao conta, e a hora em que a espera aberta comecou
  esperaMs?: number
  esperaDesde?: number
  // o custo da sessao (US$) no primeiro marco do item e no marco com o portao. Os dois pontos, e nao
  // a diferenca como no ticket: o desenho cruza os itens da fase e soma a fase do primeiro ao ultimo
  custoInicio?: number
  custoFim?: number
  // o sub-agente que marcou o item, e os tokens dele, como os do ticket: os desse agente, ou, sem
  // agente, os da sessao, nos trechos em que o item esteve aberto
  agentes?: string[]
  tokens?: number | null
  // os trechos [inicio, fim] em que o item esteve aberto, sem as esperas (null: o aberto), como os do ticket
  trechos?: [number, number | null][]
}

export type Leva = {
  documento: string
  fase: string
  fases: string[]
  entradas?: Record<string, number>
  // o custo da sessao (US$) na primeira entrada de cada fase, rebaseado na retomada como o
  // custoInicio: o time.md da a fase o que a sessao gastou ate a entrada da seguinte
  custoEntradas?: Record<string, number>
  inicio?: number
  fim?: number
  // a previsao da leva inteira em minutos, do inicio ao fechamento (marco tickets)
  previsao?: number
  // os intervalos [inicio, fim] em que a leva esperou o usuario (permissao pendente, ou a sessao
  // parada ate ele digitar), que o tempo da maquina desconta
  esperas?: [number, number][]
  // a sessao parada pelo limite de uso (o StopFailure de rate_limit) desde esta hora: uma espera
  // aberta, que o proximo turno do laco principal fecha nas esperas
  pausaDesde?: number
  // a entrada na fase fechamento ja gravou a leva no time.md do vault
  noTimeMd?: boolean
  tickets: LevaTicket[]
  itens?: LevaItem[]
  sujos?: string[]
  modo?: 'inline' | 'sub-agents' | 'workflow'
  // o branch da leva (marco fase implement), que a aba Codigo segue enquanto o git o acha
  branch?: string
  // o resumo da leva com o grill dela, que o agente manda no fechamento: o curto e o completo, que a
  // aba Grill mostra no lugar do resumo do entendimento
  resumo?: string
  resumoCompleto?: string
  fechada: boolean
  // a hora em que o /cpv rodou depois do fechamento
  cpv?: number
  // o custo da sessao (US$) no inicio, rebaseado na retomada, e o da leva medido desde ele
  // (session.measure e fechamento); ausentes onde a sessao nao tem custo
  custoInicio?: number
  custo?: number
  // o aviso da janela de 5 h em 90% ja saiu nesta leva
  avisoDaJanela?: boolean
  // a hora do ultimo marco aplicado; o hooks/so-com-pedido.ts libera o commit da leva por ela
  marcadaEm?: number
  // as sessoes que marcaram a leva (o /clear e a retomada abrem outra), cujos transcripts os tokens
  // leem, e o total de tokens de cada fase com itens; a leva sem sessoes vale a sessao atual
  sessoes?: string[]
  tokensDasFases?: Record<string, number>
}

// A ultima medida da sessao (session.measure); a janela de 5 h so vem na assinatura.
export type LevaMedida = {
  custo?: number
  contexto?: number
  janela?: { kind: string; percentUsed: number; resetsAt?: string }
}

// Uma leva fechada no historico do workspace, com os modelos distintos dos agentes dela.
export type LevaHistorico = Leva & { modelos: string[] }

export type LevaAgente = {
  id: string
  tipo: 'agente' | 'workflow'
  nome: string
  modelo: string
  // aguardando: waiting ou idle na lista oficial ($.agent.list)
  estado: 'rodando' | 'aguardando' | 'concluido' | 'falhou' | 'parado'
  inicio: number
  duracao?: number
  agentId?: string
  taskId?: string
  // a hora da ultima ferramenta que o sub-agente chamou
  atividade?: number
  // veio da sessao de antes do /clear ou do /resume
  herdado?: boolean
  // aberto sem leva aberta: so alimenta o alerta, fora do cartao Fora dos tickets
  foraDaLeva?: boolean
}

// Uma pergunta do grill pelo tema (o header do AskUserQuestion); sem resposta ainda, aguardando.
export type GrillPergunta = {
  id: string
  pergunta: string
  tema: string
  resposta?: string
}

// O grill do movimento 1 do /faz (marcos grill, entendimento e linha).
export type Grill = {
  // a chave do grill no $.store, ao lado da raiz do workspace
  id: string
  pedido: string
  inicio: number
  perguntas: GrillPergunta[]
  // o documento do entendimento gravado, e a hora em que o grill terminou
  documento?: string
  fim?: number
  // o resumo do grill que o agente manda no entendimento: o curto e o completo, atras do Expandir da aba Grill
  resumo?: string
  resumoCompleto?: string
  // a linha da leva que o /faz imprimiu ao fim do grill (marco linha)
  linha?: string
  // fora do Resumo (o inicio da leva); a aba Grill o guarda ate o Limpar painel
  fora?: boolean
  // a URL da pagina da grill-tela que o grill consulta, enquanto ela esta aberta
  tela?: string
  // a pagina voltou ao CLI ou terminou: a consulta dela para
  telaFim?: boolean
  // o canal deste grill, por cima do configurado: cli, o que o usuario pediu no terminal ou que voltou
  // ao CLI (o AskUserQuestion dele nao vai mais a grill-tela); painel, o que ele pediu no
  // painel Faz do herdr-app
  canal?: 'cli' | 'painel'
  // a URL da sessao que o registrar da grill-tela criou para o grill do terminal
  registro?: string
}

// Uma questao e uma rodada de um grill na grill-tela, como a rota estado dela as traz e o plugin as publica.
export type QuestaoDaTela = { id: string; cabecalho: string; titulo: string; contexto?: string; opcoes: { rotulo: string; descricao?: string; recomendada?: boolean; previa?: string }[] }
export type RodadaDaTela = { rodada: number; questoes: QuestaoDaTela[] }
// A tela final de um grill na grill-tela: a tabela de decisoes, com a proveniencia que o agente soube dar.
export type FinalDaTela = { tabela: { decisao: string; escolha: string; motivo?: string; alternativas?: string[]; origem?: string; duravel?: boolean }[] }
// O rascunho de uma questao no grill no painel: a opcao marcada, a resposta propria, a nota e a
// nao-resposta (delegado, esclarecer, adiado), como a pagina da grill-tela os guarda.
export type RascunhoDaQuestao = { opcao: number | null; propria: string; com: string; nao: string | null }
// O grill no painel: o grill na tela respondido na aba Grill do painel Faz do herdr-app, enquanto o
// painel passou na conferencia. A rodada aberta ou a tela final vem da grill-tela; o resto e o
// rascunho, com os campos que a pagina guarda no estado dela.
export type GrillNoPainel = {
  // o endereco do grill na grill-tela, o mesmo do grill
  url: string
  rodada?: RodadaDaTela
  // a tela final, e a versao do estado da pagina em que ela chegou: a republicada recomeca as marcas de ADR
  final?: FinalDaTela
  versao?: number
  // a questao a vista, uma por vez
  questao: number
  // a maior questao ja aberta na rodada: as de depois valem a recomendada sem o usuario as ter visto
  vistas?: number
  // a revisao de todas as respostas aberta, antes do envio da rodada
  revisao?: boolean
  // o campo aberto na questao a vista: a resposta propria, a nota ou a mensagem a parte (o com texto fica aberto sempre)
  campo?: 'propria' | 'nota' | 'texto'
  // por id da questao; a que nao tem rascunho vale a recomendada
  resp: Record<string, RascunhoDaQuestao>
  // a mensagem a parte, e quantas ja foram ao agente
  texto: string
  enviadas: number
  // as caixas Registrar como ADR em que o usuario mexeu, pelo indice da decisao; sem marca, vale a duravel
  adr: Record<number, boolean>
  // o texto do ajuste da tela final; null, o campo fechado
  ajuste: string | null
  // quantas vezes uma regra, e nao a digitacao, trocou o texto de um campo (a opcao ou a nao-resposta
  // que limpa a resposta propria, o Cancelar do ajuste): entra no dono do campo da visao
  trocas: number
  // a recusa do ultimo envio
  erro?: string
}

// A base do diff da sessao, tirada no inicio dela.
export type CodigoBase = {
  raiz: string
  // o commit do working tree de entao (git stash create), ou o HEAD se estava limpo
  commit: string
  // os nao rastreados de entao, que ficam fora da lista
  soltos: string[]
  // os rastreados que ja estavam mudados contra o HEAD de entao: a aba Changes os marca como de antes da sessao
  sujos?: string[]
  // o HEAD de entao: o arquivo que a sessao mudou, fora do status com o HEAD andado, ja foi commitado
  head?: string
}

// Um arquivo que a sessao mudou: os hunks do diff contra a base.
export type CodigoArquivo = {
  caminho: string
  mais: number
  menos: number
  diff: string
  // o bloco inteiro do arquivo no diff do git, que o Copiar diff leva
  patch: string
}

// A arvore do projeto da aba Codigo: os caminhos que o git nao ignora, e os criados na sessao;
// semGit, a raiz nao esta num repositorio git ou o git nao rodou.
export type Arvore = {
  arquivos: string[]
  novos: string[]
  // os que mudaram desde a base da sessao (o diff contra o commit dela)
  mudados: string[]
  semGit?: boolean
}

// O repositorio da aba Changes, do git status contra o HEAD: um arquivo aparece uma vez em cada
// lado em que tem mudanca, dentro (no index, vai no commit) e fora (no working tree ou nao rastreado).
// Marca: N novo, M alterado, D apagado, U em conflito.
export type GitArquivo = { caminho: string; lado: 'dentro' | 'fora'; marca: 'N' | 'M' | 'D' | 'U'; mais: number; menos: number; binario?: boolean }
// um branch local: o upstream dele a frente e atras, e a hora do ultimo commit (segundos)
export type GitBranch = { nome: string; atual: boolean; frente: number; atras: number; em: number }
// um commit do log: enviado, ja esta no upstream; em, a hora (segundos); inteiro, o hash inteiro;
// head, o do HEAD; refs, os branches e tags que apontam para ele; grafo, o desenho do git log --graph
// na linha dele e, em antes, as linhas so de ligacao que vem antes dela; pais, os hashes inteiros dos pais
export type GitCommit = { hash: string; assunto: string; em: number; enviado: boolean; inteiro?: string; autor?: string; head?: boolean; refs?: string[]; grafo?: string; antes?: string[]; pais?: string[] }
// O commit aberto na vista Commits, do git show: os pais, o autor, a mensagem inteira, os arquivos com
// as contas e, no arquivo aberto, o diff dele e o patch que o Copiar diff leva.
export type CommitAberto = { hash: string; inteiro: string; pais: string[]; autor: string; em: number; mensagem: string; arquivos: { caminho: string; marca: GitArquivo['marca']; mais: number; menos: number }[]; aberto?: string; diff?: string }
export type Git = {
  raiz: string
  // null: o HEAD destacado
  branch: string | null
  upstream?: string
  frente: number
  atras: number
  arquivos: GitArquivo[]
  branches: GitBranch[]
  commits: GitCommit[]
  // o repositorio sem nenhum commit ainda
  semHead?: boolean
  // o HEAD (branch.oid) do status
  head?: string
  // as worktrees do repositorio (git worktree list), a principal primeiro
  worktrees?: GitWorktree[]
  // as tags e os branches remotos (origin/main, sem o origin/HEAD), para a aba Git
  tags?: string[]
  remotos?: string[]
  // a raiz fora de um repositorio git, ou o git que nao rodou
  semGit?: boolean
}
// o diff aberto na aba Changes, um por vez: o lado e o caminho, os hunks e o patch que o Copiar diff leva
export type GitAberto = { lado: GitArquivo['lado']; caminho: string; diff: string; patch: string }
// as abas da aba Git: o Historico (o grafo), os Arquivos (os dois lados do commit), a Arvore (a Files) e as Worktrees
export type VistaDoChanges = 'historico' | 'arquivos' | 'arvore' | 'worktrees'
// O aviso da aba Git embaixo da barra de acoes, depois de um Pull, Push, Fetch, merge, checkout ou
// branch nova: ok ou erro, o titulo e a mensagem do git. conflito: o merge que parou, com os arquivos
// em conflito; enviado, o pedido que o Resolver com IA ja mandou ao agente
export type AvisoDoGit = { tipo: 'ok' | 'erro'; titulo: string; texto: string; conflito?: { de: string; em: string; arquivos: string[] }; enviado?: string }
// Uma worktree do repositorio: atual, a da sessao; sumida, a pasta que saiu do disco (o prune tira o
// registro); sujos, os arquivos com mudanca, so lidos com a vista Worktrees aberta
export type GitWorktree = { caminho: string; branch: string | null; principal: boolean; atual: boolean; sumida?: boolean; sujos?: number }

// Os tokens de um loop (o principal ou um sub-agente) somados turno a turno, e o modelo do ultimo.
export type UsoDoLoop = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  modelo: string
}

declare module 'claude-code' {
  interface PluginState {
    'macrex-skills': {
      leva: Leva | null
      agentes: LevaAgente[]
      skills: string[]
      historico: LevaHistorico[]
      grill: Grill | null
      // o grill foi aberto nesta sessao: so ele leva o AskUserQuestion a pagina
      grillDaSessao: boolean
      // o grill no painel desta sessao, com o rascunho da rodada aberta
      grillNoPainel: GrillNoPainel | null
      aba: 'resumo' | 'grill' | 'execucao' | 'codigo' | 'uso'
      // os ids dos tickets abertos na aba Execucao, que mostram as notas
      ticketsAbertos: string[]
      // o resumo da aba Grill expandido no completo
      resumoAberto: boolean
      // o Prompt da leva ja executada aberto no cartao dele, na aba Grill
      promptAberto: boolean
      // por loop: 'sessao' para o principal, o agentId para cada sub-agente
      uso: Record<string, UsoDoLoop>
      medida: LevaMedida | null
      base: CodigoBase | null
      codigo: CodigoArquivo[]
      // o arquivo com o diff aberto na aba Codigo: um so, abrir outro fecha o anterior
      aberto: string | null
      arvore: Arvore | null
      // as pastas abertas da arvore, com / no fim, e as fechadas no So alterados
      pastas: string[]
      fechadas: string[]
      filtro: string
      // o So alterados da aba Codigo; null, sem escolha: ligado quando a sessao ja mudou algum arquivo
      soAlterados: boolean | null
      // a aba Git: o repositorio lido, a vista, o diff aberto, a mensagem do commit (escrita pela
      // IA ou nao, e a IA escrevendo), o Emendar, o Push logo em seguida, o grupo de refs aberto
      // (Branches, Tags ou Remotos) e o ref com o menu aberto, o nome da branch nova (null: o
      // formulario fechado) e de onde ela sai (null: do HEAD), o Merge aberto, a acao do git rodando e o aviso dela
      git: Git | null
      vistaChanges: VistaDoChanges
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
      // as chaves dos alertas ja avisados num toast
      alertados: string[]
      // a permissao pendente, o loop que a pediu (sem agentId, o principal) e desde quando
      permissao: { ferramenta: string; agentId?: string; desde?: number } | null
      // a hora em que o laco principal parou com a leva aberta, ate o proximo prompt
      ocioso: number | null
    }
  }
}
