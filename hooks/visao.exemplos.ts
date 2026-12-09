// Estados de exemplo do painel, um por aba com a leva em implement e um por estado da barra de acao,
// o repouso, o grill sem leva, o grill em curso com a pagina da grill-tela, o grill no painel com a
// rodada aberta e com a tela final, a Execucao com os itens das
// fases, a aba Codigo fora de um repositorio git e com o diff aberto acima do teto, e a leva fechada sem o /cpv: o
// scripts/exemplos-da-visao.ts grava a visao de cada um para o mod do herdr-app ter o que desenhar, e
// o hooks/visao.test.ts parte deles e confere que cada um produz uma.

import type { Git, Grill, GrillNoPainel, Leva, LevaAgente } from '../types/index.d.ts'
import type { EntradaDaVisao } from './painel/dominio/visao.ts'
import { pedidoDoConflito } from './painel/dominio/git.ts'

const AGORA = Date.UTC(2026, 10, 28, 15, 0, 0)
const min = (n: number) => AGORA - n * 60000
const DOC = '2026-11-26 Painel da leva no herdr-app - entendimento do grill'

const grill: Grill = {
  id: 'g1',
  pedido: 'Levar o painel da leva ao herdr-app',
  inicio: min(17),
  fim: min(14),
  documento: DOC,
  linha: `/macrex-skills:faz ${DOC}`,
  resumo: 'O painel da leva vai para a coluna da direita do herdr-app, no lugar do pane, e cai no pane quando o layout não tem o bloco Faz. Os cliques voltam pela key de cada botão. Roda em sub-agents, uma onda por dependência.',
  resumoCompleto:
    'O painel da leva vai para a coluna da direita do herdr-app, no lugar do pane do Claude Code, como o mod painel-macrex do painel-faz-herdr.\n\n' +
    'Decisões: o layout sem o bloco Faz cai no pane de sempre; os cliques do painel voltam para a sessão pela mesma tabela de elementos, com o efeito de cada botão guardado pela key; a sessão e o mod conversam por arquivos na pasta do terminal.\n\n' +
    'Fora desta leva: os terminais de uma máquina remota, que ficaram sem resposta.\n\n' +
    'Execução: sub-agents, uma onda por dependência.',
  fora: true,
  perguntas: [
    { id: 'p1', tema: 'Canal', pergunta: 'O painel aparece no lugar do pane ou ao lado dele?', resposta: 'No lugar do pane, na coluna da direita' },
    { id: 'p2', tema: 'Sem o bloco', pergunta: 'E quando o layout do herdr-app não tem o bloco Faz?', resposta: 'Cai no pane de sempre' },
    { id: 'p3', tema: 'Cliques', pergunta: 'Como os cliques do painel voltam para a sessão?', resposta: 'Pela mesma tabela de elementos, com o efeito de cada botão guardado pela key' },
    { id: 'p4', tema: 'Máquina remota', pergunta: 'Terminais de uma máquina remota entram nesta leva?', resposta: 'sem resposta' },
    { id: 'p5', tema: 'Modo', pergunta: 'Inline, sub-agents ou workflow?', resposta: 'Sub-agents, uma onda por dependência' },
  ],
}

