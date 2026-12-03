#!/usr/bin/env node
// PreToolUse da ferramenta Skill: quando o agente invoca o grilling, injeta a instrucao
// do canal configurado. Qualquer outra skill, ou um stdin que nao e JSON, passa calada.
// Nao decide permissao.
//
// O canal tem quatro modos, na opcao `grill_canal` do plugin (/config):
//   cli        o padrao: o hook fica calado e o grill segue o fluxo de sempre do usuario;
//   perguntar  antes da primeira rodada o agente pergunta CLI ou tela;
//   tela       o grill vai direto para a grill-tela, sem perguntar;
//   painel     o grill da /faz vai a aba Grill do painel Faz do herdr-app, outra face da grill-tela.
// A opcao chega como CLAUDE_PLUGIN_OPTION_GRILL_CANAL; GRILL_CANAL e o pluginConfigs dos
// settings.json sao os fallbacks, na mesma ordem do vault. O gate FALHA FECHADO, ao
// contrario do hook do vault: valor ausente, ilegivel ou desconhecido vale cli.
//
// Os outros harnesses nao tem o PreToolUse da Skill, entao recebem a mesma instrucao como
// regra permanente: a extensao do Pi (extensions/grill-canal.ts) a poe no system prompt
// conforme GRILL_CANAL, e no Codex e no Antigravity `node grill-canal.js regra [tela]
// >> AGENTS.md` liga e apagar o bloco volta ao cli. Neles o painel vale tela: o painel Faz so existe
// com o Claude Code no herdr-app.
//
// Uso: node grill-canal.js                       (hook, com o evento no stdin)
//      node grill-canal.js regra [perguntar|tela|painel] (imprime a regra para o AGENTS.md; painel vale tela)

const { opcoesNosSettings } = require('./vault-rules.js');

// O que o hook injeta no Claude Code, por modo.
// O canal que o usuario nomeia no pedido vale so para aquele grill, por cima do configurado,
// que nunca muda por isso.
const SO_ESTE = `O canal que o usuario pediu para este grill (terminal/CLI, tela ou painel) ganha do configurado so neste grill: nunca mude a opcao do canal, os settings.json nem a variavel GRILL_CANAL por causa dele.`;

// As regras que o tela e o painel dividem, cada uma escrita uma vez: a rodada pelo AskUserQuestion,
// que o plugin devolve sem respostas; a tela final pela skill; a volta ao CLI; e o terminal pedido.
const PELO_DIALOGO = `sem perguntar o canal, faca cada rodada pelo AskUserQuestion, como no CLI`;
const SEM_RESPOSTAS = `devolve a chamada sem respostas, dizendo onde a rodada esta e a URL do grill: diga ao usuario onde responder e encerre o turno, e a resposta chega na mensagem seguinte, com a URL`;
const TELA_FINAL = `Na fronteira vazia, invoque a skill grill-tela so para a tela final, nessa URL`;
const SEM_URL = `se nenhum resultado trouxe a URL, o usuario voltou ao CLI e o grill termina nele`;
const NO_TERMINAL = `Pediu o terminal para este grill? Na /faz, o marco grill com canal cli o deixa no terminal; fora dela, conduza-o pelo AskUserQuestion sem a grill-tela.`;