const leva: Leva = {
  documento: DOC,
  fase: 'implement',
  fases: ['spec', 'tickets', 'implement'],
  entradas: { spec: min(14), tickets: min(12), implement: min(10) },
  inicio: min(14),
  previsao: 25,
  modo: 'sub-agents',
  branch: 'leva/painel-herdr-app',
  fechada: false,
  custoInicio: 1,
  custo: 4.12,
  tickets: [
    { id: 'T1', titulo: 'Espelho da árvore em JSON', estado: 'verde', onda: 1, previsao: 4, testes: '14/14', reparos: 0, inicioEm: min(10), fimEm: min(6.8), custo: 0.38, tokens: 412_000, agentes: ['a1'], notas: 'A árvore do pane vai ao arvore.json a cada 400 ms.' },
    { id: 'T2', titulo: 'Cliques devolvidos pela key', estado: 'verde', onda: 1, previsao: 5, testes: '9/9', reparos: 1, inicioEm: min(10), fimEm: min(3.9), custo: 0.71, tokens: 1_254_000, agentes: ['a2'], notas: 'Os cliques voltam pela key de cada Button e Input. O reparo: a key do campo do filtro não entrava na tabela.' },
    { id: 'T3', titulo: 'layout.select e layout.show', estado: 'verde', onda: 1, previsao: 3, testes: '6/6', reparos: 0, inicioEm: min(10), fimEm: min(7.5), custo: 0.29, tokens: 298_600, agentes: ['a3'] },
    { id: 'T4', titulo: 'Queda para o pane sem o bloco', estado: 'em-curso', onda: 2, previsao: 4, inicioEm: min(2.8), agentes: ['a4'] },
    { id: 'T5', titulo: 'Teste e2e contra o golden', estado: 'pendente', onda: 3, previsao: 6 },
  ],
  itens: [{ fase: 'implement', titulo: 'Conciliação 1', estado: 'verde', detalhe: '3/3', inicioEm: min(3.6), fimEm: min(2.8), tokens: 84_300 }],
}

const agente = (id: string, nome: string, estado: LevaAgente['estado'], inicio: number, extra: Partial<LevaAgente> = {}): LevaAgente => ({
  id,
  agentId: id,
  tipo: 'agente',
  nome,
  modelo: 'claude-sonnet-5-5',
  estado,
  inicio: min(inicio),
  ...extra,
})
const agentes: LevaAgente[] = [
  agente('a1', 'T1 · espelho da árvore', 'concluido', 10, { duracao: 192000 }),
  agente('a2', 'T2 · cliques pela key', 'concluido', 10, { duracao: 365000 }),
  agente('a3', 'T3 · layout.select', 'concluido', 10, { duracao: 151000 }),
  agente('a4', 'T4 · queda para o pane', 'rodando', 2.8, { atividade: min(0.2) }),
  agente('a5', 'Explore · API do herdr-app', 'rodando', 12, { modelo: 'claude-haiku-5-5', atividade: min(11.3) }),
]

const arquivo = (caminho: string, mais: number, menos: number) => ({
  caminho,
  mais,
  menos,
  diff: `@@ -112,5 +112,7 @@ registrarNucleo(on, ctx)\n   const desenhar = () => {\n-    $.ui.render(pane, desenharPane(estado))\n+    const arvore = desenharPane(estado)\n+    $.ui.render(pane, arvore)\n+    if (noHerdr) espelhar(arvore)\n   }`,
  patch: `diff --git a/${caminho} b/${caminho}\n`,
})
const codigo = [
  arquivo('.claude-plugin/plugin.json', 1, 1),
  arquivo('hooks/painel/desenho/espelho.ts', 86, 0),
  arquivo('hooks/painel/features/fora-do-pane.ts', 41, 12),
  arquivo('hooks/painel/features/nucleo.ts', 3, 1),
  arquivo('hooks/painel/estado.ts', 9, 2),
  arquivo('hooks/painel.test.ts', 44, 18),
]
const outros = Array.from({ length: 208 }, (_, i) => `skills/exemplo/arquivo-${String(i).padStart(3, '0')}.md`)
// um diff de 1241 linhas, acima do teto da visao (1000)
const LONGO = 'hooks/painel.test.ts'
const diffLongo = ['@@ -40,0 +41,1240 @@', ...Array.from({ length: 1240 }, (_, i) => `+    expect(quadros[${i}]).toBe(golden[${i}])`)].join('\n')

const base: EntradaDaVisao = {
  aba: 'resumo',
  leva,
  grill,
  agentes,
  skills: ['to-spec', 'to-tickets'],
  historico: [],
  base: { raiz: 'D:/ws/skills-publico', commit: 'a724478', soltos: [] },
  codigo,
  arvore: { arquivos: [...codigo.map(a => a.caminho), ...outros], novos: ['hooks/painel/desenho/espelho.ts'], mudados: codigo.map(a => a.caminho).filter(c => !c.endsWith('espelho.ts')) },
  fechadas: [],
  pastas: [],
  aberto: null,
  filtro: '',
  soAlterados: null,
  ticketsAbertos: [],
  resumoAberto: false,
  promptAberto: false,
  grillNoPainel: null,
  uso: {
    sessao: { modelo: 'claude-fable-5-2', input_tokens: 38200, output_tokens: 21600, cache_read_input_tokens: 1000000, cache_creation_input_tokens: 60000 },
    a1: { modelo: 'claude-sonnet-5-5', input_tokens: 6000, output_tokens: 4000, cache_read_input_tokens: 190000, cache_creation_input_tokens: 4000 },
    a2: { modelo: 'claude-sonnet-5-5', input_tokens: 8000, output_tokens: 6000, cache_read_input_tokens: 250000, cache_creation_input_tokens: 4000 },
    a3: { modelo: 'claude-sonnet-5-5', input_tokens: 5000, output_tokens: 4000, cache_read_input_tokens: 130000, cache_creation_input_tokens: 3000 },
    a4: { modelo: 'claude-sonnet-5-5', input_tokens: 5500, output_tokens: 4300, cache_read_input_tokens: 84000, cache_creation_input_tokens: 2200 },
    a5: { modelo: 'claude-haiku-5-5', input_tokens: 6100, output_tokens: 3400, cache_read_input_tokens: 84000, cache_creation_input_tokens: 2500 },
  },
  medida: { custo: 5.12, contexto: 41, janela: { kind: 'five_hour', percentUsed: 62, resetsAt: new Date(AGORA + 134 * 60000).toISOString() } },
  permissao: null,
  git: null,
  vistaChanges: 'arquivos',
  abertoGit: null,
  mensagem: '',
  mensagemIa: false,
  iaRodando: false,
  emendar: false,
  pushDepois: false,
  refsGrupo: null,
  refMenu: null,
  novaBranch: null,
  novaDe: null,
  mergeAberto: false,
  gitRodando: null,
  gitAviso: null,
  commitAberto: null,
  commitsTodas: false,
  commitsBusca: '',
  raiz: 'D:/ws/skills-publico',
  agora: AGORA,
}