// O que o hook injeta no Claude Code, por modo.
const INSTRUCAO = {
  perguntar: `Antes da primeira rodada do grill, pergunte ao usuario pelo AskUserQuestion qual canal ele quer: CLI (como de costume) ou tela (uma pagina HTML local), salvo se ele ja o disse para este grill. Se ele escolher tela, invoque a skill grill-tela e conduza o grill por ela, sem usar o AskUserQuestion nas rodadas. ${SO_ESTE}`,
  // no tela, o mod do painel (hooks/register.ts) leva o AskUserQuestion do grill da /faz a pagina;
  // no grilling de fora dela, o mod acrescenta ao resultado da skill que o grill vai pela grill-tela
  tela: `O usuario configurou o grill para a tela: ${PELO_DIALOGO}; o plugin a publica na pagina da grill-tela e ${SEM_RESPOSTAS}. ${TELA_FINAL}; ${SEM_URL}. ${NO_TERMINAL} ${SO_ESTE}`,
  // no painel, o mod leva o AskUserQuestion do grill da /faz a aba Grill do painel Faz do herdr-app
  // (abrirNoPainelOuNaPagina, em hooks/painel/features/nucleo.ts) e, sem o painel, a pagina. O marco
  // grill nao tem o canal tela: a rodada do painel ja e o grill da pagina, que abre pela URL
  painel: `O usuario configurou o grill para o painel Faz do herdr-app: ${PELO_DIALOGO}; o plugin a leva a aba Grill do painel (sem o painel, a pagina da grill-tela) e ${SEM_RESPOSTAS}. ${TELA_FINAL}, que o plugin tambem leva ao painel; ${SEM_URL}. ${NO_TERMINAL} Pediu a tela para este grill? Nao ha marco para isso: a rodada do painel e o mesmo grill da pagina, entao passe a URL ao usuario, que o abre nela (ou pelo Grill na tela da aba Grill). ${SO_ESTE}`,
};

// A regra permanente dos harnesses sem o hook, por modo.
const REGRA = {
  perguntar: `Quando for conduzir o grill da skill grilling (do Matt Pocock, tambem pela grill-with-docs ou pela /faz), antes da primeira rodada pergunte ao usuario, em texto, qual canal ele quer: CLI (no terminal, como de costume) ou tela (uma pagina HTML local), salvo se ele ja o disse para este grill, e encerre o turno. Se ele escolher tela, carregue a skill grill-tela e conduza o grill por ela, sem fazer as perguntas das rodadas no terminal. ${SO_ESTE}`,
  tela: `Quando for conduzir o grill da skill grilling (do Matt Pocock, tambem pela grill-with-docs ou pela /faz), sem perguntar o canal, carregue a skill grill-tela e conduza o grill por ela desde a primeira rodada, sem fazer as perguntas das rodadas no terminal, salvo se o usuario pediu o terminal para este grill. ${SO_ESTE}`,
};
// o painel Faz so existe com o Claude Code no herdr-app: nos outros harnesses, painel vale tela
REGRA.painel = REGRA.tela;

const SINONIMOS = { perguntar: 'perguntar', pergunta: 'perguntar', tela: 'tela', navegador: 'tela', browser: 'tela', painel: 'painel', cli: 'cli' };
// Normaliza um valor de opcao ou variavel; o que nao reconhece vale cli.
const canal = (v) => SINONIMOS[String(v == null ? '' : v).trim().toLowerCase()] || 'cli';

function canalConfigurado() {
  // A opcao do plugin decide primeiro: e a resposta explicita deste cliente.
  const opcao = process.env.CLAUDE_PLUGIN_OPTION_GRILL_CANAL;
  if (opcao !== undefined) return canal(opcao);
  if ((process.env.GRILL_CANAL || '').trim()) return canal(process.env.GRILL_CANAL);
  return canal(opcoesNosSettings('grill_canal').find((v) => v !== undefined));
}

module.exports = { INSTRUCAO, REGRA, canal };

if (require.main === module) {
  if (process.argv[2] === 'regra') {
    const modo = canal(process.argv[3] || 'perguntar');
    if (modo === 'cli') {
      console.error('uso: grill-canal.js regra [perguntar|tela|painel] (cli e nao ter a regra; painel vale tela)');
      process.exit(1);
    }
    process.stdout.write(`<grill-canal>\n${REGRA[modo]}\n</grill-canal>\n`);
  } else {
    let entrada = '';
    process.stdin.on('data', (d) => (entrada += d));
    process.stdin.on('end', () => {
      let skill;
      try {
        skill = JSON.parse(entrada).tool_input.skill;
      } catch (e) {
        return; // JSON invalido ou sem tool_input: calado
      }
      if (typeof skill !== 'string' || skill.replace(/^mattpocock-skills:/, '') !== 'grilling') return;
      const modo = canalConfigurado();
      if (modo === 'cli') return; // o grill segue o fluxo do usuario
      process.stdout.write(
        JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: INSTRUCAO[modo] } })
      );
    });
  }
}