// o repositorio da aba Changes sem leva: dois arquivos dentro do commit e quatro fora, o GLOSSARY.md
// ja sujo antes da sessao, dois commits por enviar e tres por baixar (do ultimo Fetch), tres branches,
// duas tags e tres remotos
const s = (horas: number) => Math.floor(AGORA / 1000 - horas * 3600)
const git: Git = {
  raiz: 'D:/ws/skills-publico',
  branch: 'main',
  upstream: 'origin/main',
  frente: 2,
  atras: 3,
  arquivos: [
    { caminho: 'hooks/painel/dominio/visao.ts', lado: 'dentro', marca: 'M', mais: 41, menos: 12 },
    { caminho: 'hooks/visao.test.ts', lado: 'dentro', marca: 'M', mais: 44, menos: 18 },
    { caminho: 'hooks/painel/desenho/aba-changes.ts', lado: 'fora', marca: 'N', mais: 86, menos: 0 },
    { caminho: 'hooks/painel/features/nucleo.ts', lado: 'fora', marca: 'M', mais: 3, menos: 1 },
    { caminho: '.claude-plugin/plugin.json', lado: 'fora', marca: 'M', mais: 1, menos: 1 },
    { caminho: 'GLOSSARY.md', lado: 'fora', marca: 'M', mais: 3, menos: 1 },
  ],
  branches: [
    { nome: 'main', atual: true, frente: 2, atras: 3, em: s(0.1) },
    { nome: 'grill-tela-historico', atual: false, frente: 1, atras: 4, em: s(72) },
    { nome: 'image-preview-linux', atual: false, frente: 0, atras: 12, em: s(24 * 15) },
  ],
  // o grafo: o main por enviar, uma branch que saiu do f21f43e e o que ja esta na origem
  commits: [
    { hash: '7c1e9d4', inteiro: '7c1e9d4a0b2c3d4e5f60718293a4b5c6d7e8f901', assunto: 'Calcula a visão da aba Changes num lugar só', em: s(0.07), enviado: false, autor: 'Guilherme Gabriel', head: true, refs: ['main'], grafo: '*', pais: ['2b80f6a1c2d3e4f5061728394a5b6c7d8e9f0a1b'] },
    { hash: '2b80f6a', inteiro: '2b80f6a1c2d3e4f5061728394a5b6c7d8e9f0a1b', assunto: 'Troca a aba Código pela Changes no painel da leva', em: s(0.5), enviado: false, autor: 'Guilherme Gabriel', refs: [], grafo: '*', pais: ['f21f43e3e4f5061728394a5b6c7d8e9f0a1b2c3d'] },
    { hash: 'a913c0e', inteiro: 'a913c0e2d3e4f5061728394a5b6c7d8e9f0a1b2c', assunto: 'Testa a grill-tela com o histórico de grills', em: s(3), enviado: true, autor: 'Guilherme Gabriel', refs: ['origin/grill-tela-historico', 'grill-tela-historico'], grafo: '| *', pais: ['f21f43e3e4f5061728394a5b6c7d8e9f0a1b2c3d'] },
    { hash: 'f21f43e', inteiro: 'f21f43e3e4f5061728394a5b6c7d8e9f0a1b2c3d', assunto: 'Leva ao glossário a barra de ação e as cinco abas do painel da leva', em: s(20), enviado: true, autor: 'Guilherme Gabriel', refs: ['origin/main', 'tag: 1.25.0'], grafo: '*', antes: ['|/'], pais: ['d5b35174f5061728394a5b6c7d8e9f0a1b2c3d4e'] },
    { hash: 'd5b3517', inteiro: 'd5b35174f5061728394a5b6c7d8e9f0a1b2c3d4e', assunto: 'Reorganiza o painel da leva em cinco abas, com o Resumo numa tela e a barra de ação', em: s(22), enviado: true, autor: 'Guilherme Gabriel', refs: [], grafo: '*', pais: ['c0ffee0000000000000000000000000000000000'] },
  ],
  tags: ['1.24.0', '1.25.0'],
  remotos: ['origin/grill-tela-historico', 'origin/image-preview-linux', 'origin/main'],
}
// o merge de origin/image-preview-linux que parou em conflito no image-preview.ts
const CONFLITO = { de: 'origin/image-preview-linux', em: 'main', arquivos: ['plugins/image-preview/hooks/image-preview.ts'] }
const NUCLEO = 'hooks/painel/features/nucleo.ts'
const semLeva = { ...base, leva: null, agentes: [], aba: 'codigo', git, base: { ...base.base!, sujos: ['GLOSSARY.md'] } }

// a leva sem alerta: o agente sem saida ja concluiu
const semAlerta = { ...base, agentes: agentes.map(a => (a.id === 'a5' ? { ...a, estado: 'concluido' as const, duracao: 60000 } : a)) }
const grillNaTela: Grill = { ...grill, fora: undefined, tela: 'http://127.0.0.1:4321/g/skills-publico/20261128-142900?t=abc123' }
// o grill em curso, aguardando a resposta da terceira pergunta
const grillEmCurso: Grill = { ...grill, fora: undefined, documento: undefined, fim: undefined, linha: undefined, resumo: undefined, resumoCompleto: undefined, perguntas: [...grill.perguntas.slice(0, 2), { ...grill.perguntas[2]!, resposta: undefined }] }
// o grill no painel: a rodada 2 aberta na grill-tela, com tres questoes; a primeira ja tem
// outra opcao marcada e uma nota, a segunda vale a recomendada e a terceira foi delegada ao agente
const rodadaNoPainel: GrillNoPainel = {
  url: grillNaTela.tela!,
  rodada: {
    rodada: 2,
    questoes: [
      {
        id: 'Q1', cabecalho: 'Cliques', titulo: 'Como os cliques do painel voltam para a sessão?', contexto: 'O mod do herdr-app não fala com a sessão: os dois dividem uma pasta por terminal.',
        opcoes: [
          { rotulo: 'Pela key de cada botão', descricao: 'O mod grava a key na pedidos.json, e a sessão acha o efeito na árvore do pane.', recomendada: true, previa: '{ "fila": [\n  { "id": 7, "key": "aba:grill", "tipo": "press" }\n] }' },
          { rotulo: 'Por um servidor local', descricao: 'A sessão sobe uma porta e o mod chama por HTTP.' },
          { rotulo: 'Pelo terminal', descricao: 'O mod digita um comando no terminal da sessão.' },
        ],
      },
      { id: 'Q2', cabecalho: 'Máquina remota', titulo: 'Terminais de uma máquina remota entram nesta leva?', opcoes: [{ rotulo: 'Não', descricao: 'Ficam para depois da avaliação.', recomendada: true }, { rotulo: 'Sim', descricao: 'A pasta dividida passa a ser a do core remoto.' }] },
      { id: 'Q3', cabecalho: 'Modo', titulo: 'Inline, sub-agents ou workflow?', opcoes: [{ rotulo: 'Sub-agents', descricao: 'Uma onda por dependência.', recomendada: true }, { rotulo: 'Inline', descricao: 'Um ticket por vez, na sessão.' }] },
    ],
  },
  questao: 0,
  resp: { Q1: { opcao: 1, propria: '', com: 'a porta já existe, a da grill-tela', nao: null }, Q3: { opcao: null, propria: '', com: '', nao: 'delegado' } },
  texto: '',
  enviadas: 0,
  adr: {},
  ajuste: null,
  trocas: 0,
}
// a tela final do grill no painel: cinco decisoes, tres duraveis; o usuario desmarcou a ADR da segunda e marcou a da quarta
const finalNoPainel: GrillNoPainel = {
  url: grillNaTela.tela!,
  final: {
    tabela: [
      { decisao: 'Canal', escolha: 'No lugar do pane, na coluna da direita', motivo: 'O herdr-app já tem a coluna, com Files e Changes.', alternativas: ['Ao lado do pane'], origem: 'aceitou', duravel: true },
      { decisao: 'Sem o bloco', escolha: 'Cai no pane de sempre', motivo: 'O layout é do usuário, e outro instalador pode tirar o bloco.', alternativas: ['Recusar o comando', 'Instalar o bloco sozinho'], origem: 'aceitou', duravel: true },
      { decisao: 'Cliques', escolha: 'Pela key de cada botão, na pedidos.json', motivo: 'A sessão acha o efeito na árvore do pane.', alternativas: ['Por um servidor local'], origem: 'ditou', duravel: true },
      { decisao: 'Máquina remota', escolha: 'Fica fora desta leva', origem: 'agente' },
      { decisao: 'Modo', escolha: 'Sub-agents, uma onda por dependência', origem: 'aceitou' },
    ],
  },
  versao: 9,
  questao: 0,
  resp: {},
  texto: '',
  enviadas: 0,
  adr: { 1: false, 3: true },
  ajuste: null,
  trocas: 0,
}
const grillNaFinal: Grill = { ...grillEmCurso, tela: grillNaTela.tela, perguntas: grill.perguntas }
const grillNoPainel: Grill = { ...grillEmCurso, tela: grillNaTela.tela, perguntas: [...grill.perguntas.slice(0, 2), ...rodadaNoPainel.rodada!.questoes.map(q => ({ id: `tela:2:${q.id}`, tema: q.cabecalho, pergunta: q.titulo }))] }
const concluidos = agentes.map(a => ({ ...a, estado: 'concluido' as const, duracao: a.duracao ?? 120000 }))
const verdes = leva.tickets.map(t => ({ ...t, estado: 'verde' as const, fimEm: t.fimEm ?? min(0.5), inicioEm: t.inicioEm ?? min(2) }))

export const EXEMPLOS: Record<string, EntradaDaVisao> = {
  // cada aba com a leva em implement; o agente sem saida da o alerta da barra
  resumo: base,
  grill: { ...base, aba: 'grill' },
  // o resumo do grill expandido no completo, e o Prompt da leva ja executada aberto no cartao dele
  'grill-expandido': { ...base, aba: 'grill', resumoAberto: true, promptAberto: true },
  // a aba Grill com o grill em curso e a rodada na pagina da grill-tela: o Grill na tela vem no corpo
  'grill-tela': { ...base, aba: 'grill', leva: null, agentes: [], codigo: [], grill: { ...grillEmCurso, tela: grillNaTela.tela } },
  // o grill no painel: a rodada aberta na aba Grill, com a faixa das questoes e uma por vez, com a barra
  // dela; na ultima questao, com a nao-resposta ligada, a mensagem a parte escrita e o Revisar antes de
  // enviar no lugar do Proxima; e a revisao, com o Voltar e o Enviar tudo ao agente na barra
  'grill-rodada': { ...base, aba: 'grill', leva: null, agentes: [], codigo: [], grill: grillNoPainel, grillNoPainel: rodadaNoPainel },
  'grill-rodada-ultima': { ...base, aba: 'grill', leva: null, agentes: [], codigo: [], grill: grillNoPainel, grillNoPainel: { ...rodadaNoPainel, questao: 2, vistas: 2, texto: 'e os terminais remotos?', enviadas: 1, erro: 'a grill-tela não respondeu' } },
  'grill-rodada-revisao': { ...base, aba: 'grill', leva: null, agentes: [], codigo: [], grill: grillNoPainel, grillNoPainel: { ...rodadaNoPainel, questao: 2, vistas: 2, revisao: true } },
  // a tela final do grill no painel, para confirmar; e com o campo do ajuste aberto e escrito, depois de um envio recusado
  'grill-final': { ...base, aba: 'grill', leva: null, agentes: [], codigo: [], grill: grillNaFinal, grillNoPainel: finalNoPainel },
  'grill-final-ajuste': { ...base, aba: 'grill', leva: null, agentes: [], codigo: [], grill: grillNaFinal, grillNoPainel: { ...finalNoPainel, ajuste: 'A máquina remota entra, sim: é o meu caso de todo dia.', erro: 'a grill-tela não respondeu' } },
  execucao: { ...base, aba: 'execucao', ticketsAbertos: ['T2'] },
  // a aba Execucao com a leva na qualidade: os tickets verdes e os itens de Revisao, Correcoes e
  // Qualidade, em cada estado (verde, vermelho, em curso sem detalhe e aguardando)
  'execucao-fases': {
    ...base,
    aba: 'execucao',
    agentes: concluidos,
    leva: {
      ...leva,
      fase: 'qualidade',
      fases: [...leva.fases, 'revisao', 'correcoes', 'qualidade'],
      entradas: { ...leva.entradas, revisao: min(5), correcoes: min(3), qualidade: min(2) },
      tickets: verdes,
      itens: [
        ...leva.itens!,
        { fase: 'revisao', titulo: 'Standards', estado: 'verde', detalhe: '2 achados', inicioEm: min(5), fimEm: min(4), custoInicio: 4, custoFim: 4.2, tokens: 310_000 },
        { fase: 'revisao', titulo: 'Spec', estado: 'verde', detalhe: 'sem achados', inicioEm: min(5), fimEm: min(3.5), custoInicio: 4.2, custoFim: 4.35, tokens: 150_500 },
        { fase: 'correcoes', titulo: 'Ajustes', estado: 'vermelho', detalhe: '1 de 2', inicioEm: min(3), fimEm: min(2), tokens: 96_000 },
        { fase: 'qualidade', titulo: 'Testes', estado: 'verde', detalhe: '135/135', inicioEm: min(2), fimEm: min(1), tokens: 940 },
        { fase: 'qualidade', titulo: 'Build', estado: 'em-curso', inicioEm: min(1) },
        { fase: 'qualidade', titulo: 'Validação do repositório', estado: 'em-curso', inicioEm: min(1), esperaDesde: min(0.5) },
      ],
      tokensDasFases: { revisao: 460_500, correcoes: 96_000, qualidade: 940 },
    },
  },
  codigo: { ...base, aba: 'codigo', aberto: 'hooks/painel/features/nucleo.ts' },
  // o diff aberto acima do teto de linhas: vem cortado, com o aviso embaixo dos pedacos
  'codigo-diff-cortado': { ...base, aba: 'codigo', aberto: LONGO, codigo: codigo.map(a => (a.caminho === LONGO ? { ...a, mais: 1240, menos: 0, diff: diffLongo } : a)) },
  // a sessao fora de um repositorio git: a aba Codigo so diz que nao ha com o que comparar
  'codigo-sem-git': { ...semAlerta, aba: 'codigo', base: null, codigo: [], arvore: { arquivos: [], novos: [], mudados: [], semGit: true } },
  // a aba Git sem leva: nos Arquivos, com o diff de um arquivo de fora aberto, a mensagem escrita pela
  // IA e o Push logo em seguida ligado
  changes: { ...semLeva, abertoGit: { lado: 'fora', caminho: NUCLEO, diff: base.codigo.find(a => a.caminho === NUCLEO)!.diff, patch: `diff --git a/${NUCLEO} b/${NUCLEO}\n` }, mensagem: 'Calcula a visão da aba Changes num lugar só, com o que vai no commit separado do que fica de fora', mensagemIa: true, pushDepois: true },
  // o Historico depois do Fetch, com o aviso dele, o grupo Branches aberto (cada uma com o que tem por
  // baixar e enviar) e o menu de uma delas, e o formulario da branch nova a partir dela
  'changes-branches': { ...semLeva, vistaChanges: 'historico', refsGrupo: 'branches', refMenu: 'branch:grill-tela-historico', novaBranch: 'changes-completo', novaDe: 'grill-tela-historico', gitAviso: { tipo: 'ok', titulo: 'Fetch feito', texto: 'From github.com:macrex/skills-publico\n   d5b3517..9a0b1c2  main -> origin/main' } },
  // o merge que parou em conflito, com o Resolver com IA, nos Arquivos, e o grupo Remotos aberto
  'changes-conflito': { ...semLeva, refsGrupo: 'remotos', git: { ...git, arquivos: [...git.arquivos, { caminho: CONFLITO.arquivos[0]!, lado: 'fora', marca: 'U', mais: 12, menos: 3 }] }, gitAviso: { tipo: 'erro', titulo: 'Merge com conflito', texto: `CONFLITO em ${CONFLITO.arquivos[0]}\nResolva o conflito no arquivo e faça o commit, ou desfaça com git merge --abort.`, conflito: CONFLITO } },
  // o pedido do Resolver com IA ja enviado ao agente, com a escolha do merge aberta
  'changes-ia': { ...semLeva, vistaChanges: 'historico', mergeAberto: true, gitAviso: { tipo: 'erro', titulo: 'Merge com conflito', texto: `CONFLITO em ${CONFLITO.arquivos[0]}`, conflito: CONFLITO, enviado: pedidoDoConflito('skills-publico', CONFLITO) } },
  // a Files, com o topo do Git: desativada, a pedido do usuario (ver o vistaDe em visao.ts)
  // 'changes-files': { ...semLeva, vistaChanges: 'arvore' },
  // o Historico com um commit aberto, o diff de um arquivo dele aberto, o Pull rodando e o grupo Tags aberto
  'changes-commit': {
    ...semLeva,
    vistaChanges: 'historico',
    gitRodando: 'pull',
    refsGrupo: 'tags',
    commitAberto: {
      hash: '7c1e9d4',
      inteiro: '7c1e9d4a0b2c3d4e5f60718293a4b5c6d7e8f901',
      pais: ['2b80f6a1c2d3e4f5061728394a5b6c7d8e9f0a1b'],
      autor: 'Guilherme Gabriel <guilherme@example.com>',
      em: s(0.07),
      mensagem: 'Calcula a visão da aba Changes num lugar só\n\nO desenho do pane e o do herdr-app liam o git cada um do seu jeito; agora os dois leem a mesma visão.',
      arquivos: [
        { caminho: 'hooks/painel/dominio/visao.ts', marca: 'M', mais: 41, menos: 12 },
        { caminho: 'hooks/painel/desenho/aba-changes.ts', marca: 'N', mais: 86, menos: 0 },
      ],
      aberto: 'hooks/painel/dominio/visao.ts',
      diff: 'diff --git a/hooks/painel/dominio/visao.ts b/hooks/painel/dominio/visao.ts\n--- a/hooks/painel/dominio/visao.ts\n+++ b/hooks/painel/dominio/visao.ts\n@@ -10,2 +10,3 @@\n export type Changes = {\n-  tipo: string\n+  tipo: \'changes\'\n+  vista: \'commits\' | \'worktrees\'\n',
    },
  },
  // as Worktrees recarregando do git: a principal, a da sessao com dois alterados, uma limpa (com o
  // Remover) e uma que saiu do disco (com o Limpar registro)
  'changes-worktrees': {
    ...semLeva,
    vistaChanges: 'worktrees',
    git: {
      ...git,
      worktrees: [
        { caminho: 'D:/ws/skills-publico', branch: 'main', principal: true, atual: false, sujos: 0 },
        { caminho: 'D:/ws/skills-publico/.claude/worktrees/leva-t1', branch: 'leva/t1-grill', principal: false, atual: true, sujos: 2 },
        { caminho: 'D:/ws/skills-publico/.claude/worktrees/leva-t2', branch: 'leva/t2-changes', principal: false, atual: false, sujos: 0 },
        { caminho: 'D:/ws/skills-publico/.claude/worktrees/leva-t0', branch: 'leva/t0-antiga', principal: false, atual: false, sumida: true },
      ],
    },
  },
  uso: { ...base, aba: 'uso' },
  // a barra em cada estado
  'barra-prompt': { ...base, leva: null, agentes: [], codigo: [], grill: grillNaTela },
  'barra-alerta': { ...semAlerta, leva: { ...leva, tickets: leva.tickets.map(t => (t.id === 'T3' ? { ...t, estado: 'vermelho' as const } : t)) }, permissao: { ferramenta: 'Bash' } },
  'barra-nenhuma': semAlerta,
  // o grill sem leva, aguardando a resposta da terceira pergunta: a barra do grill
  'grill-sem-leva': { ...base, leva: null, agentes: [], codigo: [], grill: grillEmCurso },
  // a leva fechada sem o /cpv, com o historico
  'leva-fechada': {
    ...semAlerta,
    agentes: concluidos,
    leva: {
      ...leva,
      fase: 'fechamento',
      fases: [...leva.fases, 'revisao', 'correcoes', 'qualidade', 'fechamento'],
      entradas: { ...leva.entradas, revisao: min(5), correcoes: min(3), qualidade: min(2), fechamento: min(0) },
      itens: [...leva.itens!, { fase: 'revisao', titulo: 'Achados da revisão', estado: 'verde', detalhe: '2 achados', inicioEm: min(5), fimEm: min(3), custoInicio: 4, custoFim: 4.3 }],
      fechada: true,
      fim: min(0), tickets: verdes },
    historico: [{ ...leva, documento: '2026-11-20 Leva anterior', fechada: true, fim: min(60 * 24 * 7), inicio: min(60 * 24 * 7 + 40), modelos: ['claude-sonnet-5-5'] }],
  },
  repouso: { ...base, leva: null, grill: null, agentes: [], codigo: [] },
}
